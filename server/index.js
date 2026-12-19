import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cron from 'node-cron';
import crypto from 'node:crypto';
import * as XLSX from 'xlsx';
import { all, one, run, insert } from './db.js';
import * as S from './services.js';
import * as W from './warmup.js';
import { readSheet, importLeads } from './sheet.js';
const app = express();
// app.use(cors(), express.json());
app.use(cors({
  origin: [
    'http://localhost:5173',
    'https://misender-web.vercel.app',
    'https://misender.getmisecode.site'
  ],
  credentials: true
}));
app.use(express.json());
const raw = express.raw({ type: () => true, limit: '25mb' });
const h = f => (q, s) => Promise.resolve().then(() => f(q, s)).catch(e => s.status(500).json({ error: e.message }));
const camp = id => one('SELECT * FROM campaigns WHERE id=?', id);

// ---- Login: user ID + password, scrypt-hashed. A signed, HttpOnly cookie keeps you signed in for 7 days.
const COOKIE = 'misender_sid', WEEK = 7 * 864e5;
let secret = (await one("SELECT v FROM settings WHERE k='secret'"))?.v;
if (!secret) { secret = crypto.randomBytes(32).toString('hex'); await run("INSERT INTO settings(k,v) VALUES('secret',?)", secret); }
const sign = t => crypto.createHmac('sha256', secret).update(t).digest('hex');
const hashPw = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
const checkPw = (pw, stored) => { const [salt, hash] = stored.split(':'); return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), crypto.scryptSync(pw, salt, 64)); };
async function session(q) {
  const t = (q.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1), [id, exp, sig] = (t || '').split('.');
  try { if (!t || +exp < Date.now() || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(id + '.' + exp)))) return null; } catch { return null; }
  return (await one('SELECT id,name FROM users WHERE id=?', id)) || null;
}
// const signIn = (s, id) => { const exp = Date.now() + WEEK; s.setHeader('Set-Cookie', `${COOKIE}=${id}.${exp}.${sign(id + '.' + exp)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${WEEK / 1000}`); };
const signIn = (s, id) => {
  const exp = Date.now() + WEEK;

  s.setHeader(
    'Set-Cookie',
    `${COOKIE}=${id}.${exp}.${sign(id + '.' + exp)}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${WEEK / 1000}`
  );
};
if (process.env.ADMIN_USER && process.env.ADMIN_PASS) {  // optional: create or reset the login from .env
  await run('INSERT INTO users(name,pass) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET pass=excluded.pass', process.env.ADMIN_USER, hashPw(process.env.ADMIN_PASS));
}
const fails = new Map();
app.get('/api/auth/me', h(async (q, s) => {
  s.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    'Pragma': 'no-cache',
    'Expires': '0'
  });

s.json({ user: (await session(q))?.name || null, setup: !(await one('SELECT COUNT(*) c FROM users')).c })
}))
app.post('/api/auth/setup', h(async (q, s) => {
  const { user = '', password = '' } = q.body;
  if ((await one('SELECT COUNT(*) c FROM users')).c) return s.status(403).json({ error: 'A login already exists. Sign in instead.' });
  if (user.trim().length < 3) return s.status(400).json({ error: 'User ID must be at least 3 characters.' });
  if (password.length < 8) return s.status(400).json({ error: 'Password must be at least 8 characters.' });
  signIn(s, await insert('INSERT INTO users(name,pass) VALUES(?,?)', user.trim(), hashPw(password)));
  s.json({ ok: 1 });
}));
app.post('/api/auth/login', h(async (q, s) => {
  const f = fails.get(q.ip) || { n: 0, t: 0 };
  if (f.n >= 5 && Date.now() - f.t < 10 * 6e4) return s.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const u = await one('SELECT * FROM users WHERE name=?', String(q.body.user || '').trim());
  if (!u || !checkPw(String(q.body.password || ''), u.pass)) { fails.set(q.ip, { n: f.n + 1, t: Date.now() }); return s.status(401).json({ error: 'Incorrect user ID or password.' }); }
  fails.delete(q.ip); signIn(s, u.id); s.json({ ok: 1 });
}));
// app.post('/api/auth/logout', (q, s) => { s.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`); s.json({ ok: 1 }); });
app.post('/api/auth/logout', (q, s) => {
  s.setHeader(
    'Set-Cookie',
    `${COOKIE}=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0`
  );
  s.json({ ok: 1 });
});
app.get('/api/img/:token', h(async (q, s) => {  // signature images are public so they show in previews and in email clients
  const im = await one('SELECT mime,data FROM account_images WHERE token=?', q.params.token);
  if (!im) return s.status(404).end();
  s.set({ 'Content-Type': im.mime, 'Cache-Control': 'public, max-age=86400' }).send(im.data);
}));
app.use('/api', (q, s, next) => session(q).then(u => u ? next() : s.status(401).json({ error: 'Please sign in.' })).catch(next));

async function summary(c) {
  const by = Object.fromEntries((await all('SELECT status,COUNT(*) n FROM leads WHERE campaign_id=? GROUP BY status', c.id)).map(r => [r.status, r.n]));
  const total = Object.values(by).reduce((a, b) => a + b, 0), pending = (by.ready || 0) + (by.contacted || 0);
  const sent = (await one("SELECT COUNT(*) n FROM sends WHERE campaign_id=? AND run=? AND status='sent'", c.id, c.runs)).n;
  const next = (await one("SELECT MIN(next_send_at) t FROM leads WHERE campaign_id=? AND status IN('ready','contacted')", c.id)).t;
  const state = !total ? 'draft' : !c.active ? 'paused' : !pending ? 'completed' : (!sent && c.start_at && new Date(c.start_at) > new Date()) ? 'scheduled' : 'running';
  return { ...c, by, total, pending, sent, next, state };
}

app.get('/api/stats', h(async (q, s) => s.json({
  by: Object.fromEntries((await all('SELECT status,COUNT(*) c FROM leads GROUP BY status')).map(r => [r.status, r.c])),
  sentToday: (await one('SELECT COUNT(*) c FROM leads WHERE last_sent_at::date=CURRENT_DATE')).c })));
app.post('/api/parse', raw, h((q, s) => { const { headers, rows } = readSheet(q.body); s.json({ headers, count: rows.length }); }));

// ---- Campaigns
app.get('/api/campaigns', h(async (q, s) => s.json(await Promise.all((await all('SELECT * FROM campaigns ORDER BY id DESC')).map(summary)))));
app.post('/api/campaigns', h(async (q, s) => { const b = q.body;
  if (!b.name || !b.steps?.length || !b.account_ids?.length) throw new Error('A name, at least one email and one inbox are required.');
  const delays = (b.delays || []).map(Number).filter(x => x > 0 && x <= 600).slice(0, 3);
  s.json({ id: await insert('INSERT INTO campaigns(name,steps,account_ids,start_at,send_from,send_to,delays) VALUES(?,?,?,?,?,?,?)',
    b.name, JSON.stringify(b.steps.slice(0, 10)), JSON.stringify(b.account_ids), b.start_at || null, +b.send_from || 9, +b.send_to || 18, JSON.stringify(delays.length ? delays : [20])) }); }));
app.get('/api/poll-status', h((q, s) => s.json(S.pollState)));
app.post('/api/poll', h(async (q, s) => s.json(await S.pollMail())));
app.patch('/api/campaigns/:id', h(async (q, s) => { await run('UPDATE campaigns SET active=? WHERE id=?', q.body.active ? 1 : 0, q.params.id); s.json({ ok: 1 }); }));
app.post('/api/campaigns/:id/upload', raw, h(async (q, s) => s.json(await importLeads(await camp(q.params.id), q.body))));
app.get('/api/campaigns/:id/leads', h(async (q, s) => s.json(await all('SELECT id,name,contact,email,phone,status,step,last_sent_at,note FROM leads WHERE campaign_id=? ORDER BY row_no', q.params.id))));

app.get('/api/campaigns/:id/stats', h(async (q, s) => {
  const c = await summary(await camp(q.params.id)), steps = JSON.parse(c.steps), now = Date.now();
  let cap = 0;
  for (const i of JSON.parse(c.account_ids || '[]')) { const a = await one('SELECT daily_limit,active FROM accounts WHERE id=?', i); if (a?.active) cap += a.daily_limit; }
  cap ||= 1;
  const cnt = async st => (await one('SELECT COUNT(*) n FROM sends WHERE campaign_id=? AND run=? AND status=?', c.id, c.runs, st)).n;
  const timeline = await Promise.all(steps.map(async (_, i) => {
    const sent = (await one("SELECT COUNT(*) n FROM sends WHERE campaign_id=? AND run=? AND step=? AND status='sent'", c.id, c.runs, i)).n;
    const p = await one("SELECT COUNT(*) n,MIN(next_send_at) nxt FROM leads WHERE campaign_id=? AND status IN('ready','contacted') AND step=?", c.id, i);
    const nxt = p.nxt ? new Date(p.nxt).getTime() : 0;
    const eta = p.n ? new Date(Math.max(nxt, now) + Math.max(0, Math.ceil(p.n / cap) - 1) * 864e5).toISOString() : null;
    return { i, sent, pending: p.n, next: p.nxt, eta, state: p.n ? (nxt <= now ? 'active' : 'waiting') : sent ? 'done' : 'skipped' };
  }));
  const by = c.by;
  s.json({ campaign: c, timeline, capacity: cap, totals: { sent: await cnt('sent'), failed: await cnt('failed'),
    reached: (await one("SELECT COUNT(DISTINCT lead_id) n FROM sends WHERE campaign_id=? AND run=? AND status='sent'", c.id, c.runs)).n,
    bounced: by.bounced || 0, replied: by.replied || 0, optedOut: by.unsubscribed || 0, invalid: (by.invalid || 0) + (by.no_email || 0) } });
}));

app.post('/api/campaigns/:id/send', h(async (q, s) => {  // "Send now": clears the schedule and starts in the background
  const id = +q.params.id;
  await run("UPDATE leads SET next_send_at=now() WHERE campaign_id=? AND status='ready'", id);
  await run('UPDATE campaigns SET start_at=NULL WHERE id=?', id);
  S.sendDue({ campaignId: id, accountId: q.body.account_id || null, force: true }).catch(console.error);
  s.json({ started: true });
}));

const EXCL = "('bounced','unsubscribed','invalid','no_email')";
app.get('/api/campaigns/:id/preview', h(async (q, s) => {  // what a rerun would send, shown for confirmation
  const c = await camp(q.params.id), steps = JSON.parse(c.steps);
  const willSend = (await one(`SELECT COUNT(*) n FROM leads WHERE campaign_id=? AND status NOT IN ${EXCL}`, c.id)).n;
  const excluded = (await one(`SELECT COUNT(*) n FROM leads WHERE campaign_id=? AND status IN ${EXCL}`, c.id)).n;
  const lead = await one(`SELECT * FROM leads WHERE campaign_id=? AND status NOT IN ${EXCL} ORDER BY row_no LIMIT 1`, c.id);
  const firstAcc = await one('SELECT signature FROM accounts WHERE id=?', JSON.parse(c.account_ids || '[]')[0] ?? 0);
  const mails = lead ? steps.map((st, i) => ({ delay_days: st.delay_days, subject: i ? null : S.fill(st.subject, lead).out, html: (S.toHtml(S.fill(st.body, lead).out) + S.sigHtml(firstAcc)).replace(/cid:sig-([a-f0-9]+)/g, '/api/img/$1') })) : [];
  const boxes = [];
  for (const i of JSON.parse(c.account_ids || '[]')) { const a = await one('SELECT email FROM accounts WHERE id=?', i); if (a) boxes.push(a.email); }
  s.json({ willSend, excluded, sample: lead && { name: lead.name, email: lead.email }, mails, boxes });
}));
app.post('/api/campaigns/:id/rerun', h(async (q, s) => {
  const id = +q.params.id, start = q.body.start_at || null;
  await run("UPDATE leads SET status='ready',step=0,next_send_at=COALESCE(?::timestamptz,now()),message_id=NULL,account_id=NULL,attempts=0,last_sent_at=NULL,note=NULL WHERE campaign_id=? AND status IN('ready','contacted','done','replied','failed')", start, id);
  await run('UPDATE campaigns SET runs=runs+1,start_at=?,active=1 WHERE id=?', start, id);
  s.json({ ok: 1 });
}));

// ---- Download the leads in the same layout as the uploaded file ("Email sent" is updated)
app.get('/api/campaigns/:id/download', h(async (q, s) => {
  const c = await camp(q.params.id), headers = JSON.parse(c.headers || '[]');
  let sentH = headers.find(x => S.norm(x) === 'email_sent');
  if (!sentH) headers.push(sentH = 'Email sent');
  const rows = (await all('SELECT * FROM leads WHERE campaign_id=? ORDER BY row_no', c.id)).map(l => {
    const d = JSON.parse(l.data || '{}');
    d[sentH] = l.step > 0 ? 'Yes' : S.clean(d[sentH]) || 'No';
    return headers.map(x => d[x] ?? '');
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([headers, ...rows]), 'Leads');
  s.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${c.name.replace(/[^\w -]/g, '')}.xlsx"` });
  s.send(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}));

// ---- Pipeline (all campaigns), mailboxes, inbox
app.get('/api/leads', h(async (q, s) => s.json(q.query.status
  ? await all('SELECT * FROM leads WHERE status=? ORDER BY id DESC LIMIT 500', q.query.status)
  : await all('SELECT * FROM leads ORDER BY id DESC LIMIT 500'))));
app.patch('/api/leads/:id', h(async (q, s) => { await run('UPDATE leads SET status=?,next_send_at=NULL WHERE id=?', q.body.status, q.params.id); s.json({ ok: 1 }); }));
app.get('/api/inbox', h(async (q, s) => s.json(await all('SELECT r.*,l.name FROM replies r JOIN leads l ON l.id=r.lead_id ORDER BY r.id DESC LIMIT 200'))));
app.get('/api/accounts', h(async (q, s) => s.json(await all(`SELECT id,label,email,smtp_host,smtp_port,imap_host,daily_limit,active,signature,warm_on,
  (SELECT COUNT(*) FROM leads WHERE account_id=a.id AND last_sent_at::date=CURRENT_DATE) sent_today,
  (SELECT COUNT(*) FROM leads WHERE account_id=a.id AND status='bounced') bounced,
  (SELECT COUNT(DISTINCT lead_id) FROM sends WHERE account_id=a.id AND status='sent') sent_total FROM accounts a ORDER BY id`))));
app.post('/api/accounts', h(async (q, s) => { const b = q.body;
  if ((await one('SELECT COUNT(*) c FROM accounts')).c >= 10) throw new Error('Limit is 10 mailboxes.');
  s.json({ id: await insert('INSERT INTO accounts(label,email,pass,smtp_host,smtp_port,imap_host,daily_limit) VALUES(?,?,?,?,?,?,?)', b.label || b.email, b.email, b.pass, b.smtp_host, +b.smtp_port || 465, b.imap_host, +b.daily_limit || 30) }); }));
app.patch('/api/accounts/:id', h(async (q, s) => {
  if ('active' in q.body) await run('UPDATE accounts SET active=? WHERE id=?', q.body.active ? 1 : 0, q.params.id);
  if ('signature' in q.body) await run('UPDATE accounts SET signature=? WHERE id=?', String(q.body.signature || '').trim() || null, q.params.id);
  s.json({ ok: 1 }); }));
app.delete('/api/accounts/:id', h(async (q, s) => { await run('DELETE FROM accounts WHERE id=?', q.params.id); s.json({ ok: 1 }); }));
app.post('/api/accounts/:id/test', h(async (q, s) => { await S.testAccount(await one('SELECT * FROM accounts WHERE id=?', q.params.id)); s.json({ ok: 1 }); }));

// ---- Signature images: stored per mailbox, sent as inline attachments
app.post('/api/accounts/:id/images', express.raw({ type: () => true, limit: '1mb' }), h(async (q, s) => {
  const mime = (q.headers['content-type'] || '').split(';')[0];
  if (!/^image\/(png|jpeg|gif|webp)$/.test(mime)) throw new Error('Use a PNG, JPEG, GIF or WebP image.');
  if (!q.body?.length) throw new Error('The image is empty.');
  const token = crypto.randomBytes(12).toString('hex');
  await run('INSERT INTO account_images(account_id,token,mime,data) VALUES(?,?,?,?)', q.params.id, token, mime, q.body);
  s.json({ token });
}));

// ---- Warm-up
const WARM_SEED = ['dharmiksharma10@gmail.com', 'dharmik.contact@gmail.com', 'kiritshah0212@gmail.com', 'technoapps8@gmail.com', 'dharmikflb@gmail.com', 'jyotisharmav8@gmail.com',
  'kalp.direct@gmail.com', 'kalp12122000@gmail.com', 'kalp.p@outlook.com', 'contact@misecode.com', 'sharmaraj99868@gmail.com'];
if (!(await one("SELECT 1 x FROM settings WHERE k='warm_seeded'"))) {  // fill the recipient pool once; later removals stay removed
  for (const e of WARM_SEED) await run('INSERT INTO warm_recipients(email) VALUES(?) ON CONFLICT (email) DO NOTHING', e);
  await run("INSERT INTO settings(k,v) VALUES('warm_seeded','1')");
}
app.get('/api/warmup', h(async (q, s) => {
  const accounts = [];
  for (const a of await all('SELECT id,email,active,warm_on,warm_started,warm_next FROM accounts ORDER BY id')) {
    const p = await W.warmPlan(a);
    accounts.push({ ...a, day: p.day, cap: p.cap, target: p.target, sentToday: p.sentToday, total: (await one("SELECT COUNT(*) n FROM warm_log WHERE account_id=? AND status='sent'", a.id)).n });
  }
  s.json({ accounts, recipients: await all('SELECT id,email FROM warm_recipients ORDER BY id'),
    log: await all('SELECT w.sent_at,w.to_email,w.subject,w.status,w.error,a.email from_email FROM warm_log w JOIN accounts a ON a.id=w.account_id ORDER BY w.id DESC LIMIT 40') });
}));
app.post('/api/warmup/recipients', h(async (q, s) => {
  const list = [...new Set(String(q.body.emails || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
  let added = 0;
  for (const e of list.filter(S.validEmail)) added += await run('INSERT INTO warm_recipients(email) VALUES(?) ON CONFLICT (email) DO NOTHING', e);
  s.json({ added, invalid: list.filter(e => !S.validEmail(e)) });
}));
app.delete('/api/warmup/recipients/:id', h(async (q, s) => { await run('DELETE FROM warm_recipients WHERE id=?', q.params.id); s.json({ ok: 1 }); }));
app.patch('/api/warmup/accounts/:id', h(async (q, s) => {
  if (q.body.on) await run("UPDATE accounts SET warm_on=1,warm_started=COALESCE(warm_started,now()),warm_next=now()+(random()*9+1)*interval '1 minute' WHERE id=?", q.params.id);
  else await run('UPDATE accounts SET warm_on=0 WHERE id=?', q.params.id);
  s.json({ ok: 1 });
}));
app.post('/api/warmup/accounts/:id/send', h(async (q, s) => { await W.warmSendOne(await one('SELECT * FROM accounts WHERE id=?', q.params.id), true); s.json({ ok: 1 }); }));

const safe = f => async () => { try { await f(); } catch (e) { console.error(e.message); } };
cron.schedule('* * * * *', safe(() => S.sendDue()));   // sends whatever is due, inside each campaign's send window
cron.schedule('*/5 * * * *', safe(S.pollMail));
cron.schedule('* * * * *', safe(W.warmTick));       // warm-up emails, spread through the day
app.listen(process.env.PORT || 4000, () => console.log('Misender API on :' + (process.env.PORT || 4000)));
