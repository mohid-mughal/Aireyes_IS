// Builds docs/deck/Aireyes_Security_Project.pptx
// Usage: NODE_PATH=<dir with pptxgenjs> node build_deck.js
const path = require('path');
const pptxgen = require('pptxgenjs');

const pres = new pptxgen();
pres.layout = 'LAYOUT_16x9'; // 10 x 5.625 in
pres.title = 'AirEyes: Information Security Project';
pres.author = 'M. Mohid Mughal, Sabahat Ul Hasan, Daniyal Munib, Muhammad Saad';
pres.theme = { headFontFace: 'Cambria', bodyFontFace: 'Calibri' };

const COL = {
  ink: '14213D', slate: '3D4A5C', mist: 'EEF2F5', white: 'FFFFFF',
  teal: '0E7C6B', tealLight: 'CFE8E4', amber: 'F2A541', red: 'D64545', muted: '6B7785', green: '2E9E5B',
};
const H = 'Cambria';
const B = 'Calibri';
const EV = path.join(__dirname, '..', 'evidence', 'v2');
const shot = (n) => path.join(EV, `${n}.png`);
const SHOT_RATIO = 860 / 1280;

function title(s, text, dark) {
  s.addText(text, { x: 0.5, y: 0.3, w: 9, h: 0.7, fontFace: H, fontSize: 28, bold: true, color: dark ? COL.white : COL.ink, margin: 0, isTextBox: true, valign: 'middle' });
}
let n = 0;
function slide(dark) {
  const s = pres.addSlide(); n += 1;
  s.background = { color: dark ? COL.ink : COL.white };
  s.addText(`AirEyes  ·  ${n}`, { x: 7.5, y: 5.2, w: 2, h: 0.3, fontFace: B, fontSize: 10, align: 'right', color: dark ? 'A9B4C2' : COL.muted, margin: 0, isTextBox: true });
  return s;
}
function bullets(s, items, o) {
  s.addText(items.map((p, j) => ({ text: p, options: { bullet: true, breakLine: j < items.length - 1 } })), {
    fontFace: B, fontSize: 14, color: COL.slate, valign: 'top', paraSpaceAfter: 6, margin: 0, isTextBox: true, ...o,
  });
}
function card(s, x, y, w, h, head, body, color = COL.teal) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: COL.mist } });
  s.addShape(pres.shapes.RECTANGLE, { x, y: y + 0.12, w: 0.07, h: h - 0.24, fill: { color } });
  s.addText(head, { x: x + 0.22, y: y + 0.1, w: w - 0.35, h: 0.4, fontFace: H, fontSize: 15, bold: true, color: COL.ink, margin: 0, valign: 'middle', isTextBox: true });
  s.addText(body, { x: x + 0.22, y: y + 0.5, w: w - 0.35, h: h - 0.6, fontFace: B, fontSize: 12, color: COL.slate, margin: 0, valign: 'top', isTextBox: true });
}
function image(s, name, x, y, w) {
  const h = w * SHOT_RATIO;
  s.addShape(pres.shapes.RECTANGLE, { x: x - 0.03, y: y - 0.03, w: w + 0.06, h: h + 0.06, fill: { color: 'D5DCE3' } });
  s.addImage({ path: shot(name), x, y, w, h });
}

// 1. Title
{
  const s = slide(true);
  s.addShape(pres.shapes.OVAL, { x: 6.6, y: 0.9, w: 3.6, h: 3.6, fill: { color: COL.teal, transparency: 70 } });
  s.addShape(pres.shapes.OVAL, { x: 7.4, y: 1.7, w: 2.0, h: 2.0, fill: { color: COL.teal, transparency: 35 } });
  s.addText('AirEyes', { x: 0.6, y: 1.1, w: 6, h: 1.0, fontFace: H, fontSize: 54, bold: true, color: COL.white, margin: 0, isTextBox: true });
  s.addText('Securing a health-data app end to end', { x: 0.6, y: 2.1, w: 6, h: 0.6, fontFace: B, fontSize: 22, color: COL.tealLight, margin: 0, isTextBox: true });
  s.addText('M. Mohid Mughal · Sabahat Ul Hasan · Daniyal Munib · Muhammad Saad', { x: 0.6, y: 3.9, w: 8, h: 0.35, fontFace: B, fontSize: 14, color: 'DDE4EA', margin: 0, isTextBox: true });
  s.addText('Information Security · NUST MCS · Supervisor: Dr. Nazia Bibi · 30 November 2026', { x: 0.6, y: 4.3, w: 8.5, h: 0.35, fontFace: B, fontSize: 12, color: 'A9B4C2', margin: 0, isTextBox: true });
  s.addNotes('We audited an existing AQI app, rebuilt it to the full AirEyes SRS/SDD, and designed security in from the database up. Everything we claim is backed by a test or a screenshot.');
}

// 2. What AirEyes is
{
  const s = slide();
  title(s, 'AirEyes: an asthma companion with health data');
  const a = [
    ['Patient', 'AQI and forecasts, personal exposure, symptom journal, AI assistant, planners, doctor sharing, privacy centre'],
    ['Verified doctor', 'Sees only what a patient approves, read-only; reads shared reports; manages clinics'],
    ['Administrator', 'Verifies doctors, manages accounts, watches security events and the audit log'],
    ['Moderator', 'Reviews flagged community posts; no access to health data'],
  ];
  a.forEach(([h, d], i) => card(s, 0.5 + (i % 2) * 4.55, 1.2 + Math.floor(i / 2) * 1.85, 4.35, 1.65, h, d, [COL.teal, COL.ink, COL.amber, COL.slate][i]));
  s.addNotes('Four roles, built to SRS v1.21. The patient owns the health data; everyone else gets the minimum.');
}

// 3. Baseline audit
{
  const s = slide(true);
  title(s, 'Baseline audit: the original app', true);
  [['16', 'vulnerabilities'], ['3', 'critical'], ['598', 'user rows + hashes exposed'], ['30', 'vulnerable packages']].forEach(([v, l], i) => {
    const x = 0.5 + i * 2.3;
    s.addText(v, { x, y: 1.3, w: 2.1, h: 0.9, fontFace: H, fontSize: 44, bold: true, color: i === 2 ? COL.red : COL.amber, margin: 0, isTextBox: true });
    s.addText(l, { x, y: 2.2, w: 2.1, h: 0.5, fontFace: B, fontSize: 14, color: 'DDE4EA', margin: 0, isTextBox: true });
  });
  bullets(s, ['Secrets (API keys, Gmail password) committed to a public repo', 'Server trusted a user_id sent by the browser: anyone could edit anyone', 'RLS off: the public Supabase key downloaded every user and password hash', 'No lockout, no MFA, no session expiry, no audit trail'], { x: 0.5, y: 3.0, w: 9, h: 2.0, color: 'DDE4EA' });
  s.addNotes('The baseline is still deployed, unchanged, at airyze-baseline-web.vercel.app, so we can show the difference live.');
}

// 4. Assets and CIA
{
  const s = slide();
  title(s, 'What we protect (12 assets, CIA rated)');
  const cols = [
    ['Confidentiality', COL.ink, ['Health records and reports', 'Location and exposure history', 'Auth secrets and platform keys', 'Doctor licences and documents']],
    ['Integrity', COL.teal, ['Shared report = what patient previewed', 'Nobody changes own role or lock', 'Audit log cannot be silently edited', 'AQI never invented; source shown']],
    ['Availability', COL.amber, ['Attackers cannot lock users out', 'Rate limits on login, OTP, AI', 'Encrypted nightly backups', 'Scheduled alert jobs']],
  ];
  cols.forEach(([h, c, pts], i) => {
    const x = 0.5 + i * 3.05;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.2, w: 2.85, h: 3.8, rectRadius: 0.08, fill: { color: COL.mist } });
    s.addShape(pres.shapes.OVAL, { x: x + 0.2, y: 1.4, w: 0.55, h: 0.55, fill: { color: c } });
    s.addText(h[0], { x: x + 0.2, y: 1.4, w: 0.55, h: 0.55, fontFace: H, fontSize: 18, bold: true, color: COL.white, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(h, { x: x + 0.9, y: 1.4, w: 1.9, h: 0.55, fontFace: H, fontSize: 17, bold: true, color: COL.ink, valign: 'middle', margin: 0, isTextBox: true });
    bullets(s, pts, { x: x + 0.2, y: 2.15, w: 2.5, h: 2.7, fontSize: 13 });
  });
  s.addNotes('Full register in the report, section 2.3. Health data is special-category data.');
}

// 5. Threats
{
  const s = slide();
  title(s, 'Top threats (STRIDE, Likelihood × Impact, 1–5)');
  const rows = [
    ['T1 Password guessing / stuffing', 25, 4], ['T2 Unauthorised health-data read', 20, 5], ['T4 Session hijack (XSS, CSRF, theft)', 16, 6],
    ['T16 AI prompt injection / unsafe advice', 16, 6], ['T22 Weak or never-rotated passwords', 16, 4], ['T3 Database or backup leak', 15, 4],
    ['T5 Privilege escalation', 15, 3], ['T6 Fake doctor', 15, 6], ['T10 Malicious lockout of a real user', 12, 3],
  ];
  const hdr = { bold: true, color: COL.white, fill: { color: COL.ink }, fontFace: B, fontSize: 12 };
  const sev = (v) => (v >= 15 ? COL.red : v >= 10 ? COL.amber : v >= 5 ? 'E8C547' : COL.green);
  s.addTable([
    [{ text: 'Threat', options: hdr }, { text: 'Inherent', options: hdr }, { text: 'Residual', options: hdr }],
    ...rows.map(([t, a, b]) => [{ text: t }, { text: String(a), options: { fill: { color: sev(a) }, color: COL.white, bold: true, align: 'center' } }, { text: String(b), options: { fill: { color: sev(b) }, color: COL.white, bold: true, align: 'center' } }]),
  ], { x: 0.5, y: 1.15, w: 9, colW: [6.2, 1.4, 1.4], fontFace: B, fontSize: 12, color: COL.slate, border: { type: 'solid', color: 'D5DCE3', pt: 0.5 }, rowH: 0.36 });
  s.addNotes('22 threats in the register. After controls nothing is High or Critical.');
}

// 6. Security model
{
  const s = slide();
  title(s, 'Security model: three layers of decision');
  card(s, 0.5, 1.2, 2.9, 2.0, 'RBAC', 'Role decides what kind of action is allowed. Declared once, checked before every handler.', COL.ink);
  card(s, 3.55, 1.2, 2.9, 2.0, 'Owner-controlled sharing', 'The patient grants one doctor a scope, location precision and expiry. Revocable at any time.', COL.teal);
  card(s, 6.6, 1.2, 2.9, 2.0, 'Database as monitor', 'Row Level Security on every table. A buggy route still cannot return a forbidden row.', COL.amber);
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.5, y: 3.45, w: 9, h: 1.5, rectRadius: 0.08, fill: { color: COL.ink } });
  s.addText('doctor d may read patient p, category c  ⇔  verified(d) ∧ link(p,d) ACTIVE ∧ not expired ∧ c ∈ scope ∧ consent(p) granted', { x: 0.7, y: 3.55, w: 8.6, h: 0.7, fontFace: 'Consolas', fontSize: 13, color: COL.tealLight, margin: 0, isTextBox: true, valign: 'middle' });
  s.addText('Least privilege · defence in depth · fail-safe defaults · complete mediation · separation of duty', { x: 0.7, y: 4.3, w: 8.6, h: 0.5, fontFace: B, fontSize: 13, color: 'DDE4EA', margin: 0, isTextBox: true });
  s.addNotes('The formula is literally app.doctor_can_read() in the RLS migration. Administrators have no policy on health tables at all.');
}

// 7. Control architecture
{
  const s = slide();
  title(s, 'Every request passes ten checks');
  const steps = ['HTTPS + HSTS', 'Headers + CSP', 'Rate limits', 'Intrusion filter', 'JWT verify', 'MFA gate', 'RBAC', 'Validation', 'RLS in DB', 'Audit chain'];
  steps.forEach((t, i) => {
    const col = i % 5, row = Math.floor(i / 5);
    const x = 0.5 + col * 1.85, y = 1.3 + row * 1.7;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 1.6, h: 1.0, rectRadius: 0.1, fill: { color: row === 0 ? COL.teal : COL.ink } });
    s.addText(t, { x, y, w: 1.6, h: 1.0, fontFace: B, fontSize: 14, bold: true, color: COL.white, align: 'center', valign: 'middle', margin: 0.05, isTextBox: true });
    if (col < 4) s.addShape(pres.shapes.LINE, { x: x + 1.62, y: y + 0.5, w: 0.2, h: 0, line: { color: '9AA6B2', width: 2, endArrowType: 'triangle' } });
  });
  s.addText('Data at rest: AES-256-GCM on 16 sensitive columns (column bound as AAD), HMAC blind indexes, Argon2id + pepper for passwords', { x: 0.5, y: 4.55, w: 9, h: 0.5, fontFace: B, fontSize: 13, italic: true, color: COL.slate, margin: 0, isTextBox: true });
}

// 8. Passwords and lockout
{
  const s = slide();
  title(s, 'Passwords: aging, 3-strike lockout, self-unlock');
  bullets(s, [
    '12+ characters, breached-password check, last 5 reused blocked',
    'Argon2id (19 MiB) + secret pepper',
    'Password aging: 90 days, warning from day 76, expired = change only',
    'Lock on 3rd failure: 1, 2, 4, 8 … min, capped at 24 h',
    'Anti-lockout: e-mailed unlock code + trusted device, so an attacker cannot keep you out',
    'Same answer for unknown e-mails (no enumeration)',
  ], { x: 0.5, y: 1.2, w: 4.4, h: 3.8, fontSize: 13 });
  image(s, '02-lockout-after-3-attempts', 5.15, 1.2, 4.35);
  s.addText('Tests IA-1, IA-2 · screenshots 01, 02, 03', { x: 5.15, y: 4.25, w: 4.35, h: 0.3, fontFace: B, fontSize: 11, italic: true, color: COL.muted, margin: 0, isTextBox: true });
}

// 9. MFA and JWT
{
  const s = slide();
  title(s, 'MFA and JWT sessions');
  bullets(s, [
    'TOTP with replay block, 10 single-use recovery codes, e-mail fallback',
    'Mandatory for doctors, admins, moderators; console blocked until enrolled',
    'Access JWT: 15 min, alg pinned, kid/iss/aud, kept in memory only',
    'Refresh token: HttpOnly __Host- cookie, rotates every use; reuse = whole session revoked',
    'CSRF token, 30-min idle timeout, sign out everywhere',
  ], { x: 0.5, y: 1.2, w: 4.4, h: 3.8, fontSize: 13 });
  image(s, '12-mfa-challenge', 5.15, 1.2, 4.35);
  s.addText('Tests IA-3, IA-4 · forged and alg=none tokens rejected', { x: 5.15, y: 4.25, w: 4.35, h: 0.3, fontFace: B, fontSize: 11, italic: true, color: COL.muted, margin: 0, isTextBox: true });
}

// 10. Doctor reports
{
  const s = slide();
  title(s, 'How a doctor report is protected');
  const st = ['Patient previews it', 'Encrypted + SHA-256 stored', 'Shared to one doctor with REPORTS scope', 'RLS: only that verified doctor, until expiry', 'Hash re-checked on every read / PDF', 'Every view audited; revocable'];
  st.forEach((t, i) => {
    const y = 1.15 + i * 0.6;
    s.addShape(pres.shapes.OVAL, { x: 0.5, y, w: 0.45, h: 0.45, fill: { color: COL.teal } });
    s.addText(String(i + 1), { x: 0.5, y, w: 0.45, h: 0.45, fontFace: H, fontSize: 14, bold: true, color: COL.white, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(t, { x: 1.1, y, w: 3.8, h: 0.45, fontFace: B, fontSize: 13, color: COL.slate, valign: 'middle', margin: 0, isTextBox: true });
  });
  image(s, '21-doctor-reads-shared-report', 5.15, 1.2, 4.35);
  s.addText('Test AC-7 · screenshots 20, 21', { x: 5.15, y: 4.25, w: 4.35, h: 0.3, fontFace: B, fontSize: 11, italic: true, color: COL.muted, margin: 0, isTextBox: true });
  s.addNotes('Admins and other doctors get zero rows from the database (test AC-6). A changed byte fails the SHA-256 check.');
}

// 11. Patient decides
{
  const s = slide();
  title(s, 'The patient decides what a doctor sees');
  image(s, '18-patient-approve-scope', 0.5, 1.2, 4.35);
  image(s, '19-doctor-scoped-patient-view', 5.15, 1.2, 4.35);
  s.addText('Single-use 15-minute link code → patient approves scope, precision, expiry → doctor sees only that, read-only', { x: 0.5, y: 4.3, w: 9, h: 0.5, fontFace: B, fontSize: 13, color: COL.slate, margin: 0, isTextBox: true });
}

// 12. Database
{
  const s = slide(true);
  title(s, 'The database enforces it', true);
  [['70', 'RLS policies'], ['0', 'admin policies on health tables'], ['16', 'encrypted columns'], ['NOBYPASSRLS', 'API database role']].forEach(([v, l], i) => {
    const x = 0.5 + i * 2.3;
    s.addText(v, { x, y: 1.3, w: 2.2, h: 0.9, fontFace: H, fontSize: v.length > 4 ? 22 : 44, bold: true, color: COL.tealLight, margin: 0, isTextBox: true, valign: 'bottom' });
    s.addText(l, { x, y: 2.25, w: 2.1, h: 0.6, fontFace: B, fontSize: 13, color: 'DDE4EA', margin: 0, isTextBox: true });
  });
  bullets(s, ['Guard triggers stop users changing their own role, status, lock or verification', 'Doctors can only mark a profile entry clinician-confirmed, never edit it', 'Supabase public roles revoked from the private schema', 'Nightly GPG-encrypted backups'], { x: 0.5, y: 3.15, w: 9, h: 1.9, color: 'DDE4EA' });
}

// 13. Audit and monitoring
{
  const s = slide();
  title(s, 'Accountability: a log that cannot lie');
  bullets(s, ['Every login, link, doctor view, report share and admin action recorded', 'Append-only for the API role', 'Each row hashes the previous one: one edit breaks the chain', 'Security events with severities, e-mail alerts to admins', 'Admins must give a reason; cannot act on themselves'], { x: 0.5, y: 1.2, w: 4.4, h: 3.8, fontSize: 13 });
  image(s, '22-admin-overview-audit-integrity', 5.15, 1.2, 4.35);
}

// 14. App layer and AI
{
  const s = slide();
  title(s, 'Application layer and AI guardrails');
  bullets(s, ['Strict CSP, frame deny, no-sniff, no-store on API data', 'Zod validation everywhere, parameterised SQL only', 'Intrusion filter decodes and blocks injection payloads', 'Uploads checked by magic bytes, encrypted at rest', 'AI: prompt-injection refused, emergencies routed to 1122, no diagnosis or prescriptions', 'Secrets only in env; gitleaks in CI; 0 npm audit findings'], { x: 0.5, y: 1.2, w: 4.4, h: 3.8, fontSize: 13 });
  image(s, '10-assistant-injection-blocked', 5.15, 1.2, 4.35);
}

// 15. Demonstration
{
  const s = slide(true);
  title(s, 'Demonstration and evidence', true);
  [['43 / 43', 'automated tests pass'], ['33', 'security tests'], ['0', 'dependency vulnerabilities'], ['24', 'end-to-end screenshots']].forEach(([v, l], i) => {
    const x = 0.5 + i * 2.3;
    s.addText(v, { x, y: 1.2, w: 2.2, h: 0.8, fontFace: H, fontSize: 36, bold: true, color: COL.tealLight, margin: 0, isTextBox: true });
    s.addText(l, { x, y: 2.0, w: 2.1, h: 0.5, fontFace: B, fontSize: 13, color: 'DDE4EA', margin: 0, isTextBox: true });
  });
  s.addText('Proves', { x: 0.5, y: 2.75, w: 4.3, h: 0.4, fontFace: H, fontSize: 16, bold: true, color: COL.white, margin: 0, isTextBox: true });
  bullets(s, ['Controls behave as specified', 'Access is enforced in the database', 'Tampering is detected'], { x: 0.5, y: 3.15, w: 4.3, h: 1.6, color: 'DDE4EA', fontSize: 13 });
  s.addText('Does not prove', { x: 5.2, y: 2.75, w: 4.3, h: 0.4, fontFace: H, fontSize: 16, bold: true, color: COL.white, margin: 0, isTextBox: true });
  bullets(s, ['Absence of all bugs', 'Safety against cloud-owner compromise', 'Security of the user\'s own device or e-mail'], { x: 5.2, y: 3.15, w: 4.3, h: 1.6, color: 'DDE4EA', fontSize: 13 });
  s.addNotes('Live: aireyes-is-web.vercel.app (new) vs airyze-baseline-web.vercel.app (old). Tests run against real Postgres with production migrations.');
}

// 16. Limitations
{
  const s = slide();
  title(s, 'Residual risk and honest limitations');
  const L = [
    ['Keys in Vercel env, not a KMS', 'Versioned keys allow rotation; KMS is future work'],
    ['Approved doctor can copy what they see', 'Scope, expiry, audit and instant revocation'],
    ['E-mail is the unlock channel', 'MFA still required for privileged roles'],
    ['Doctor checks are manual', 'Evidence required, audited, verification expires'],
    ['AI guardrails are probabilistic', 'Output filter, fallback, disclaimers'],
  ];
  L.forEach(([a, b], i) => card(s, 0.5 + (i % 2) * 4.55, 1.15 + Math.floor(i / 2) * 1.3, 4.35, 1.15, a, b, [COL.amber, COL.amber, COL.slate, COL.slate, COL.amber][i]));
}

// 17. Team and conclusion
{
  const s = slide(true);
  title(s, 'Team and conclusion', true);
  const t = [['M. Mohid Mughal', 'Lead, architecture, authentication, MFA, deployment'], ['Sabahat Ul Hasan', 'Threat modelling, admin console, audit'], ['Daniyal Munib', 'RLS, database role, encryption, backups'], ['Muhammad Saad', 'Doctor verification, linking, reports, testing']];
  t.forEach(([nm, r], i) => {
    s.addText(nm, { x: 0.5, y: 1.2 + i * 0.55, w: 2.8, h: 0.45, fontFace: H, fontSize: 15, bold: true, color: COL.white, margin: 0, isTextBox: true, valign: 'middle' });
    s.addText(r, { x: 3.3, y: 1.2 + i * 0.55, w: 6.2, h: 0.45, fontFace: B, fontSize: 13, color: 'DDE4EA', margin: 0, isTextBox: true, valign: 'middle' });
  });
  s.addText('Every trust decision moved to the server, and for health data into the database. Every threat maps to a control, and every control to a test or a screenshot.', { x: 0.5, y: 3.6, w: 9, h: 1.0, fontFace: B, fontSize: 15, italic: true, color: COL.tealLight, margin: 0, isTextBox: true });
}

pres.writeFile({ fileName: path.join(__dirname, 'Aireyes_Security_Project.pptx') }).then((f) => console.log('wrote', f));
