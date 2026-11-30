import * as XLSX from 'xlsx';
import { all, one, run } from './db.js';
import { verifyEmail, fill, norm, clean } from './services.js';

// Known columns are matched by header name (case and punctuation ignored). Every other header is kept
// as a custom field and can be used in templates as {{Header Name}}.
const R = { name: /^(industry_name|company(_name)?|business_name|name)$/, contact: /^(person_name|contact_person|contact_name|owner(_name)?)$/,
  email: /^e_?mail(_address|_id)?(_?\d+)?$/, phone: /^(mobile|phone|contact)(_number|_no)?(_?\d+)?$/, website: /^(existing_)?website$|^url$/, address: /^address$/, sent: /^email_sent$/ };
const KNOWN = /^(work_industry_type|email_subject|e_?mail_body.*|whatsapp.*)$/;
const pick = (hs, re) => hs.filter(h => re.test(norm(h)));

export function readSheet(buf) {
  if (!buf?.length) throw new Error('The file is empty.');
  const wb = XLSX.read(buf, { type: 'buffer' });
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false });
  const headers = (aoa[0] || []).map(h => String(h).trim());
  if (!headers.some(Boolean)) throw new Error('The first row must contain column headers.');
  const rows = aoa.slice(1).filter(r => r.some(v => String(v).trim())).map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']).filter(([h]) => h)));
  return { headers: headers.filter(Boolean), rows };
}
const phoneOk = p => { const d = p.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, ''); return /^[6-9]\d{9}$/.test(d) ? d : null; };
const siteOk = w => { try { new URL(/^https?:/i.test(w) ? w : 'http://' + w); return /\./.test(w); } catch { return false; } };

export async function importLeads(c, buf) {
  const { headers, rows } = readSheet(buf), steps = JSON.parse(c.steps);
  const H = Object.fromEntries(Object.entries(R).map(([k, re]) => [k, pick(headers, re)]));
  if (!H.name.length) throw new Error('No business name column found. Expected a header like "Industry Name".');
  if (!H.email.length) throw new Error('No email column found. Expected a header like "Email Address".');
  const seen = new Set((await all('SELECT email FROM leads WHERE campaign_id=?', c.id)).map(r => r.email));
  const at = c.start_at || new Date(), base = (await one('SELECT COALESCE(MAX(row_no),0) n FROM leads WHERE campaign_id=?', c.id)).n, out = [];
  const rep = { total: rows.length, ready: 0, invalid: 0, noEmail: 0, alreadySent: 0, phoneWarnings: 0, skipped: [],
    newFields: headers.filter(h => !Object.entries(R).some(([, re]) => re.test(norm(h))) && !KNOWN.test(norm(h))) };
  for (const [i, row] of rows.entries()) {
    const n = i + 2, name = clean(row[H.name[0]]);
    if (!name) { rep.skipped.push(`Row ${n}: missing business name`); continue; }
    const emails = H.email.flatMap(h => clean(row[h]).toLowerCase().split(/[\s,;]+/)).filter(Boolean), notes = [];
    let email = null, status = 'ready';
    for (const e of emails) { const why = await verifyEmail(e); if (!why) { email = e; break; } notes.push(`${e}: ${why}`); }
    if (!email) { status = emails.length ? 'invalid' : 'no_email'; if (!emails.length) notes.push('No email in file'); }
    else if (seen.has(email)) { status = 'invalid'; notes.push('Duplicate email in this campaign'); } else seen.add(email);
    const phones = H.phone.map(h => clean(row[h])).filter(Boolean), good = phones.map(phoneOk).filter(Boolean);
    if (phones.length && phones.length > good.length) { notes.push('Check phone number'); rep.phoneWarnings++; }
    const site = clean(row[H.website[0]]);
    if (site && !siteOk(site)) notes.push('Check website');
    if (status === 'ready') {
      const lead = { name, contact: clean(row[H.contact[0]]), email, data: JSON.stringify(row) };
      const miss = [...new Set(steps.flatMap(s => [s.subject, s.body].filter(Boolean).flatMap(t => fill(t, lead).missing)))];
      if (miss.length) { status = 'invalid'; notes.push('Missing: ' + miss.join(', ')); }
    }
    if (status === 'ready' && /^(yes|y|true|sent|1)$/i.test(clean(row[H.sent[0]]))) { status = 'done'; notes.push('Already marked sent in file'); rep.alreadySent++; }
    else if (status === 'ready') rep.ready++; else if (status === 'invalid') rep.invalid++; else rep.noEmail++;
    out.push([c.id, name, clean(row[H.contact[0]]), email || emails[0] || null, good[0] || null, site || null, clean(row[H.address[0]]) || null, JSON.stringify(row), base + i + 1, status, notes.join('; ') || null, status === 'ready' ? at : null]);
  }
  for (let i = 0; i < out.length; i += 100) {  // insert in batches of 100 rows
    const chunk = out.slice(i, i + 100);
    await run(`INSERT INTO leads(campaign_id,name,contact,email,phone,website,address,data,row_no,status,note,next_send_at) VALUES ${chunk.map(() => '(?,?,?,?,?,?,?,?,?,?,?,?)').join(',')}`, ...chunk.flat());
  }
  await run('UPDATE campaigns SET headers=? WHERE id=?', JSON.stringify([...new Set([...JSON.parse(c.headers || '[]'), ...headers])]), c.id);
  rep.skipped = rep.skipped.slice(0, 20);
  return rep;
}
