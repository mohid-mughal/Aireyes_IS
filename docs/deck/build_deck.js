// Builds docs/deck/Aireyes_Security_Project.pptx
// Usage: NODE_PATH=<dir with pptxgenjs> node docs/deck/build_deck.js
// Icons come from docs/deck/icons (made by icons.js from Lucide, ISC licence).
const path = require('path');
const pptxgen = require('pptxgenjs');

const pres = new pptxgen();
pres.layout = 'LAYOUT_16x9'; // 10 x 5.625 in
pres.title = 'AirEyes: Information Security Project';
pres.author = 'M. Mohid Mughal, Sabahat ul Hasan, Ahmed Javed, Daniyal Munib, Ahmed Zaheer';

// Futuristic dark theme: deep navy, cyan and violet accents.
const C = {
  bg: '0B1020', panel: '141B33', line: '26335C', text: 'F1F5F9', soft: 'CBD5E1', muted: '8B9BB8',
  cyan: '22D3EE', violet: 'A78BFA', mint: '34D399', amber: 'FBBF24', rose: 'FB7185',
};
const H = 'Bahnschrift'; // headings: clean, technical look (Windows 10 and 11)
const B = 'Segoe UI'; // body: very readable on screens
const ICON = (n, c = 'cyan') => path.join(__dirname, 'icons', `${n}-${c}.png`);
const HOT = path.join(__dirname, 'icons', 'hotspot.png');
const EV = path.join(__dirname, '..', 'evidence', 'v2');
const shot = (n) => path.join(EV, `${n}.png`);
const SHOT_RATIO = 860 / 1280;

const SECTIONS = [['01', 'The system'], ['02', 'Risks'], ['03', 'Security model'], ['04', 'Our solution'], ['05', 'Demonstration'], ['06', 'Wrap up']];
const DIV = { 1: 3, 2: 6, 3: 9, 4: 12, 5: 17, 6: 20 }; // slide number of each section divider
const AGENDA = 2;

let n = 0;
function link(s, x, y, w, h, slide, tip) {
  s.addImage({ path: HOT, x, y, w, h, hyperlink: { slide, tooltip: tip } });
}
// Every content slide: dark background, soft glow, and a clickable section bar.
function base(sec) {
  const s = pres.addSlide(); n += 1;
  s.background = { color: C.bg };
  s.addShape(pres.shapes.OVAL, { x: 7.6, y: -1.6, w: 3.6, h: 3.6, fill: { color: C.violet, transparency: 92 }, line: { type: 'none' } });
  s.addShape(pres.shapes.OVAL, { x: -1.4, y: 3.9, w: 2.8, h: 2.8, fill: { color: C.cyan, transparency: 94 }, line: { type: 'none' } });
  if (sec) {
    s.addShape(pres.shapes.RECTANGLE, { x: 0, y: 5.17, w: 10, h: 0.455, fill: { color: '0F1630' }, line: { type: 'none' } });
    s.addShape(pres.shapes.LINE, { x: 0, y: 5.17, w: 10, h: 0, line: { color: C.line, width: 0.75 } });
    s.addImage({ path: ICON('house', 'white'), x: 0.25, y: 5.26, w: 0.26, h: 0.26, hyperlink: { slide: AGENDA, tooltip: 'Back to the agenda' } });
    SECTIONS.forEach(([num, name], i) => {
      const x = 0.7 + i * 1.42; const on = i + 1 === sec;
      if (on) s.addShape(pres.shapes.RECTANGLE, { x, y: 5.17, w: 1.36, h: 0.045, fill: { color: C.cyan }, line: { type: 'none' } });
      s.addText([{ text: `${num} `, options: { color: on ? C.cyan : C.muted, bold: true } }, { text: name, options: { color: on ? C.text : C.muted } }], { x, y: 5.2, w: 1.36, h: 0.4, fontFace: B, fontSize: 10.5, align: 'center', valign: 'middle', margin: 0 });
      link(s, x, 5.2, 1.36, 0.4, DIV[i + 1], `Go to ${name}`);
    });
    s.addText(String(n), { x: 9.3, y: 5.2, w: 0.5, h: 0.4, fontFace: H, fontSize: 12, color: C.muted, align: 'right', valign: 'middle', margin: 0 });
  }
  return s;
}
function title(s, sec, text) {
  const [num, name] = SECTIONS[sec - 1];
  s.addText(`${num}  ${name.toUpperCase()}`, { x: 0.5, y: 0.28, w: 6, h: 0.3, fontFace: H, fontSize: 12, bold: true, color: C.cyan, charSpacing: 3, margin: 0 });
  s.addText(text, { x: 0.5, y: 0.55, w: 9, h: 0.65, fontFace: H, fontSize: 30, bold: true, color: C.text, margin: 0, valign: 'middle' });
}
function panel(s, x, y, w, h, accent) {
  s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: C.panel }, line: { color: C.line, width: 0.75 } });
  if (accent) s.addShape(pres.shapes.RECTANGLE, { x, y, w: 0.06, h, fill: { color: accent }, line: { type: 'none' } });
}
const HEX2NAME = { [C.cyan]: 'cyan', [C.violet]: 'violet', [C.mint]: 'mint', [C.amber]: 'amber', [C.rose]: 'rose' };
function card(s, x, y, w, h, icon, color, head, body, o = {}) {
  panel(s, x, y, w, h, color);
  s.addImage({ path: ICON(icon, HEX2NAME[color]), x: x + 0.22, y: y + 0.2, w: 0.46, h: 0.46 });
  s.addText(head, { x: x + 0.8, y: y + 0.16, w: w - 0.95, h: 0.54, fontFace: H, fontSize: o.headSize || 18, bold: true, color: C.text, margin: 0, valign: 'middle' });
  s.addText(body, { x: x + 0.22, y: y + 0.8, w: w - 0.4, h: h - 0.9, fontFace: B, fontSize: o.size || 14, color: C.soft, margin: 0, valign: 'top', paraSpaceAfter: 4 });
}
// List with a small icon in front of each line.
function iconList(s, items, x, y, w, o = {}) {
  const gap = o.gap || 0.58; const size = o.size || 16;
  items.forEach(([icon, t, col], i) => {
    const c = col || C.cyan;
    s.addImage({ path: ICON(icon, HEX2NAME[c]), x, y: y + i * gap + 0.04, w: 0.34, h: 0.34 });
    s.addText(t, { x: x + 0.5, y: y + i * gap, w: w - 0.5, h: 0.42, fontFace: B, fontSize: size, color: C.text, margin: 0, valign: 'middle' });
  });
}
function image(s, name, x, y, w) {
  const h = w * SHOT_RATIO;
  s.addShape(pres.shapes.RECTANGLE, { x: x - 0.04, y: y - 0.04, w: w + 0.08, h: h + 0.08, fill: { color: C.line }, line: { color: C.cyan, width: 1 } });
  s.addImage({ path: shot(name), x, y, w, h });
}
function stat(s, x, y, w, value, label, color) {
  s.addText(value, { x, y, w, h: 0.75, fontFace: H, fontSize: 40, bold: true, color, margin: 0, valign: 'bottom' });
  s.addText(label, { x, y: y + 0.78, w, h: 0.5, fontFace: B, fontSize: 14, color: C.soft, margin: 0, valign: 'top' });
}
function divider(sec, line, icon) {
  const s = base(0);
  const [num, name] = SECTIONS[sec - 1];
  s.addText(num, { x: 0.6, y: 1.2, w: 3, h: 1.5, fontFace: H, fontSize: 96, bold: true, color: C.cyan, margin: 0 });
  s.addText(name, { x: 0.6, y: 2.7, w: 7, h: 0.8, fontFace: H, fontSize: 40, bold: true, color: C.text, margin: 0 });
  s.addText(line, { x: 0.6, y: 3.5, w: 6.5, h: 0.6, fontFace: B, fontSize: 18, color: C.soft, margin: 0 });
  s.addShape(pres.shapes.OVAL, { x: 6.9, y: 1.25, w: 2.6, h: 2.6, fill: { color: C.panel }, line: { color: C.cyan, width: 1.5 } });
  s.addImage({ path: ICON(icon, 'cyan'), x: 7.6, y: 1.95, w: 1.2, h: 1.2 });
  s.addText('Back to agenda', { x: 0.6, y: 4.6, w: 2.2, h: 0.4, fontFace: B, fontSize: 13, color: C.muted, margin: 0 });
  link(s, 0.6, 4.6, 2.2, 0.4, AGENDA, 'Back to the agenda');
  return s;
}

// 1. Title -----------------------------------------------------------------
{
  const s = base(0);
  s.addShape(pres.shapes.OVAL, { x: 6.5, y: 0.45, w: 3.1, h: 3.1, fill: { color: C.panel }, line: { color: C.cyan, width: 1.5 } });
  s.addShape(pres.shapes.OVAL, { x: 6.8, y: 0.75, w: 2.5, h: 2.5, fill: { type: 'none' }, line: { color: C.violet, width: 1, dashType: 'dash' } });
  s.addImage({ path: ICON('shield-check', 'cyan'), x: 7.35, y: 1.3, w: 1.4, h: 1.4 });
  s.addText('INFORMATION SECURITY PROJECT', { x: 0.6, y: 0.9, w: 5.5, h: 0.4, fontFace: H, fontSize: 14, bold: true, color: C.cyan, charSpacing: 4, margin: 0 });
  s.addText('AirEyes', { x: 0.6, y: 1.3, w: 5.5, h: 1.1, fontFace: H, fontSize: 66, bold: true, color: C.text, margin: 0 });
  s.addText('Keeping health data safe in an air quality app for people with asthma', { x: 0.6, y: 2.45, w: 5.4, h: 0.9, fontFace: B, fontSize: 19, color: C.soft, margin: 0, valign: 'top' });
  s.addText('M. Mohid Mughal, Sabahat ul Hasan, Ahmed Javed, Daniyal Munib, Ahmed Zaheer', { x: 0.6, y: 3.75, w: 9, h: 0.4, fontFace: B, fontSize: 15, color: C.text, margin: 0 });
  s.addText('Instructor: Lecturer Hira Khan   |   BESE 29B   |   NUST Military College of Signals   |   December 2026', { x: 0.6, y: 4.2, w: 9, h: 0.4, fontFace: B, fontSize: 13, color: C.muted, margin: 0 });
  s.addText('Start', { x: 0.6, y: 4.75, w: 1.2, h: 0.4, fontFace: H, fontSize: 14, bold: true, color: C.bg, align: 'center', valign: 'middle', fill: { color: C.cyan }, margin: 0 });
  link(s, 0.6, 4.75, 1.2, 0.4, AGENDA, 'Open the agenda');
  s.addNotes('We checked our old air quality app, rebuilt it, and designed security in from the database up. Every claim is backed by a test or a screenshot.');
}

// 2. Agenda (clickable) ----------------------------------------------------
{
  const s = base(0);
  s.addText('AGENDA', { x: 0.5, y: 0.28, w: 6, h: 0.3, fontFace: H, fontSize: 12, bold: true, color: C.cyan, charSpacing: 3, margin: 0 });
  s.addText('Click a section to jump to it', { x: 0.5, y: 0.55, w: 9, h: 0.65, fontFace: H, fontSize: 30, bold: true, color: C.text, margin: 0, valign: 'middle' });
  const icons = ['globe', 'triangle-alert', 'layers', 'shield-check', 'radar', 'flag'];
  const lines = ['What AirEyes does and what was wrong before', 'What we protect and the biggest threats', 'Who can see what, and how the database enforces it', 'Five controls that stop the main threats', 'Three controls tested on the real app', 'Limits, team and conclusion'];
  SECTIONS.forEach(([num, name], i) => {
    const x = 0.5 + (i % 3) * 3.05; const y = 1.45 + Math.floor(i / 3) * 1.8;
    panel(s, x, y, 2.85, 1.6, i % 2 ? C.violet : C.cyan);
    s.addImage({ path: ICON(icons[i], i % 2 ? 'violet' : 'cyan'), x: x + 0.25, y: y + 0.22, w: 0.5, h: 0.5 });
    s.addText(num, { x: x + 2.0, y: y + 0.15, w: 0.7, h: 0.5, fontFace: H, fontSize: 24, bold: true, color: C.line, align: 'right', margin: 0 });
    s.addText(name, { x: x + 0.25, y: y + 0.78, w: 2.5, h: 0.38, fontFace: H, fontSize: 18, bold: true, color: C.text, margin: 0 });
    s.addText(lines[i], { x: x + 0.25, y: y + 1.12, w: 2.5, h: 0.42, fontFace: B, fontSize: 11.5, color: C.soft, margin: 0, valign: 'top' });
    link(s, x, y, 2.85, 1.6, DIV[i + 1], `Go to ${name}`);
  });
}

// 3. Section 1 ---------------------------------------------------------------
divider(1, 'What AirEyes does, who uses it, and what we found in the old app.', 'globe');

// 4. Users
{
  const s = base(1);
  title(s, 1, 'Who uses AirEyes');
  const a = [
    ['heart-pulse', C.cyan, 'Patient', 'Air quality now and later, symptom journal, AI helper, planners, shares chosen data with a doctor.'],
    ['stethoscope', C.violet, 'Verified doctor', 'Sees only what the patient approved, in read only form. Reads shared reports.'],
    ['user-cog', C.amber, 'Administrator', 'Checks doctor applications, manages accounts, watches security events.'],
    ['users', C.mint, 'Moderator', 'Reviews reported community posts. Cannot see any health data.'],
  ];
  a.forEach(([ic, col, h, d], i) => card(s, 0.5 + (i % 2) * 4.55, 1.4 + Math.floor(i / 2) * 1.85, 4.35, 1.65, ic, col, h, d, { size: 15 }));
  s.addNotes('Four roles from our SRS. The patient owns the health data. Everyone else gets the minimum they need.');
}

// 5. Old app
{
  const s = base(1);
  title(s, 1, 'What was wrong with the old app');
  stat(s, 0.5, 1.3, 2.1, '16', 'weaknesses found', C.amber);
  stat(s, 2.75, 1.3, 2.1, '3', 'critical ones', C.rose);
  stat(s, 5.0, 1.3, 2.2, '598', 'users with password hashes exposed', C.rose);
  stat(s, 7.35, 1.3, 2.2, '30', 'libraries with known bugs', C.amber);
  iconList(s, [
    ['key-round', 'Secret keys were saved in the public code', C.rose],
    ['ban', 'The server trusted whoever the browser said the user was', C.rose],
    ['database', 'The database was open: anyone could download all users', C.rose],
    ['lock', 'No lockout, no MFA (Multi Factor Authentication), no audit log', C.amber],
  ], 0.5, 2.85, 9, { gap: 0.55 });
  s.addNotes('The old app is still online, unchanged, so we can show the difference live.');
}

// 6. Section 2 ---------------------------------------------------------------
divider(2, 'What we protect, and what could go wrong.', 'triangle-alert');

// 7. CIA
{
  const s = base(2);
  title(s, 2, 'What we protect: 12 assets, rated by CIA');
  const cols = [
    ['eye-off', C.cyan, 'Confidentiality', 'Keep it secret', ['Health records and reports', 'Location history', 'Passwords and keys', 'Doctor documents']],
    ['file-check-2', C.violet, 'Integrity', 'Keep it correct', ['Report stays as approved', 'Nobody raises their own role', 'Audit log cannot be changed', 'Air data never made up']],
    ['activity', C.mint, 'Availability', 'Keep it working', ['Attackers cannot lock users out', 'Limits on sign in and AI', 'Encrypted nightly backups', 'Alerts keep running']],
  ];
  cols.forEach(([ic, col, h, sub, pts], i) => {
    const x = 0.5 + i * 3.05;
    panel(s, x, 1.4, 2.85, 3.6, col);
    s.addImage({ path: ICON(ic, HEX2NAME[col]), x: x + 0.25, y: 1.6, w: 0.5, h: 0.5 });
    s.addText(h, { x: x + 0.9, y: 1.55, w: 1.9, h: 0.38, fontFace: H, fontSize: 18, bold: true, color: C.text, margin: 0 });
    s.addText(sub, { x: x + 0.9, y: 1.92, w: 1.9, h: 0.3, fontFace: B, fontSize: 12, color: col, margin: 0 });
    s.addText(pts.map((t, j) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: j < pts.length - 1 } })), { x: x + 0.25, y: 2.45, w: 2.45, h: 2.4, fontFace: B, fontSize: 14, color: C.soft, margin: 0, valign: 'top', paraSpaceAfter: 8 });
  });
  s.addNotes('CIA means Confidentiality, Integrity and Availability. The full asset register is in Deliverable 1.');
}

// 8. Threats
{
  const s = base(2);
  title(s, 2, 'Biggest threats, before and after');
  const rows = [
    ['Guessing or stealing passwords', 25, 4], ['Reading health data without permission', 20, 5], ['Stealing a session', 16, 6],
    ['Tricking the AI helper', 16, 6], ['Weak or old passwords', 16, 4], ['Database or backup stolen', 15, 4], ['A fake doctor gets in', 15, 6],
  ];
  const sev = (v) => (v >= 15 ? C.rose : v >= 10 ? C.amber : v >= 5 ? C.violet : C.mint);
  const hdr = { bold: true, color: C.cyan, fill: { color: C.panel }, fontFace: H, fontSize: 14 };
  s.addTable([
    [{ text: 'Threat', options: hdr }, { text: 'Before', options: { ...hdr, align: 'center' } }, { text: 'After', options: { ...hdr, align: 'center' } }],
    ...rows.map(([t, a, b]) => [{ text: t }, { text: String(a), options: { color: sev(a), bold: true, align: 'center', fontFace: H, fontSize: 18 } }, { text: String(b), options: { color: sev(b), bold: true, align: 'center', fontFace: H, fontSize: 18 } }]),
  ], { x: 0.5, y: 1.35, w: 6.2, colW: [4.2, 1, 1], fontFace: B, fontSize: 14, color: C.text, fill: { color: C.bg }, border: { type: 'solid', color: C.line, pt: 0.75 }, rowH: 0.43, valign: 'middle' });
  panel(s, 7.0, 1.35, 2.5, 3.45, C.cyan);
  s.addImage({ path: ICON('target', 'cyan'), x: 7.25, y: 1.55, w: 0.5, h: 0.5 });
  s.addText('Risk = likelihood x impact, each from 1 to 5.', { x: 7.25, y: 2.15, w: 2.1, h: 0.8, fontFace: B, fontSize: 14, color: C.soft, margin: 0, valign: 'top' });
  s.addText([{ text: '15+ Critical', options: { color: C.rose, breakLine: true } }, { text: '10 to 14 High', options: { color: C.amber, breakLine: true } }, { text: '5 to 9 Medium', options: { color: C.violet, breakLine: true } }, { text: 'Below 5 Low', options: { color: C.mint } }], { x: 7.25, y: 3.0, w: 2.1, h: 1.6, fontFace: H, fontSize: 15, bold: true, margin: 0, valign: 'top', paraSpaceAfter: 4 });
  s.addNotes('23 threats in the full register. After the controls, nothing is High or Critical.');
}

// 9. Section 3 ---------------------------------------------------------------
divider(3, 'Who can see what, and why the database has the final say.', 'layers');

// 10. Model
{
  const s = base(3);
  title(s, 3, 'Three layers decide who sees what');
  card(s, 0.5, 1.4, 2.9, 2.05, 'user-cog', C.cyan, 'Role check', 'RBAC (Role Based Access Control): your role decides what kind of action you may try.');
  card(s, 3.55, 1.4, 2.9, 2.05, 'heart-pulse', C.violet, 'Patient choice', 'The patient lets one doctor see chosen data until a chosen date. It can be taken back.');
  card(s, 6.6, 1.4, 2.9, 2.05, 'database', C.mint, 'Database rules', 'RLS (Row Level Security) on every table. A buggy page still cannot leak a row.');
  panel(s, 0.5, 3.65, 9, 1.3, C.cyan);
  s.addText('A doctor sees a patient\'s data only if:', { x: 0.75, y: 3.73, w: 8.5, h: 0.4, fontFace: H, fontSize: 16, bold: true, color: C.cyan, margin: 0 });
  s.addText('the doctor is verified, the patient approved an active link, the data type is included, the link has not ended, and the patient gave consent.', { x: 0.75, y: 4.13, w: 8.5, h: 0.75, fontFace: B, fontSize: 15, color: C.text, margin: 0, valign: 'top' });
  s.addNotes('This rule is the database function app.doctor_can_read(). Administrators have no rule on health tables at all, so they always get zero rows.');
}

// 11. Reports
{
  const s = base(3);
  title(s, 3, 'How a doctor report stays safe');
  const st = [['eye-off', 'Patient previews the report'], ['file-lock', 'Encrypted copy and SHA-256 hash saved'], ['stethoscope', 'Shared with one verified doctor only'], ['database', 'Database lets only that doctor read it'], ['hash', 'Hash checked again on every read'], ['scroll-text', 'Every view is logged, sharing can be cancelled']];
  iconList(s, st.map(([i, t]) => [i, t]), 0.5, 1.4, 4.6, { gap: 0.6, size: 15 });
  image(s, '21-doctor-reads-shared-report', 5.2, 1.45, 4.3);
  s.addText('A changed byte fails the hash check, so the report is refused.', { x: 5.2, y: 4.45, w: 4.3, h: 0.4, fontFace: B, fontSize: 13, italic: true, color: C.muted, margin: 0 });
  s.addNotes('SHA-256 means Secure Hash Algorithm, 256 bit. Each PDF has a watermark with the viewer and the time.');
}

// 12. Section 4 --------------------------------------------------------------
divider(4, 'Five controls, each one aimed at a real threat.', 'shield-check');

// 13. Request checks
{
  const s = base(4);
  title(s, 4, 'Every request passes nine checks');
  const steps = [['lock', 'HTTPS and headers'], ['timer', 'Rate limits'], ['radar', 'Attack filter'], ['key-round', 'Token check'], ['fingerprint', 'MFA for staff'], ['user-cog', 'Role check'], ['list-checks', 'Input check'], ['database', 'Database rules'], ['scroll-text', 'Audit log']];
  steps.forEach(([ic, t], i) => {
    const row = Math.floor(i / 5); const col = i % 5;
    const x = 0.5 + col * 1.85; const y = 1.45 + row * 1.75;
    const colr = row ? C.violet : C.cyan;
    panel(s, x, y, 1.6, 1.35);
    s.addShape(pres.shapes.RECTANGLE, { x, y, w: 1.6, h: 0.05, fill: { color: colr }, line: { type: 'none' } });
    s.addImage({ path: ICON(ic, HEX2NAME[colr]), x: x + 0.55, y: y + 0.2, w: 0.5, h: 0.5 });
    s.addText(t, { x: x + 0.05, y: y + 0.78, w: 1.5, h: 0.5, fontFace: B, fontSize: 14, bold: true, color: C.text, align: 'center', valign: 'middle', margin: 0 });
    s.addText(String(i + 1), { x: x + 0.05, y: y + 0.08, w: 0.35, h: 0.3, fontFace: H, fontSize: 12, bold: true, color: C.muted, margin: 0 });
    if (col < 4 && i < 8) s.addShape(pres.shapes.LINE, { x: x + 1.62, y: y + 0.68, w: 0.21, h: 0, line: { color: C.muted, width: 1.5, endArrowType: 'triangle' } });
  });
  s.addShape(pres.shapes.LINE, { x: 8.7, y: 2.8, w: 0, h: 0.4, line: { color: C.muted, width: 1.5 } });
  s.addShape(pres.shapes.LINE, { x: 1.3, y: 3.0, w: 7.4, h: 0, line: { color: C.muted, width: 1.5 } });
  s.addShape(pres.shapes.LINE, { x: 1.3, y: 3.0, w: 0, h: 0.2, line: { color: C.muted, width: 1.5, endArrowType: 'triangle' } });
  panel(s, 7.9, 3.2, 1.6, 1.35, C.rose);
  s.addImage({ path: ICON('ban', 'rose'), x: 8.45, y: 3.35, w: 0.45, h: 0.45 });
  s.addText('Any check fails: refused and logged', { x: 7.98, y: 3.85, w: 1.45, h: 0.62, fontFace: B, fontSize: 12, color: C.text, align: 'center', margin: 0 });
  s.addNotes('HTTPS means HyperText Transfer Protocol Secure. If one layer fails, the next one still protects the data. This is defence in depth.');
}

// 14. Five controls
{
  const s = base(4);
  title(s, 4, 'Five controls and the threats they stop');
  const K = [
    ['fingerprint', C.cyan, 'C1 Strong sign in', 'Lock after 3 wrong tries, unlock by email code, MFA. Stops password guessing.'],
    ['database', C.violet, 'C2 Access rules', 'Role checks and 70 RLS rules. Stops reading data without permission.'],
    ['file-lock', C.mint, 'C3 Encryption', 'AES encryption and report hashes. Stops data theft and changed reports.'],
    ['key-round', C.amber, 'C4 Safe sessions', '15 minute tokens that change on refresh. Stops stolen sessions.'],
    ['siren', C.rose, 'C5 Detection', 'Attack filter, locked audit log, email alerts. Catches what gets through.'],
  ];
  K.forEach(([ic, col, h, b], i) => {
    const x = 0.5 + (i % 3) * 3.05; const y = 1.4 + Math.floor(i / 3) * 1.85;
    card(s, x, y, 2.85, 1.7, ic, col, h, b, { headSize: 16, size: 13.5 });
  });
  panel(s, 6.6, 3.25, 2.9, 1.7, C.cyan);
  s.addText([{ text: 'Defence in depth', options: { bold: true, color: C.cyan, fontFace: H, fontSize: 17, breakLine: true } }, { text: 'Each layer still holds if the one before it fails. No risk stays above Medium.', options: { color: C.soft, fontSize: 14 } }], { x: 6.85, y: 3.4, w: 2.5, h: 1.45, fontFace: B, margin: 0, valign: 'top' });
}

// 15. Passwords
{
  const s = base(4);
  title(s, 4, 'Passwords: expiry, lockout and self unlock');
  iconList(s, [
    ['list-checks', 'At least 12 characters, checked against leaked lists'],
    ['timer', 'Must be changed every 90 days'],
    ['lock', 'Locks on the 3rd wrong try: 1, 2, 4, 8 minutes'],
    ['mail', 'Owner unlocks at once with an emailed code'],
    ['shield-check', 'So an attacker cannot keep you locked out'],
  ], 0.5, 1.4, 4.6, { gap: 0.66, size: 15 });
  image(s, '02-lockout-after-3-attempts', 5.2, 1.45, 4.3);
  s.addText('Screenshot from the live app after 3 wrong passwords', { x: 5.2, y: 4.45, w: 4.3, h: 0.4, fontFace: B, fontSize: 13, italic: true, color: C.muted, margin: 0 });
}

// 16. MFA and sessions
{
  const s = base(4);
  title(s, 4, 'Second sign in step and safe sessions');
  iconList(s, [
    ['smartphone', 'Code from an authenticator app (TOTP)'],
    ['user-cog', 'Required for doctors and staff'],
    ['timer', 'Sign in token lasts only 15 minutes'],
    ['key-round', 'Refresh token changes on every use'],
    ['siren', 'A reused old token ends the whole session'],
  ], 0.5, 1.4, 4.6, { gap: 0.66, size: 15 });
  image(s, '12-mfa-challenge', 5.2, 1.45, 4.3);
  s.addText('TOTP means Time based One Time Password', { x: 5.2, y: 4.45, w: 4.3, h: 0.4, fontFace: B, fontSize: 13, italic: true, color: C.muted, margin: 0 });
  s.addNotes('The token is JWT (JSON Web Token), kept only in memory. CSRF (Cross Site Request Forgery) protection is on the refresh call.');
}

// 17. Section 5 --------------------------------------------------------------
divider(5, 'Three controls tested on the real app, with real requests.', 'radar');

// 18. Demo results
{
  const s = base(5);
  title(s, 5, 'Demonstration results');
  stat(s, 0.5, 1.2, 2.2, '54/54', 'demo checks passed', C.mint);
  stat(s, 2.8, 1.2, 2.2, '43/43', 'automated tests passed', C.mint);
  stat(s, 5.1, 1.2, 2.2, '11', 'kinds of security event', C.cyan);
  stat(s, 7.4, 1.2, 2.2, '0', 'known library bugs', C.cyan);
  const cols = [
    ['fingerprint', C.cyan, 'A. Passwords', 'Weak ones refused. 3rd try locks. Owner unlocks by email.'],
    ['database', C.violet, 'B. Access', 'Doctor without a link gets 0 rows, even with direct SQL.'],
    ['siren', C.rose, 'C. Detection', 'Attacks blocked and logged. Changed audit row caught.'],
  ];
  cols.forEach(([ic, col, h, b], i) => card(s, 0.5 + i * 3.05, 2.75, 2.85, 2.2, ic, col, h, b, { size: 14 }));
  s.addNotes('The script demo-d5.js sends real requests and SQL to a fresh test database built from the live setup. SQL means Structured Query Language.');
}

// 19. Patient decides
{
  const s = base(5);
  title(s, 5, 'The patient decides what the doctor sees');
  image(s, '18-patient-approve-scope', 0.5, 1.45, 4.3);
  image(s, '19-doctor-scoped-patient-view', 5.2, 1.45, 4.3);
  s.addText('Patient chooses the data and end date', { x: 0.5, y: 4.45, w: 4.3, h: 0.4, fontFace: B, fontSize: 14, color: C.soft, align: 'center', margin: 0 });
  s.addText('Doctor sees only that, read only', { x: 5.2, y: 4.45, w: 4.3, h: 0.4, fontFace: B, fontSize: 14, color: C.soft, align: 'center', margin: 0 });
}

// 20. Section 6 --------------------------------------------------------------
divider(6, 'What is still left, who did what, and what we learned.', 'flag');

// 21. Limitations
{
  const s = base(6);
  title(s, 6, 'Honest limits and what we do about them');
  const L = [
    ['key-round', C.amber, 'Keys sit in hosting settings', 'Keys have versions so they can be changed. A key vault is future work.'],
    ['stethoscope', C.amber, 'Doctors can copy data', 'Limited data, end dates, watermarks, logs and cancel.'],
    ['mail', C.violet, 'Email is the unlock path', 'Doctors and staff must still use MFA.'],
    ['bot', C.violet, 'AI safety is not perfect', 'Output filter, safe fallback answers, no diagnosis.'],
  ];
  L.forEach(([ic, col, h, b], i) => card(s, 0.5 + (i % 2) * 4.55, 1.4 + Math.floor(i / 2) * 1.85, 4.35, 1.65, ic, col, h, b, { size: 14.5, headSize: 17 }));
}

// 22. Team
{
  const s = base(6);
  title(s, 6, 'Team and conclusion');
  const t = [['M. Mohid Mughal (lead)', 'Design, sign in security, hosting, D6'], ['Sabahat ul Hasan', 'Assets and risks, admin screens, D1 and D2'], ['Ahmed Javed', 'Sessions, headers, attack filter, D4'], ['Daniyal Munib', 'Database rules and encryption, D3'], ['Ahmed Zaheer', 'Linking, reports, tests, D5']];
  t.forEach(([nm, r], i) => {
    const y = 1.35 + i * 0.5;
    s.addImage({ path: ICON('user', i % 2 ? 'violet' : 'cyan'), x: 0.5, y: y + 0.06, w: 0.3, h: 0.3 });
    s.addText(nm, { x: 0.95, y, w: 3.0, h: 0.42, fontFace: H, fontSize: 16, bold: true, color: C.text, margin: 0, valign: 'middle' });
    s.addText(r, { x: 4.0, y, w: 5.5, h: 0.42, fontFace: B, fontSize: 14, color: C.soft, margin: 0, valign: 'middle' });
  });
  panel(s, 0.5, 4.0, 9, 0.95, C.cyan);
  s.addText('Every trust decision now happens on the server, and for health data inside the database. Every threat has a control, and every control has a test.', { x: 0.75, y: 4.05, w: 8.6, h: 0.85, fontFace: B, fontSize: 15, italic: true, color: C.text, margin: 0, valign: 'middle' });
}

// 23. Thank you
{
  const s = base(0);
  s.addImage({ path: ICON('shield-check', 'cyan'), x: 4.4, y: 0.8, w: 1.2, h: 1.2 });
  s.addText('Thank you', { x: 0.5, y: 2.1, w: 9, h: 0.9, fontFace: H, fontSize: 48, bold: true, color: C.text, align: 'center', margin: 0 });
  s.addText('Questions are welcome', { x: 0.5, y: 3.0, w: 9, h: 0.5, fontFace: B, fontSize: 20, color: C.soft, align: 'center', margin: 0 });
  s.addText('Live app: aireyes-is-web.vercel.app', { x: 0.5, y: 3.8, w: 9, h: 0.4, fontFace: B, fontSize: 15, color: C.cyan, align: 'center', margin: 0 });
  s.addText('Back to agenda', { x: 4.0, y: 4.5, w: 2.0, h: 0.42, fontFace: H, fontSize: 14, bold: true, color: C.bg, fill: { color: C.cyan }, align: 'center', valign: 'middle', margin: 0 });
  link(s, 4.0, 4.5, 2.0, 0.42, AGENDA, 'Back to the agenda');
}

if (n !== 23) throw new Error(`expected 23 slides, built ${n}`);
pres.writeFile({ fileName: path.join(__dirname, 'Aireyes_Security_Project.pptx') }).then((f) => console.log('wrote', f));
