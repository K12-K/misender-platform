-- Misender schema. Runs automatically at startup (safe to repeat); you can also paste it into the Supabase SQL editor.
CREATE TABLE IF NOT EXISTS campaigns(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, steps TEXT NOT NULL, account_ids TEXT DEFAULT '[]', headers TEXT DEFAULT '[]',
  signature TEXT, delays TEXT DEFAULT '[20]', start_at TIMESTAMPTZ, send_from INTEGER DEFAULT 9, send_to INTEGER DEFAULT 18,
  runs INTEGER DEFAULT 1, active INTEGER DEFAULT 1, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS leads(
  id SERIAL PRIMARY KEY, campaign_id INTEGER REFERENCES campaigns(id) ON DELETE CASCADE, name TEXT, contact TEXT, email TEXT, phone TEXT,
  website TEXT, address TEXT, data TEXT, row_no INTEGER, status TEXT DEFAULT 'ready', step INTEGER DEFAULT 0, attempts INTEGER DEFAULT 0,
  account_id INTEGER, message_id TEXT, note TEXT, next_send_at TIMESTAMPTZ, last_sent_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS leads_campaign_idx ON leads(campaign_id, status);
CREATE INDEX IF NOT EXISTS leads_due_idx ON leads(status, next_send_at);
CREATE TABLE IF NOT EXISTS replies(
  id SERIAL PRIMARY KEY, lead_id INTEGER, msg_id TEXT UNIQUE, from_addr TEXT, subject TEXT, body TEXT, received_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS accounts(
  id SERIAL PRIMARY KEY, label TEXT, email TEXT UNIQUE, pass TEXT, smtp_host TEXT, smtp_port INTEGER DEFAULT 465, imap_host TEXT,
  daily_limit INTEGER DEFAULT 30, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS signatures(id SERIAL PRIMARY KEY, body TEXT UNIQUE, created_at TIMESTAMPTZ DEFAULT now(), last_used_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS sends(
  id SERIAL PRIMARY KEY, lead_id INTEGER, campaign_id INTEGER, run INTEGER, account_id INTEGER, step INTEGER, status TEXT, error TEXT, sent_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS sends_campaign_idx ON sends(campaign_id, run);
CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, name TEXT UNIQUE, pass TEXT);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
-- Only the server (direct database login) should read these tables. With row level security on and no policies,
-- Supabase's public API keys cannot see them. The server's own login is unaffected.
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY; ALTER TABLE leads ENABLE ROW LEVEL SECURITY; ALTER TABLE replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY; ALTER TABLE signatures ENABLE ROW LEVEL SECURITY; ALTER TABLE sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY; ALTER TABLE settings ENABLE ROW LEVEL SECURITY;

-- Added with warm-up, per-mailbox signatures and signature images (safe to repeat on an existing database).
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS signature TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS warm_on INTEGER DEFAULT 0;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS warm_started TIMESTAMPTZ;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS warm_next TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS account_images(id SERIAL PRIMARY KEY, account_id INTEGER, token TEXT UNIQUE, mime TEXT, data BYTEA, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS warm_recipients(id SERIAL PRIMARY KEY, email TEXT UNIQUE, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS warm_log(id SERIAL PRIMARY KEY, account_id INTEGER, to_email TEXT, subject TEXT, template INTEGER, status TEXT, error TEXT, sent_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS warm_log_idx ON warm_log(account_id, sent_at);
ALTER TABLE account_images ENABLE ROW LEVEL SECURITY; ALTER TABLE warm_recipients ENABLE ROW LEVEL SECURITY; ALTER TABLE warm_log ENABLE ROW LEVEL SECURITY;
