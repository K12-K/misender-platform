import { useEffect, useRef, useState } from 'react';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';
const unauth = () => window.dispatchEvent(new Event('unauth'));
const api = async (p, o = {}) => {
  const r = await fetch(API_BASE_URL + '/api' + p, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...o, body: o.body ? JSON.stringify(o.body) : undefined });
  const j = await r.json();
  if (r.status === 401) unauth();
  if (!r.ok) throw new Error(j.error || 'Request failed');
  return j;
};
const upload = async (p, file) => {  // CSV, XLS and XLSX are sent as-is; the server reads all three
  const r = await fetch(API_BASE_URL + '/api' + p, { credentials: 'include', method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
  const j = await r.json();
  if (r.status === 401) unauth();
  if (!r.ok) throw new Error(j.error || 'Upload failed');
  return j;
};
const when = t => t ? new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'none';
const STATE = { draft: 'Draft', scheduled: 'Scheduled', running: 'Running', paused: 'Paused', completed: 'Completed' };
const LABEL = { ready: 'Queued', contacted: 'In sequence', replied: 'Replied', done: 'Sequence ended', no_email: 'No email', unsubscribed: 'Opted out', invalid: 'Invalid', bounced: 'Bounced', failed: 'Send failed' };
const stepName = i => i ? `Follow-up ${i}` : 'First email';

const ICON = { Campaigns: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z', Pipeline: 'M3 4h18l-7 8v6l-4 2v-8L3 4z', Mailboxes: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 7l9 6 9-6',
  'Warm-up': 'M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-9z', Inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-6z', out: 'M9 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4M16 17l5-5-5-5M21 12H9', back: 'M19 12H5M12 19l-7-7 7-7' };
const Icon = ({ n, s = 18 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[n]} /></svg>;
const Brand = () => <div className="brand"><span className="logo"><Icon n="Campaigns" /></span><div><b>Misender</b><small>Outreach on autopilot</small></div></div>;

function Login({ setup, done }) {
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api(setup ? '/auth/setup' : '/auth/login', { method: 'POST', body: { user: u, password: p } }); done(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (<div className="auth">
    <div className="auth-art">
      <Brand />
      <h1>Cold email that follows up for you.</h1>
      <ul><li>Upload a lead sheet and start sending in minutes</li><li>Spread sending across up to 10 inboxes</li><li>Follow-ups stop on their own when a lead replies</li></ul>
    </div>
    <form className="auth-card" onSubmit={go}>
      <div className="auth-mobile-brand"><Brand /></div>
      <h2>{setup ? 'Create your login' : 'Sign in'}</h2>
      <p className="muted">{setup ? 'Choose a user ID and password for Misender.' : 'Enter your user ID and password.'}</p>
      {err && <p className="note bad">{err}</p>}
      <label className="field"><span>User ID</span><input autoFocus autoComplete="username" value={u} onChange={e => setU(e.target.value)} /></label>
      <label className="field"><span>Password</span><input type="password" autoComplete={setup ? 'new-password' : 'current-password'} value={p} onChange={e => setP(e.target.value)} /></label>
      {setup && <p className="muted small">At least 8 characters.</p>}
      <button className="wide" disabled={busy || !u || !p}>{busy ? 'Please wait…' : setup ? 'Create login' : 'Sign in'}</button>
    </form>
  </div>);
}

function LeadTable({ leads, onStatus }) {
  if (!leads.length) return <div className="empty"><b>No leads yet</b>Leads appear here once a file has been uploaded.</div>;
  return <div className="scroll"><table>
    <thead><tr><th>Business</th><th>Contact</th><th>Emails sent</th><th>Status</th></tr></thead>
    <tbody>{leads.map(l => <tr key={l.id}>
      <td><b>{l.name}</b><div className="muted">{l.contact}</div></td>
      <td>{l.email || <span className="muted">no email</span>}<div className="muted">{l.phone}</div></td>
      <td>{l.step}<div className="muted">{l.last_sent_at ? when(l.last_sent_at) : ''}</div></td>
      <td>{onStatus ? <select value={l.status} onChange={e => onStatus(l, e.target.value)}>{Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        : <span className={'badge ' + l.status}>{LABEL[l.status] || l.status}</span>}{l.note && <div className="muted">{l.note}</div>}</td>
    </tr>)}</tbody></table></div>;
}

function Pipeline() {
  const [stats, setStats] = useState({ by: {}, sentToday: 0 });
  const [leads, setLeads] = useState([]);
  const [f, setF] = useState('');
  const load = () => { api('/stats').then(setStats); api('/leads' + (f ? '?status=' + f : '')).then(setLeads); };
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [f]);
  const pick = k => setF(f === k ? '' : k);
  const PATH = ['ready', 'contacted', 'replied'], EXIT = Object.keys(LABEL).filter(k => !PATH.includes(k));
  return (<>
    <div className="path">{PATH.map(k => <button key={k} className={'stage ' + (f === k ? 'on' : '')} onClick={() => pick(k)}><b>{stats.by[k] || 0}</b>{LABEL[k]}</button>)}</div>
    <div className="exits">{EXIT.map(k => <button key={k} className={'pill ' + (f === k ? 'on' : '')} onClick={() => pick(k)}>{LABEL[k]} {stats.by[k] || 0}</button>)}
      <span className="muted">{stats.sentToday} emails sent today</span></div>
    <LeadTable leads={leads} onStatus={(l, status) => api('/leads/' + l.id, { method: 'PATCH', body: { status } }).then(load)} />
  </>);
}

function Report({ r }) {
  return <div className="note"><b>Imported {r.total} rows.</b> {r.ready} ready to send, {r.invalid} with an invalid email format or a duplicate, {r.noEmail} with no email
    {r.alreadySent ? `, ${r.alreadySent} already marked sent in the file` : ''}.
    {r.newFields.length > 0 && <div className="muted">Extra columns found, usable as {'{{Column Name}}'}: {r.newFields.join(', ')}</div>}
    {r.skipped.length > 0 && <div className="muted">Skipped: {r.skipped.join('; ')}</div>}</div>;
}

const DELAYS = [0, 3, 4, 7];
const START = [{ delay_days: 0, subject: 'A website for {{name}}', body: 'Hi {{name}} team,<br><br>I run <b>Misecode.com</b>. We build business websites for Gujarat manufacturers at ₹5,000 per year.<br><br>Reply here or WhatsApp +91-9104060533.' },
  { delay_days: 3, body: 'Hi, following up on my note about a website for {{name}}.' }];

function NewCampaign({ done }) {
  const [boxes, setBoxes] = useState([]);
  const [file, setFile] = useState(null);
  const [fields, setFields] = useState([]);
  const [name, setName] = useState('');
  const [steps, setSteps] = useState(START);
  const [use, setUse] = useState([]);
  const [later, setLater] = useState(false);
  const [startAt, setStartAt] = useState('');
  const [win, setWin] = useState([9, 18]);
  const [msg, setMsg] = useState('');
  const [gaps, setGaps] = useState([20, '', '']);
  const [rep, setRep] = useState(null);
  const [busy, setBusy] = useState(false);
  const focus = useRef({ i: 0, key: 'body' });
  useEffect(() => { api('/accounts').then(setBoxes); }, []);
  const choose = async f => {
    setFile(f); setMsg(''); if (!f) return;
    try {
      const { headers, count } = await upload('/parse', f);
      setFields(headers); setMsg(`${count} rows found. Use the field buttons to add columns to your emails.`);
      const bodies = headers.filter(h => /body/i.test(h)), subj = headers.find(h => /subject/i.test(h));
      if (bodies.length) setSteps(bodies.slice(0, 10).map((h, i) => ({ delay_days: DELAYS[i] ?? 5, ...(i ? {} : { subject: subj ? `{{${subj}}}` : 'A website for {{name}}' }), body: `{{${h}}}` })));
    } catch (e) { setFile(null); setMsg(e.message); }
  };
  const setStep = (i, k, v) => setSteps(steps.map((s, j) => j === i ? { ...s, [k]: v } : s));
  const insert = h => { const { i, key } = focus.current; if (steps[i]) setStep(i, key, (steps[i][key] || '') + `{{${h}}}`); };
  const save = async () => {
    if (!name.trim()) return setMsg('Give the campaign a name.');
    if (!file) return setMsg('Upload a lead file (Excel or CSV).');
    if (!use.length) return setMsg('Pick at least one inbox to send from.');
    if (later && !startAt) return setMsg('Pick the start date and time, or choose Start now.');
    setBusy(true);
    try {
      const { id } = await api('/campaigns', { method: 'POST', body: { name, steps, account_ids: use, start_at: later ? new Date(startAt).toISOString() : null, send_from: win[0], send_to: win[1], delays: gaps.map(Number).filter(x => x > 0) } });
      setRep(await upload(`/campaigns/${id}/upload`, file)); setMsg('Campaign created.');
    } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  if (rep) return <><Report r={rep} /><p><button onClick={done}>Open campaigns</button></p></>;
  return (<>
    {msg && <p className="note">{msg}</p>}
    <section className="panel"><h3>Campaign details</h3>
      <label className="field"><span>Campaign name</span><input placeholder="Ankleshwar chemicals" value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="field"><span>Leads file <em>Excel or CSV</em></span><input type="file" accept=".xlsx,.xls,.csv" onChange={e => choose(e.target.files[0])} /></label>
    </section>
    <section className="panel"><h3>Emails</h3>
      <p className="sub">Up to 10 emails in the sequence ({steps.length} so far). Bodies accept HTML such as {'<b>bold</b>'} and {'<br>'}.</p>
      <div className="chips"><button className="chip" onClick={() => insert('name')}>name</button>{fields.map(h => <button key={h} className="chip" onClick={() => insert(h)}>{h}</button>)}</div>
      {steps.map((s, i) => <div className="step" key={i}>
        <div className="step-head"><b>{stepName(i)}</b>
          <span className="muted">{i ? <>Send after <input type="number" min="0" value={s.delay_days} onChange={e => setStep(i, 'delay_days', +e.target.value)} /> days</> : 'Sent first'}</span></div>
        {!i && <input value={s.subject} onFocus={() => focus.current = { i, key: 'subject' }} onChange={e => setStep(i, 'subject', e.target.value)} />}
        <textarea rows={i ? 3 : 7} value={s.body} onFocus={() => focus.current = { i, key: 'body' }} onChange={e => setStep(i, 'body', e.target.value)} />
      </div>)}
      <div className="row">
        {steps.length < 10 && <button className="ghost" onClick={() => setSteps([...steps, { delay_days: 5, body: 'Hi, checking in once more about a website for {{name}}.' }])}>Add follow-up</button>}
        {steps.length > 1 && <button className="ghost" onClick={() => setSteps(steps.slice(0, -1))}>Remove last</button>}
      </div>
    </section>
    <section className="panel"><h3>Sending</h3>
      <div className="field"><span>Send from <em>pick several to split sending between them. Each mailbox adds its own signature.</em></span>
        {boxes.length === 0 && <p className="muted">No mailboxes yet. Add one under Mailboxes.</p>}
        {boxes.map(b => <label className="chk" key={b.id}><input type="checkbox" checked={use.includes(b.id)} onChange={e => setUse(e.target.checked ? [...use, b.id] : use.filter(x => x !== b.id))} />{b.email}</label>)}</div>
      <div className="field"><span>Gap between emails <em>seconds; fill 1 to 3 values and one is picked at random each time</em></span>
        <div className="row">{gaps.map((g, i) => <input key={i} type="number" min="1" max="600" placeholder="sec" value={g} onChange={e => setGaps(gaps.map((x, j) => j === i ? e.target.value : x))} />)}</div></div>
      <div className="field"><span>When to start</span>
        <label className="chk"><input type="radio" checked={!later} onChange={() => setLater(false)} />Start now</label>
        <label className="chk"><input type="radio" checked={later} onChange={() => setLater(true)} />Schedule</label>
        {later && <input type="datetime-local" value={startAt} onChange={e => setStartAt(e.target.value)} />}</div>
      <label className="field"><span>Send window <em>server time</em></span>
        <span className="row">From <input type="number" min="0" max="23" value={win[0]} onChange={e => setWin([+e.target.value, win[1]])} /> to <input type="number" min="1" max="24" value={win[1]} onChange={e => setWin([win[0], +e.target.value])} /> o’clock</span></label>
    </section>
    <button onClick={save} disabled={busy}>{busy ? 'Importing…' : 'Create campaign'}</button>
  </>);
}

function Mail({ html }) { return <iframe className="mail" sandbox="" srcDoc={`<body style="font:14px sans-serif;margin:8px">${html}</body>`} title="Email preview" />; }

function RerunModal({ c, close, done }) {
  const [p, setP] = useState(null);
  const [later, setLater] = useState(false);
  const [startAt, setStartAt] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { api(`/campaigns/${c.id}/preview`).then(setP).catch(e => setErr(e.message)); }, []);
  const go = async () => { try { await api(`/campaigns/${c.id}/rerun`, { method: 'POST', body: { start_at: later && startAt ? new Date(startAt).toISOString() : null } }); done(); } catch (e) { setErr(e.message); } };
  return <div className="overlay"><div className="modal">
    <h2>Rerun “{c.name}”?</h2>
    {err && <p className="note bad">{err}</p>}
    {p && <>
      <p>{p.willSend} leads will get the full sequence again from the first email. {p.excluded} stay excluded because they bounced, opted out or have an invalid email.</p>
      <p className="muted">Sending from {p.boxes.join(', ') || 'no inbox selected'}. {p.sample ? `Preview below uses ${p.sample.name} (${p.sample.email}).` : ''}</p>
      {p.mails.map((m, i) => <div key={i}><b>{stepName(i)}</b><span className="muted"> {i ? `after ${m.delay_days} days` : 'sent first'}</span>
        {m.subject && <div>Subject: {m.subject}</div>}<Mail html={m.html} /></div>)}
      <label className="chk"><input type="radio" checked={!later} onChange={() => setLater(false)} />Start now</label>
      <label className="chk"><input type="radio" checked={later} onChange={() => setLater(true)} />Schedule</label>
      {later && <input type="datetime-local" value={startAt} onChange={e => setStartAt(e.target.value)} />}
    </>}
    <div className="row end"><button className="ghost" onClick={close}>Cancel</button><button onClick={go} disabled={!p || !p.willSend}>Confirm and rerun</button></div>
  </div></div>;
}

function Detail({ id }) {
  const [d, setD] = useState(null);
  const [leads, setLeads] = useState([]);
  const [msg, setMsg] = useState('');
  const [pick, setPick] = useState('');
  const [boxes, setBoxes] = useState([]);
  const [modal, setModal] = useState(false);
  const load = () => { api(`/campaigns/${id}/stats`).then(setD); api(`/campaigns/${id}/leads`).then(setLeads); };
  useEffect(() => { load(); api('/accounts').then(setBoxes); const t = setInterval(load, 5000); return () => clearInterval(t); }, [id]);
  if (!d) return <p className="empty">Loading…</p>;
  const { campaign: c, timeline, totals, capacity } = d, mine = boxes.filter(b => JSON.parse(c.account_ids || '[]').includes(b.id));
  const run = async fn => { setMsg(''); try { setMsg(await fn()); } catch (e) { setMsg(e.message); } load(); };
  const add = f => f && run(async () => { const r = await upload(`/campaigns/${id}/upload`, f); return `Added ${r.ready} ready leads (${r.invalid + r.noEmail} had an invalid or missing email).`; });
  const pct = c.sent + c.pending ? Math.round(100 * c.sent / (c.sent + c.pending)) : 0;
  return (<>
    <div className="detail-head">
      <div><h2>{c.name}</h2><span className={'badge ' + c.state}>{STATE[c.state]}</span></div>
      <div className="toolbar">
        <select className="auto" value={pick} onChange={e => setPick(e.target.value)} aria-label="Inbox to send from"><option value="">Rotate all inboxes</option>{mine.map(b => <option key={b.id} value={b.id}>{b.email}</option>)}</select>
        <button onClick={() => run(async () => { await api(`/campaigns/${id}/send`, { method: 'POST', body: { account_id: pick || null } }); return 'Sending started. Emails go out one at a time with a short gap.'; })}>Send now</button>
        <button className="ghost" onClick={() => api(`/campaigns/${id}`, { method: 'PATCH', body: { active: !c.active } }).then(load)}>{c.active ? 'Pause' : 'Resume'}</button>
        <button className="ghost" onClick={() => setModal(true)}>Rerun</button>
        <a className="btn ghost" href={`${API_BASE_URL}/api/campaigns/${id}/download`}>Download leads</a>
        <label className="btn ghost">Add leads<input type="file" hidden accept=".xlsx,.xls,.csv" onChange={e => add(e.target.files[0])} /></label>
      </div>
    </div>
    {msg && <p className="note">{msg}</p>}

    <section className="sect"><h3>Progress</h3>
      <div className="bar"><i style={{ width: pct + '%' }} /></div>
      <p className="muted">{c.sent} sent, {c.pending} leads still in the sequence. Next email: {when(c.next)}. Capacity about {capacity} emails per day across the selected inboxes.</p>
      <div className="rail">{timeline.map(t => <div key={t.i} className={'node ' + t.state}>
        <b>{stepName(t.i)}</b> <span className={'badge ' + t.state}>{{ done: 'Completed', active: 'In progress', waiting: 'Waiting', skipped: 'Not started' }[t.state]}</span>
        <div className="muted">{t.sent} sent, {t.pending} pending{t.pending ? `. ${t.state === 'waiting' ? 'Starts' : 'Next'} ${when(t.next)}, expected to finish about ${when(t.eta)}` : ''}</div>
      </div>)}</div>
    </section>

    <section className="sect"><h3>Analytics</h3>
      <div className="stats">{[['Sent', totals.sent], ['Send errors', totals.failed], ['Bounced', totals.bounced], ['No bounce', totals.reached - totals.bounced], ['Replied', totals.replied], ['Skipped (invalid)', totals.invalid]]
        .map(([l, n]) => <div key={l}><b>{n}</b>{l}</div>)}</div>
      <p className="muted small">“No bounce” counts leads whose email was accepted and did not bounce, so it is the closest free signal of delivery. Exact delivery, spam folder placement and opens are not available over SMTP without a paid email service.</p>
    </section>

    <section className="sect"><h3>Leads</h3><LeadTable leads={leads} /></section>
    {modal && <RerunModal c={c} close={() => setModal(false)} done={() => { setModal(false); setMsg('Campaign restarted.'); load(); }} />}
  </>);
}

function Campaigns() {
  const [list, setList] = useState([]);
  const [view, setView] = useState('list');
  const load = () => api('/campaigns').then(setList);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [view]);
  const backBtn = <button className="ghost back" onClick={() => setView('list')}><Icon n="back" s={16} />All campaigns</button>;
  if (view === 'new') return <>{backBtn}<NewCampaign done={() => setView('list')} /></>;
  if (typeof view === 'number') return <>{backBtn}<Detail id={view} /></>;
  return (<>
    <div className="row between bar-top"><span className="muted">{list.length} {list.length === 1 ? 'campaign' : 'campaigns'}</span><button onClick={() => setView('new')}>New campaign</button></div>
    {!list.length && <div className="empty"><b>No campaigns yet</b>Create one and upload your lead file to get started.</div>}
    {list.map(c => { const pct = c.sent + c.pending ? Math.round(100 * c.sent / (c.sent + c.pending)) : 0;
      return <button className="camp" key={c.id} onClick={() => setView(c.id)}>
        <div><div className="camp-title"><b>{c.name}</b><span className={'badge ' + c.state}>{STATE[c.state]}</span></div>
          <div className="muted">{c.total} leads{c.state === 'scheduled' ? `, starts ${when(c.start_at)}` : c.state === 'running' ? `, next email ${when(c.next)}` : ''}</div></div>
        <div className="camp-prog"><div className="bar"><i style={{ width: pct + '%' }} /></div><span className="muted">{c.sent} sent, {c.pending} pending</span></div>
      </button>; })}
  </>);
}

const EMPTY = { email: '', pass: '', smtp_host: 'smtp.gmail.com', smtp_port: 465, imap_host: 'imap.gmail.com', daily_limit: 30 };
const bounceInfo = b => {
  if (!b.sent_total) return { text: 'No campaign emails sent yet.', cls: '' };
  const r = 100 * b.bounced / b.sent_total;
  return { text: `${r.toFixed(1)}% (${b.bounced} of ${b.sent_total} emailed leads bounced)${b.sent_total < 20 ? '. Rough until 20 emails are sent.' : ''}`, grade: r < 2 ? 'Good' : r < 5 ? 'Fair' : 'Poor', cls: r < 2 ? 'running' : r < 5 ? 'paused' : 'bounced' };
};

function SignatureEditor({ b, onSaved }) {
  const [html, setHtml] = useState(b.signature || '');
  const [msg, setMsg] = useState('');
  const addImage = async f => {
    if (!f) return;
    if (f.size > 1048576) return setMsg('The image must be under 1 MB.');
    try {
      const r = await fetch(`/api/accounts/${b.id}/images`, { method: 'POST', headers: { 'Content-Type': f.type }, body: f });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setHtml(h => (h ? h + '\n' : '') + `<img src="cid:sig-${j.token}" alt="" style="max-width:240px;height:auto">`);
      setMsg('Image added. Press Save signature to keep it.');
    } catch (e) { setMsg(e.message); }
  };
  const save = async () => { try { await api(`/accounts/${b.id}`, { method: 'PATCH', body: { signature: html } }); setMsg('Signature saved. It is added to every email sent from this mailbox.'); onSaved(); } catch (e) { setMsg(e.message); } };
  return <div className="sig">
    {msg && <p className="note">{msg}</p>}
    <p className="muted small">Added under every email from this mailbox, in campaigns and warm-up. Leave empty for none. HTML such as {'<b>'} and {'<br>'} works, and images are sent inside the email.</p>
    <textarea rows={6} placeholder={'Regards,\nYour name\nMisecode.com'} value={html} onChange={e => setHtml(e.target.value)} />
    <div className="row"><label className="btn ghost">Add image<input type="file" hidden accept="image/png,image/jpeg,image/gif,image/webp" onChange={e => { addImage(e.target.files[0]); e.target.value = ''; }} /></label>
      <button onClick={save}>Save signature</button></div>
    {html.trim() && <><p className="muted small">Preview</p><Mail html={html.replace(/\n/g, '<br>').replace(/cid:sig-([a-f0-9]+)/g, '/api/img/$1')} /></>}
  </div>;
}

function Mailboxes() {
  const [rows, setRows] = useState([]);
  const [f, setF] = useState(EMPTY);
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState(null);
  const load = () => api('/accounts').then(setRows);
  useEffect(() => { load(); }, []);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const add = async () => { try { await api('/accounts', { method: 'POST', body: f }); setF(EMPTY); setMsg('Mailbox added. Press Test to check the login.'); load(); } catch (e) { setMsg(e.message); } };
  const test = async b => { setMsg('Testing ' + b.email + '…'); try { await api(`/accounts/${b.id}/test`, { method: 'POST' }); setMsg(b.email + ' can send and receive.'); } catch (e) { setMsg(b.email + ': ' + e.message); } };
  return (<>
    {msg && <p className="note">{msg}</p>}
    <p className="muted">{rows.length} of 10 mailboxes added</p>
    {rows.map(b => { const bi = bounceInfo(b); return <div className="card col" key={b.id}>
      <div className="row between">
        <div><b>{b.email}</b><div className="muted">{b.sent_today} of {b.daily_limit} sent today{b.active ? '' : ', paused'}{b.signature ? ', signature set' : ''}</div>
          <div><span className={'badge ' + bi.cls}>Bounce rate{bi.grade ? ': ' + bi.grade : ''}</span> <span className="muted">{bi.text}</span></div></div>
        <div className="row wrap"><button onClick={() => test(b)}>Test</button>
          <button className="ghost" onClick={() => setOpen(open === b.id ? null : b.id)}>Signature</button>
          <button className="ghost" onClick={() => api('/accounts/' + b.id, { method: 'PATCH', body: { active: !b.active } }).then(load)}>{b.active ? 'Pause' : 'Resume'}</button>
          <button className="ghost" onClick={() => confirm('Remove ' + b.email + '?') && api('/accounts/' + b.id, { method: 'DELETE' }).then(load)}>Remove</button></div>
      </div>
      {open === b.id && <SignatureEditor b={b} onSaved={load} />}
    </div>; })}
    {rows.length < 10 && <section className="panel"><h3>Add a mailbox</h3>
      <label className="field"><span>Email address</span><input value={f.email} onChange={set('email')} /></label>
      <label className="field"><span>App password <em>not your normal password</em></span><input type="password" value={f.pass} onChange={set('pass')} /></label>
      <div className="grid3"><label className="field"><span>SMTP host</span><input value={f.smtp_host} onChange={set('smtp_host')} /></label>
        <label className="field"><span>SMTP port</span><input value={f.smtp_port} onChange={set('smtp_port')} /></label>
        <label className="field"><span>IMAP host</span><input value={f.imap_host} onChange={set('imap_host')} /></label></div>
      <label className="field"><span>Emails per day from this mailbox</span><input type="number" min="1" value={f.daily_limit} onChange={set('daily_limit')} /></label>
      <button onClick={add}>Add mailbox</button></section>}
  </>);
}

function Warmup() {
  const [d, setD] = useState(null);
  const [add, setAdd] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => api('/warmup').then(setD);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  if (!d) return <p className="empty">Loading…</p>;
  const act = async fn => { setMsg(''); try { setMsg(await fn()); } catch (e) { setMsg(e.message); } load(); };
  const addRecipients = () => act(async () => { const r = await api('/warmup/recipients', { method: 'POST', body: { emails: add } }); setAdd(''); return `Added ${r.added} recipients.` + (r.invalid.length ? ` Not valid: ${r.invalid.join(', ')}.` : ''); });
  return (<>
    {msg && <p className="note">{msg}</p>}
    <p className="muted intro">Misender sends short, natural emails from each mailbox you switch on to the addresses below. They go out at different times of the day with random gaps, and the daily number starts small and grows. Open those inboxes now and then, mark the messages Not spam and reply to a few.</p>
    <section className="panel"><h3>Mailboxes</h3>
      {!d.accounts.length && <p className="muted">Add a mailbox first, under Mailboxes.</p>}
      {d.accounts.map(a => <div className="line" key={a.id}>
        <div><b>{a.email}</b>
          <div className="muted">{a.warm_on ? `Day ${a.day}: ${a.sentToday} of ${a.target} sent today (daily limit grows to ${a.cap}). ${a.total} sent in total. Next around ${when(a.warm_next)}.` : a.total ? `Stopped. ${a.total} warm-up emails sent so far.` : 'Not warming up yet.'}</div></div>
        <div className="row"><button className="ghost sm" onClick={() => act(async () => { await api(`/warmup/accounts/${a.id}/send`, { method: 'POST' }); return `Sent a warm-up email from ${a.email}.`; })}>Send one now</button>
          <button className={'sm' + (a.warm_on ? ' ghost' : '')} onClick={() => api(`/warmup/accounts/${a.id}`, { method: 'PATCH', body: { on: !a.warm_on } }).then(load)}>{a.warm_on ? 'Stop' : 'Start warm-up'}</button></div>
      </div>)}
    </section>
    <section className="panel"><h3>Recipients</h3>
      <p className="sub">Each mailbox emails these addresses in turn. A mailbox never emails itself.</p>
      <div className="chips">{d.recipients.map(r => <span className="chip rm" key={r.id}>{r.email}<button aria-label={'Remove ' + r.email} onClick={() => api('/warmup/recipients/' + r.id, { method: 'DELETE' }).then(load)}>×</button></span>)}</div>
      <label className="field"><span>Add recipients <em>separate with commas or new lines</em></span><textarea rows={2} value={add} onChange={e => setAdd(e.target.value)} /></label>
      <button onClick={addRecipients} disabled={!add.trim()}>Add recipients</button>
    </section>
    <section className="sect"><h3>Recent warm-up emails</h3>
      {!d.log.length ? <div className="empty"><b>Nothing sent yet</b>Start warm-up on a mailbox above.</div> : <div className="scroll"><table>
        <thead><tr><th>When</th><th>From</th><th>To</th><th>Subject</th><th>Status</th></tr></thead>
        <tbody>{d.log.map((l, i) => <tr key={i}><td>{when(l.sent_at)}</td><td>{l.from_email}</td><td>{l.to_email}</td><td>{l.subject}</td>
          <td><span className={'badge ' + (l.status === 'sent' ? 'running' : 'bounced')}>{l.status === 'sent' ? 'Sent' : 'Failed'}</span>{l.error && <div className="muted">{l.error}</div>}</td></tr>)}</tbody></table></div>}
    </section>
  </>);
}

function Inbox() {
  const [rows, setRows] = useState([]);
  const [st, setSt] = useState({});
  const [msg, setMsg] = useState('');
  const load = () => { api('/inbox').then(setRows); api('/poll-status').then(setSt); };
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  const check = async () => { setMsg('Checking inboxes…'); try { const r = await api('/poll', { method: 'POST' }); setMsg(`Found ${r.replies} new replies and ${r.bounces} bounces.`); } catch (e) { setMsg(e.message); } load(); };
  return (<>
    <div className="row between bar-top"><div className="muted">{Object.entries(st).map(([m, x]) => <div key={m}>{m}: {x.error ? <b>error: {x.error}</b> : `looked at ${x.checked} recent messages, ${when(x.at)}`}</div>)}</div>
      <button onClick={check}>Check now</button></div>
    {msg && <p className="note">{msg}</p>}
    {!rows.length ? <div className="empty"><b>No replies yet</b>They appear here as soon as a lead answers.</div> : rows.map(r => <div className="card col" key={r.id}>
      <div className="row between"><b>{r.name}</b><span className="muted">{new Date(r.received_at).toLocaleString()}</span></div>
      <div className="muted">{r.from_addr}</div>
      <p>{r.body}</p>
      <a href={`mailto:${r.from_addr}?subject=Re: ${encodeURIComponent(r.subject || '')}`}>Reply by email</a>
    </div>)}
  </>);
}

const SUB = { Campaigns: 'Create, schedule and track your email campaigns.', Pipeline: 'Every lead across all campaigns.', Mailboxes: 'The inboxes Misender sends from, with their signature and bounce score.', 'Warm-up': 'Build a good sending reputation for new mailboxes.', Inbox: 'Replies from your leads.' };
export default function App() {
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState('Campaigns');
  const loadMe = () => fetch(API_BASE_URL + '/api/auth/me', {
    credentials: 'include',
    cache: 'no-store',
    headers: {
      'Cache-Control': 'no-cache'
    }
  }).then(r => r.json()).then(setMe).catch(() => setMe({ user: null, setup: false }));
  useEffect(() => { loadMe(); const f = () => setMe(m => m && { ...m, user: null }); window.addEventListener('unauth', f); return () => window.removeEventListener('unauth', f); }, []);
  if (!me) return <p className="empty">Loading…</p>;
  if (!me.user) return <Login setup={me.setup} done={loadMe} />;
  const T = { Campaigns: <Campaigns />, Pipeline: <Pipeline />, Mailboxes: <Mailboxes />, 'Warm-up': <Warmup />, Inbox: <Inbox /> };
  return (<div className="shell">
    <aside className="side">
      <Brand />
      <nav>{Object.keys(T).map(t => <button key={t} className={'nav-item ' + (t === tab ? 'on' : '')} onClick={() => setTab(t)}><Icon n={t} />{t}</button>)}</nav>
      <div className="side-foot"><span className="avatar">{me.user[0].toUpperCase()}</span><span className="who">{me.user}</span>
        <button className="icon-btn" title="Sign out" aria-label="Sign out" onClick={() => api('/auth/logout', { method: 'POST' }).then(loadMe)}><Icon n="out" /></button></div>
    </aside>
    <main><div className="page"><div className="page-head"><h1>{tab}</h1><p>{SUB[tab]}</p></div>{T[tab]}</div></main>
  </div>);
}
