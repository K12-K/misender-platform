// One-time copy of an old SQLite data.db into PostgreSQL:  npm i better-sqlite3 --no-save && node migrate-sqlite.js path/to/data.db
import 'dotenv/config';
import { pool } from './db.js';
let Database;
try { Database = (await import('better-sqlite3')).default; } catch { console.error('Install the old driver first: npm i better-sqlite3 --no-save'); process.exit(1); }
const old = new Database(process.argv[2] || 'data.db', { readonly: true, fileMustExist: true });
const TABLES = {
  accounts: ['id', 'label', 'email', 'pass', 'smtp_host', 'smtp_port', 'imap_host', 'daily_limit', 'active'],
  campaigns: ['id', 'name', 'steps', 'account_ids', 'headers', 'signature', 'delays', 'start_at', 'send_from', 'send_to', 'runs', 'active'],
  leads: ['id', 'campaign_id', 'name', 'contact', 'email', 'phone', 'website', 'address', 'data', 'row_no', 'status', 'step', 'attempts', 'account_id', 'message_id', 'note', 'next_send_at', 'last_sent_at', 'created_at'],
  replies: ['id', 'lead_id', 'msg_id', 'from_addr', 'subject', 'body', 'received_at'],
  signatures: ['id', 'body', 'created_at', 'last_used_at'],
  sends: ['id', 'lead_id', 'campaign_id', 'run', 'account_id', 'step', 'status', 'error', 'sent_at'],
  users: ['id', 'name', 'pass'], settings: ['k', 'v'] };
const TIME = new Set(['start_at', 'next_send_at', 'last_sent_at', 'created_at', 'received_at', 'last_used_at', 'sent_at']);
const ts = v => !v ? null : /Z|[+-]\d\d:?\d\d$/.test(v) ? v : v.replace(' ', 'T') + 'Z';  // SQLite stored UTC text
for (const [t, cols] of Object.entries(TABLES)) {
  let rows;
  try { rows = old.prepare(`SELECT * FROM ${t}`).all(); } catch { console.log(t + ': not in the old file, skipped'); continue; }
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200); let n = 0;
    const ph = chunk.map(() => '(' + cols.map(() => '$' + ++n).join(',') + ')').join(',');
    await pool.query(`INSERT INTO ${t}(${cols.join(',')}) VALUES ${ph} ON CONFLICT DO NOTHING`, chunk.flatMap(r => cols.map(c => TIME.has(c) ? ts(r[c]) : r[c] ?? null)));
  }
  if (rows.length && cols[0] === 'id') await pool.query(`SELECT setval(pg_get_serial_sequence('${t}','id'), (SELECT MAX(id) FROM ${t}))`);
  console.log(`${t}: ${rows.length} rows copied`);
}
await pool.end();
