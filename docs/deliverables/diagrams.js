// Draws the report diagrams in plain black and white (classic UML and
// flowchart notation: square boxes, ovals for start and end, diamonds for
// decisions, stick figures for actors, dashed lifelines) and saves them as
// PNG files in docs/deliverables/img. Run: node docs/deliverables/diagrams.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'img');
fs.mkdirSync(OUT, { recursive: true });

const FONT = "'Liberation Sans', Arial, Helvetica, sans-serif";
const SW = 1.3; // stroke width
const LH = 15; // line height

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Text block centred on (cx, cy). Lines starting with "*" are bold, with "_" italic.
function text(cx, cy, lines, o = {}) {
  const arr = Array.isArray(lines) ? lines : String(lines).split('\n');
  const size = o.size || 13;
  const lh = o.lh || LH;
  const top = cy - ((arr.length - 1) * lh) / 2 + size * 0.35;
  return arr.map((l, i) => {
    let t = l; let w = o.bold ? 'bold' : 'normal'; let st = 'normal';
    if (t.startsWith('*')) { t = t.slice(1); w = 'bold'; }
    if (t.startsWith('_')) { t = t.slice(1); st = 'italic'; }
    return `<text x="${cx}" y="${top + i * lh}" text-anchor="${o.anchor || 'middle'}" font-size="${size}" font-weight="${w}" font-style="${st}">${esc(t)}</text>`;
  }).join('');
}
const rect = (x, y, w, h, lines, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#000" stroke-width="${o.sw || SW}" ${o.dash ? 'stroke-dasharray="6 4"' : ''}/>${lines ? text(x + w / 2, y + h / 2, lines, o) : ''}`;
const oval = (cx, cy, rx, ry, lines, o = {}) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#fff" stroke="#000" stroke-width="${SW}"/>${text(cx, cy, lines, o)}`;
const diamond = (cx, cy, w, h, lines, o = {}) => `<polygon points="${cx},${cy - h / 2} ${cx + w / 2},${cy} ${cx},${cy + h / 2} ${cx - w / 2},${cy}" fill="#fff" stroke="#000" stroke-width="${SW}"/>${text(cx, cy, lines, { size: 12, lh: 14, ...o })}`;
const label = (x, y, t, o = {}) => {
  const size = o.size || 12;
  const w = String(t).length * size * 0.52 + 8;
  const ax = o.anchor === 'start' ? x : o.anchor === 'end' ? x - w : x - w / 2;
  return `${o.bg === false ? '' : `<rect x="${ax}" y="${y - size * 0.8}" width="${w}" height="${size * 1.15}" fill="#fff"/>`}<text x="${o.anchor === 'start' ? x + 4 : o.anchor === 'end' ? x - 4 : x}" y="${y}" text-anchor="${o.anchor || 'middle'}" font-size="${size}" font-style="${o.italic ? 'italic' : 'normal'}">${esc(t)}</text>`;
};
// Polyline with an arrow head. head: 'filled' | 'open' | 'none'
function line(pts, o = {}) {
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
  const head = o.head || 'filled';
  const m = head === 'none' ? '' : `marker-end="url(#${head})"`;
  return `<path d="${d}" fill="none" stroke="#000" stroke-width="${SW}" ${o.dash ? 'stroke-dasharray="6 4"' : ''} ${m}/>`;
}
function actor(cx, top, name) {
  const y = top;
  return `<circle cx="${cx}" cy="${y + 9}" r="9" fill="#fff" stroke="#000" stroke-width="${SW}"/>
  <line x1="${cx}" y1="${y + 18}" x2="${cx}" y2="${y + 44}" stroke="#000" stroke-width="${SW}"/>
  <line x1="${cx - 15}" y1="${y + 27}" x2="${cx + 15}" y2="${y + 27}" stroke="#000" stroke-width="${SW}"/>
  <line x1="${cx}" y1="${y + 44}" x2="${cx - 13}" y2="${y + 62}" stroke="#000" stroke-width="${SW}"/>
  <line x1="${cx}" y1="${y + 44}" x2="${cx + 13}" y2="${y + 62}" stroke="#000" stroke-width="${SW}"/>
  ${text(cx, y + 78, name)}`;
}
function cylinder(x, y, w, h, lines) {
  const ry = 9;
  return `<path d="M${x},${y + ry} L${x},${y + h - ry} A${w / 2},${ry} 0 0 0 ${x + w},${y + h - ry} L${x + w},${y + ry}" fill="#fff" stroke="#000" stroke-width="${SW}"/>
  <ellipse cx="${x + w / 2}" cy="${y + ry}" rx="${w / 2}" ry="${ry}" fill="#fff" stroke="#000" stroke-width="${SW}"/>
  ${text(x + w / 2, y + h / 2 + 6, lines)}`;
}
// UML node (3D box) with a title at the top.
function node(x, y, w, h, title) {
  const d = 10;
  return `<polygon points="${x},${y} ${x + d},${y - d} ${x + w + d},${y - d} ${x + w + d},${y + h - d} ${x + w},${y + h} ${x + w},${y}" fill="#fff" stroke="#000" stroke-width="${SW}"/>
  <line x1="${x + w}" y1="${y}" x2="${x + w + d}" y2="${y - d}" stroke="#000" stroke-width="${SW}"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#000" stroke-width="${SW}"/>
  ${text(x + w / 2, y + 16, `*${title}`)}`;
}
// Dashed boundary with a label in the top left corner.
const zone = (x, y, w, h, name) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#000" stroke-width="1" stroke-dasharray="7 4"/><text x="${x + 8}" y="${y + 16}" font-size="12" font-style="italic">${esc(name)}</text>`;
// UML note with a folded corner.
function noteBox(x, y, w, h, lines) {
  const f = 12;
  return `<polygon points="${x},${y} ${x + w - f},${y} ${x + w},${y + f} ${x + w},${y + h} ${x},${y + h}" fill="#fff" stroke="#000" stroke-width="${SW}"/>
  <polyline points="${x + w - f},${y} ${x + w - f},${y + f} ${x + w},${y + f}" fill="none" stroke="#000" stroke-width="${SW}"/>
  ${text(x + w / 2, y + h / 2, lines, { size: 12, lh: 14 })}`;
}
const defs = `<defs>
<marker id="filled" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#000"/></marker>
<marker id="open" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L10,5 L0,10" fill="none" stroke="#000" stroke-width="1.3"/></marker>
</defs>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}"><rect width="${w}" height="${h}" fill="#fff"/>${defs}${body}</svg>`;

// point on the edge of an ellipse in the direction of (px, py)
function ellEdge(cx, cy, rx, ry, px, py) {
  const dx = px - cx; const dy = py - cy;
  const t = 1 / Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2);
  return [cx + dx * t, cy + dy * t];
}

const diagrams = {};

// ---------------------------------------------------------------- use cases (D1)
diagrams.usecase = (() => {
  const W = 980; const H = 400;
  const left = [['Sign up and sign in', ['P']], ['Check air quality and forecast', ['P']], ['Keep a symptom journal', ['P']], ['Link with a doctor and\nchoose what to share', ['P']], ['Build and share a\nconsultation report', ['P']]];
  const right = [['View shared patient\ndata (read only)', ['D']], ['Sign in with a second\nstep (MFA)', ['D', 'A', 'M']], ['Verify doctor\napplications', ['A']], ['Manage users and\nsecurity events', ['A']], ['Review flagged\ncommunity posts', ['M']]];
  const rx = 118; const ry = 27; const y0 = 80; const gap = 64;
  const cols = [[365, left], [640, right]];
  const actors = { P: [70, 165, 'Patient'], D: [905, 55, 'Doctor'], A: [905, 185, 'Administrator'], M: [905, 300, 'Moderator'] };
  let b = rect(230, 15, 545, 370, null) + text(502, 36, '*AirEyes system');
  cols.forEach(([cx, list]) => list.forEach(([, who], i) => {
    const cy = y0 + i * gap;
    who.forEach((k) => {
      const [ax, ay] = actors[k]; const py = ay + 30;
      const px = k === 'P' ? ax + 22 : ax - 22;
      b += line([[px, py], [k === 'P' ? cx - rx : cx + rx, cy]], { head: 'none' });
    });
  }));
  cols.forEach(([cx, list]) => list.forEach(([t], i) => { b += oval(cx, y0 + i * gap, rx, ry, t, { size: 12.5, lh: 14 }); }));
  Object.values(actors).forEach(([x, y, n]) => { b += actor(x, y, n); });
  return svg(W, H, b);
})();

// ---------------------------------------------------------------- deployment (D1)
diagrams.deployment = (() => {
  let b = '';
  b += zone(10, 10, 230, 330, 'Untrusted zone');
  b += zone(260, 10, 360, 330, 'Trusted zone (Vercel)');
  b += zone(640, 10, 280, 330, 'Trusted zone (Supabase) and outside services');
  b += node(30, 60, 180, 140, 'User device');
  b += rect(50, 95, 140, 85, 'Web browser\nrunning the\nAirEyes app (PWA)');
  b += actor(120, 228, 'User');
  b += line([[120, 228], [120, 202]]);
  b += node(280, 60, 315, 265, 'Vercel hosting');
  b += rect(300, 95, 120, 55, 'Static web files');
  b += rect(440, 95, 135, 130, '*API server\n(Express, /v1)\n\nall security\nchecks run here');
  b += rect(440, 255, 135, 50, 'Scheduled jobs');
  b += line([[507, 255], [507, 227]]);
  b += label(507, 244, 'secret key', { size: 11 });
  b += node(660, 60, 240, 150, 'Supabase');
  b += cylinder(690, 92, 180, 105, '*PostgreSQL database\nprivate schema "app"\nRLS on every table');
  b += node(660, 250, 240, 75, 'Outside services');
  b += text(780, 296, 'Air data, maps, AI and email\n(reached over HTTPS)', { size: 12, lh: 14 });
  // connections
  b += line([[190, 122], [298, 122]]); b += label(244, 117, 'HTTPS', { size: 11 });
  b += line([[190, 165], [438, 165]]); b += label(320, 160, 'HTTPS, token and CSRF check', { size: 11 });
  b += line([[575, 140], [688, 140]]); b += label(632, 135, 'TLS', { size: 11 });
  b += line([[575, 200], [620, 200], [620, 290], [658, 290]]);
  return svg(930, 350, b);
})();

// ---------------------------------------------------------------- risk method flowchart (D2)
diagrams.riskflow = (() => {
  let b = '';
  const x = 230;
  b += oval(x, 30, 70, 20, 'Start');
  b += line([[x, 50], [x, 72]]);
  b += rect(x - 130, 72, 260, 40, 'List the assets (Deliverable 1)');
  b += line([[x, 112], [x, 134]]);
  b += rect(x - 130, 134, 260, 40, 'Find threats for each asset (STRIDE)');
  b += line([[x, 174], [x, 196]]);
  b += rect(x - 130, 196, 260, 40, 'Give likelihood and impact (1 to 5)');
  b += line([[x, 236], [x, 258]]);
  b += rect(x - 130, 258, 260, 40, 'Risk score = likelihood x impact');
  b += line([[x, 298], [x, 318]]);
  b += diamond(x, 360, 190, 84, 'Score 10\nor more?');
  b += line([[x, 402], [x, 430]]); b += label(x + 14, 420, 'Yes', { anchor: 'start', bg: false });
  b += rect(x - 130, 430, 260, 46, 'Choose a strategy: mitigate,\ntransfer or avoid (Deliverable 4)');
  b += line([[x + 95, 360], [520, 360], [520, 430]]); b += label(440, 353, 'No', { bg: false });
  b += rect(430, 430, 180, 46, 'Accept the risk\nand monitor it');
  b += line([[x, 476], [x, 500]]);
  b += line([[520, 476], [520, 520], [x + 130, 520]]);
  b += rect(x - 130, 500, 260, 40, 'Record in the threat register');
  b += line([[x, 540], [x, 562]]);
  b += oval(x, 582, 70, 20, 'End');
  return svg(630, 610, b);
})();

// ---------------------------------------------------------------- access decision flowchart (D3)
diagrams.accessflow = (() => {
  let b = '';
  const x = 250; const rx = 600; // main column and refusal column
  const yes = (y) => label(x + 12, y, 'Yes', { anchor: 'start', bg: false });
  const no = (xx, y) => label(xx, y, 'No', { bg: false });
  b += oval(x, 30, 150, 22, 'Doctor asks for patient data');
  b += line([[x, 52], [x, 78]]);
  b += diamond(x, 125, 250, 92, 'Token valid and\nsession still active?');
  b += line([[x + 125, 125], [rx - 110, 125]]); b += no(x + 160, 118);
  b += rect(rx - 110, 105, 220, 40, 'Refuse: 401, sign in again');
  b += line([[x, 171], [x, 198]]); b += yes(190);
  b += diamond(x, 245, 250, 92, 'Role allowed this\naction? (RBAC)');
  b += line([[x + 125, 245], [rx - 110, 245]]); b += no(x + 160, 238);
  b += rect(rx - 110, 225, 220, 40, 'Refuse: 403, forbidden');
  b += line([[x, 291], [x, 318]]); b += yes(310);
  b += diamond(x, 365, 250, 92, 'Doctor verified and\nsigned in with MFA?');
  b += line([[x + 125, 365], [rx - 110, 365]]); b += no(x + 160, 358);
  b += rect(rx - 110, 345, 220, 40, 'Refuse: 403, not verified');
  b += line([[x, 411], [x, 438]]); b += yes(430);
  b += rect(x - 150, 438, 300, 48, 'Database runs the query as the limited\nrole aireyes_app with this user and role');
  b += line([[x, 486], [x, 512]]);
  b += diamond(x, 572, 300, 120, 'RLS: patient approved an\nactive link, category is in\nscope, link not expired\nand consent given?');
  b += line([[x + 150, 572], [rx - 110, 572]]); b += no(x + 180, 565);
  b += rect(rx - 110, 550, 220, 44, 'Return zero rows\n(nothing is shown)');
  b += line([[x, 632], [x, 658]]); b += yes(650);
  b += rect(x - 150, 658, 300, 40, 'Return only the allowed rows');
  b += line([[x, 698], [x, 722]]);
  b += rect(x - 150, 722, 300, 40, 'Write who read what in the audit log');
  b += line([[x, 762], [x, 786]]);
  b += oval(x, 806, 60, 20, 'End');
  return svg(730, 835, b);
})();

// ---------------------------------------------------------------- report sharing sequence (D3)
diagrams.reportseq = (() => {
  const P = { pat: 60, br: 215, api: 395, db: 690, doc: 870 };
  const top = 20; const lifeTop = 112;
  let b = '';
  b += actor(P.pat, top, 'Patient');
  b += rect(P.br - 60, top + 25, 120, 40, 'Browser');
  b += rect(P.api - 65, top + 25, 130, 40, 'API server');
  b += rect(P.db - 60, top + 25, 120, 40, 'Database');
  b += actor(P.doc, top, 'Doctor');
  let life = '';
  let y = lifeTop + 28;
  const msg = (a, z, t, o = {}) => {
    const x1 = P[a]; const x2 = P[z];
    let s = '';
    if (a === z) {
      s = line([[x1, y], [x1 + 40, y], [x1 + 40, y + 16], [x1 + 2, y + 16]]) + label(x1 + 46, y + 4, t, { anchor: 'start', size: 11.5 });
      y += 40; return s;
    }
    const lx = o.lx || (Math.max(x1, x2) === P.doc ? (P.api + P.db) / 2 : (x1 + x2) / 2);
    s = line([[x1, y], [x2 + (x2 > x1 ? -1 : 1), y]], { dash: o.ret, head: o.ret ? 'open' : 'filled' }) + label(lx, y - 6, t, { size: 11.5 });
    y += 34; return s;
  };
  b += msg('pat', 'br', '1. build report');
  b += msg('br', 'api', '2. preview request');
  b += msg('api', 'db', '3. read own rows (RLS)');
  b += msg('api', 'api', '4. encrypt copy, make SHA-256 hash');
  b += msg('api', 'db', '5. save report and hash');
  b += msg('api', 'br', '6. preview shown', { ret: true });
  b += msg('pat', 'br', '7. share with one doctor');
  b += msg('br', 'api', '8. share request');
  b += msg('api', 'db', '9. check active link with REPORTS scope');
  b += msg('api', 'db', '10. save share, write audit row');
  b += msg('doc', 'api', '11. open report');
  b += msg('api', 'db', '12. read report (RLS: only this doctor)');
  b += msg('api', 'api', '13. check the hash again');
  // alt fragment
  const fx = P.api - 150; const fw = P.doc - fx + 60; const fy = y - 6;
  b += `<rect x="${fx}" y="${fy}" width="${fw}" height="96" fill="none" stroke="#000" stroke-width="1"/>`;
  b += `<polygon points="${fx},${fy} ${fx + 42},${fy} ${fx + 42},${fy + 12} ${fx + 34},${fy + 20} ${fx},${fy + 20}" fill="#fff" stroke="#000" stroke-width="1"/><text x="${fx + 8}" y="${fy + 15}" font-size="12" font-weight="bold">alt</text>`;
  b += `<text x="${fx + 52}" y="${fy + 15}" font-size="11.5" font-style="italic">[hash matches]</text>`;
  y += 22;
  b += msg('api', 'doc', '14. read only view or watermarked PDF', { ret: true });
  b += `<line x1="${fx}" y1="${y - 8}" x2="${fx + fw}" y2="${y - 8}" stroke="#000" stroke-width="1" stroke-dasharray="5 4"/><text x="${fx + 8}" y="${y + 6}" font-size="11.5" font-style="italic">[hash does not match]</text>`;
  y += 18;
  b += msg('api', 'doc', '15. refused: integrity error', { ret: true });
  y += 10;
  b += msg('api', 'db', '16. write audit row (view or PDF)');
  const H = y + 10;
  Object.values(P).forEach((x) => { life += `<line x1="${x}" y1="${lifeTop}" x2="${x}" y2="${H - 12}" stroke="#000" stroke-width="1" stroke-dasharray="5 4"/>`; });
  return svg(940, H, life + b);
})();

// ---------------------------------------------------------------- request checks (D4)
diagrams.pipeline = (() => {
  let b = '';
  const bw = 150; const bh = 62; const gx = 28;
  const row1 = [['Browser', ''], ['1. HTTPS and\nsecurity headers', 'C4'], ['2. Rate limits', 'C1'], ['3. Attack pattern\nfilter (IDS)', 'C5'], ['4. Token and\nsession check', 'C4']];
  const row2 = [['5. MFA check for\nstaff accounts', 'C1'], ['6. Role permission\ncheck (RBAC)', 'C2'], ['7. Input\nvalidation', 'C4'], ['8. Database rules (RLS)\nand encrypted fields', 'C2, C3'], ['9. Audit log', 'C5']];
  const y1 = 20; const y2 = 150;
  const X = (i) => 15 + i * (bw + gx);
  row1.forEach(([t, c], i) => {
    if (i === 0) { b += actor(X(0) + bw / 2, y1 - 6, ''); b += text(X(0) + bw / 2, y1 + 78, ''); }
    else b += rect(X(i), y1, bw, bh, t);
    if (c) b += label(X(i) + bw / 2, y1 + bh + 16, `[${c}]`, { size: 11, italic: true, bg: false });
    if (i > 0) b += line([[i === 1 ? X(0) + bw / 2 + 25 : X(i - 1) + bw, y1 + bh / 2], [X(i) - 1, y1 + bh / 2]]);
  });
  b += text(X(0) + bw / 2, y1 + 84, 'User request', { size: 12 });
  // row 2 runs right to left so the flow snakes
  const order = row2.slice().reverse(); // drawn left to right: 9,8,7,6,5
  order.forEach(([t, c], i) => {
    b += rect(X(i), y2, bw, bh, t);
    b += label(X(i) + bw / 2, y2 + bh + 16, `[${c}]`, { size: 11, italic: true, bg: false });
    if (i < order.length - 1) b += line([[X(i + 1) - 1, y2 + bh / 2], [X(i) + bw + 1, y2 + bh / 2]]);
  });
  b += line([[X(4) + bw - 22, y1 + bh], [X(4) + bw - 22, y2 - 1]]);
  b += noteBox(15, 262, 430, 46, 'If any check fails, the request is refused and\na security event is written. [Cn] = control number.');
  b += noteBox(470, 262, 415, 46, 'Checks 1 to 7 run in the API server.\nChecks 8 and 9 also hold inside the database.');
  return svg(900, 320, b);
})();

// ---------------------------------------------------------------- lockout flowchart (D5)
diagrams.lockout = (() => {
  let b = '';
  const x = 210;
  b += oval(x, 30, 120, 20, 'User enters a password');
  b += line([[x, 50], [x, 72]]);
  b += diamond(x, 112, 200, 80, 'Account locked\nright now?');
  b += line([[x + 100, 112], [480, 112]]); b += label(x + 128, 105, 'Yes', { bg: false });
  b += rect(480, 90, 250, 44, 'Refuse, even a correct password\n(423 ACCOUNT_LOCKED)');
  b += line([[x, 152], [x, 176]]); b += label(x + 12, 168, 'No', { anchor: 'start', bg: false });
  b += diamond(x, 216, 200, 80, 'Password\ncorrect?');
  b += line([[x + 100, 216], [480, 216]]); b += label(x + 128, 209, 'Yes', { bg: false });
  b += rect(480, 196, 250, 40, 'Clear the failure count, sign in');
  b += line([[x, 256], [x, 280]]); b += label(x + 12, 272, 'No', { anchor: 'start', bg: false });
  b += rect(x - 110, 280, 220, 38, 'Add 1 to the failure count');
  b += line([[x, 318], [x, 340]]);
  b += diamond(x, 380, 200, 80, '3 failures\nin a row?');
  b += line([[x + 100, 380], [480, 380]]); b += label(x + 128, 373, 'No', { bg: false });
  b += rect(480, 360, 250, 40, 'Show error and attempts left');
  b += line([[x, 420], [x, 444]]); b += label(x + 12, 436, 'Yes', { anchor: 'start', bg: false });
  b += rect(x - 140, 444, 280, 46, 'Lock for 1 minute, then 2, 4, 8 ...\n(doubles each time, up to 24 hours)');
  b += line([[x, 490], [x, 512]]);
  b += rect(x - 140, 512, 280, 40, 'Email the owner, log security event');
  b += line([[x, 552], [x, 574]]);
  b += oval(x, 594, 50, 20, 'End');
  b += noteBox(480, 470, 260, 76, 'The real owner can unlock at once\nwith a 6 digit code sent by email.\nThat device is then trusted, so an\nattacker cannot keep them locked out.');
  b += `<line x1="350" y1="478" x2="480" y2="478" stroke="#000" stroke-width="1" stroke-dasharray="5 4"/>`;
  return svg(760, 625, b);
})();

(async () => {
  const br = await chromium.launch();
  const pg = await br.newPage({ deviceScaleFactor: 3 });
  for (const [name, s] of Object.entries(diagrams)) {
    await pg.setContent(`<html><body style="margin:0;background:#fff">${s}</body></html>`);
    await pg.locator('svg').screenshot({ path: path.join(OUT, `${name}.png`) });
  }
  await br.close();
  console.log('diagrams:', Object.keys(diagrams).join(', '));
})();
