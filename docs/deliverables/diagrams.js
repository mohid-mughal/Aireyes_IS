// Renders the report diagrams to PNG (docs/deliverables/img/*.png) with Playwright.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'img');
fs.mkdirSync(OUT, { recursive: true });

const C = { ink: '#14213D', teal: '#0E7C6B', tealL: '#E3F2EF', amber: '#B7791F', amberL: '#FDF3E1', red: '#C53030', redL: '#FDECEC', slate: '#3D4A5C', mist: '#F1F4F7', line: '#94A3B8', green: '#2F855A', greenL: '#E6F4EA' };
const css = `body{margin:0;font-family:Calibri,Carlito,'Segoe UI',Arial,sans-serif;color:${C.ink}}#d{display:inline-block;padding:14px;background:#fff}
.t{font-size:15px;font-weight:700}.s{font-size:12px;fill:${C.slate}}text{font-family:Calibri,Carlito,Arial,sans-serif}`;

function box(x, y, w, h, title, sub, fill = C.mist, stroke = C.line, tc = C.ink) {
  const lines = (sub || '').split('|');
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>
  <text x="${x + w / 2}" y="${y + (sub ? 22 : h / 2 + 5)}" text-anchor="middle" font-size="14" font-weight="700" fill="${tc}">${title}</text>
  ${lines.filter(Boolean).map((l, i) => `<text x="${x + w / 2}" y="${y + 40 + i * 15}" text-anchor="middle" font-size="11.5" fill="${C.slate}">${l}</text>`).join('')}`;
}
const arrow = (x1, y1, x2, y2, label, dash) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.slate}" stroke-width="1.6" marker-end="url(#a)" ${dash ? 'stroke-dasharray="5 4"' : ''}/>${label ? `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" font-size="11" fill="${C.slate}">${label}</text>` : ''}`;
const defs = `<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${C.slate}"/></marker></defs>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs}${body}</svg>`;

const diagrams = {
  // 1. System architecture with trust boundaries (D1)
  architecture: svg(900, 400, `
    <rect x="10" y="30" width="200" height="350" rx="10" fill="none" stroke="${C.amber}" stroke-dasharray="6 4"/>
    <text x="20" y="22" font-size="12" font-weight="700" fill="${C.amber}">Untrusted: user device</text>
    <rect x="250" y="30" width="390" height="350" rx="10" fill="none" stroke="${C.teal}" stroke-dasharray="6 4"/>
    <text x="260" y="22" font-size="12" font-weight="700" fill="${C.teal}">Trusted: Vercel (same origin, HTTPS)</text>
    <rect x="680" y="30" width="210" height="200" rx="10" fill="none" stroke="${C.ink}" stroke-dasharray="6 4"/>
    <text x="690" y="22" font-size="12" font-weight="700" fill="${C.ink}">Trusted: Supabase Postgres</text>
    ${box(30, 60, 160, 140, 'Browser PWA', 'React 19 · access JWT in memory|HttpOnly refresh cookie|service worker: shell only', C.amberL, C.amber)}
    ${box(30, 240, 160, 70, 'Patient · Doctor', 'Admin · Moderator')}
    ${box(270, 60, 160, 90, 'Static app', 'HTML/JS/CSS|CSP, HSTS, frame deny', C.tealL, C.teal)}
    ${box(460, 60, 160, 130, 'Express API /v1', 'rate limit · IDPS|JWT · MFA gate · RBAC|validation · guardrails|AES-GCM · audit', C.tealL, C.teal)}
    ${box(460, 230, 160, 70, 'Scheduled jobs', 'cron secret only', C.tealL, C.teal)}
    ${box(700, 60, 170, 150, 'schema app', 'role aireyes_app|NOBYPASSRLS|70 RLS policies|guard triggers|hash-chained audit', '#E8ECF4', C.ink)}
    ${box(680, 280, 210, 90, 'External services', 'OpenWeather · Open-Meteo · OSRM|Groq / Gemini (de-identified)|Gmail SMTP · HIBP range API', C.mist, C.line)}
    ${arrow(190, 105, 268, 105, 'HTTPS')}
    ${arrow(190, 175, 458, 175)}<text x="325" y="168" text-anchor="middle" font-size="11" fill="${C.slate}">/v1 · Bearer JWT + CSRF</text>
    ${arrow(620, 125, 698, 125, 'TLS')}
    ${arrow(540, 230, 540, 192)}<text x="548" y="215" font-size="11" fill="${C.slate}">cron</text>
    ${arrow(620, 175, 690, 300, '', true)}<text x="672" y="232" font-size="11" fill="${C.slate}">HTTPS</text>
    ${arrow(110, 240, 110, 202)}
  `),

  // 2. Defence-in-depth request pipeline (D4)
  pipeline: svg(900, 250, (() => {
    const steps = [['HTTPS + HSTS', 'C4 · transport'], ['Headers + CSP', 'C4 · browser'], ['Rate limits', 'C1 · abuse'], ['IDPS filter', 'C5 · signatures'], ['JWT verify', 'C4 · alg · kid · exp'], ['MFA gate', 'C1 · privileged'], ['RBAC can()', 'C2 · role'], ['Validation', 'C4 · Zod schemas'], ['RLS policies', 'C2 · C3 encrypted rows'], ['Audit chain', 'C5 · detect + alert']];
    return steps.map(([t, s], i) => {
      const row = Math.floor(i / 5), col = i % 5; const x = 15 + col * 178, y = 30 + row * 115;
      const fill = row ? '#E8ECF4' : C.tealL, st = row ? C.ink : C.teal;
      return `${box(x, y, 150, 70, `${i + 1}. ${t}`, s, fill, st)}${col < 4 ? arrow(x + 150, y + 35, x + 176, y + 35) : ''}`;
    }).join('') + `<path d="M 853 100 Q 880 125 853 140 L 30 140 Q 5 140 15 160" fill="none" stroke="${C.slate}" stroke-width="1.4" stroke-dasharray="4 4"/>
    <text x="15" y="18" font-size="12" font-weight="700" fill="${C.slate}">Every API request passes all ten checks (C1–C5 = the five controls); a failure at any check stops it (fail-safe default).</text>`;
  })()),

  // 3. Access-control model (D4)
  access: svg(900, 380, `
    ${box(20, 30, 170, 70, 'Patient (owner)', 'full access to own rows', C.greenL, C.green)}
    ${box(20, 150, 170, 80, 'Doctor', 'verified + MFA|read-only, scoped', C.tealL, C.teal)}
    ${box(20, 280, 170, 80, 'Admin / Moderator', 'MFA, no policy on|health tables', C.redL, C.red)}
    ${box(270, 105, 220, 140, 'app.doctor_can_read()', 'link ACTIVE and approved|not expired|category in scope|doctor VERIFIED|consent DOCTOR_SHARING', '#E8ECF4', C.ink)}
    ${box(570, 20, 300, 60, 'Health profile + action plan', 'scope PROFILE')}
    ${box(570, 95, 300, 60, 'Exposure + locations', 'scope ENVIRONMENT · precision chosen')}
    ${box(570, 170, 300, 60, 'Symptom journal', 'scope SYMPTOMS')}
    ${box(570, 245, 300, 60, 'Consultation reports', 'scope REPORTS · SHA-256 checked')}
    ${box(570, 320, 300, 50, 'Accounts, counts, audit metadata', '', C.mist)}
    ${arrow(190, 60, 568, 50, 'owner_all')}
    ${arrow(190, 180, 268, 180, 'SELECT')}
    ${arrow(490, 160, 568, 50)}${arrow(490, 175, 568, 125)}${arrow(490, 195, 568, 200)}${arrow(490, 215, 568, 275)}
    ${arrow(190, 330, 568, 345, 'admin console only')}
    <line x1="190" y1="300" x2="520" y2="300" stroke="${C.red}" stroke-width="2" stroke-dasharray="6 4"/>
    <circle cx="538" cy="300" r="14" fill="${C.red}"/><text x="538" y="305" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">✕</text>
    <text x="355" y="292" text-anchor="middle" font-size="12" font-weight="700" fill="${C.red}">health data: no RLS policy, 0 rows (test AC-6)</text>
  `),

  // 4. Data flow of a consultation report (D4)
  reportflow: svg(900, 270, `
    <rect x="10" y="40" width="250" height="215" rx="10" fill="none" stroke="${C.amber}" stroke-dasharray="6 4"/><text x="18" y="32" font-size="12" font-weight="700" fill="${C.amber}">Patient device</text>
    <rect x="290" y="40" width="300" height="215" rx="10" fill="none" stroke="${C.teal}" stroke-dasharray="6 4"/><text x="298" y="32" font-size="12" font-weight="700" fill="${C.teal}">API (trusted)</text>
    <rect x="620" y="40" width="270" height="215" rx="10" fill="none" stroke="${C.amber}" stroke-dasharray="6 4"/><text x="628" y="32" font-size="12" font-weight="700" fill="${C.amber}">Doctor device (uncontrolled after download)</text>
    ${box(30, 60, 210, 60, '1. Preview report', 'patient sees exact content', C.amberL, C.amber)}
    ${box(30, 170, 210, 65, '2. Share to one doctor', 'needs ACTIVE link + REPORTS|expiry, revocable', C.amberL, C.amber)}
    ${box(310, 60, 260, 70, '3. Encrypt + hash', 'AES-256-GCM (AAD=report.content)|SHA-256 stored with snapshot', C.tealL, C.teal)}
    ${box(310, 160, 260, 75, '4. Read: RLS + integrity', 'only named, verified doctor|hash recomputed, else INTEGRITY|view/PDF written to audit chain', C.tealL, C.teal)}
    ${box(640, 60, 230, 70, '5. Read-only view', 'no edit route|disclaimer shown', C.amberL, C.amber)}
    ${box(640, 160, 230, 75, '6. PDF download', 'watermarked "read-only"|residual risk: copying|accepted + audited', C.redL, C.red)}
    ${arrow(240, 90, 308, 95)}${arrow(135, 120, 135, 168)}${arrow(240, 200, 308, 197)}${arrow(570, 197, 638, 95)}${arrow(570, 210, 638, 197)}
  `),

  // 5. Risk heat map (D2)
  heatmap: (() => {
    const items = { T1: [5, 5], T2: [4, 5], T4: [4, 4], T16: [4, 4], T22: [4, 4], T3: [3, 5], T5: [3, 5], T6: [3, 5], T11: [3, 5], T12: [3, 5], T7: [2, 5], T8: [2, 5], T9: [2, 5], T10: [4, 3], T14: [3, 4], T15: [3, 4], T17: [4, 3], T18: [3, 4], T21: [3, 4], T13: [4, 2], T19: [3, 3], T20: [3, 3], T23: [3, 3] };
    const cell = 82, ox = 90, oy = 20;
    let b = '';
    for (let l = 1; l <= 5; l++) for (let i = 1; i <= 5; i++) {
      const v = l * i; const fill = v >= 15 ? '#F8B4B4' : v >= 10 ? '#FBD38D' : v >= 5 ? '#FEFCBF' : '#C6F6D5';
      const x = ox + (l - 1) * cell, y = oy + (5 - i) * cell;
      b += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${fill}" stroke="#fff" stroke-width="2"/>`;
      const here = Object.entries(items).filter(([, [L, I]]) => L === l && I === i).map(([k]) => k);
      here.forEach((k, j) => { b += `<text x="${x + 8 + (j % 2) * 37}" y="${y + 20 + Math.floor(j / 2) * 17}" font-size="12" font-weight="700" fill="${C.ink}">${k}</text>`; });
    }
    for (let k = 1; k <= 5; k++) { b += `<text x="${ox + (k - 0.5) * cell}" y="${oy + 5 * cell + 18}" text-anchor="middle" font-size="12">${k}</text><text x="${ox - 12}" y="${oy + (5 - k + 0.5) * cell + 4}" text-anchor="end" font-size="12">${k}</text>`; }
    b += `<text x="${ox + 2.5 * cell}" y="${oy + 5 * cell + 38}" text-anchor="middle" font-size="13" font-weight="700">Likelihood →</text><text transform="translate(28 ${oy + 2.5 * cell}) rotate(-90)" text-anchor="middle" font-size="13" font-weight="700">Impact →</text>`;
    const leg = [['#F8B4B4', 'Critical ≥15'], ['#FBD38D', 'High 10–14'], ['#FEFCBF', 'Medium 5–9'], ['#C6F6D5', 'Low <5']];
    leg.forEach(([c, t], i) => { b += `<rect x="${ox + 5 * cell + 30}" y="${oy + 10 + i * 28}" width="18" height="18" fill="${c}"/><text x="${ox + 5 * cell + 56}" y="${oy + 24 + i * 28}" font-size="12">${t}</text>`; });
    b += `<text x="${ox + 5 * cell + 30}" y="${oy + 150}" font-size="11.5" fill="${C.slate}">Inherent risk (before</text><text x="${ox + 5 * cell + 30}" y="${oy + 165}" font-size="11.5" fill="${C.slate}">controls). After controls</text><text x="${ox + 5 * cell + 30}" y="${oy + 180}" font-size="11.5" fill="${C.slate}">no threat stays above</text><text x="${ox + 5 * cell + 30}" y="${oy + 195}" font-size="11.5" fill="${C.slate}">Medium (see D4).</text>`;
    return svg(680, 480, b);
  })(),

  // 6. Lockout state machine (D5)
  lockout: svg(900, 235, `
    ${box(20, 70, 150, 70, 'Normal', 'failures = 0', C.greenL, C.green)}
    ${box(230, 70, 150, 70, '1–2 failures', 'warn, keep counting', C.amberL, C.amber)}
    ${box(440, 70, 170, 70, 'LOCKED', '60 s × 2^(n−1)|max 24 h', C.redL, C.red)}
    ${box(690, 34, 190, 70, 'Self-unlock', 'e-mail OTP (10 min, 5 tries)|→ trusted-device cookie', C.tealL, C.teal)}
    ${box(690, 130, 190, 70, 'Security event', 'ACCOUNT_LOCKED logged|admins alerted on repeats', '#E8ECF4', C.ink)}
    ${arrow(170, 105, 228, 105, 'wrong')}${arrow(380, 105, 438, 105, '3rd')}
    ${arrow(610, 90, 688, 72)}<text x="632" y="72" font-size="11" fill="${C.slate}">user</text>${arrow(610, 120, 688, 160)}<text x="655" y="122" font-size="11" fill="${C.slate}">always</text>
    <path d="M 785 34 Q 400 14 95 68" fill="none" stroke="${C.green}" stroke-width="1.6" marker-end="url(#a)"/><text x="450" y="13" text-anchor="middle" font-size="11" fill="${C.green}">unlocked; attacker failures no longer lock this device</text>
    <path d="M 525 140 Q 300 220 95 142" fill="none" stroke="${C.slate}" stroke-width="1.4" stroke-dasharray="5 4" marker-end="url(#a)"/><text x="300" y="214" font-size="11" fill="${C.slate}">timer expires, correct password (level decays after 24 h quiet)</text>
  `),
};

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 2 });
  for (const [name, s] of Object.entries(diagrams)) {
    await p.setContent(`<html><head><style>${css}</style></head><body><div id="d">${s}</div></body></html>`);
    await p.locator('#d').screenshot({ path: path.join(OUT, `${name}.png`) });
  }
  await b.close();
  console.log('diagrams:', Object.keys(diagrams).join(', '));
})();
