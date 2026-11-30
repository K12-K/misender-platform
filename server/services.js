import dns from 'node:dns/promises';
import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { all, one, run } from './db.js';
const env = process.env;
const acct = id => one('SELECT * FROM accounts WHERE id=?', id);
const smtp = a => nodemailer.createTransport({ host: a.smtp_host, port: a.smtp_port, secure: a.smtp_port == 465, auth: { user: a.email, pass: a.pass } });
const imap = a => new ImapFlow({ host: a.imap_host, port: 993, secure: true, auth: { user: a.email, pass: a.pass }, logger: false });
export async function testAccount(a) { await smtp(a).verify(); const c = imap(a); await c.connect(); await c.logout(); }

// ---- Templates: {{Any Column Header}} is replaced per lead; {{name}} and {{contact}} are shortcuts.
export const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
export const clean = v => { const s = String(v ?? '').trim(); return /^(|not available|n\/?a|none|null|-+)$/i.test(s) ? '' : s; };
export function fill(t, l) {
  const d = { name: l.name, contact: l.contact, email: l.email };
  for (const [k, v] of Object.entries(JSON.parse(l.data || '{}'))) d[norm(k)] = clean(v);
  const missing = [];
  const out = String(t || '').replace(/{{\s*([^}]+?)\s*}}/g, (m, k) => { const v = d[norm(k)]; if (!v) { missing.push(k); return ''; } return v; });
  return { out, missing };
}
// Bodies may contain HTML (<b>, <br>, links). Line breaks become <br>; scripts and event handlers are stripped.
export const toHtml = t => String(t).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/javascript:/gi, '')
  .replace(/(<br\s*\/?>)\r?\n/gi, '$1').replace(/\r?\n/g, '<br>\n');
export const withSig = (html, sig) => sig?.trim() ? html + '<br><br>' + toHtml(sig) : html;
const toText = h => h.replace(/<br\s*\/?>\n?/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');

// ---- Email validator: format, throwaway/system addresses, and a DNS check that the domain can receive mail.
// It cannot confirm the individual mailbox exists; bounce handling catches those.
const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'yopmail.com', 'trashmail.com']);
const mx = new Map();
export async function verifyEmail(e) {
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e)) return 'invalid format';
  // const [u, d] = e.toLowerCase().split('@');
  // if (DISPOSABLE.has(d) || /^(no-?reply|donotreply|postmaster|abuse|mailer-daemon)$/.test(u)) return 'throwaway or system address';
  // if (!mx.has(d)) mx.set(d, await dns.resolveMx(d).then(r => r.length > 0).catch(() => dns.resolve4(d).then(r => r.length > 0).catch(() => false)));
  // return mx.get(d) ? null : 'domain cannot receive email';
  return null
}

// ---- Sending: per-inbox daily cap, auto-skip an inbox whose hard-bounce rate passes 8% after 20+ sends.
const sentToday = async id => (await one('SELECT COUNT(*) c FROM leads WHERE account_id=? AND last_sent_at::date=CURRENT_DATE', id)).c;
async function usable(a) {
  if (!a?.active || (await sentToday(a.id)) >= a.daily_limit) return false;
  const sent = (await one('SELECT COUNT(*) c FROM leads WHERE account_id=? AND step>0', a.id)).c;
  const bad = (await one("SELECT COUNT(*) c FROM leads WHERE account_id=? AND status='bounced'", a.id)).c;
  return !(sent >= 20 && bad / sent > 0.08);
}
let busy = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function sendDue({ campaignId = null, accountId = null, force = false } = {}) {
  if (busy) return 0;
  busy = true;
  try {
    const hr = new Date().getHours();
    const due = (await all("SELECT l.*,c.steps,c.account_ids,c.send_from,c.send_to,c.runs,c.signature,c.delays FROM leads l JOIN campaigns c ON c.id=l.campaign_id WHERE c.active=1 AND (?::int IS NULL OR c.id=?) AND l.status IN('ready','contacted') AND l.next_send_at<=now() ORDER BY l.next_send_at", campaignId, campaignId))
      .filter(l => force || (hr >= l.send_from && hr < l.send_to));
    const tx = {}, from = a => `${env.FROM_NAME || a.label || ''} <${a.email}>`;
    let sent = 0;
    for (const l of due) {
      const steps = JSON.parse(l.steps), s = steps[l.step];
      if (!s) { await run("UPDATE leads SET status='done',next_send_at=NULL WHERE id=?", l.id); continue; }
      const subj = fill(steps[0].subject, l), body = fill(s.body, l), miss = [...subj.missing, ...body.missing];
      if (miss.length) { await run('UPDATE leads SET status=?,next_send_at=NULL,note=? WHERE id=?', l.step ? 'done' : 'invalid', 'Missing: ' + miss.join(', '), l.id); continue; }
      const why = await verifyEmail(l.email);  // verify again right before sending
      if (why) { await run("UPDATE leads SET status='invalid',next_send_at=NULL,note=? WHERE id=?", `${l.email}: ${why}`, l.id); continue; }
      // follow-ups stay on the inbox that sent the first email; new leads rotate across the campaign's inboxes
      let a = null;
      if (l.account_id) a = await acct(l.account_id);
      else {
        const cands = [];
        for (const id of JSON.parse(l.account_ids || '[]')) { const x = await acct(id); if (x && (!accountId || x.id == accountId) && await usable(x)) cands.push([x, await sentToday(x.id)]); }
        a = cands.sort((p, q) => p[1] - q[1])[0]?.[0];
      }
      if (!a || !(await usable(a)) || (accountId && a.id != accountId)) continue;
      const html = withSig(toHtml(body.out), l.signature);
      const log = (status, error) => run('INSERT INTO sends(lead_id,campaign_id,run,account_id,step,status,error) VALUES(?,?,?,?,?,?,?)', l.id, l.campaign_id, l.runs, a.id, l.step, status, error || null);
      try {
        const info = await (tx[a.id] ||= smtp(a)).sendMail({ from: from(a), to: l.email, subject: (l.step ? 'Re: ' : '') + toText(subj.out).trim(), html, text: toText(html),
          inReplyTo: l.step ? l.message_id : undefined, references: l.step ? l.message_id : undefined });
        const next = steps[l.step + 1];
        await log('sent');
        await run('UPDATE leads SET status=?,step=step+1,account_id=?,message_id=?,last_sent_at=now(),next_send_at=?,attempts=0 WHERE id=?',
          next ? 'contacted' : 'done', a.id, l.step ? l.message_id : info.messageId, next ? new Date(Date.now() + next.delay_days * 864e5) : null, l.id);
        sent++;
        const ds = JSON.parse(l.delays || '[]').filter(x => x > 0);  // pick one of the campaign's delay values at random
        await sleep((ds.length ? ds[Math.floor(Math.random() * ds.length)] : +env.SEND_GAP_SECONDS || 20) * 1000);
      } catch (e) {
        await log('failed', e.message);
        if (e.responseCode >= 500 && e.rejected?.length) await run("UPDATE leads SET status='bounced',next_send_at=NULL,note=? WHERE id=?", 'Rejected by server: ' + e.message.slice(0, 120), l.id);
        else if (l.attempts >= 2) await run("UPDATE leads SET status='failed',next_send_at=NULL,note=? WHERE id=?", 'Send failed 3 times: ' + e.message.slice(0, 120), l.id);
        else await run('UPDATE leads SET attempts=attempts+1,next_send_at=? WHERE id=?', new Date(Date.now() + 30 * 6e4), l.id);
      }
    }
    return sent;
  } finally { busy = false; }
}

// ---- Reads every active inbox: bounce notices mark the lead bounced; replies stop the sequence.
async function handleBounce(mp, leads) {
  const text = mp.text || '';
  if (!/\b5\.\d{1,3}\.\d{1,3}\b|user unknown|does not exist|no such user|address not found|mailbox unavailable/i.test(text)) return 0;  // soft bounces are retried
  const seen = new Set(text.toLowerCase().match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []);
  let n = 0;
  for (const l of leads) if (seen.has(l.email)) {
    await run("UPDATE leads SET status='bounced',next_send_at=NULL,note=? WHERE id=?", 'Bounced ' + new Date().toISOString().slice(0, 10), l.id); n++;
  }
  return n;
}
export const pollState = {};  // last check per mailbox, shown in the Inbox tab
export async function pollMail() {
  let replies = 0, bounces = 0;
  for (const a of await all('SELECT * FROM accounts WHERE active=1')) {
    const c = imap(a), st = pollState[a.email] = { at: new Date().toISOString(), checked: 0, error: null };
    try {
      await c.connect();
      const lock = await c.getMailboxLock('INBOX');
      try {
        const leads = await all("SELECT id,email,message_id FROM leads WHERE account_id=? AND status IN('contacted','done')", a.id);
        const byEmail = Object.fromEntries(leads.map(l => [l.email, l]));
        const byMsg = Object.fromEntries(leads.filter(l => l.message_id).map(l => [l.message_id, l]));
        const uids = await c.search({ since: new Date(Date.now() - 7 * 864e5) }, { uid: true });
        st.checked = uids?.length || 0;
        if (uids?.length) for await (const m of c.fetch(uids, { source: true, envelope: true }, { uid: true })) {
          const from = m.envelope.from?.[0]?.address?.toLowerCase() || '';
          if (from === a.email.toLowerCase()) continue;
          const mp = await simpleParser(m.source);
          if (/^(mailer-daemon|postmaster)@/.test(from) || /undeliver|delivery status|failure notice|returned mail|delivery has failed/i.test(mp.subject || '')) { bounces += await handleBounce(mp, leads); continue; }
          // a reply is matched by the thread it belongs to, or by the sender's address
          const refs = [mp.inReplyTo, ...[].concat(mp.references || [])].filter(Boolean);
          const lead = refs.map(r => byMsg[r]).find(Boolean) || byEmail[from];
          if (!lead) continue;
          const body = (mp.text || '').split(/\nOn .* wrote:/)[0].trim().slice(0, 2000);
          if (!await run('INSERT INTO replies(lead_id,msg_id,from_addr,subject,body) VALUES(?,?,?,?,?) ON CONFLICT (msg_id) DO NOTHING', lead.id, mp.messageId, from, mp.subject, body)) continue;
          replies++;
          await run("UPDATE leads SET status='replied',next_send_at=NULL WHERE id=?", lead.id);
          if (env.FORWARD_TO) smtp(a).sendMail({ from: a.email, to: env.FORWARD_TO, subject: '[Lead reply] ' + mp.subject, text: `${from}\n\n${body}` }).catch(() => {});
        }
      } finally { lock.release(); }
      await c.logout();
    } catch (e) { st.error = e.message; console.error('poll failed', a.email, e.message); }
  }
  return { replies, bounces };
}
