// Builds docs/deck/Aireyes_Security_Project.pptx
// Usage: NODE_PATH=<dir with pptxgenjs> node build_deck.js
const pptxgen = require('pptxgenjs');

const pres = new pptxgen();
pres.layout = 'LAYOUT_16x9'; // 10 x 5.625 in
pres.title = 'Aireyes: Securing the Airyze AQI Platform';
pres.author = 'Aireyes Team';
pres.theme = { headFontFace: 'Cambria', bodyFontFace: 'Calibri' };

const COL = {
  ink: '14213D', // deep smog navy
  slate: '3D4A5C',
  mist: 'EEF2F5',
  white: 'FFFFFF',
  teal: '0E9F8E', // clean air
  amber: 'F2A541', // moderate
  red: 'D64545', // hazardous
  muted: '6B7785',
};

const H = 'Cambria';
const B = 'Calibri';

function title(slide, text, opts = {}) {
  slide.addText(text, {
    x: 0.5, y: 0.3, w: 9, h: 0.75, fontFace: H, fontSize: 30, bold: true,
    color: opts.dark ? COL.white : COL.ink, margin: 0, isTextBox: true, valign: 'middle',
  });
}

function footer(slide, n, dark) {
  slide.addText(`Aireyes  ·  ${n}`, {
    x: 7.5, y: 5.2, w: 2, h: 0.3, fontFace: B, fontSize: 10, align: 'right',
    color: dark ? 'A9B4C2' : COL.muted, margin: 0, isTextBox: true,
  });
}

function dot(slide, x, y, color, label) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: 0.5, h: 0.5, fill: { color } });
  if (label) {
    slide.addText(label, { x, y, w: 0.5, h: 0.5, fontFace: B, fontSize: 14, bold: true, color: COL.white, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  }
}

let n = 0;

// 1. Title
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.ink };
  s.addShape(pres.shapes.OVAL, { x: 6.6, y: 0.9, w: 3.6, h: 3.6, fill: { color: COL.teal, transparency: 75 } });
  s.addShape(pres.shapes.OVAL, { x: 7.4, y: 1.7, w: 2.0, h: 2.0, fill: { color: COL.teal, transparency: 45 } });
  s.addText('Aireyes', { x: 0.6, y: 1.3, w: 6, h: 1.0, fontFace: H, fontSize: 54, bold: true, color: COL.white, margin: 0, isTextBox: true });
  s.addText('Securing the Airyze air-quality platform', { x: 0.6, y: 2.3, w: 6, h: 0.6, fontFace: B, fontSize: 22, color: 'CFE8E4', margin: 0, isTextBox: true });
  s.addText('Information Security Project  ·  [Team member names]  ·  30 November 2026', { x: 0.6, y: 4.4, w: 8, h: 0.4, fontFace: B, fontSize: 14, color: 'A9B4C2', margin: 0, isTextBox: true });
  s.addNotes('Introduce the team and the goal: take a working AI-powered AQI app, find its security problems, fix them, and prove the fix with a live side-by-side demo.');
}

// 2. System overview
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'Airyze at a glance');
  const items = [
    ['Web client', 'React 19 dashboard, map, charts, polls, quizzes, chatbot'],
    ['API server', 'Node 22 + Express 5, 40+ endpoints'],
    ['Database', 'Supabase Postgres: users, health profiles, reports, votes'],
    ['Email alerts', 'Gmail SMTP, personalised to health conditions'],
    ['AI services', 'Gemini and Groq for advice, quizzes, chat'],
    ['Data sources', 'OpenWeather, Open-Meteo, OpenStreetMap'],
  ];
  items.forEach(([h, d], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 0.5 + col * 3.05, y = 1.35 + row * 1.85;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 2.85, h: 1.6, rectRadius: 0.08, fill: { color: COL.mist } });
    dot(s, x + 0.2, y + 0.2, COL.teal, String(i + 1));
    s.addText(h, { x: x + 0.85, y: y + 0.2, w: 1.9, h: 0.5, fontFace: H, fontSize: 17, bold: true, color: COL.ink, margin: 0, valign: 'middle', isTextBox: true });
    s.addText(d, { x: x + 0.2, y: y + 0.8, w: 2.5, h: 0.7, fontFace: B, fontSize: 13, color: COL.slate, margin: 0, valign: 'top', isTextBox: true });
  });
  footer(s, n);
  s.addNotes('Airyze serves live and historical AQI for Pakistani cities and stores health-related personal data, which is what makes its security important.');
}

// 3. Assets and CIA
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'What we must protect');
  const cols = [
    ['Confidentiality', COL.ink, ['Health profiles: asthma, heart issues, pregnancy', 'Password hashes and sessions', 'API keys and the SMTP password']],
    ['Integrity', COL.teal, ['Only owners change their profile and alerts', 'One honest vote per user', 'No injected content in emails']],
    ['Availability', COL.amber, ['Login resists brute force', 'AI, email and AQI quotas cannot be drained', 'Graceful fallback when providers fail']],
  ];
  cols.forEach(([h, c, pts], i) => {
    const x = 0.5 + i * 3.05;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.35, w: 2.85, h: 3.6, rectRadius: 0.08, fill: { color: COL.mist } });
    s.addShape(pres.shapes.OVAL, { x: x + 0.2, y: 1.55, w: 0.55, h: 0.55, fill: { color: c } });
    s.addText(h[0], { x: x + 0.2, y: 1.55, w: 0.55, h: 0.55, fontFace: H, fontSize: 18, bold: true, color: COL.white, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(h, { x: x + 0.9, y: 1.55, w: 1.9, h: 0.55, fontFace: H, fontSize: 18, bold: true, color: COL.ink, valign: 'middle', margin: 0, isTextBox: true });
    s.addText(pts.map((p, j) => ({ text: p, options: { bullet: true, breakLine: j < pts.length - 1 } })), {
      x: x + 0.2, y: 2.3, w: 2.5, h: 2.5, fontFace: B, fontSize: 14, color: COL.slate, valign: 'top', paraSpaceAfter: 8, margin: 0, isTextBox: true,
    });
  });
  footer(s, n);
  s.addNotes('We wrote 16 concrete requirements across C, I, A and accountability. Health data is special-category data under GDPR Article 9.');
}

// 4. Method
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'How we found the problems');
  const steps = [
    ['Model', 'Assets, data flows, trust boundaries'],
    ['STRIDE', 'Threats per boundary'],
    ['Review', '~4,600 lines of backend code'],
    ['Scan', 'Secrets + npm audit'],
    ['Verify', 'Live, read-only checks'],
  ];
  steps.forEach(([h, d], i) => {
    const x = 0.5 + i * 1.85;
    s.addShape(pres.shapes.OVAL, { x: x + 0.45, y: 1.6, w: 0.8, h: 0.8, fill: { color: i === 4 ? COL.red : COL.teal } });
    s.addText(String(i + 1), { x: x + 0.45, y: 1.6, w: 0.8, h: 0.8, fontFace: H, fontSize: 24, bold: true, color: COL.white, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    if (i < steps.length - 1) {
      s.addShape(pres.shapes.LINE, { x: x + 1.3, y: 2.0, w: 0.75, h: 0, line: { color: 'B8C2CC', width: 2, endArrowType: 'triangle' } });
    }
    s.addText(h, { x, y: 2.6, w: 1.7, h: 0.45, fontFace: H, fontSize: 17, bold: true, color: COL.ink, align: 'center', margin: 0, isTextBox: true });
    s.addText(d, { x, y: 3.05, w: 1.7, h: 0.8, fontFace: B, fontSize: 13, color: COL.slate, align: 'center', valign: 'top', margin: 0, isTextBox: true });
  });
  s.addText('Risk = Likelihood (1–3) × Impact (1–3):  9 Critical · 6 High · 3–4 Medium · 1–2 Low', {
    x: 0.5, y: 4.3, w: 9, h: 0.45, fontFace: B, fontSize: 14, italic: true, color: COL.slate, margin: 0, isTextBox: true,
  });
  footer(s, n);
}

// 5. Key numbers
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.ink };
  title(s, 'What the review found', { dark: true });
  const stats = [
    ['16', 'vulnerabilities', COL.amber],
    ['3', 'critical, 3 high', COL.red],
    ['598', 'user rows dumped with the public key', COL.red],
    ['30', 'known-vulnerable dependencies', COL.amber],
  ];
  stats.forEach(([v, l, c], i) => {
    const x = 0.5 + i * 2.3;
    s.addText(v, { x, y: 1.6, w: 2.1, h: 1.2, fontFace: H, fontSize: 60, bold: true, color: c, margin: 0, isTextBox: true });
    s.addText(l, { x, y: 2.85, w: 2.0, h: 0.9, fontFace: B, fontSize: 15, color: 'DDE3EA', valign: 'top', margin: 0, isTextBox: true });
  });
  s.addText('Using only the anon key committed in the repo, the whole users table, including bcrypt hashes, came back from Supabase in one request.', {
    x: 0.5, y: 4.1, w: 9, h: 0.7, fontFace: B, fontSize: 15, italic: true, color: 'CFE8E4', margin: 0, isTextBox: true,
  });
  footer(s, n, true);
}

// 6. Heat map
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'Risk heat map (before)');
  const cell = (text, fill, color = COL.ink, bold = false) => ({ text, options: { fill: { color: fill }, color, bold, align: 'center', valign: 'middle', fontFace: B, fontSize: 14 } });
  const hdr = (t) => ({ text: t, options: { bold: true, color: COL.ink, align: 'center', valign: 'middle', fontFace: B, fontSize: 13, fill: { color: COL.mist } } });
  const rows = [
    [hdr('Likelihood \\ Impact'), hdr('Low'), hdr('Medium'), hdr('High')],
    [hdr('High'), cell('', 'FCE7C8'), cell('V3 client identity\nV5 no rate limits', 'F6B26B'), cell('V1 leaked secrets\nV2 IDOR\nV4 open database', COL.red, COL.white, true)],
    [hdr('Medium'), cell('V8 headers\nV15 timing\nV16 URLs', 'E3F1EE'), cell('V6 V7 V9 V12 V14', 'FCE7C8'), cell('V11 dependencies', 'F6B26B')],
    [hdr('Low'), cell('V13 tracking link', 'E3F1EE'), cell('', 'E3F1EE'), cell('V10 SMTP TLS', 'FCE7C8')],
  ];
  s.addTable(rows, { x: 0.5, y: 1.3, w: 9, colW: [1.8, 2.4, 2.4, 2.4], rowH: [0.45, 1.15, 1.05, 0.75], border: { type: 'solid', color: COL.white, pt: 2 } });
  footer(s, n);
  s.addNotes('Full register with CWE and OWASP mappings is in Deliverable 2 of the report.');
}

// 7. Critical attacks
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'Three ways to own Airyze');
  const cards = [
    ['Read anyone’s health data', 'GET /auth/profile/1, /2, /3… returns asthma, heart and pregnancy flags. No login needed.', 'V2 · IDOR'],
    ['Dump the database', 'Public anon key + RLS off = every user row and password hash via the Supabase REST API.', 'V1 + V4'],
    ['Abuse email and AI', 'Loop /api/alerts/instant/:id to spam every user from our Gmail; drain AI quota via the chatbot.', 'V2 + V5'],
  ];
  cards.forEach(([h, d, tag], i) => {
    const x = 0.5 + i * 3.05;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.35, w: 2.85, h: 3.5, rectRadius: 0.08, fill: { color: COL.mist } });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.2, y: 1.55, w: 1.2, h: 0.4, rectRadius: 0.2, fill: { color: COL.red } });
    s.addText(tag, { x: x + 0.2, y: 1.55, w: 1.2, h: 0.4, fontFace: B, fontSize: 12, bold: true, color: COL.white, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
    s.addText(h, { x: x + 0.2, y: 2.1, w: 2.45, h: 0.8, fontFace: H, fontSize: 18, bold: true, color: COL.ink, valign: 'top', margin: 0, isTextBox: true });
    s.addText(d, { x: x + 0.2, y: 2.95, w: 2.45, h: 1.8, fontFace: B, fontSize: 14, color: COL.slate, valign: 'top', margin: 0, isTextBox: true });
  });
  footer(s, n);
}

// 8. Security model layers
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'Aireyes security model: defence in depth');
  const layers = [
    ['Edge', 'HTTPS + HSTS, CSP, frame denial, CORS allow-list, 100 kB body limit', '7FB3D5'],
    ['Identity', 'Signed JWT (HS256, 2 h, iss/aud/alg pinned), bcrypt 12, constant-time login', '4A90A4'],
    ['Authorization', 'requireAuth · requireSelf · requireAdmin · requireCronSecret', COL.teal],
    ['Data', 'RLS on and forced, privileges revoked, service-role key server-only, CHECK constraints', '0B6E63'],
  ];
  layers.forEach(([h, d, c], i) => {
    const inset = i * 0.35;
    const y = 1.3 + i * 0.95;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.5 + inset, y, w: 9 - 2 * inset, h: 0.8, rectRadius: 0.08, fill: { color: c } });
    s.addText(h, { x: 0.7 + inset, y, w: 1.6, h: 0.8, fontFace: H, fontSize: 17, bold: true, color: COL.white, valign: 'middle', margin: 0, isTextBox: true });
    s.addText(d, { x: 2.3 + inset, y, w: 6.8 - 2 * inset, h: 0.8, fontFace: B, fontSize: 13, color: COL.white, valign: 'middle', margin: 0, isTextBox: true });
  });
  s.addText('Cross-cutting: validation, output escaping, rate limits, generic errors, no secrets in git, 0 audit findings', {
    x: 0.5, y: 5.15, w: 7, h: 0.3, fontFace: B, fontSize: 11, italic: true, color: COL.muted, margin: 0, isTextBox: true,
  });
  footer(s, n);
}

// 9. Request path diagram
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'Every request now passes five gates');
  const gates = ['helmet + CORS', 'Rate limit', 'Verify JWT', 'Owner / role check', 'Validate + escape'];
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.3, y: 2.0, w: 1.1, h: 1.0, rectRadius: 0.08, fill: { color: COL.mist } });
  s.addText('Browser', { x: 0.3, y: 2.0, w: 1.1, h: 1.0, fontFace: B, fontSize: 14, bold: true, color: COL.ink, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  gates.forEach((g, i) => {
    const x = 1.65 + i * 1.3;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 2.0, w: 1.1, h: 1.0, rectRadius: 0.08, fill: { color: COL.teal } });
    s.addText(g, { x, y: 2.0, w: 1.1, h: 1.0, fontFace: B, fontSize: 12, bold: true, color: COL.white, align: 'center', valign: 'middle', margin: 0.04, isTextBox: true });
    s.addText(['403/CORS', '429', '401', '403', '400'][i], { x, y: 3.1, w: 1.1, h: 0.35, fontFace: B, fontSize: 12, color: COL.red, align: 'center', margin: 0, isTextBox: true });
  });
  s.addShape(pres.shapes.CAN, { x: 8.2, y: 1.85, w: 1.3, h: 1.3, fill: { color: COL.ink } });
  s.addText('Supabase\nRLS on', { x: 8.2, y: 2.05, w: 1.3, h: 1.1, fontFace: B, fontSize: 12, bold: true, color: COL.white, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
  for (let i = 0; i < 6; i++) {
    const x1 = i === 0 ? 1.4 : 1.65 + (i - 1) * 1.3 + 1.1;
    const x2 = i < 5 ? 1.65 + i * 1.3 : 8.2;
    s.addShape(pres.shapes.LINE, { x: x1, y: 2.5, w: x2 - x1, h: 0, line: { color: 'B8C2CC', width: 1.5, endArrowType: 'triangle' } });
  }
  s.addText('Rejection code at each gate shown in red. The public anon key now gets nothing from the database directly.', {
    x: 0.5, y: 4.0, w: 9, h: 0.6, fontFace: B, fontSize: 14, color: COL.slate, margin: 0, isTextBox: true,
  });
  footer(s, n);
}

// 10. Before vs after
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'Before and after');
  const h = (t) => ({ text: t, options: { bold: true, color: COL.white, fill: { color: COL.ink }, fontFace: B, fontSize: 14 } });
  const r = (a, b, c) => [
    { text: a, options: { bold: true, color: COL.ink, fontFace: B, fontSize: 14 } },
    { text: b, options: { color: 'A12E2E', fontFace: B, fontSize: 14 } },
    { text: c, options: { color: '0B6E63', fontFace: B, fontSize: 14 } },
  ];
  s.addTable([
    [h('Area'), h('Airyze'), h('Aireyes')],
    r('Sessions', 'Client sends user_id', 'Signed JWT, 2 h expiry'),
    r('Authorization', 'Anyone edits anyone', 'Owner, admin and cron checks'),
    r('Database', 'RLS off, anon key', 'RLS forced, service role server-side'),
    r('Abuse', 'No limits', 'Auth, AI, email, global limiters'),
    r('Input / output', 'Raw HTML in emails', 'Validation + escaping'),
    r('Secrets', 'Keys in docs', 'Env vars only'),
    r('Dependencies', '30 vulnerable', '0 (npm audit)'),
  ], { x: 0.5, y: 1.25, w: 9, colW: [2.0, 3.3, 3.7], rowH: 0.47, border: { type: 'solid', color: 'DDE3EA', pt: 1 }, fill: { color: COL.white } });
  footer(s, n);
}

// 11. Demo results chart
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'Demonstration results');
  s.addChart(pres.charts.BAR, [
    { name: 'Airyze', labels: ['Critical + High vulns', 'Vulnerable deps', 'Security tests', 'Auth-protected routes'], values: [6, 30, 0, 0] },
    { name: 'Aireyes', labels: ['Critical + High vulns', 'Vulnerable deps', 'Security tests', 'Auth-protected routes'], values: [0, 0, 26, 15] },
  ], {
    x: 0.5, y: 1.2, w: 5.6, h: 3.8, barDir: 'bar', barGrouping: 'clustered', chartColors: [COL.red, COL.teal],
    showValue: true, dataLabelPosition: 'outEnd', dataLabelFontFace: '+mn-lt', dataLabelFontSize: 11, dataLabelColor: COL.slate,
    catAxisLabelFontFace: '+mn-lt', catAxisLabelFontSize: 11, catAxisLabelColor: COL.slate,
    valAxisHidden: true, valGridLine: { style: 'none' }, catGridLine: { style: 'none' },
    showLegend: true, legendPos: 'b', legendFontFace: '+mn-lt', legendFontSize: 11,
  });
  s.addText([
    { text: '26 / 26', options: { fontFace: H, fontSize: 40, bold: true, color: COL.teal, breakLine: true } },
    { text: 'security regression tests pass', options: { fontFace: B, fontSize: 14, color: COL.slate, breakLine: true } },
    { text: ' ', options: { fontSize: 10, breakLine: true } },
    { text: 'Live demo', options: { fontFace: H, fontSize: 18, bold: true, color: COL.ink, breakLine: true } },
    { text: 'Same requests against both deployments: IDOR, anon-key dump, brute force, headers, weak signup.', options: { fontFace: B, fontSize: 14, color: COL.slate } },
  ], { x: 6.4, y: 1.4, w: 3.1, h: 3.4, valign: 'top', margin: 0, isTextBox: true });
  footer(s, n);
}

// 11b. Live evidence
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'Live: same request, two outcomes');
  const ev = require('path').join(__dirname, '..', 'evidence');
  s.addText('Original: any visitor reads a stranger’s health profile', { x: 0.5, y: 1.15, w: 9, h: 0.35, fontFace: B, fontSize: 14, bold: true, color: COL.red, margin: 0, isTextBox: true });
  s.addImage({ path: ev + '/s3-idor-before.png', x: 0.5, y: 1.5, w: 9, h: 9 * 252 / 1520 });
  s.addText('Aireyes: 401 without a token, 403 with someone else’s, 401 for a forged one', { x: 0.5, y: 3.15, w: 9, h: 0.35, fontFace: B, fontSize: 14, bold: true, color: COL.teal, margin: 0, isTextBox: true });
  s.addImage({ path: ev + '/s4-idor-after.png', x: 0.5, y: 3.5, w: 7.8, h: 7.8 * 276 / 1320 });
  footer(s, n);
  s.addNotes('Original: https://airyze-baseline-web.vercel.app  Aireyes: https://aireyes-is-web.vercel.app. Also show the anon-key database dump (598 rows) vs permission denied, and the 429 after 10 failed logins.');
}

// 12. Limitations
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'Honest limits and next steps');
  const items = [
    ['Rotate leaked keys', 'Old git history still holds them', COL.red],
    ['Reset passwords', '598 hashes were already exposed', COL.red],
    ['HttpOnly cookies', 'Token in localStorage is XSS-reachable', COL.amber],
    ['Shared rate-limit store', 'Serverless limits are per instance', COL.amber],
    ['Supabase Auth + RLS policies', 'Service role still bypasses RLS', COL.amber],
    ['MFA, email verification, encryption', 'Health data at rest, consent records', COL.teal],
  ];
  items.forEach(([h, d, c], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 0.5 + col * 4.6, y = 1.3 + row * 1.2;
    s.addShape(pres.shapes.OVAL, { x, y: y + 0.1, w: 0.35, h: 0.35, fill: { color: c } });
    s.addText(h, { x: x + 0.55, y, w: 3.9, h: 0.45, fontFace: H, fontSize: 16, bold: true, color: COL.ink, valign: 'middle', margin: 0, isTextBox: true });
    s.addText(d, { x: x + 0.55, y: y + 0.45, w: 3.9, h: 0.5, fontFace: B, fontSize: 14, color: COL.slate, valign: 'top', margin: 0, isTextBox: true });
  });
  footer(s, n);
}

// 13. Conclusion
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.ink };
  title(s, 'Same features, earned trust', { dark: true });
  s.addText([
    { text: 'Identity now comes from a signed token, not the client.', options: { bullet: true, breakLine: true } },
    { text: 'The database denies by default; the public key gets nothing.', options: { bullet: true, breakLine: true } },
    { text: 'Every boundary validates, limits and escapes.', options: { bullet: true, breakLine: true } },
    { text: 'Proven by 26 tests and a live side-by-side demo.', options: { bullet: true } },
  ], { x: 0.5, y: 1.4, w: 8.5, h: 2.4, fontFace: B, fontSize: 20, color: COL.white, paraSpaceAfter: 12, valign: 'top', margin: 0, isTextBox: true });
  s.addText('Live: airyze-baseline-web.vercel.app vs aireyes-is-web.vercel.app   ·   Code: github.com/mohid-mughal/Aireyes_IS   ·   Team: [Member 1–4]', {
    x: 0.5, y: 4.5, w: 9, h: 0.4, fontFace: B, fontSize: 13, color: 'A9B4C2', margin: 0, isTextBox: true,
  });
  footer(s, n, true);
}

// 14. References
{
  const s = pres.addSlide(); n++;
  s.background = { color: COL.white };
  title(s, 'References');
  const refs = [
    'OWASP Top 10 (2021) and OWASP API Security Top 10 (2023)',
    'OWASP Cheat Sheets: Authentication, Password Storage, JWT, HTTP Headers',
    'MITRE CWE: 79, 200, 209, 284, 285, 306, 307, 639, 770, 798, 1104',
    'RFC 7519 (JWT) and RFC 8725 (JWT Best Current Practices)',
    'NIST SP 800-63B Digital Identity Guidelines',
    'Shostack, Threat Modeling: Designing for Security (STRIDE), 2014',
    'Supabase docs: Row Level Security; API keys',
    'Express production security best practices; Helmet.js',
    'Stallings & Brown, Computer Security: Principles and Practice, 4th ed.',
    'GDPR Art. 9 and 32; Pakistan Personal Data Protection Bill (draft)',
  ];
  s.addText(refs.map((t, i) => ({ text: t, options: { bullet: { type: 'number' }, breakLine: i < refs.length - 1 } })), {
    x: 0.5, y: 1.2, w: 9, h: 3.9, fontFace: B, fontSize: 14, color: COL.slate, paraSpaceAfter: 4, valign: 'top', margin: 0, isTextBox: true,
  });
  footer(s, n);
}

pres.writeFile({ fileName: process.argv[2] || 'Aireyes_Security_Project.pptx' }).then((f) => console.log('wrote', f));
