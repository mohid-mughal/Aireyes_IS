// Content of Deliverables 1-6. Rendered by build_docs.js.
const fs = require('fs');
const path = require('path');
const { h1, h2, h3, p, small, ul, ol, table, img, img2, code, pb, note } = require('./lib');

const demoFile = path.join(__dirname, '..', 'evidence', 'd5-demo', 'results.json');
const demo = fs.existsSync(demoFile) ? JSON.parse(fs.readFileSync(demoFile, 'utf8')) : { cases: [], matrix: [], events: [], passed: 0, total: 0 };

const TEAM = [
  ['M. Mohid Mughal (group lead)', 'Architecture and integration; authentication (password policy and ageing, 3-attempt lockout with self-unlock, MFA); deployment, CI and secret handling', 'D6 integration, D4 review'],
  ['Sabahat ul Hasan', 'Asset identification and risk assessment (STRIDE, likelihood × impact, risk-control strategies); administrator console and doctor-verification workflow', 'D1, D2'],
  ['Danyal Munib', 'Database security: Row Level Security policies, least-privilege database role, guard triggers, field encryption and key versions, encrypted backups', 'D3'],
  ['Ahmed Javed', 'Session and application-layer security: JWT and rotating refresh tokens, CSRF, security headers and CSP, input validation, intrusion detection and alerting', 'D4, diagrams'],
  ['Ahmad Zaheer', 'Patient–doctor linking and scopes, consultation-report protection (integrity hash, watermark, revoke), AI guardrails, test suite and evidence', 'D5, presentation'],
];

// =====================================================================
// D1
// =====================================================================
const D1 = {
  meta: { kicker: 'Deliverable 1', title: 'System Description, Assets and CIA Requirements', subtitle: 'What AirEyes does, what it must protect, and the confidentiality, integrity and availability requirements that follow.', leads: 'Sabahat ul Hasan, M. Mohid Mughal' },
  blocks: [
    h1('1. Purpose and scope'),
    p('AirEyes is a web application (installable PWA) that helps people living with asthma understand the air they breathe and share relevant information with their doctor. It combines live and forecast air quality, personal exposure monitoring, a symptom journal, an AI assistant, activity and route planning, a community space, and a doctor portal. It was specified in the team\'s **SRS v1.21** and **SDD v1.0** and built as a hardened rebuild of the earlier **Airyze** prototype, which is kept unchanged at a separate address as the baseline for comparison.'),
    p('Because AirEyes processes **special-category health data** (symptoms, conditions, action plans, where a patient was and what they breathed, reports shared with doctors), it is a good subject for an information-security study: a breach would expose a person\'s medical condition and movements, and a tampered report could mislead a clinician.'),
    h2('1.1 Users and main functions'),
    table(['Actor', 'Main functions (SRS section)'], [
      ['Patient', 'Live and forecast AQI for any place (4.3); hourly personal exposure monitoring with consent (4.4); "Air Story" timeline (4.5); symptom journal with safety prompts (4.6); AI assistant with guardrails (4.7); activity and route planners (4.8, 4.9); community reports, forum and polls (4.10); link with a doctor and choose what they see (4.11); consultation reports (4.13); privacy centre: export, erase, delete account (4.2)'],
      ['Doctor', 'Apply with licence and documents and wait for verification (4.1). After verification and MFA: linked patients, read-only scoped patient view, shared reports and PDFs, clinics (4.12)'],
      ['Administrator', 'Verify doctors with evidence; manage users (suspend, unlock, force password change, revoke sessions); security events; audit log with integrity check; data-source notices (4.14). Cannot read health data.'],
      ['Moderator', 'Review flagged community content and act on it (hide, keep, warn, escalate, remove, restore) (4.10). Cannot read health data.'],
      ['System jobs', 'Hourly monitoring, AQI and plan alerts, retention purge, password-expiry reminders (protected by a cron secret)'],
    ], [1.3, 6]),
    h2('1.2 Architecture and trust boundaries'),
    p('The browser is untrusted. All decisions are taken by the API and, for health data, again by the database. The API runs as serverless functions on Vercel in the same origin as the static app; the database is a private `app` schema in a dedicated Supabase PostgreSQL project, reached only through a least-privilege role that cannot bypass Row Level Security.'),
    img('architecture.png', 6.27, 'Figure 1. AirEyes v2 architecture and trust boundaries.'),
    h2('1.3 Technology'),
    table(['Layer', 'Technology', 'Security-relevant choice'], [
      ['Client', 'React 19 PWA, Vite, Tailwind', 'Access token kept in memory only; service worker caches the app shell, never API responses'],
      ['API', 'Node.js, Express 5, Zod', 'Every route declares a permission; every input has a schema; uniform errors without internals'],
      ['Database', 'PostgreSQL 16 (Supabase), private schema', 'Role `aireyes_app` (NOBYPASSRLS), 70 RLS policies on 48 tables, guard triggers, hash-chained audit log'],
      ['Crypto', 'Node `crypto`, Argon2id', 'AES-256-GCM field encryption, HMAC-SHA256 blind indexes, SHA-256 report integrity'],
      ['Hosting', 'Vercel (HTTPS, HSTS), GitHub Actions', 'Secrets only in encrypted environment variables; gitleaks and `npm audit` in CI'],
    ], [1, 2.2, 4]),
    h1('2. Asset register'),
    p('Assets were identified per data store and per actor, then classified by the impact of losing confidentiality (C), integrity (I) or availability (A). The first five rows are the assets named in the team\'s risk assessment.'),
    table(['ID', 'Asset', 'Examples', 'Class', 'C', 'I', 'A'], [
      ['A1', 'Patient health records', 'symptom journal, health profile, action plan', 'Special category', '**High**', '**High**', 'Med'],
      ['A2', 'Consultation reports', 'patient-built report shared with one doctor; PDF', 'Special category', '**High**', '**High**', 'Med'],
      ['A3', 'Location and exposure history', 'saved places, hourly exposure, route plans', 'Personal, sensitive', '**High**', 'Med', 'Low'],
      ['A4', 'Credentials and sessions', 'password hashes, TOTP secrets, recovery codes, refresh tokens, OTPs', 'Secret', '**High**', '**High**', 'Med'],
      ['A5', 'Doctor credentials', 'licence number, uploaded licence/degree/ID', 'Personal, regulated', '**High**', '**High**', 'Low'],
      ['A6', 'Identity and contact data', 'e-mail, full name, phone', 'Personal', 'Med', 'Med', 'Low'],
      ['A7', 'Audit log and security events', 'who read which patient, admin decisions, lockouts', 'Evidence', 'Med', '**High**', 'Med'],
      ['A8', 'Platform keys', 'JWT keys, data-encryption keys, HMAC key, DB password, API keys', 'Secret', '**High**', '**High**', '**High**'],
      ['A9', 'AI conversations', 'assistant questions and answers', 'Personal, may be health', '**High**', 'Med', 'Low'],
      ['A10', 'Doctor–patient links and consents', 'link status, scope, expiry, consent records', 'Control data', 'Med', '**High**', 'Med'],
      ['A11', 'Community content', 'reports, forum posts, polls', 'Pseudonymous', 'Low', 'Med', 'Med'],
      ['A12', 'Environmental data and alerts', 'AQI observations, forecasts, alert e-mails (AQI, LLM and map APIs)', 'Public, safety-relevant', 'Low', '**High**', '**High**'],
    ], [0.45, 1.6, 2.4, 1.3, 0.5, 0.5, 0.5]),
    h1('3. Security requirements (CIA)'),
    h3('Confidentiality'),
    ul(
      '**C1.** Only the patient can read their own health, location and AI data (A1, A3, A9).',
      '**C2.** A doctor sees a patient\'s data only after the patient approves that doctor, only the categories approved, only until the chosen expiry, and only while the doctor is verified (SRS 5.5.1–5.5.2).',
      '**C3.** Administrators and moderators can never read health data (SRS 5.5.1).',
      '**C4.** Secrets (A4, A8) are never stored in plaintext, logged or committed.',
      '**C5.** Sensitive columns remain unreadable if the database or a backup leaks.',
    ),
    h3('Integrity'),
    ul(
      '**I1.** A shared report reaches the doctor exactly as the patient previewed it.',
      '**I2.** Users cannot change their own role, status, verification or lock state.',
      '**I3.** The audit trail cannot be edited or deleted without detection.',
      '**I4.** AQI values are never invented: missing data stays missing, and its source and age are shown.',
      '**I5.** Doctors can only confirm a profile entry, never rewrite patient data.',
    ),
    h3('Availability'),
    ul(
      '**V1.** Brute-force protection must not let an attacker lock a legitimate user out.',
      '**V2.** Rate limits protect sign-in, code sending, AI and report generation.',
      '**V3.** Nightly encrypted backups; scheduled jobs keep alerts flowing.',
    ),
    h3('Accountability and privacy'),
    ul(
      '**P1.** Every read of patient data by a doctor is logged with actor, time and request id.',
      '**P2.** Consent is explicit, recorded per feature and revocable; data can be exported and erased.',
    ),
    h2('3.1 Assumptions treated as risks'),
    p('The team\'s risk assessment noted that the original design assumed third parties are reliable, doctor credentials are genuine, users keep passwords safe and cloud and LLM providers follow their terms. In AirEyes v2 each of these is treated as a **risk, not a guarantee**, and has a control in Deliverables 2 and 4.'),
  ],
};

// =====================================================================
// D2
// =====================================================================
const threats = [
  ['T1', 'Online password guessing, credential stuffing (S)', 'A4', 5, 5, '25 Crit', 'Lock after 3 failures, exponential back-off, IP limits, breached-password check, MFA'],
  ['T2', 'Unauthorised read of a patient\'s health data (I, E)', 'A1–A3', 4, 5, '20 Crit', 'RLS `doctor_can_read`, patient-approved scope and expiry, verification gate, audit'],
  ['T4', 'Session hijack: stolen token, XSS, CSRF (S, E)', 'A4', 4, 4, '16 Crit', '15-min JWT in memory, HttpOnly cookie, refresh rotation with reuse detection, CSRF token, CSP'],
  ['T16', 'AI prompt injection or unsafe medical advice', 'A9', 4, 4, '16 Crit', 'Input guardrails, emergency detection, output filter, de-identified facts, rate limit'],
  ['T22', 'Weak, reused or never-changed passwords (S)', 'A4', 4, 4, '16 Crit', '12-char policy, breach check, 5-password history, 90-day ageing'],
  ['T3', 'Database or backup leak (I)', 'A1–A6', 3, 5, '15 Crit', 'AES-256-GCM fields, blind indexes, Argon2id + pepper, keys outside DB, encrypted backups'],
  ['T5', 'Privilege escalation (E)', 'A10', 3, 5, '15 Crit', 'Server-side RBAC, guard triggers, MFA on admin routes'],
  ['T6', 'Fake doctor obtains access (S)', 'A1, A2, A5', 3, 5, '15 Crit', 'Admin verification with evidence, encrypted unique licence, MFA, verification expiry'],
  ['T11', 'Injection: SQL, XSS, path traversal (T, E)', 'all', 3, 5, '15 Crit', 'Parameterised SQL, Zod schemas, React escaping, CSP, IDPS filter'],
  ['T12', 'Secret leakage from repo, logs or bundle (I)', 'A8', 3, 5, '15 Crit', 'gitleaks in CI, fail-closed config, redacted logs, keys only in Vercel env'],
  ['T10', 'Malicious lockout of a real user (D)', 'A4', 4, 3, '12 High', 'E-mailed self-unlock code, trusted-device cookie, admin unlock'],
  ['T14', 'OTP or link-code guessing (S)', 'A4, A10', 3, 4, '12 High', '5 tries then burned, 10-min OTP; 40-bit single-use link code, 15 min'],
  ['T15', 'Malicious file upload (T, E)', 'A5', 3, 4, '12 High', 'Magic-byte check, 3 MB cap, encrypted at rest, served as attachment'],
  ['T17', 'Denial of service or cost abuse (D)', 'A12', 4, 3, '12 High', 'Global and per-feature rate limits, statement timeouts'],
  ['T18', 'Wrong or stale AQI shown as current (T)', 'A12', 3, 4, '12 High', 'Missing stays missing, provenance and age shown, data-source notices'],
  ['T21', 'Vulnerable dependency', 'all', 3, 4, '12 High', '`npm audit` in CI (0 found), lockfiles, minimal dependencies'],
  ['T7', 'Tampering with a shared report (T)', 'A2', 2, 5, '10 High', 'Encrypted snapshot, SHA-256 checked on every read, read-only'],
  ['T8', 'Insider administrator abuse (E, I)', 'A1, A7', 2, 5, '10 High', 'No admin policy on health tables, reasons required, audit'],
  ['T9', 'Audit-log tampering (T, R)', 'A7', 2, 5, '10 High', 'Append-only grants, hash chain, verification in admin UI'],
  ['T23', 'Report leakage after download (I)', 'A2', 3, 3, '9 Med', 'Watermark with viewer and time, consent record, revoke, audit (accepted risk)'],
  ['T13', 'Account enumeration (I)', 'A6', 4, 2, '8 Med', 'Identical responses and timing for unknown e-mails'],
  ['T19', 'Re-identification from community posts (I)', 'A3, A11', 3, 3, '9 Med', 'Pseudonyms, location blurred to ~1 km, moderation'],
  ['T20', 'Repudiation of share or view (R)', 'A2, A7', 3, 3, '9 Med', 'Audit of approve, share, view, PDF, revoke'],
];

const D2 = {
  meta: { kicker: 'Deliverable 2', title: 'Threats, Vulnerabilities and Risk Assessment', subtitle: 'What can go wrong, how likely and how bad it is, and which risk-control strategy we chose for each risk.', leads: 'Sabahat ul Hasan, Danyal Munib' },
  blocks: [
    h1('1. Method'),
    p('Threats were identified with **STRIDE** for each asset of Deliverable 1 and at each trust boundary (browser ↔ API, API ↔ database, API ↔ third parties, administrator ↔ system). Each threat is scored **likelihood (1–5) × impact (1–5)** before controls: 15 or more is Critical, 10–14 High, 5–9 Medium, below 5 Low. Vulnerabilities came from two sources: an audit of the Airyze baseline, and a design review of AirEyes against OWASP ASVS 4.0.3.'),
    h1('2. Vulnerabilities found in the baseline'),
    p('The audit of the original Airyze app found **16 vulnerabilities (3 Critical, 3 High)**. They shaped the AirEyes design; the baseline is still deployed unchanged so the difference can be shown live.'),
    table(['#', 'Vulnerability', 'Severity'], [
      ['B1', 'Real API keys and the Gmail app password committed to the public repository', 'Critical'],
      ['B2', 'No authentication: the server trusted a `user_id` sent by the browser (IDOR on every user route)', 'Critical'],
      ['B3', 'RLS off and anon key public: all 598 user rows, with password hashes, downloadable from Supabase REST', 'Critical'],
      ['B4', 'No brute-force protection or rate limits', 'High'],
      ['B5', 'Any visitor could trigger alert e-mails to any user', 'High'],
      ['B6', 'AI endpoints open to prompt injection and abuse', 'High'],
      ['B7–B16', 'Missing headers, verbose errors, XSS-prone rendering, weak password rules, 30 vulnerable dependencies, no audit log, no MFA, no session expiry, CORS `*`, no input validation', 'Med / Low'],
    ], [0.7, 6.3, 1]),
    h1('3. Risk identification (team assessment)'),
    table(['Asset', 'Threat', 'Vulnerability', 'Initial rank'], [
      ['Patient health data', 'Data breach, unauthorised access', 'Untrusted devices and networks, weak access control', '**High** (very high impact, medium likelihood)'],
      ['Credentials and sessions', 'Account takeover, session hijacking', 'Weak passwords, no MFA, session theft', '**High** (high impact, medium likelihood)'],
      ['Doctor documents', 'Fake doctor, fraud', 'Forged credentials, weak verification', '**Medium** (high impact, low likelihood)'],
      ['AQI, LLM and map APIs', 'Wrong data, data poisoning', 'Semi-trusted third parties', '**Medium** (medium impact, medium likelihood)'],
      ['Consultation reports', 'Leakage after download', 'Uncontrolled zone once a doctor downloads', '**Low** (medium impact, hard to control)'],
    ], [1.5, 1.7, 2.1, 2]),
    h1('4. Threat register (inherent risk, prioritised)'),
    table(['ID', 'Threat (STRIDE)', 'Asset', 'L', 'I', 'Risk', 'Main controls (Deliverable 4)'],
      threats.map((t) => [t[0], t[1], t[2], String(t[3]), String(t[4]), `**${t[5]}**`, t[6]]),
      [0.45, 2.3, 0.75, 0.3, 0.3, 0.75, 3.1], { size: 17, caption: 'Table 1. Threat register. L = likelihood, I = impact, scored before controls.' }),
    img('heatmap.png', 4.6, 'Figure 1. Inherent risk heat map (likelihood × impact) for the threats above.'),
    h1('5. Risk-control strategies'),
    p('Following the risk-control strategies in Whitman and Mattord (Ch. 4), every risk was assigned one main strategy. Most are **mitigated**; risks that sit with a provider are partly **transferred**; risks we could not control well enough are **avoided** by changing the design; and what remains is **accepted and monitored**.'),
    table(['Strategy', 'Applied to', 'What AirEyes v2 actually does'], [
      ['**Mitigation** (reduce)', 'Health data, credentials, doctor verification, third-party data, availability', 'RBAC + database RLS, AES-256-GCM, consent per feature, audit log; Argon2id, MFA, 15-min sessions; admin review of licence and documents, verified doctors only; AQI provenance, "missing stays missing", AI disclaimers; rate limits, backups'],
      ['**Transference** (shift)', 'Cloud hosting, LLM, map and e-mail providers', 'Vercel and Supabase under their SLAs and data-processing terms; reputable providers with data-handling terms. Responsibility for patient data is not transferred.'],
      ['**Avoidance** (eliminate)', 'Raw health data to the LLM, unmarked downloads, unnecessary data', 'Only de-identified facts (AQI, age group, symptom counts) go to the AI, never names, e-mails or exact places; every report PDF carries a watermark naming the viewer and time; minimal collection, retention purge'],
      ['**Acceptance** (accept + monitor)', 'Misuse of a report after the doctor downloads it; loss of a user\'s device', 'Cannot be prevented technically; limited by watermark, consent record, revocation of future access, audit trail, "sign out everywhere" and MFA'],
    ], [1.4, 2, 4.2]),
    h2('5.1 Final control plan'),
    table(['Phase', 'Controls'], [
      ['**Prevent**', 'Password policy and ageing, lockout, MFA, RBAC and RLS, encryption, doctor verification, input validation, CSP'],
      ['**Detect**', 'Intrusion-detection filter, password-spraying correlation, refresh-token reuse detection, hash-chained audit log with integrity check, security-event feed'],
      ['**Respond**', 'Reject the request, lock the account, revoke the session family, e-mail the security contacts, admin suspend / force password change / revoke sessions; incident steps: contain, notify affected patients, rotate keys'],
      ['**Review**', 'Re-run the test suite and demonstration on every change (CI), monthly `npm audit`, re-assess risks when a provider or threat changes'],
    ], [1.2, 6]),
  ],
};

// =====================================================================
// D3
// =====================================================================
const D3 = {
  meta: { kicker: 'Deliverable 3', title: 'Security Model and its Limitations', subtitle: 'The access-control and integrity model behind AirEyes, the security principles it applies, and where it stops.', leads: 'Danyal Munib, M. Mohid Mughal' },
  blocks: [
    h1('1. The model'),
    p('AirEyes combines three classic models so that no single check decides access to health data on its own.'),
    ol(
      '**Role-based access control (RBAC)** decides *what kind* of action a user may attempt. Roles: PATIENT, DOCTOR, ADMINISTRATOR, MODERATOR and SYSTEM. Permissions are declared once in `backend/src/security/rbac.js` and every route declares the permission it needs, for example `can(\'doctor:clinical\')`. Anything not listed is denied.',
      '**Owner-controlled (discretionary) access** decides *whose data*. The patient owns their health data and grants one doctor one scope (`PROFILE`, `ENVIRONMENT`, `SYMPTOMS`, `REPORTS`), a location precision and an expiry. Only the owner can grant or revoke.',
      '**Mandatory enforcement in the database** (the reference monitor). Every query runs as `aireyes_app` inside a transaction that sets `app.user_id` and `app.role` from the verified JWT, never from client input. Row Level Security policies then filter every row, so even a bug in an API route cannot return rows the policy forbids.',
    ),
    img('access.png', 6.27, 'Figure 1. Access-control model: a request must pass RBAC in the API and RLS in the database.'),
    p('Formally, a doctor *d* may read row *r* of patient *p* in category *c* only if:'),
    code(`role(d) = DOCTOR  ∧  verified(d)  ∧  ¬expired(verification(d))
∧  ∃ link(p, d): status = ACTIVE ∧ not revoked ∧ (expires_at is null ∨ expires_at > now) ∧ c ∈ scope
∧  consent(p, DOCTOR_SHARING) = granted`, 'This is exactly the SQL function app.doctor_can_read(owner, category) used by the RLS policies.'),
    p('Administrators and moderators have **no policy at all** on health tables, so the database returns zero rows to them whatever query is sent. This implements separation of duty: an administrator verifies doctors but cannot read patients; a doctor reads but cannot change.'),
    h2('1.1 Integrity model'),
    p('Integrity follows a **Clark–Wilson** style. Users never write sensitive state directly; they call well-formed transactions (approve a link, share a report, take an admin decision) that validate input, require a reason where relevant, and write an audit record in the same database transaction. Guard triggers stop anyone except the system from changing `role`, `status`, `locked_until`, MFA or verification fields, and doctors may only mark a patient\'s entry as clinician-confirmed. The audit log is append-only and **hash-chained** (each row stores SHA-256 of the previous hash and its own content), so any edit or deletion breaks the chain and is detected.'),
    h2('1.2 How a consultation report is protected end to end'),
    img('reportflow.png', 6.27, 'Figure 2. Life of a consultation report, from preview to revocation.'),
    ol(
      '**Created by the patient only**, from their own rows, for at most 31 days, with a rate limit. The patient previews it first.',
      '**Encrypted snapshot + SHA-256** is stored at preview, so the doctor later sees exactly what the patient approved.',
      '**Shared to one doctor** who must be verified, have MFA and an active link with the `REPORTS` scope; it expires (default 7 days).',
      '**RLS** lets only that doctor select the row while it is shared and unexpired; any other doctor, administrator or moderator gets zero rows.',
      '**Integrity is re-checked on every read and PDF**; a mismatch is refused. The PDF carries a watermark with the viewer, report id and time on every page.',
      '**Every step is audited** (preview, share, view, PDF, revoke). Revoking the report or the link takes effect on the next request.',
    ),
    h1('2. Security principles applied'),
    table(['Principle', 'Where it appears in AirEyes'], [
      ['Least privilege', 'Database role without BYPASSRLS or DDL; administrators have no health access; doctors get only the approved scope'],
      ['Defence in depth', 'RBAC, then RLS, then encryption, then audit; a failure of one layer is caught by the next'],
      ['Fail-safe defaults', 'RLS denies by default; the API refuses to start if a key is missing or too short'],
      ['Complete mediation', 'Every request passes JWT verification, session check, RBAC, validation and RLS; nothing is cached by the service worker'],
      ['Separation of duty', 'Admin verifies doctors but cannot read patients; doctor reads but cannot alter; admin cannot act on their own account'],
      ['Open design', 'The repository is public; security depends on keys, not on secrecy of the code'],
      ['Psychological acceptability', 'Self-unlock by e-mail instead of waiting for support; trusted devices; plain-language errors'],
    ], [1.8, 5.4]),
    h1('3. Limitations'),
    p('The model is strong inside the system boundary. The limitations below are where it stops; each has a mitigation or a recommendation for future work.'),
    table(['#', 'Limitation', 'Why it remains', 'Mitigation / future work'], [
      ['L1', 'Encryption keys are in Vercel environment variables, not an HSM or KMS', 'Free tier, student project', 'Key versions allow rotation (`DATA_ENC_KEYS=1:…,2:…`); move to a KMS'],
      ['L2', 'The database owner account bypasses RLS', 'Needed for migrations', 'Owner password is never given to the app; used only by the setup script on a trusted machine'],
      ['L3', 'An approved doctor can copy what they see or download', 'Read-only is enforced in software, not in people', 'Scoped, time-limited links; watermark; audit of every view; revocation'],
      ['L4', 'E-mail is the channel for self-unlock and OTP fallback', 'If the mailbox is compromised, so is that path', 'MFA (TOTP) mandatory for privileged roles'],
      ['L5', 'Database TLS certificate is not pinned unless `DB_CA_CERT` is set', 'Pooler certificate chain', 'Set `DB_CA_CERT` for full verification'],
      ['L6', 'Doctor verification relies on a human checking the PMDC register', 'No public PMDC API', 'Evidence text required and audited; verification expires'],
      ['L7', 'AI guardrails are pattern- and policy-based', 'No model is perfectly steerable', 'Output filter and fallback; the assistant never diagnoses'],
      ['L8', 'Rate-limit and IDPS counters are application-level, not a network WAF', 'Free tier', 'Vercel edge protection; add a WAF'],
      ['L9', 'Signature-based detection misses new attack forms', 'Signatures only match known patterns (Whitman Ch. 7)', 'Correlation rules (spraying, token reuse) add anomaly detection; review signatures'],
      ['L10', 'A compromised user device defeats any web app', 'Outside our control', 'Short token life, MFA, session list with "sign out everywhere"'],
    ], [0.45, 2.3, 1.9, 2.6], { size: 17 }),
  ],
};

// =====================================================================
// D4 (2-3 pages including diagrams)
// =====================================================================
const D4 = {
  meta: { kicker: 'Deliverable 4', title: 'Proposed Security Solution', subtitle: 'Five security controls for AirEyes, the threat each one addresses, why we chose it, and the risk that remains.', leads: 'Ahmed Javed, M. Mohid Mughal' },
  blocks: [
    p('AirEyes must protect patient health data and doctor reports (Deliverable 1) against the highest-ranked risks of Deliverable 2: account takeover, unauthorised reads of health data, session hijacking, database leaks and report tampering. We propose five controls arranged as **defence in depth**: every request passes the layers in Figure 1, and each layer still holds if the one before it fails.'),
    img('pipeline.png', 6.27, 'Figure 1. Security architecture: the ten checks on every API request, labelled with the control (C1–C5) they belong to.'),
    h2('The five controls'),
    table(['Control', 'What it does', 'Threat or vulnerability addressed'], [
      ['**C1. Strong authentication**', 'Passwords of 12+ characters checked against breach lists, stored as Argon2id + pepper, 5-password history, **90-day ageing**. **Lock after 3 failures** for 1, 2, 4, 8 … minutes (max 24 h). **MFA** (TOTP) mandatory for doctors, admins, moderators.', 'T1 password guessing and credential stuffing; T22 weak or reused passwords; baseline B4 (no brute-force protection).'],
      ['**C2. Access control enforced in the database**', 'RBAC on every route, then 70 **Row Level Security** policies. A doctor sees a patient only through an active, patient-approved link, inside the approved scope and expiry, while verified. Admins have no policy on health tables.', 'T2 unauthorised read of health data; T5 privilege escalation; T8 insider administrator; baseline B2 (IDOR) and B3 (public table with password hashes).'],
      ['**C3. Encryption and integrity of stored data and reports**', 'AES-256-GCM on 16 sensitive columns (column bound as AAD), HMAC blind indexes, keys outside the database. Each shared report stores a SHA-256 hash that is re-checked on every read; PDFs carry a viewer-and-time watermark.', 'T3 database or backup leak; T7 report tampering; T23 leakage after download (made traceable).'],
      ['**C4. Secure sessions**', '15-minute JWT kept in memory only; refresh token in an HttpOnly `__Host-` cookie that **rotates on every use**; reuse of an old token revokes the whole session. CSRF token on refresh; CSP and security headers.', 'T4 session hijacking via stolen token, XSS or CSRF; baseline B7–B16 (no session expiry, missing headers).'],
      ['**C5. Intrusion detection, audit and alerting**', 'Application IDPS: signatures for SQLi, XSS, path traversal and template injection; correlation rules for password spraying and refresh-token reuse. Append-only, **hash-chained audit log**. HIGH and CRITICAL events e-mailed to admins.', 'T11 injection; T9 audit tampering; T20 repudiation; detection of T1 and T4 attacks that get past prevention.'],
    ], [1.55, 3.3, 2.4], { size: 18 }),
    img('access.png', 5.4, 'Figure 2. Access-control model for C2: RBAC in the API, then RLS in the database.'),
    h2('Why these choices'),
    ul(
      '**C1:** NIST SP 800-63B recommends breach checks and throttling over complex rules. The 3-attempt lock with doubling delay cuts an online attacker to a few guesses a day. Whitman (Ch. 7) warns that an alarm can be abused like a car alarm set off until the owner disables it; so the real user can **unlock with an e-mailed code**, which also trusts that device. An attacker therefore cannot keep the user locked out.',
      '**C2:** the baseline\'s worst flaws were access-control flaws. Putting the check in the database, the one component every query must pass, means a forgotten check in one API route does not leak data. Admins are left out by design (SRS 5.5.1), so a stolen admin account still reveals no health data.',
      '**C3:** if access control fails or a backup leaks, encryption keeps the data unreadable. The hash detects tampering. The watermark follows the **avoidance** strategy of our risk assessment: downloads are never unmarked.',
      '**C4:** the most common way to steal a web session is to read the token from storage after an XSS. Kept in memory, the token cannot be read from storage, and it expires quickly. Rotation turns refresh-token theft into a detectable event.',
      '**C5:** prevention is never complete. Following Whitman Ch. 7, we combine **signature-based** detection (known attack patterns) with **statistical anomaly / correlation** rules: 5 or more accounts failing from one source in 15 minutes. These rules use a clipping level, and **alarm filtering** sends one alert per source, not one per failed login. Responses are **active** (reject the request, revoke the session family) and **passive** (log, e-mail).',
    ),
    h2('Remaining (residual) risk'),
    table(['Risk', 'Inherent → residual', 'Why it remains and how it is handled'], [
      ['T1 Password guessing', '25 → **4 Low**', 'A few guesses a day remain possible; MFA for privileged roles; spraying alerts'],
      ['T2 Unauthorised health read', '20 → **5 Med**', 'An approved doctor can still copy what they see (accepted; watermark, audit, revoke)'],
      ['T3 Database leak', '15 → **4 Low**', 'Keys sit in hosting environment variables, not an HSM (limitation L1)'],
      ['T4 Session hijack', '16 → **6 Med**', 'Malware on the user\'s own device can still act as the user while signed in'],
      ['T11 Injection', '15 → **3 Low**', 'Signatures miss new patterns; parameterised SQL and CSP remain the real defence'],
      ['T23 Report after download', '9 → **6 Med**', 'Accepted: cannot be prevented technically; traceable through watermark and audit'],
    ], [1.7, 1.3, 4.2], { size: 18 }),
    p('No residual risk remains High or Critical. The rest is organisational (key custody, human doctor verification, user devices) and is listed in Deliverable 3. Deliverable 5 demonstrates C1, C2 and C5 working.'),
  ],
};

// =====================================================================
// D5
// =====================================================================
const bySec = (s) => demo.cases.filter((c) => c.section.startsWith(s));
const caseRows = (s, ids) => bySec(s).filter((c) => !ids || ids.includes(c.id)).map((c) => [c.id, c.what + (c.note ? ` (${c.note})` : ''), c.expected, c.actual, c.pass ? '**PASS**' : 'FAIL']);
const W5 = [0.45, 2.7, 1.75, 1.75, 0.6];
const matrixRows = () => {
  const who = [...new Set(demo.matrix.map((x) => x.who))];
  const routes = [...new Set(demo.matrix.map((x) => x.route))];
  return { routes, rows: who.map((w) => [w, ...routes.map((r) => { const x = demo.matrix.find((y) => y.who === w && y.route === r); return `${x.status === 200 ? '**200**' : x.status}${x.code && x.code !== 'FORBIDDEN' ? ` ${x.code}` : ''}`; })]) };
};
const mx = matrixRows();

const D5 = {
  meta: { kicker: 'Deliverable 5', title: 'Technical Demonstration', subtitle: 'Three of the proposed controls demonstrated on the real application: password policy and lockout, role-based access control, and logging and alerting.', leads: 'Ahmad Zaheer, Ahmed Javed' },
  blocks: [
    h1('1. What was demonstrated and how'),
    p('We demonstrate controls **C1** (password policy, ageing, lockout and self-unlock), **C2** (role-based access control enforced by the database) and **C5** (intrusion detection, logging and alerting) from Deliverable 4. The demonstration is a script, `backend/scripts/demo-d5.js`, that sends real HTTP requests to the real AirEyes API and real SQL queries as the API\'s own database role, and records each expected and actual result. It runs on a throw-away PostgreSQL 16 database built from the same migrations as production, so no real patient data is touched and every result can be reproduced.'),
    code(`cd backend
npm ci
npm test                       # 43 automated tests (security + functional)
node scripts/demo-d5.js        # writes docs/evidence/d5-demo/transcript.md`, 'Commands to reproduce the demonstration.'),
    note(`**Result: ${demo.passed} of ${demo.total} checks behaved as expected**, and the automated test suite passed 43 of 43. Screenshots were taken from the same build running in a browser.`),
    h1('2. Demo A: password policy, ageing and lockout (C1)'),
    h3('Configuration extract'),
    code(`// backend/src/config.js (defaults; each can be set by an environment variable)
password: { minLength: 12, maxLength: 128,  // 12 to 128 characters, breach-checked
            historyCount: 5,                 // last 5 passwords cannot be reused
            maxAgeDays: 90, warnDays: 14 },  // ageing: warn from day 76, expire at day 90
lockout:  { freeAttempts: 3,          // lock after the 3rd consecutive failure
            baseSeconds: 60,          // 1 min, then 2, 4, 8 ... (exponential)
            maxSeconds: 24 * 3600,    // capped at 24 hours
            resetAfterHours: 24 },    // level decays after a quiet day
otpTtlSec: 600                        // e-mailed unlock code valid for 10 minutes`),
    h3('Test cases and results'),
    table(['#', 'Action', 'Expected', 'Actual', 'Result'], caseRows('A.'), W5, { size: 16 }),
    img2('shot-lockout.png', 'shot-unlock.png', 'Figure 1. Left: the third wrong password locks the account and offers a self-unlock code. Right: the owner unlocks with the e-mailed code, and the device becomes trusted.'),
    h1('3. Demo B: role-based access control and row-level security (C2)'),
    h3('Configuration extract'),
    code(`-- supabase/migrations/20261201000000_aireyes_v2_schema.sql
-- used by every RLS policy on the health tables
CREATE FUNCTION app.doctor_can_read(p_patient uuid, p_category text)
RETURNS boolean AS $$
  SELECT app.urole() = 'DOCTOR' AND EXISTS (
    SELECT 1 FROM app.doctor_patient_links l
    JOIN app.doctor_profiles d ON d.user_id = l.doctor_id
    WHERE l.patient_id = p_patient AND l.doctor_id = app.uid()
      AND l.status = 'ACTIVE' AND l.revoked_at IS NULL
      AND (l.expires_at IS NULL OR l.expires_at > now())
      AND p_category = ANY(l.scope)
      AND d.verification_status = 'VERIFIED')
  AND app.has_consent(p_patient, 'DOCTOR_SHARING') $$;
-- The API connects as aireyes_app (NOSUPERUSER, NOBYPASSRLS).
-- Administrators and moderators have no policy on health tables.`),
    h3('Role matrix (HTTP status returned by the API)'),
    small('403 = refused by RBAC; DOCTOR_NOT_VERIFIED = verification gate; NO_ACCESS = no approved link; 200 = allowed.'),
    table(['Role', ...mx.routes.map((r) => r.replace('/v1/', '').replace('/summary', '/…')) ], mx.rows, [1.7, 1.3, 1.4, 1.3, 1.5], { size: 17 }),
    h3('Test cases and results'),
    table(['#', 'Action', 'Expected', 'Actual', 'Result'], caseRows('B.'), W5, { size: 16 }),
    img('19-doctor-scoped-patient-view.png', 4.4, 'Figure 2. A verified doctor sees only the categories the patient approved, read-only.'),
    h1('4. Demo C: intrusion detection, logging and alerting (C5)'),
    h3('Configuration extract'),
    code(`// backend/src/security/middleware.js: signature-based detection (excerpt)
SQLI            /(\\bunion\\b[\\s\\S]{0,40}\\bselect\\b|\\bor\\b\\s+1\\s*=\\s*1
                  |;\\s*drop\\s+table|--\\s*$|\\bpg_sleep\\s*\\()/i
XSS             /(<script\\b|javascript:|onerror\\s*=|onload\\s*=|<iframe\\b|...)/i
PATH_TRAVERSAL  /(\\.\\.\\/|\\.\\.\\\\|%2e%2e%2f)/i
SSTI            /(\\{\\{\\s*7\\s*\\*\\s*7\\s*\\}\\}|\\$\\{jndi:)/i
-> match: reject with 400 REJECTED and log IDS_<name> (MEDIUM)

// backend/src/security/audit.js: anomaly (correlation) rule
>= 5 distinct accounts fail from one source within 15 min -> PASSWORD_SPRAYING_SUSPECTED (HIGH)
alarm filtering: at most one alert per source per 15 min
HIGH and CRITICAL events are e-mailed to SECURITY_ALERT_EMAILS`),
    h3('Test cases and results'),
    table(['#', 'Action', 'Expected', 'Actual', 'Result'], caseRows('C.'), W5, { size: 16 }),
    h3('Security events raised during the run'),
    table(['Severity', 'Event', 'Count', 'E-mailed'], demo.events.map((e) => [e.severity, `\`${e.event_type}\``, String(e.n), e.alerted ? 'yes' : 'no']), [1.2, 3.6, 0.8, 1], { size: 17 }),
    img('23-admin-security-events.png', 6.0, 'Figure 3. The administrator\'s security-event feed: severities, readable details, source and acknowledge.'),
    img('22-admin-overview-audit-integrity.png', 4.6, 'Figure 4. Administrator overview: the audit hash chain is verified intact.'),
    h1('5. What the demonstration proves'),
    ul(
      'Weak passwords are refused; passwords are stored only as Argon2id hashes; expired passwords block everything except changing them; old passwords cannot be reused.',
      'The 3rd wrong password locks the account, the lock grows exponentially, even the correct password is refused while locked, and the real owner can unlock immediately with an e-mailed code.',
      'Access decisions are enforced by the **database**, not only by the user interface: a doctor without an approved link, or with only ENVIRONMENT scope, gets zero symptom rows even with a hand-written SQL query; administrators get zero health rows.',
      'A user cannot raise their own role, even with direct SQL through the application role.',
      'Known injection patterns are rejected and logged; ordinary text that mentions "union" and "select" is not (no false positive in this case).',
      'Password spraying, refresh-token theft and audit-log tampering are each detected, logged with the right severity, and e-mailed; duplicate spraying alerts are filtered.',
    ),
    h1('6. What it does not prove'),
    ul(
      '**Absence of vulnerabilities.** Tests show the presence of the behaviours we checked, not the absence of bugs we did not think of. No external penetration test was performed.',
      '**Coverage of new attack forms.** Signature-based detection only matches the patterns listed; an attacker who encodes a payload differently may pass the filter (parameterised SQL and CSP remain the real defence).',
      '**Behaviour at scale or under DDoS.** The demonstration runs on one machine; rate limits were not load-tested, and IP-based rules assume the hosting platform sets the client IP header.',
      '**Security outside the system boundary.** It says nothing about the user\'s device or mailbox, the Vercel and Supabase owner accounts, or what an approved doctor does with information they were allowed to see.',
      '**Live e-mail delivery.** Alerts were captured from the mail outbox in test mode; delivery through Gmail SMTP in production was checked separately, not in this run.',
    ),
  ],
};

// =====================================================================
// D6: final report = executive summary + D1..D5 + conclusion
// =====================================================================
const strip = (blocks) => blocks; // sections are reused as-is
const part = (title, d) => [h1(title, { newPage: true }), small(`Lead author(s): ${d.meta.leads}`), ...strip(d.blocks.map((b) => (b.k === 'h1' ? h2(b.t) : b.k === 'h2' ? { ...b, k: 'h3' } : b)))];

const D6 = {
  meta: { kicker: 'Deliverable 6', title: 'Final Report', subtitle: 'AirEyes Information Security Project: the complete study, from system description to demonstration, with conclusions and team contributions.', leads: 'M. Mohid Mughal (integration), all members' },
  blocks: [
    h1('Executive summary'),
    p('AirEyes is an air-quality and asthma companion web app that handles **special-category health data**. We first audited the original Airyze app and found **16 vulnerabilities (3 Critical, 3 High)**, including committed secrets, no real authentication and a public database table that exposed all 598 users\' password hashes. We then rebuilt the system to the full SRS v1.21 / SDD v1.0 scope and designed security in from the start.'),
    ul(
      '**Identity:** Argon2id with pepper, 12-character minimum, breached-password check, 5-password history, 90-day ageing; lock after 3 failed attempts with exponential back-off and an e-mailed self-unlock; TOTP MFA mandatory for privileged roles.',
      '**Sessions:** 15-minute JWT in memory, rotating refresh tokens with reuse detection, CSRF protection, idle timeout, "sign out everywhere".',
      '**Authorisation in the database:** least-privilege role and 70 Row Level Security policies; a doctor reads a patient only through a patient-approved, scoped, expiring link; administrators cannot read health data at all.',
      '**Cryptography and integrity:** AES-256-GCM field encryption, blind indexes, SHA-256 integrity on every shared report, watermarked PDFs, hash-chained audit log.',
      '**Detection:** application IDPS with signatures and correlation rules, security-event feed and e-mail alerts.',
    ),
    p(`**Evidence:** 43 of 43 automated tests pass, the Deliverable 5 demonstration passes ${demo.passed} of ${demo.total} checks, \`npm audit\` reports 0 known vulnerabilities, and the system is live at https://aireyes-is-web.vercel.app. The baseline remains deployed, unchanged, for comparison.`),
    h2('Contents'),
    ol('Deliverable 1: System description, assets and CIA requirements', 'Deliverable 2: Threats, vulnerabilities and risk assessment', 'Deliverable 3: Security model and its limitations', 'Deliverable 4: Proposed security solution', 'Deliverable 5: Technical demonstration', 'Conclusion, team contributions and references', 'Appendix: asset → threat → control → evidence'),
    ...part('Part 1. System description, assets and CIA requirements', D1),
    ...part('Part 2. Threats, vulnerabilities and risk assessment', D2),
    ...part('Part 3. Security model and its limitations', D3),
    ...part('Part 4. Proposed security solution', D4),
    ...part('Part 5. Technical demonstration', D5),
    h1('Part 6. Conclusion, team contributions and references', { newPage: true }),
    h2('Conclusion'),
    p('The baseline app worked, but its foundations were insecure: identity was asserted by the client and the database was public. AirEyes moves every trust decision to the server and, for health data, into the database itself. On top of that it layers strong authentication, short-lived sessions, encryption, integrity checks, intrusion detection and a verifiable audit trail. Every threat in the register maps to at least one control and at least one test or screenshot (Appendix). The remaining risks are mostly organisational (key custody, human doctor verification, the user\'s own device) and are stated as limitations in Part 3.'),
    p('**Future work:** keys in a KMS or HSM; WebAuthn passkeys; a pinned database certificate; an external penetration test; a network WAF and bot management; automated PMDC licence checks; a privacy impact assessment with a clinical partner.'),
    h2('Team contributions'),
    p('All five members took part in the SRS and SDD, in reviewing every deliverable, in testing and in the presentation. Main responsibilities were divided as follows.'),
    table(['Member', 'Main responsibility in the build', 'Deliverables led'], TEAM, [1.6, 4.4, 1.2]),
    h2('References'),
    ol(
      'M. E. Whitman and H. J. Mattord, *Principles of Information Security*, 4th ed., Course Technology, 2012: Ch. 4 (risk management) and Ch. 7 (intrusion detection and prevention systems).',
      'OWASP Application Security Verification Standard 4.0.3; OWASP Top 10 (2021); OWASP Top 10 for LLM Applications (2025).',
      'NIST SP 800-63B, Digital Identity Guidelines: Authentication and Lifecycle Management.',
      'NIST SP 800-38D, Recommendation for Block Cipher Modes of Operation: Galois/Counter Mode (GCM).',
      'RFC 6238 (TOTP), RFC 7519 (JWT), RFC 8725 (JWT Best Current Practices), RFC 9106 (Argon2).',
      'A. Shostack, *Threat Modeling: Designing for Security* (STRIDE), Wiley, 2014.',
      'PostgreSQL 16 documentation: Row Security Policies.',
      'US EPA, Technical Assistance Document for the Reporting of Daily Air Quality (AQI), 2024.',
      'AirEyes group, SRS v1.21, SDD v1.0 and Risk Assessment of Project AirEyes (BESE-29B).',
    ),
    h1('Appendix: asset → threat → control → evidence', { newPage: true }),
    table(['Asset', 'Threats', 'Controls', 'Evidence'], [
      ['A1 Health records', 'T2, T3, T8, T11', 'RLS owner + scoped doctor, AES-GCM, no admin policy, audit', 'Tests AC-3, AC-5, AC-6, CR; demo B4, B10–B12'],
      ['A2 Consultation reports', 'T2, T7, T20, T23', 'REPORTS scope + active link, SHA-256, read-only, watermark, expiry, revoke, audit', 'Test AC-7; screenshots 20, 21'],
      ['A3 Location / exposure', 'T2, T3, T19', 'Consent gate, location precision, encryption, blurred community locations', 'Consent and community tests; screenshot 18'],
      ['A4 Credentials / sessions', 'T1, T4, T10, T14, T22', 'Argon2id + pepper, lockout, self-unlock, MFA, JWT + rotation, OTP limits', 'Tests IA-1–IA-4; demo A1–A22, C8–C12'],
      ['A5 Doctor credentials', 'T6, T15', 'Encrypted licence, blind index, magic-byte upload, admin verification', 'Verification and upload tests; screenshots 16, 17'],
      ['A6 Identity / contact', 'T3, T13', 'Encrypted e-mail, name, phone; blind index; no enumeration', 'Tests IA-2, CR'],
      ['A7 Audit / events', 'T8, T9, T20', 'Append-only grants, hash chain, verification', 'Test CR; demo C13–C17; screenshots 22–24'],
      ['A8 Platform keys', 'T12', 'Env-only keys, fail-closed config, gitleaks, key versions', 'CI gitleaks job; config tests'],
      ['A9 AI conversations', 'T16, T3', 'Guardrails, de-identified facts, encryption, rate limit', 'AI tests; screenshot 10'],
      ['A10 Links / consents', 'T2, T5, T14', 'Patient-only approve and revoke, single-use code, guard triggers', 'Tests AC-4, AC-8; demo B7–B9, B13'],
      ['A11 Community', 'T19, T11', 'Pseudonyms, blurring, moderation, validation', 'Community test'],
      ['A12 AQI / alerts', 'T17, T18', 'Rate limits, missing stays missing, provenance, cron secret', 'AQI engine and jobs tests'],
    ], [1.5, 1.2, 2.7, 1.9], { size: 17 }),
  ],
};

module.exports = { D1, D2, D3, D4, D5, D6, TEAM };
