import fs from 'node:fs';
import pg from 'pg';
// Works with any PostgreSQL: local, Supabase, Neon, RDS. Set DATABASE_URL in .env.
pg.types.setTypeParser(20, v => parseInt(v, 10));  // COUNT(*) comes back as a number
let url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set. Copy server/.env.example to server/.env and fill it in.');
const local = /@(localhost|127\.0\.0\.1|\[::1\])/.test(url);
url = url.replace(/([?&])sslmode=[^&]*&?/, '$1').replace(/[?&]$/, '');  // we set SSL below
export const pool = new pg.Pool({ connectionString: url, max: 5, ssl: local || process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
const fmt = sql => { let i = 0; return sql.replace(/\?/g, () => '$' + ++i); };  // write ? placeholders, run as $1, $2...
export const all = async (sql, ...p) => (await pool.query(fmt(sql), p)).rows;
export const one = async (sql, ...p) => (await all(sql, ...p))[0];
export const run = async (sql, ...p) => (await pool.query(fmt(sql), p)).rowCount;
export const insert = async (sql, ...p) => (await pool.query(fmt(sql) + ' RETURNING id', p)).rows[0].id;
await pool.query(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
