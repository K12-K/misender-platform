# Misender
Outreach on autopilot. Node 18+ and a PostgreSQL database (local, Supabase, Neon or any other). You need 1 to 10 mailboxes (Gmail: use an app password). Leads come from your own Excel or CSV file.

    cd server && cp .env.example .env   # set DATABASE_URL
    npm install && npm start            # API on :4000
    cd web && npm install && npm run dev # UI on :5173

1. Open the app. On first visit you create your user ID and password. To create or reset the login from the server instead, set ADMIN_USER and ADMIN_PASS in `server/.env` and restart.
2. Mailboxes tab: add your inboxes and press Test.
3. Campaigns > New campaign: upload the leads file (.xlsx, .xls or .csv), pick inboxes and a start time.
   Expected headers: Industry Name, Person Name, Mobile Number 1-3, Email Address (and 1, 2), Address, Existing Website, Work / Industry Type,
   Email subject, EMail body, follow-up bodies, Email sent. Any other column becomes a field you can use as {{Column Name}}.
4. Mailboxes tab: set a signature for each mailbox (images allowed). It is added to every email from that mailbox. Each mailbox also shows a bounce-rate score.
5. Warm-up tab: switch on warm-up for new mailboxes. Misender emails the recipient list at random times of the day, with a daily amount that grows slowly. Open those inboxes, mark the mail Not spam and reply to a few.
   Sending hours default to 8 to 21 server time (`WARMUP_FROM` and `WARMUP_TO` in `.env`).
6. Open a campaign to see progress, the step timeline and analytics, download the leads, or rerun it.

**Database.** Misender uses PostgreSQL through the `DATABASE_URL` in `server/.env`. Tables are created automatically on startup from `server/schema.sql`
(you can also paste that file into the Supabase SQL editor). To move to Supabase or another host later, change only `DATABASE_URL`. The schema turns on
row level security with no policies, so Supabase's public API keys cannot read these tables. The server's own database login is not affected.

**Moving your old SQLite data:** `cd server && npm i better-sqlite3 --no-save && npm run migrate -- path/to/data.db`

Mailbox passwords are stored as plain text in the `accounts` table, so use a database only you can access. If you put Misender on a public server, set ADMIN_USER and ADMIN_PASS first so nobody else can create the login.

On upload and when a campaign starts, Misender only checks that each email looks like an email address. Nothing else is validated.
