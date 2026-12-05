// Text of Deliverables 1 to 6. Rendered by build_docs.js.
// Writing rules: plain words, short sentences, no dashes used as punctuation,
// and full forms of technical terms (lib.js adds them on first use).
const fs = require('fs');
const path = require('path');
const { h1, h2, h3, p, small, ul, ol, table, img, img2, code, note } = require('./lib');

const demoFile = path.join(__dirname, '..', 'evidence', 'd5-demo', 'results.json');
const demo = fs.existsSync(demoFile) ? JSON.parse(fs.readFileSync(demoFile, 'utf8')) : { cases: [], matrix: [], events: [], passed: 0, total: 0 };

const TEAM = [
  ['M. Mohid Mughal (group lead)', 'Overall design and joining the parts together. Sign in security: password rules, password expiry, lock after 3 wrong tries, unlock by email code, MFA. Hosting, automatic checks and keeping keys secret.', 'D6, review of D4'],
  ['Sabahat ul Hasan', 'Finding the assets and judging the risks (STRIDE, likelihood and impact, risk strategies). Administrator screens and the doctor checking process.', 'D1, D2'],
  ['Ahmed Javed', 'Session and web security: JWT tokens that change on every refresh, CSRF protection, security headers and CSP, input checks, the attack pattern filter and alerts.', 'D4, diagrams'],
  ['Daniyal Munib', 'Database security: RLS rules, the limited database account, trigger checks, encryption of sensitive fields, key versions and encrypted backups.', 'D3'],
  ['Ahmed Zaheer', 'Patient and doctor linking, protection of consultation reports (hash check, watermark, cancel sharing), AI safety rules, automated tests and evidence.', 'D5, presentation'],
];

// =====================================================================
// D1
// =====================================================================
const D1 = {
  meta: { kicker: 'Deliverable 1', title: 'System Description, Assets and CIA Requirements', subtitle: 'What AirEyes does, what it must protect, and the security needs that follow from that.', leads: 'Sabahat ul Hasan and M. Mohid Mughal' },
  blocks: [
    h1('1. Purpose and scope'),
    p('AirEyes is a web app for people who have asthma. It shows how clean the air is, now and in the coming days, and it helps the patient share useful health information with their own doctor. It can be installed on a phone like a normal app, because it is a PWA. The main parts are: live and forecast AQI, personal exposure tracking, a symptom journal, an AI helper, activity and route planning, a community space and a doctor portal.'),
    p('The features come from our final year SRS (version 1.21) and SDD (version 1.0). AirEyes is a new and safer version of our older app, Airyze. The old app is still online, without any change, so that the two can be compared.'),
    p('AirEyes stores **health data**, such as symptoms, conditions, action plans, places the patient visited and reports shared with doctors. If this data leaked, it would show a person\'s illness and movements. If a report were changed, a doctor could be misled. This is why AirEyes is a good system to study for information security.'),
    h2('1.1 Users and what they can do'),
    table(['User', 'Main functions'], [
      ['Patient', 'Check live and forecast air quality for any place. Track personal exposure (only with consent). Keep a symptom journal. Ask the AI helper. Plan activities and routes. Use the community space. Link with a doctor and choose what the doctor may see. Build consultation reports. Download or delete their own data.'],
      ['Doctor', 'Apply with a licence number and documents, then wait for an administrator to check them. After being verified and turning on MFA: see linked patients in read only form and open reports that patients shared.'],
      ['Administrator', 'Check doctor applications. Manage users (suspend, unlock, force a password change, end sessions). Watch security events and the audit log. An administrator can never read health data.'],
      ['Moderator', 'Review community posts that were reported and act on them (hide, keep, warn, remove). A moderator can never read health data.'],
      ['Scheduled jobs', 'Hourly exposure tracking, air quality alerts, deleting old data and password expiry reminders. They are protected by a secret key.'],
    ], [1.3, 6], { caption: 'Users of AirEyes and their main functions.' }),
    img('usecase.png', 6.0, 'Use case diagram of AirEyes.'),
    h2('1.2 How the system is built'),
    p('The user\'s browser is treated as **untrusted**. Every decision is made by the API server, and for health data it is made again by the database. The API server runs on Vercel, at the same web address as the app itself. The database is PostgreSQL on Supabase. Our tables sit in a private area of the database called "app". The API reaches them only through a limited database account that must obey RLS rules.'),
    img('deployment.png', 6.27, 'Deployment diagram with trust zones.'),
    h2('1.3 Technology used'),
    table(['Layer', 'Technology', 'Security choice'], [
      ['App in browser', 'React 19, Vite, Tailwind', 'The sign in token is kept only in memory. The offline cache keeps the app files only, never personal data.'],
      ['API server', 'Node.js, Express 5, Zod', 'Every route states which permission it needs. Every input is checked against a schema. Error messages never show internal details.'],
      ['Database', 'PostgreSQL 16 on Supabase', 'Limited account `aireyes_app` that cannot skip RLS. 70 RLS rules on 48 tables, trigger checks and a hash chained audit log.'],
      ['Cryptography', 'Node.js crypto, Argon2id', 'AES-256-GCM encryption of sensitive fields, HMAC search keys, SHA-256 checks on reports. Passwords are stored with Argon2id, a slow password hashing method.'],
      ['Hosting', 'Vercel, GitHub Actions', 'HTTPS everywhere with HSTS. Secrets are kept only in encrypted settings on Vercel. Automatic checks for leaked secrets and weak libraries.'],
    ], [1.25, 1.9, 4], { caption: 'Technology and the security choice made at each layer.' }),
    h1('2. Asset register'),
    p('An asset is anything of value that must be protected. We listed the assets for each data store and for each type of user. Then we rated how bad it would be to lose each one of the three CIA properties: confidentiality (C), integrity (I) and availability (A). The first five assets are the ones named in our team\'s risk assessment.'),
    table(['ID', 'Asset', 'Examples', 'Type', 'C', 'I', 'A'], [
      ['A1', 'Patient health records', 'Symptom journal, health profile, action plan', 'Special health data', 'High', 'High', 'Medium'],
      ['A2', 'Consultation reports', 'Report a patient shares with one doctor, and its PDF', 'Special health data', 'High', 'High', 'Medium'],
      ['A3', 'Location and exposure history', 'Saved places, hourly exposure, planned routes', 'Personal and sensitive', 'High', 'Medium', 'Low'],
      ['A4', 'Passwords and sessions', 'Password hashes, MFA secrets, recovery codes, sign in tokens, email codes', 'Secret', 'High', 'High', 'Medium'],
      ['A5', 'Doctor documents', 'Licence number, uploaded licence, degree and ID card', 'Personal and regulated', 'High', 'High', 'Low'],
      ['A6', 'Identity and contact data', 'Email, full name, phone number', 'Personal', 'Medium', 'Medium', 'Low'],
      ['A7', 'Audit log and security events', 'Who opened which patient, admin decisions, lockouts', 'Evidence', 'Medium', 'High', 'Medium'],
      ['A8', 'System keys', 'Token signing keys, encryption keys, database password, outside service keys', 'Secret', 'High', 'High', 'High'],
      ['A9', 'AI conversations', 'Questions to the AI helper and its answers', 'Personal, may hold health data', 'High', 'Medium', 'Low'],
      ['A10', 'Doctor and patient links, consents', 'Link status, what is shared, end date, consent records', 'Control data', 'Medium', 'High', 'Medium'],
      ['A11', 'Community content', 'Air quality reports, forum posts, polls', 'Uses nicknames', 'Low', 'Medium', 'Medium'],
      ['A12', 'Air quality data and alerts', 'Readings, forecasts, alert emails', 'Public but safety related', 'Low', 'High', 'High'],
    ], [0.45, 1.45, 2.1, 1.3, 0.78, 0.78, 0.78], { size: 19, caption: 'Asset register with the impact of losing confidentiality (C), integrity (I) and availability (A).' }),
    h1('3. Security requirements'),
    p('From the assets above we wrote the following requirements. Each one is tested or shown in Deliverable 5.'),
    h3('Confidentiality (keeping data secret)'),
    ul(
      '**C1.** Only the patient can read their own health, location and AI data.',
      '**C2.** A doctor can see a patient\'s data only after the patient approves that doctor, only the types of data the patient chose, only until the end date the patient chose, and only while the doctor is verified.',
      '**C3.** Administrators and moderators can never read health data.',
      '**C4.** Secrets such as passwords and keys are never stored as plain text, never written to logs and never put in the code.',
      '**C5.** Sensitive fields stay unreadable even if the database or a backup is stolen.',
    ),
    h3('Integrity (keeping data correct)'),
    ul(
      '**I1.** A shared report reaches the doctor exactly as the patient saw it in the preview.',
      '**I2.** Users cannot change their own role, account status, verification or lock state.',
      '**I3.** Nobody can change or delete the audit log without it being noticed.',
      '**I4.** Air quality values are never made up. Missing data stays missing, and its source and age are shown.',
      '**I5.** A doctor can only confirm an entry in a patient profile. A doctor can never rewrite patient data.',
    ),
    h3('Availability (keeping the service working)'),
    ul(
      '**V1.** Protection against password guessing must not let an attacker keep a real user locked out.',
      '**V2.** Limits on the number of requests protect sign in, code sending, the AI helper and report building.',
      '**V3.** Encrypted backups every night, and scheduled jobs keep alerts going.',
    ),
    h3('Accountability and privacy'),
    ul(
      '**P1.** Every time a doctor reads patient data, it is logged with who, when and which request.',
      '**P2.** Consent is clear, recorded for each feature and can be taken back. Patients can download and delete their data.',
    ),
    h2('3.1 Assumptions we now treat as risks'),
    p('The original design assumed that outside services are reliable, that doctor documents are real, that users keep their passwords safe and that cloud and AI providers follow their terms. In AirEyes each of these is treated as a **risk, not a promise**. Each one has a control in Deliverables 2 and 4.'),
  ],
};

// =====================================================================
// D2
// =====================================================================
const threats = [
  ['T1', 'Guessing passwords online, or trying passwords leaked from other sites (S)', 'A4', 5, 5, 'Lock after 3 wrong tries, longer wait each time, limits per IP address, leaked password check, MFA'],
  ['T2', 'Someone reads a patient\'s health data without permission (I, E)', 'A1 to A3', 4, 5, 'RLS rules, patient chooses what is shared and until when, doctor must be verified, audit log'],
  ['T4', 'Session stolen through a stolen token, XSS or CSRF (S, E)', 'A4', 4, 4, '15 minute token kept in memory, protected cookie, refresh token changes on every use, CSRF token, CSP'],
  ['T16', 'Tricking the AI helper or getting unsafe medical advice', 'A9', 4, 4, 'Input and output safety rules, emergency detection, no names sent to the AI, request limits'],
  ['T22', 'Weak, reused or never changed passwords (S)', 'A4', 4, 4, 'At least 12 characters, leaked password check, last 5 cannot be reused, change every 90 days'],
  ['T3', 'The database or a backup is stolen (I)', 'A1 to A6', 3, 5, 'AES-256-GCM encryption of fields, Argon2id password hashes, keys kept outside the database, encrypted backups'],
  ['T5', 'A user gives themselves more power (E)', 'A10', 3, 5, 'Role checks on the server, trigger checks in the database, MFA on admin pages'],
  ['T6', 'A fake doctor gets access (S)', 'A1, A2, A5', 3, 5, 'Administrator checks the licence and documents, MFA, verification expires'],
  ['T11', 'Injection attacks: SQL injection, XSS, path traversal (T, E)', 'All', 3, 5, 'Safe database queries, input checks, safe page rendering, CSP, attack pattern filter'],
  ['T12', 'Secrets leak through the code, logs or app files (I)', 'A8', 3, 5, 'Automatic secret scan, app refuses to start without keys, logs hide secrets, keys only on Vercel'],
  ['T10', 'An attacker locks a real user out on purpose (D)', 'A4', 4, 3, 'Unlock code by email, trusted device, administrator unlock'],
  ['T14', 'Guessing email codes or link codes (S)', 'A4, A10', 3, 4, 'Only 5 tries, then the code is cancelled. Codes expire in 10 or 15 minutes and work only once'],
  ['T15', 'Uploading a harmful file (T, E)', 'A5', 3, 4, 'File type check by content, 3 MB limit, files stored encrypted, served as downloads only'],
  ['T17', 'Flooding the service or running up its costs (D)', 'A12', 4, 3, 'Request limits for the whole site and for each feature, time limits on database queries'],
  ['T18', 'Old or wrong air quality shown as current (T)', 'A12', 3, 4, 'Missing data stays missing, source and age always shown'],
  ['T21', 'A library we use has a known weakness', 'All', 3, 4, 'Automatic library check on every change (0 known problems found), few libraries'],
  ['T7', 'Someone changes a shared report (T)', 'A2', 2, 5, 'Encrypted copy, SHA-256 hash checked on every read, read only'],
  ['T8', 'An administrator misuses their power (E, I)', 'A1, A7', 2, 5, 'No database rule lets administrators read health data, reasons are required, audit log'],
  ['T9', 'Someone changes the audit log (T, R)', 'A7', 2, 5, 'Rows can only be added, never changed. Hash chain, checked from the admin screen'],
  ['T23', 'A report leaks after the doctor downloads it (I)', 'A2', 3, 3, 'Watermark with viewer name and time, consent record, cancel sharing, audit (accepted risk)'],
  ['T13', 'Finding out which emails have accounts (I)', 'A6', 4, 2, 'Same reply and same timing for unknown emails'],
  ['T19', 'Finding out who wrote a community post (I)', 'A3, A11', 3, 3, 'Nicknames, location blurred to about 1 km, moderation'],
  ['T20', 'Someone denies that they shared or viewed a report (R)', 'A2, A7', 3, 3, 'Audit of approve, share, view, PDF download and cancel'],
];
const band = (v) => (v >= 15 ? 'Critical' : v >= 10 ? 'High' : v >= 5 ? 'Medium' : 'Low');

// Risk matrix: rows are impact 5 down to 1, columns are likelihood 1 to 5.
const matrixTable = (() => {
  const rows = [];
  for (let i = 5; i >= 1; i--) {
    const r = [String(i)];
    for (let l = 1; l <= 5; l++) r.push(threats.filter((t) => t[3] === l && t[4] === i).map((t) => t[0]).join(', ') || ' ');
    rows.push(r);
  }
  const fill = (ri, ci) => { if (ci === 0) return 'E7E6E6'; const v = (5 - ri) * ci; return v >= 15 ? 'BFBFBF' : v >= 10 ? 'D9D9D9' : v >= 5 ? 'F2F2F2' : null; };
  return table(['Impact', 'Likelihood 1', 'Likelihood 2', 'Likelihood 3', 'Likelihood 4', 'Likelihood 5'], rows, [1, 1.3, 1.3, 1.5, 1.6, 1.3], { size: 19, center: true, shade: fill, caption: 'Risk matrix before controls. Darker cells mean higher risk: Critical (15 or more), High (10 to 14), Medium (5 to 9), Low (below 5).' });
})();

const D2 = {
  meta: { kicker: 'Deliverable 2', title: 'Threats, Vulnerabilities and Risk Assessment', subtitle: 'What can go wrong, how likely it is, how bad it would be, and how we decided to handle each risk.', leads: 'Sabahat ul Hasan and Daniyal Munib' },
  blocks: [
    h1('1. Method'),
    p('We used the STRIDE method to find threats for every asset in Deliverable 1. We also looked at each place where data crosses from one zone to another: browser to API, API to database, API to outside services, and administrator to system. Each threat was given a **likelihood** from 1 (rare) to 5 (almost certain) and an **impact** from 1 (very small) to 5 (very serious). The risk score is likelihood times impact, measured before any control is added.'),
    p('Weaknesses (vulnerabilities) came from two places: a security check of our old app Airyze, and a design review of AirEyes against the OWASP ASVS (version 4.0.3).'),
    img('riskflow.png', 4.3, 'Flowchart of our risk assessment steps.'),
    h1('2. Weaknesses found in the old app'),
    p('Our check of the old Airyze app found **16 weaknesses: 3 Critical and 3 High**. They shaped the design of AirEyes. The old app is still online, unchanged, so the difference can be shown live.'),
    table(['No.', 'Weakness', 'Severity'], [
      ['B1', 'Real service keys and the Gmail app password were saved in the public code repository.', 'Critical'],
      ['B2', 'No real sign in check. The server trusted a user number sent by the browser, so anyone could open any user\'s data (IDOR).', 'Critical'],
      ['B3', 'RLS was off and the public database key was visible, so all 598 user rows, with password hashes, could be downloaded.', 'Critical'],
      ['B4', 'No protection against password guessing and no request limits.', 'High'],
      ['B5', 'Any visitor could make the server send alert emails to any user.', 'High'],
      ['B6', 'The AI features could be tricked and misused.', 'High'],
      ['B7 to B16', 'Missing security headers, error messages showing internal details, unsafe page rendering, weak password rules, 30 libraries with known weaknesses, no audit log, no MFA, sessions that never end, CORS open to every site, no input checks.', 'Medium and Low'],
    ], [0.9, 5.6, 1.2], { caption: 'Weaknesses found in the old Airyze app.' }),
    h1('3. First look at the risks (team assessment)'),
    table(['Asset', 'Threat', 'Weakness', 'First rating'], [
      ['Patient health data', 'Data breach, reading without permission', 'Untrusted devices and networks, weak access control', 'High (very high impact, medium likelihood)'],
      ['Passwords and sessions', 'Account takeover, stolen session', 'Weak passwords, no MFA, session theft', 'High (high impact, medium likelihood)'],
      ['Doctor documents', 'Fake doctor, fraud', 'Forged documents, weak checking', 'Medium (high impact, low likelihood)'],
      ['Air quality, AI and map services', 'Wrong data, poisoned data', 'Outside services we only partly trust', 'Medium (medium impact, medium likelihood)'],
      ['Consultation reports', 'Leak after download', 'We have no control once a doctor downloads a file', 'Low (medium impact, hard to control)'],
    ], [1.5, 1.7, 2.1, 2], { caption: 'First ranking of the main risks by the team.' }),
    h1('4. Threat register'),
    p('The table below lists every threat, highest risk first. The letters after each threat show its STRIDE type: S spoofing, T tampering, R repudiation, I information disclosure, D denial of service, E elevation of privilege.'),
    table(['ID', 'Threat', 'Asset', 'L', 'I', 'Risk', 'Main controls (see Deliverable 4)'],
      threats.map((t) => [t[0], t[1], t[2], String(t[3]), String(t[4]), `${t[3] * t[4]} ${band(t[3] * t[4])}`, t[5]]),
      [0.45, 2.25, 0.8, 0.3, 0.3, 0.85, 2.95], { size: 18, caption: 'Threat register. L is likelihood and I is impact, both before controls.' }),
    matrixTable,
    h1('5. How we chose to handle each risk'),
    p('We followed the four risk control strategies from Whitman and Mattord (Chapter 4). Each risk got one main strategy. Most risks are **reduced** (mitigation). Risks that sit with a provider are partly **shared** (transference). Risks we could not control well enough were **removed** by changing the design (avoidance). What is left is **accepted and watched** (acceptance).'),
    table(['Strategy', 'Used for', 'What AirEyes does'], [
      ['Mitigation (reduce the risk)', 'Health data, passwords, doctor checking, outside data, availability', 'Role checks and RLS, AES-256-GCM encryption, consent for each feature and an audit log. Argon2id, MFA and 15 minute sessions. Administrator review of every doctor. Source and age shown for air data, AI warnings. Request limits and backups.'],
      ['Transference (share the risk)', 'Cloud hosting, AI, map and email providers', 'Vercel and Supabase work under their service agreements and data terms. We use well known providers. The duty to protect patient data stays with us.'],
      ['Avoidance (remove the risk)', 'Raw health data sent to the AI, unmarked downloads, data we do not need', 'Only general facts (air quality, age group, symptom counts) go to the AI, never names, emails or exact places. Every report PDF has a watermark with the viewer and time. We collect little data and delete old data.'],
      ['Acceptance (accept and watch)', 'Misuse of a report after the doctor downloads it, a lost user phone', 'This cannot be stopped by software. It is limited by the watermark, the consent record, cancelling future access, the audit log, "sign out everywhere" and MFA.'],
    ], [1.6, 2, 4.1], { caption: 'Risk control strategy chosen for each group of risks.' }),
    h2('5.1 Final control plan'),
    table(['Stage', 'Controls'], [
      ['Prevent', 'Password rules and expiry, lockout, MFA, role checks and RLS, encryption, doctor checking, input checks, CSP.'],
      ['Detect', 'Attack pattern filter, password spraying detection, detection of reused refresh tokens, hash chained audit log with an integrity check, security event list.'],
      ['Respond', 'Refuse the request, lock the account, end the whole session, email the security team. Administrators can suspend a user, force a password change or end sessions. For a real incident: contain it, tell the affected patients and change the keys.'],
      ['Review', 'Run all tests and the demonstration again on every change, check libraries every month, assess risks again when a provider or a threat changes.'],
    ], [1.2, 6], { caption: 'Control plan in four stages.' }),
  ],
};

// =====================================================================
// D3
// =====================================================================
const D3 = {
  meta: { kicker: 'Deliverable 3', title: 'Security Model and its Limitations', subtitle: 'The rules that decide who can see and change data in AirEyes, the security principles behind them, and where they stop.', leads: 'Daniyal Munib and M. Mohid Mughal' },
  blocks: [
    h1('1. The security model'),
    p('AirEyes joins three well known access control models. This way, no single check decides on its own who can see health data.'),
    ol(
      '**Role Based Access Control** decides *what kind* of action a user may try. The roles are Patient, Doctor, Administrator, Moderator and System. Every permission is written once in the file `rbac.js`, and every route says which permission it needs. Anything that is not listed is refused.',
      '**Owner controlled access** (discretionary access control) decides *whose data* can be seen. The patient owns their health data. The patient lets one doctor see chosen types of data (profile, environment, symptoms or reports), at a chosen level of location detail, until a chosen end date. Only the patient can give or take back this access.',
      '**Rules enforced by the database** (mandatory access control). Every query runs as the limited account `aireyes_app`. Before the query, the server tells the database who the user is and what role they have, using the signed token and never anything typed by the user. RLS rules then filter every row. So even if one API route has a bug, the database still will not return rows the rules forbid.',
    ),
    p('The flowchart below shows every check a doctor\'s request must pass before any patient data is returned.'),
    img('accessflow.png', 5.0, 'Flowchart of the access decision when a doctor asks for patient data.'),
    p('Written as a rule, a doctor can read a row of a patient\'s data in a category only when all of these are true:'),
    code(`role is DOCTOR  AND  doctor is verified  AND  verification not expired
AND  an approved link to this patient exists that is ACTIVE,
     not cancelled, not past its end date, and includes this category
AND  the patient has given consent for doctor sharing`, 'This is the database function app.doctor_can_read(), which the RLS rules use.'),
    p('Administrators and moderators have **no rule at all** on the health tables. So the database returns zero rows to them, whatever query they send. This is **separation of duty**: an administrator checks doctors but cannot read patients, and a doctor can read but cannot change.'),
    h2('1.1 Integrity model'),
    p('For integrity we follow the idea of the **Clark and Wilson model**. Users never change sensitive data directly. Instead they use fixed, well formed actions, such as approving a link, sharing a report or taking an admin decision. Each action checks its input, asks for a reason where needed and writes an audit record in the same database step.'),
    p('Trigger checks in the database stop anyone except the system from changing a user\'s role, account status, lock time, MFA settings or verification. The audit log can only be added to. It is **hash chained**: each row stores a SHA-256 hash of the row before it and of itself. If any row is changed or deleted, the chain breaks and the change is found.'),
    h2('1.2 How a consultation report is protected from start to end'),
    p('The sequence diagram below follows one report from the moment the patient builds it to the moment a doctor reads it.'),
    img('reportseq.png', 6.27, 'Sequence diagram of building, sharing and reading a consultation report.'),
    ol(
      '**Only the patient creates it**, from their own data, for at most 31 days, with a limit on how often. The patient sees a preview first.',
      '**An encrypted copy and its SHA-256 hash** are saved at preview time, so the doctor later sees exactly what the patient approved.',
      '**It is shared with one doctor only.** That doctor must be verified, must use MFA and must have an active link that includes reports. Sharing ends after 7 days by default.',
      '**RLS** lets only that doctor read it while it is shared and not expired. Any other doctor, administrator or moderator gets zero rows.',
      '**The hash is checked again on every read and every PDF download.** If it does not match, the report is refused. Each PDF page has a watermark with the viewer, report number and time.',
      '**Every step is logged**: preview, share, view, PDF download and cancel. Cancelling the report or the link works from the very next request.',
    ),
    h1('2. Security principles used'),
    table(['Principle', 'Where it is used in AirEyes'], [
      ['Least privilege', 'The database account cannot skip RLS or change tables. Administrators cannot see health data. Doctors see only what the patient approved.'],
      ['Defence in depth', 'Role checks, then RLS, then encryption, then the audit log. If one layer fails, the next one still protects the data.'],
      ['Fail safe defaults', 'RLS refuses by default. The API refuses to start if a key is missing or too short.'],
      ['Complete mediation', 'Every request goes through the token check, session check, role check, input check and RLS. Personal data is never cached in the browser.'],
      ['Separation of duty', 'The administrator checks doctors but cannot read patients. The doctor reads but cannot change. An administrator cannot act on their own account.'],
      ['Open design', 'The code is public. Security depends on the secret keys, not on hiding the code.'],
      ['Easy to accept', 'Users can unlock their own account with an email code instead of waiting for help. Trusted devices. Clear and simple error messages.'],
    ], [1.8, 5.4], { caption: 'Security principles and where AirEyes applies them.' }),
    h1('3. Limitations'),
    p('The model is strong inside the system. The points below are where it stops. Each one has a way to reduce it now or a plan for the future.'),
    table(['No.', 'Limitation', 'Why it remains', 'What we do or plan'], [
      ['L1', 'Encryption keys are kept in Vercel settings, not in an HSM or a KMS.', 'Free plan, student project.', 'Key versions allow keys to be changed. Move keys to a KMS later.'],
      ['L2', 'The database owner account can skip RLS.', 'It is needed to set up tables.', 'The app never gets this password. It is used only by the setup script on a trusted computer.'],
      ['L3', 'An approved doctor can copy what they see or download.', 'Software cannot control what people do.', 'Sharing is limited in scope and time, PDFs have a watermark, every view is logged, access can be cancelled.'],
      ['L4', 'Email is used for the unlock code and as a backup sign in step.', 'If the mailbox is hacked, so is that path.', 'MFA with an authenticator app is required for doctors and staff.'],
      ['L5', 'The database certificate is not pinned unless an extra setting is used.', 'The way the database pooler sends its certificate.', 'Set the certificate setting for full checking.'],
      ['L6', 'Doctor checking needs a person to look at the PMDC register.', 'PMDC has no public API.', 'Notes on the evidence are required and logged. Verification expires.'],
      ['L7', 'AI safety rules are based on patterns and policies.', 'No AI model can be fully controlled.', 'Output filter and a safe fallback answer. The AI helper never gives a diagnosis.'],
      ['L8', 'Request limits and the attack filter run inside the app, not in a network WAF.', 'Free plan.', 'Vercel edge protection now. Add a WAF later.'],
      ['L9', 'Pattern based detection misses new kinds of attack.', 'Patterns only match attacks we already know (Whitman, Chapter 7).', 'Extra rules that look for unusual behaviour (password spraying, token reuse). Review the patterns often.'],
      ['L10', 'A hacked user device can defeat any web app.', 'Outside our control.', 'Short token life, MFA, a list of sessions with "sign out everywhere".'],
    ], [0.5, 2.3, 1.9, 2.6], { size: 19, caption: 'Limitations of the security model.' }),
  ],
};

// =====================================================================
// D4 (2 to 3 pages including diagrams)
// =====================================================================
const D4 = {
  meta: { kicker: 'Deliverable 4', title: 'Proposed Security Solution', subtitle: 'Five security controls for AirEyes, the threat each one stops, why we chose it, and the risk that is left.', leads: 'Ahmed Javed and M. Mohid Mughal' },
  blocks: [
    p('AirEyes must protect patient health data and doctor reports (Deliverable 1) against the biggest risks from Deliverable 2: account takeover, reading health data without permission, stolen sessions, a stolen database and changed reports. We propose five controls, C1 to C5. They work as **defence in depth**: every request passes through all the layers below, and each layer still protects the data if the layer before it fails.'),
    img('pipeline.png', 6.27, 'Security architecture: the checks on every request and the control each belongs to.'),
    h2('The five controls'),
    table(['Control', 'What it does', 'Threat it stops'], [
      ['**C1. Strong sign in**', 'Passwords need at least 12 characters and are checked against lists of leaked passwords. They are stored with Argon2id. The last 5 passwords cannot be reused, and passwords expire after **90 days**. The account **locks after 3 wrong tries** for 1, 2, 4, 8 minutes and so on (at most 24 hours). **MFA** with an authenticator app is required for doctors, administrators and moderators.', 'T1 password guessing, T22 weak or reused passwords, old app weakness B4 (no guessing protection).'],
      ['**C2. Access control inside the database**', 'Every route checks the user\'s role (RBAC). Then 70 RLS rules filter every row. A doctor sees a patient only through an active link that the patient approved, only for the chosen data, only until the end date, and only while verified. Administrators have no rule on health tables.', 'T2 reading health data without permission, T5 giving yourself more power, T8 administrator misuse, old app weaknesses B2 and B3.'],
      ['**C3. Encryption and report integrity**', 'AES-256-GCM encryption on 16 sensitive fields, with the keys kept outside the database. Each shared report has a SHA-256 hash that is checked on every read. PDFs have a watermark with the viewer and time.', 'T3 stolen database or backup, T7 changed report, T23 leak after download (made traceable).'],
      ['**C4. Safe sessions**', 'The sign in token lasts 15 minutes and is kept only in memory. The refresh token is in a protected cookie and **changes on every use**. If an old refresh token is used again, the whole session is ended. CSRF token on refresh, plus CSP and other security headers.', 'T4 stolen session through a stolen token, XSS or CSRF, old app weaknesses B7 to B16.'],
      ['**C5. Attack detection, audit log and alerts**', 'An IDPS inside the app looks for known attack patterns (SQL injection, XSS, path traversal, template injection). Extra rules spot password spraying and reused refresh tokens. The audit log is **hash chained** and can only be added to. High and critical events are emailed to the administrators.', 'T11 injection, T9 changing the audit log, T20 denying an action, and spotting T1 and T4 attacks that get past prevention.'],
    ], [1.5, 3.6, 2.2], { size: 19, split: true, caption: 'The five proposed controls and the threats they address.' }),
    h2('Why we chose these controls'),
    ul(
      '**C1:** NIST SP 800-63B advises checking for leaked passwords and slowing down guessing, rather than forcing complex rules. Locking after 3 tries with a doubling wait leaves an attacker only a few guesses a day. Whitman (Chapter 7) warns that an alarm can be misused, like a car alarm set off again and again until the owner turns it off. So the real owner can **unlock with an email code**, which also marks that device as trusted. An attacker cannot keep the owner locked out.',
      '**C2:** the worst problems in the old app were access control problems. The database is the one part that every query must pass, so a check forgotten in one API route still cannot leak data. Administrators are left out on purpose, so a stolen admin account still shows no health data.',
      '**C3:** if access control fails or a backup leaks, encryption keeps the data unreadable. The hash finds any change. The watermark follows the **avoidance** strategy from Deliverable 2: no download is ever unmarked.',
      '**C4:** the most common way to steal a web session is to read the token after an XSS attack. A token kept only in memory cannot be read from storage, and it ends quickly. Changing the refresh token on every use turns token theft into an event we can see.',
      '**C5:** prevention is never complete. Following Whitman (Chapter 7), we use **pattern based detection** for known attacks and **behaviour based rules** for unusual activity, for example 5 or more accounts failing from one source within 15 minutes. **Alarm filtering** sends one alert per source, not one per failed sign in. The responses are **active** (refuse the request, end the session) and **passive** (log it, send an email).',
    ),
    h2('Risk that remains'),
    table(['Threat', 'Risk before and after', 'Why some risk remains and how we handle it'], [
      ['T1 Password guessing', '25 before, 4 after (Low)', 'A few guesses a day are still possible. MFA for staff and spraying alerts cover this.'],
      ['T2 Reading health data', '20 before, 5 after (Medium)', 'An approved doctor can still copy what they see. Accepted, with watermark, audit log and cancel.'],
      ['T3 Stolen database', '15 before, 4 after (Low)', 'Keys sit in hosting settings, not an HSM (limitation L1 in Deliverable 3).'],
      ['T4 Stolen session', '16 before, 6 after (Medium)', 'Harmful software on the user\'s own device can still act as the user while signed in.'],
      ['T11 Injection', '15 before, 3 after (Low)', 'Patterns miss new attack forms. Safe database queries and CSP remain the main defence.'],
      ['T23 Report after download', '9 before, 6 after (Medium)', 'Accepted. It cannot be stopped by software but can be traced through the watermark and audit log.'],
    ], [1.6, 1.7, 3.9], { size: 19, caption: 'Risk left after the controls are in place.' }),
    p('No remaining risk is High or Critical. What is left is mostly about people and organisation (who holds the keys, the person who checks doctors, the user\'s own device), as listed in Deliverable 3. Deliverable 5 shows C1, C2 and C5 working.'),
  ],
};

// =====================================================================
// D5
// =====================================================================
const WHAT = {
  A1: 'Sign up with a common password', A2: 'Sign up with a password shorter than 12 characters', A3: 'Sign up with a password that contains the email name', A4: 'Sign up with a strong passphrase and verify the email', A5: 'Look at how the password is stored', A6: 'Wrong password, try 1', A7: 'Wrong password, try 2', A8: 'Wrong password, try 3', A9: 'Check the lock level and time after try 3', A10: 'Correct password while locked, from a new device', A11: 'Wrong password again after the lock ends', A12: 'Check that the lock time doubled', A13: 'Owner gets an email about the lock', A14: 'Owner asks for an unlock code', A15: 'Unlock with a wrong code', A16: 'Unlock with the emailed code', A17: 'Owner signs in after unlocking', A18: 'Sign in with a 91 day old password', A19: 'Any other request with an expired password', A20: 'Use the old password as the new one', A21: 'Change to a new strong password', A22: 'Use the old session after the change',
  B1: 'Patient opens admin, moderator and doctor pages', B2: 'Doctor who is not verified lists patients', B3: 'Verified doctor without a link opens a patient', B4: 'Same doctor writes an SQL query directly as the app account', B5: 'Moderator opens the user list', B6: 'Administrator opens the user list', B7: 'Doctor enters the patient\'s link code', B8: 'A second doctor uses the same code again', B9: 'Doctor opens the patient before approval', B10: 'Patient shares only environment data, doctor opens the summary', B11: 'Doctor asks for symptoms by SQL with only environment access', B12: 'Administrator counts health rows by SQL', B13: 'Patient tries to make themselves administrator by SQL', B14: 'Doctor\'s views appear in the audit log',
  C1: 'SQL injection in a web address', C2: 'XSS script in a journal note', C3: 'Path traversal in a web address', C4: 'Template injection (Log4Shell style)', C5: 'Normal text that uses the words "union" and "select"', C6: 'One IP address tries one password on 8 accounts', C6b: 'Accounts 6 to 8 do not raise more alerts (alarm filtering)', C7: 'Security team gets an email for high events', C8: 'Refresh with the CSRF header (normal use)', C9: 'Refresh without the CSRF header', C10: 'Attacker reuses a stolen, already used refresh token', C11: 'Victim\'s new token after the attack', C12: 'The theft is logged as a security event', C13: 'Change an audit row through the app account', C14: 'Administrator checks the hash chain', C15: 'Database owner fakes one audit row, chain checked again', C16: 'The change raises an alert', C17: 'Row put back, chain checked again',
};
const clean = (s) => String(s).replace(/e-mail/g, 'email').replace(/ \+ /g, ' and ').replace(/\bre-/g, '').replace(/1 entries/, '1 entry').replace(/^rejected: privileged.*/, 'rejected by trigger').replace(/^\$argon2id\$.*/, 'Argon2id hash').replace(/already-used/, 'already used').replace(/append-only/, 'rows can only be added').replace(/_/g, ' ');
const bySec = (s) => demo.cases.filter((c) => c.section.startsWith(s));
const caseRows = (s) => bySec(s).map((c) => [c.id, WHAT[c.id] || clean(c.what), clean(c.expected), clean(c.actual), c.pass ? 'Pass' : 'Fail']);
const W5 = [0.5, 2.9, 1.75, 1.75, 0.55];
const matrixRows = () => {
  const who = [...new Set(demo.matrix.map((x) => x.who))];
  const routes = [...new Set(demo.matrix.map((x) => x.route))];
  return { routes, rows: who.map((w) => [w, ...routes.map((r) => { const x = demo.matrix.find((y) => y.who === w && y.route === r); return `${x.status}${x.code && x.code !== 'FORBIDDEN' ? ` ${x.code.replace(/_/g, ' ')}` : ''}`; })]) };
};
const mx = matrixRows();

const D5 = {
  meta: { kicker: 'Deliverable 5', title: 'Technical Demonstration', subtitle: 'Three of the proposed controls tested on the real application: password rules and lockout, role based access control, and logging and alerts.', leads: 'Ahmed Zaheer and Ahmed Javed' },
  blocks: [
    h1('1. What we tested and how'),
    p('We tested three controls from Deliverable 4: **C1** (password rules, password expiry, lockout and unlock by email code), **C2** (role based access control that the database enforces) and **C5** (attack detection, logging and alerts).'),
    p('The test is a script called `demo-d5.js`. It sends real requests to the real AirEyes API and real SQL queries as the API\'s own database account. For each check it records what we expected and what actually happened. It runs on a fresh test database built from the same setup files as the live system. No real patient data is touched, and anyone can run it again and get the same results.'),
    code(`cd backend
npm ci                        # install the libraries
npm test                      # 43 automated tests
node scripts/demo-d5.js       # runs the demonstration and writes the results`, 'Commands to run the demonstration again.'),
    note(`**Result: ${demo.passed} of ${demo.total} checks behaved as expected**, and all 43 automated tests passed. The screenshots were taken from the same version of the app running in a browser.`),
    h1('2. Test A: password rules, expiry and lockout (C1)'),
    h3('Settings used'),
    code(`// backend/src/config.js (each value can be changed by a setting)
password: { minLength: 12,       // at least 12 characters
            historyCount: 5,     // last 5 passwords cannot be reused
            maxAgeDays: 90,      // password expires on day 90
            warnDays: 14 },      // warning starts on day 76
lockout:  { freeAttempts: 3,     // lock after the 3rd wrong try
            baseSeconds: 60,     // 1 minute, then 2, 4, 8 ...
            maxSeconds: 86400,   // never more than 24 hours
            resetAfterHours: 24 },
otpTtlSec: 600                   // unlock code works for 10 minutes`),
    img('lockout.png', 5.2, 'Flowchart of the lockout rule tested in this section.'),
    table(['No.', 'What we did', 'Expected', 'Actual', 'Result'], caseRows('A.'), W5, { size: 18, caption: 'Results of Test A.' }),
    img2('shot-lockout.png', 'shot-unlock.png', 'Left: the third wrong password locks the account and offers an unlock code. Right: the owner unlocks with the emailed code and the device becomes trusted.'),
    h1('3. Test B: role based access control and RLS (C2)'),
    h3('Settings used'),
    code(`CREATE FUNCTION app.doctor_can_read(p_patient uuid, p_category text)
RETURNS boolean AS $$
  SELECT app.urole() = 'DOCTOR' AND EXISTS (
    SELECT 1 FROM app.doctor_patient_links l
    JOIN app.doctor_profiles d ON d.user_id = l.doctor_id
    WHERE l.patient_id = p_patient AND l.doctor_id = app.uid()
      AND l.status = 'ACTIVE' AND l.revoked_at IS NULL
      AND (l.expires_at IS NULL OR l.expires_at > now())
      AND p_category = ANY(l.scope)
      AND d.verification_status = 'VERIFIED')
  AND app.has_consent(p_patient, 'DOCTOR_SHARING') $$;`, 'Database function used by every RLS rule on the health tables. The API connects as aireyes_app, which cannot skip RLS.'),
    h3('Role matrix'),
    p('The table shows the answer the API gave to each role. 200 means allowed. 403 means refused by the role check. DOCTOR NOT VERIFIED means refused because the doctor is not yet verified.'),
    table(['Role', ...mx.routes.map((r) => r.replace('/v1/', '').replace('/summary', ''))], mx.rows, [1.7, 1.4, 1.5, 1.6, 1.5], { size: 19, caption: 'Answer given by the API to each role for each page.' }),
    table(['No.', 'What we did', 'Expected', 'Actual', 'Result'], caseRows('B.'), W5, { size: 18, caption: 'Results of Test B.' }),
    img('19-doctor-scoped-patient-view.png', 4.4, 'A verified doctor sees only the data types the patient approved, in read only form.'),
    h1('4. Test C: attack detection, logging and alerts (C5)'),
    h3('Settings used'),
    code(`// backend/src/security/middleware.js: known attack patterns
SQL injection    words such as "union select", "or 1=1", "drop table", "pg_sleep("
XSS              "<script", "javascript:", "onerror=", "onload=", "<iframe"
Path traversal   "../" and its encoded forms
Template inj.    "{{7*7}}" and "\${jndi:"
On a match: refuse with 400 REJECTED and log IDS event (MEDIUM)

// backend/src/security/audit.js: behaviour rule
5 or more different accounts fail from one source within 15 minutes
  gives PASSWORD_SPRAYING_SUSPECTED (HIGH)
Alarm filtering: at most one alert per source every 15 minutes
HIGH and CRITICAL events are emailed to the security team`),
    table(['No.', 'What we did', 'Expected', 'Actual', 'Result'], caseRows('C.'), W5, { size: 18, caption: 'Results of Test C.' }),
    table(['Severity', 'Event', 'Count', 'Emailed'], demo.events.map((e) => [e.severity, e.event_type.replace(/_/g, ' '), String(e.n), e.alerted ? 'Yes' : 'No']), [1.2, 3.6, 0.8, 1], { size: 19, caption: 'Security events raised during the run.' }),
    img('23-admin-security-events.png', 6.0, 'Security event list on the administrator screen.'),
    img('22-admin-overview-audit-integrity.png', 4.6, 'Administrator overview showing that the audit hash chain is complete.'),
    h1('5. What the demonstration proves'),
    ul(
      'Weak passwords are refused. Passwords are stored only as Argon2id hashes. An expired password blocks everything except changing it. Old passwords cannot be used again.',
      'The 3rd wrong password locks the account. Each new lock lasts twice as long. Even the correct password is refused during a lock. The real owner can unlock at once with an emailed code.',
      'Access is decided by the **database**, not only by the screens. A doctor without an approved link, or with only environment access, gets zero symptom rows, even with a hand written SQL query. Administrators get zero health rows.',
      'A user cannot raise their own role, even with direct SQL through the app account.',
      'Known attack patterns are refused and logged. Normal text that happens to use the words "union" and "select" is not blocked.',
      'Password spraying, refresh token theft and changes to the audit log are each found, logged at the right level and emailed. Repeat spraying alerts are filtered.',
    ),
    h1('6. What it does not prove'),
    ul(
      '**That there are no other weaknesses.** Tests show that the behaviour we checked works. They cannot show that there are no bugs we did not think of. No outside penetration test was done.',
      '**That new kinds of attack are caught.** Pattern based detection only matches the patterns in the list. An attacker who writes an attack in a different way may get past the filter. Safe database queries and CSP remain the main defence.',
      '**How the system behaves under heavy load or a DDoS attack.** The demonstration runs on one computer. Request limits were not load tested.',
      '**Security outside the system.** It says nothing about the user\'s own device or mailbox, the Vercel and Supabase owner accounts, or what an approved doctor does with data they were allowed to see.',
      '**Live email delivery.** In this run, alert emails were captured in test mode. Sending through Gmail SMTP on the live site was checked separately.',
    ),
  ],
};

// =====================================================================
// D6: final report = summary + D1 to D5 + conclusion
// =====================================================================
const part = (title, d) => [h1(title, { newPage: true }), small(`Lead authors: ${d.meta.leads}`), ...d.blocks.map((b) => (b.k === 'h1' ? h2(b.t) : b.k === 'h2' ? { ...b, k: 'h3' } : b))];

const D6 = {
  meta: { kicker: 'Deliverable 6', title: 'Final Report', subtitle: 'The complete AirEyes security study, from system description to demonstration, with our conclusions and the work of each member.', leads: 'M. Mohid Mughal (joining the parts) and all members' },
  blocks: [
    h1('Summary'),
    p('AirEyes is a web app that helps people with asthma follow air quality and share information with their doctor. It handles **health data**, so it must be well protected. We first checked our old app, Airyze, and found **16 weaknesses (3 Critical and 3 High)**. Examples were secret keys saved in the public code, no real sign in check and a public database table that exposed the password hashes of all 598 users. We then rebuilt the system to the full SRS and SDD scope, with security built in from the start.'),
    ul(
      '**Sign in:** passwords of at least 12 characters, stored with Argon2id, checked against leaked password lists, last 5 cannot be reused, expire after 90 days. The account locks after 3 wrong tries, with a longer wait each time, and the owner can unlock it with an email code. MFA is required for doctors and staff.',
      '**Sessions:** a 15 minute JWT kept in memory, refresh tokens that change on every use and detect reuse, CSRF protection, time out after inactivity, and "sign out everywhere".',
      '**Access control in the database:** a limited database account and 70 RLS rules. A doctor can read a patient only through a link the patient approved, for chosen data and a chosen time. Administrators cannot read health data at all.',
      '**Encryption and integrity:** AES-256-GCM encryption of sensitive fields, a SHA-256 check on every shared report, watermarked PDFs and a hash chained audit log.',
      '**Detection:** an IDPS inside the app with known attack patterns and behaviour rules, a security event list and email alerts.',
    ),
    p(`**Evidence:** all 43 automated tests pass, the Deliverable 5 demonstration passes ${demo.passed} of ${demo.total} checks, the library check reports no known weaknesses, and the system is live at https://aireyes-is-web.vercel.app. The old app is still online, unchanged, for comparison.`),
    h2('Contents'),
    ol('Part 1: System description, assets and CIA requirements', 'Part 2: Threats, vulnerabilities and risk assessment', 'Part 3: Security model and its limitations', 'Part 4: Proposed security solution', 'Part 5: Technical demonstration', 'Part 6: Conclusion, team contributions and references', 'Appendix A: How assets, threats, controls and evidence connect', 'Appendix B: Full forms of technical terms'),
    ...part('Part 1. System description, assets and CIA requirements', D1),
    ...part('Part 2. Threats, vulnerabilities and risk assessment', D2),
    ...part('Part 3. Security model and its limitations', D3),
    ...part('Part 4. Proposed security solution', D4),
    ...part('Part 5. Technical demonstration', D5),
    h1('Part 6. Conclusion, team contributions and references', { newPage: true }),
    h2('Conclusion'),
    p('The old app worked, but its base was not safe: the browser said who the user was, and the server believed it, and the database was open to the public. AirEyes moves every trust decision to the server and, for health data, into the database itself. On top of that it adds strong sign in, short sessions, encryption, integrity checks, attack detection and an audit log that cannot be secretly changed. Every threat in our register is linked to at least one control and at least one test or screenshot (Appendix A). The risks that remain are mostly about people and organisation, such as who holds the keys, the person who checks doctors and the user\'s own device. They are listed as limitations in Part 3.'),
    p('**Future work:** keep keys in a KMS or an HSM, add passkeys, pin the database certificate, get an outside penetration test, add a network WAF and bot protection, check PMDC licences automatically, and do a privacy impact study with a clinic.'),
    h2('Team contributions'),
    p('All five members worked on the SRS and SDD, reviewed every deliverable, tested the app and took part in the presentation. The main duties were shared as follows.'),
    table(['Member', 'Main duties in the project', 'Deliverables led'], TEAM, [1.7, 4.3, 1.3], { caption: 'Duties of each member.' }),
    h2('References'),
    ol(
      'M. E. Whitman and H. J. Mattord, *Principles of Information Security*, 4th edition, Course Technology, 2012. Chapter 4 (risk management) and Chapter 7 (intrusion detection and prevention systems).',
      'OWASP Application Security Verification Standard 4.0.3. OWASP Top 10 (2021). OWASP Top 10 for LLM Applications (2025).',
      'NIST SP 800-63B, Digital Identity Guidelines: Authentication and Lifecycle Management.',
      'NIST SP 800-38D, Recommendation for Block Cipher Modes of Operation: Galois Counter Mode.',
      'RFC 6238 (TOTP), RFC 7519 (JWT), RFC 8725 (JWT best practices), RFC 9106 (Argon2).',
      'A. Shostack, *Threat Modeling: Designing for Security* (STRIDE), Wiley, 2014.',
      'PostgreSQL 16 documentation: Row Security Policies.',
      'US Environmental Protection Agency, Technical Assistance Document for the Reporting of Daily Air Quality, 2024.',
      'AirEyes group, SRS version 1.21, SDD version 1.0 and Risk Assessment of Project AirEyes (BESE 29B).',
    ),
    h1('Appendix A: How assets, threats, controls and evidence connect', { newPage: true }),
    table(['Asset', 'Threats', 'Controls', 'Evidence'], [
      ['A1 Health records', 'T2, T3, T8, T11', 'RLS for owner and approved doctor, encryption, no admin rule, audit log', 'Tests AC 3, AC 5, AC 6, CR. Demo B4, B10 to B12'],
      ['A2 Consultation reports', 'T2, T7, T20, T23', 'Reports access and active link, SHA-256, read only, watermark, end date, cancel, audit log', 'Test AC 7. Screenshots 20, 21'],
      ['A3 Location and exposure', 'T2, T3, T19', 'Consent check, location detail level, encryption, blurred community locations', 'Consent and community tests. Screenshot 18'],
      ['A4 Passwords and sessions', 'T1, T4, T10, T14, T22', 'Argon2id, lockout, unlock code, MFA, JWT and refresh token rotation, code limits', 'Tests IA 1 to IA 4. Demo A1 to A22, C8 to C12'],
      ['A5 Doctor documents', 'T6, T15', 'Encrypted licence, file type check, administrator check', 'Verification and upload tests. Screenshots 16, 17'],
      ['A6 Identity and contact', 'T3, T13', 'Encrypted email, name and phone, same reply for unknown emails', 'Tests IA 2, CR'],
      ['A7 Audit log and events', 'T8, T9, T20', 'Add only rights, hash chain, integrity check', 'Test CR. Demo C13 to C17. Screenshots 22 to 24'],
      ['A8 System keys', 'T12', 'Keys only in settings, app refuses to start without them, secret scan, key versions', 'Secret scan in automatic checks. Settings tests'],
      ['A9 AI conversations', 'T16, T3', 'Safety rules, no names sent, encryption, request limits', 'AI tests. Screenshot 10'],
      ['A10 Links and consents', 'T2, T5, T14', 'Only the patient approves and cancels, single use code, trigger checks', 'Tests AC 4, AC 8. Demo B7 to B9, B13'],
      ['A11 Community', 'T19, T11', 'Nicknames, blurred places, moderation, input checks', 'Community test'],
      ['A12 Air quality and alerts', 'T17, T18', 'Request limits, missing stays missing, source shown, secret key for jobs', 'Air quality and job tests'],
    ], [1.5, 1.2, 2.7, 1.9], { size: 19, caption: 'Each asset with its threats, controls and the evidence that the controls work.' }),
    h1('Appendix B: Full forms of technical terms'),
    table(['Short form', 'Full form'], Object.entries(require('./lib').GLOSSARY).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, v]), [1.4, 5.8], { size: 19, noExpand: true, caption: 'Short forms used in this report.' }),
  ],
};

module.exports = { D1, D2, D3, D4, D5, D6, TEAM };
