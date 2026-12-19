import crypto from 'node:crypto';
import { all, one, run } from './db.js';
import { mailer, fromOf, withSignature, toHtml, toText } from './services.js';
import { TEMPLATES, buildWarmEmail } from './warmup-templates.js';

// Warm-up: every mailbox with warm-up switched on sends one plain email at a time to the recipient pool.
// Sends are spread through the day with random gaps, random pauses and the occasional long break, and the
// daily amount starts small and grows each day. Replies and "Not spam" clicks from the recipients do the rest.
const env = process.env, FROM = +env.WARMUP_FROM || 8, TO = +env.WARMUP_TO || 21;  // sending hours, server time
const rand = (a, b) => a + Math.random() * (b - a);
const seeded = s => parseInt(crypto.createHash('md5').update(s).digest('hex').slice(0, 8), 16) / 0xffffffff;

export async function warmPlan(a) {
  const recips = (await all('SELECT email FROM warm_recipients ORDER BY id')).map(r => r.email).filter(e => e.toLowerCase() !== a.email.toLowerCase());
  const days = a.warm_started ? Math.floor((Date.now() - new Date(a.warm_started)) / 864e5) : 0;
  const cap = Math.min(recips.length, 3 + Math.floor(days / 2));  // 3 a day at first, one more every two days
  const target = cap ? Math.min(cap, Math.max(1, Math.round(cap * (0.55 + 0.45 * seeded(a.id + new Date().toDateString()))))) : 0;  // varies day to day
  const sentToday = (await one("SELECT COUNT(*) c FROM warm_log WHERE account_id=? AND status='sent' AND sent_at::date=CURRENT_DATE", a.id)).c;
  return { recips, cap, target, sentToday, day: days + 1 };
}

export async function warmSendOne(a, throwOnError = false) {
  const { recips } = await warmPlan(a);
  if (!recips.length) throw new Error('Add at least one warm-up recipient first.');
  const last = Object.fromEntries((await all('SELECT to_email, MAX(sent_at) t FROM warm_log WHERE account_id=? GROUP BY to_email', a.id)).map(r => [r.to_email, +new Date(r.t)]));
  const to = recips.sort(() => Math.random() - 0.5).sort((x, y) => (last[x] || 0) - (last[y] || 0))[0];  // least recently emailed first
  const prev = (await one('SELECT template FROM warm_log WHERE account_id=? ORDER BY id DESC LIMIT 1', a.id))?.template;
  let t; do t = Math.floor(Math.random() * TEMPLATES.length); while (t === prev);
  const { subject, body } = buildWarmEmail(t), log = (status, error) => run('INSERT INTO warm_log(account_id,to_email,subject,template,status,error) VALUES(?,?,?,?,?,?)', a.id, to, subject, t, status, error || null);
  try {
    const { html, attachments } = await withSignature(toHtml(body), a);
    await mailer(a).sendMail({ from: fromOf(a), to, subject, html, text: toText(html), attachments });
    await log('sent');
  } catch (e) { await log('failed', e.message); if (throwOnError) throw e; }
}

let busy = false;
export async function warmTick() {
  if (busy) return;
  busy = true;
  try {
    const hr = new Date().getHours();
    for (const a of await all('SELECT * FROM accounts WHERE active=1 AND warm_on=1')) {
      if (a.warm_next && new Date(a.warm_next) > new Date()) continue;
      const p = await warmPlan(a);
      if (p.sentToday >= p.target) {  // done for today: start again tomorrow morning at a random time
        const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(FROM, 0, 0, 0);
        await run('UPDATE accounts SET warm_next=? WHERE id=?', new Date(+d + rand(0, 3 * 36e5)), a.id); continue;
      }
      if (hr < FROM || hr >= TO) continue;
      if (Math.random() < 0.25) { await run('UPDATE accounts SET warm_next=? WHERE id=?', new Date(Date.now() + rand(10, 45) * 6e4), a.id); continue; }  // random pause
      await warmSendOne(a).catch(e => console.error('warm-up failed', a.email, e.message));
      const gap = Math.random() < 0.15 ? rand(180, 300) : rand(25, 150);  // minutes; now and then a long break
      await run('UPDATE accounts SET warm_next=? WHERE id=?', new Date(Date.now() + gap * 6e4), a.id);
    }
  } finally { busy = false; }
}
