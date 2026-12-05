# AirEyes: Information Security Project Report

**System:** AirEyes, a personal air-quality and asthma companion web app (patient PWA, doctor, administrator and moderator consoles)
**Baseline studied:** Airyze, the original AQI monitoring app (kept unchanged and deployed separately for comparison)
**Specification:** AirEyes SRS v1.21 and SDD v1.0
**Course:** Information Security, NUST Military College of Signals
**Instructor:** Lecturer Hira Khan
**Team:** M. Mohid Mughal, Sabahat ul Hasan, Ahmed Javed, Daniyal Munib, Ahmed Zaheer (BESE-29B)
**Date:** 30 November 2026

| | Baseline (Airyze) | AirEyes v2 |
|---|---|---|
| Live URL | https://airyze-baseline-web.vercel.app | https://aireyes-is-web.vercel.app |
| Code | `mohid-mughal/AIRYZE-Enhanced` | `mohid-mughal/Aireyes_IS` |
| Database | original Supabase project | separate copy "AIREYES IS - SUPABASE", private `app` schema |

---

## Contents

1. Executive summary
2. Deliverable 1: System description, assets and CIA requirements
3. Deliverable 2: Threats and vulnerabilities, prioritised by likelihood and impact
4. Deliverable 3: Security model and its limitations
5. Deliverable 4: Controls, architecture diagram and residual risk
6. Deliverable 5: Technical demonstration (what it proves and what it does not)
7. Deliverable 6: Conclusion, team contributions and references
8. Appendix A: Asset → threat → control → evidence register
9. Appendix B: How a doctor report is protected, end to end
10. Appendix C: Viva questions and answers

---

## 1. Executive summary

AirEyes handles **special-category health data**: asthma symptoms, action plans, medication notes, where a patient was and what they breathed, and reports shared with doctors. A leak would expose a person's medical condition and movements; a tampered report could mislead a clinician.

We first audited the original Airyze app and found **16 vulnerabilities (3 Critical, 3 High)**, including committed secrets, no real authentication (the server trusted a `user_id` sent by the browser), and RLS turned off so that the public Supabase key returned **all 598 user rows with password hashes**.

We then rebuilt the system to the full SRS v1.21 / SDD v1.0 scope (patient PWA, verified-doctor dashboard, administrator and moderator consoles) and designed security in from the start:

* **Identity:** Argon2id + pepper, 12-character minimum, breached-password check (k-anonymity), 5-password history, **90-day password aging** with a 14-day warning, forced change for bootstrap accounts.
* **Brute force:** **lock after 3 failed attempts**, exponential back-off (1, 2, 4, 8 … minutes, capped at 24 h), per-IP rate limits, and an **e-mailed self-unlock code** that also marks the device as trusted, so an attacker cannot keep the real user locked out.
* **MFA:** TOTP (RFC 6238) with replay protection, single-use recovery codes, e-mail OTP fallback; **mandatory** for doctors, administrators and moderators.
* **Sessions:** 15-minute **JWT** access tokens (HS256, `kid`, `iss`, `aud`, `alg` pinned) held in memory only, rotating refresh tokens in `__Host-` HttpOnly cookies with **reuse detection**, double-submit CSRF, 30-minute idle timeout, "sign out everywhere".
* **Authorisation in the database:** a least-privilege role (`aireyes_app`, NOBYPASSRLS) and **70 Row Level Security policies**. A doctor can read a patient's data only through an active, unexpired, patient-approved link, inside the approved scope, while verified and while the patient's consent stands. Administrators and moderators have **no policy at all** on health tables.
* **Cryptography:** AES-256-GCM field encryption for 16 sensitive columns with the column name bound as AAD, HMAC blind indexes for lookups, SHA-256 integrity hash on every shared report, TLS everywhere, HSTS.
* **Accountability:** append-only, **hash-chained audit log** that detects any edit or deletion, security-event feed with severities, e-mail alerts to admins.
* **Application layer:** strict CSP and security headers, Zod validation on every input, an intrusion-detection filter, magic-byte upload checks, CSV formula neutralisation, AI prompt-injection and medical-advice guardrails, error messages without internals.

**Evidence:** 43 of 43 automated tests pass (33 security, 10 functional), `npm audit` reports **0 vulnerabilities** in both apps, and 24 end-to-end screenshots show each control working in the real UI.

---

# 2. Deliverable 1: System description, assets and CIA requirements

## 2.1 What the system does

| Actor | Main functions (SRS section) |
|---|---|
| Patient | Live and forecast AQI for any place (4.3), hourly personal exposure monitoring with consent (4.4), "Air Story" timeline (4.5), symptom journal with safety prompts (4.6), AI assistant with guardrails (4.7), activity and route planners (4.8, 4.9), community reports, forum and polls (4.10), link with a doctor and choose what they see (4.11), consultation reports (4.13), privacy centre (export, erase, delete account) (4.2) |
| Doctor | Apply with licence and documents, wait for verification (4.1); after verification and MFA: list of linked patients, read-only scoped patient view, confirm profile entries, read shared reports and PDFs, manage clinics (4.12) |
| Administrator | Verify doctors with evidence, manage users (suspend, role, unlock, force password change, revoke sessions), security events, audit log with integrity check, data-source notices (4.14) |
| Moderator | Review flagged community content and act (hide, keep, warn, escalate, remove, restore) (4.10) |
| System jobs | Hourly monitoring, AQI alerts, plan-change alerts, retention purge, password-expiry reminders |

## 2.2 Architecture

```
 Browser (React 19 PWA)                      Vercel (same origin, HTTPS + HSTS)
 ┌──────────────────────────┐   /v1/*  ┌─────────────────────────────────────────────┐
 │ access JWT in memory only│ ───────► │ Express 5 API (serverless)                  │
 │ __Host- refresh cookie   │          │  helmet/CSP → rate limit → IDS → JWT verify │
 │ CSRF header on refresh   │          │  → RBAC can() → Zod validate → module       │
 │ SW caches app shell only │          │  → asUser(): BEGIN; set app.user_id/role    │
 └──────────────────────────┘          └───────────────┬─────────────────────────────┘
                                                       │ TLS, role aireyes_app (NOBYPASSRLS)
                                       ┌───────────────▼─────────────────────────────┐
                                       │ Postgres (Supabase copy), private schema app │
                                       │ 70 RLS policies, guard triggers, hash-chained│
                                       │ audit log, AES-GCM ciphertext columns        │
                                       └──────────────────────────────────────────────┘
 External: OpenWeather / Open-Meteo (AQI), OSRM (routes), Groq / Gemini (AI), Gmail SMTP, HIBP range API
```

## 2.3 Asset register and classification

| ID | Asset | Examples | Class | C | I | A |
|---|---|---|---|---|---|---|
| A1 | Patient health records | symptom journal text and severity, health profile entries, asthma action plan, outdoor notes | Special category (health) | **High** | **High** | Med |
| A2 | Consultation reports | patient-built report shared with one doctor, PDF | Special category | **High** | **High** | Med |
| A3 | Location and exposure history | saved places, hourly exposure records, route plans | Personal, sensitive | **High** | Med | Low |
| A4 | Authentication secrets | password hashes, TOTP secrets, recovery codes, refresh tokens, OTPs | Secret | **High** | **High** | Med |
| A5 | Doctor credentials | licence number, uploaded licence/degree/ID documents | Personal, regulated | **High** | **High** | Low |
| A6 | Identity and contact data | e-mail, full name, phone | Personal | Med | Med | Low |
| A7 | Audit log and security events | who read which patient, admin decisions, lockouts | Evidence | Med | **High** | Med |
| A8 | Platform keys | JWT signing keys, data-encryption keys, HMAC key, DB password, API keys, cron secret | Secret | **High** | **High** | **High** |
| A9 | AI conversations | assistant questions and answers | Personal, may contain health | **High** | Med | Low |
| A10 | Doctor–patient links and consents | link status, scope, expiry, consent records | Control data | Med | **High** | Med |
| A11 | Community content | reports, forum posts, polls | Public / pseudonymous | Low | Med | Med |
| A12 | Environmental data and alerts | AQI observations, forecasts, alert e-mails | Public, safety-relevant | Low | **High** | **High** |

## 2.4 Security requirements (CIA)

**Confidentiality**
* C1. Only the patient can read their own health, location and AI data (A1, A3, A9).
* C2. A doctor sees a patient's data only after the patient approves that doctor, only the categories approved, only until the chosen expiry, only while the doctor is verified (SRS 5.5.1–5.5.2).
* C3. Administrators and moderators can never read health data (SRS 5.5.1).
* C4. Secrets (A4, A8) are never stored in plaintext, never logged, never committed.
* C5. Sensitive columns stay unreadable even if the database or a backup leaks.

**Integrity**
* I1. A shared report must reach the doctor exactly as the patient previewed it.
* I2. Users cannot change their own role, status, verification or lock state.
* I3. The audit trail cannot be edited or deleted without detection.
* I4. AQI values are never invented: missing data stays missing and its source and age are shown.
* I5. Doctors can only confirm a profile entry, never rewrite patient data.

**Availability**
* V1. Brute force or abuse must not lock legitimate users out (self-unlock).
* V2. Rate limits protect login, OTP sending, AI and report generation.
* V3. Nightly encrypted backups; scheduled jobs keep alerts flowing.

**Accountability and privacy**
* P1. Every read of patient data by a doctor is logged.
* P2. Consent is explicit, recorded and revocable; data can be exported and erased.

---

# 3. Deliverable 2: Threats and vulnerabilities

## 3.1 Method

Threats were identified with **STRIDE** per asset and per trust boundary (browser ↔ API, API ↔ database, API ↔ third parties, admin ↔ system). Each threat is scored **Likelihood (1–5) × Impact (1–5)**; ≥15 is Critical, 10–14 High, 5–9 Medium, <5 Low. Scores are *inherent* (before controls).

## 3.2 Baseline findings (Airyze, as audited)

| # | Finding | Severity |
|---|---|---|
| B1 | Real API keys and Gmail app password committed to the public repo | Critical |
| B2 | No authentication: server trusted `user_id` from the client (IDOR on every user route) | Critical |
| B3 | RLS off + anon key: all 598 user rows incl. bcrypt hashes downloadable from Supabase REST | Critical |
| B4 | No brute-force protection or rate limits | High |
| B5 | Any visitor could trigger alert e-mails to any user | High |
| B6 | AI endpoints open to prompt injection and abuse | High |
| B7–B16 | Missing headers, verbose errors, XSS-prone rendering, weak password rules, 30 vulnerable dependencies, no audit log, no MFA, no session expiry, CORS `*`, no input validation | Medium/Low |

These findings shaped the v2 design. The baseline remains deployed, unchanged, so the difference can be shown live.

## 3.3 Threat register for AirEyes v2 (prioritised)

| ID | Threat (STRIDE) | Asset | L | I | Risk | Main controls (see §5) |
|---|---|---|---|---|---|---|
| T1 | Online password guessing / credential stuffing (S) | A4, all | 5 | 5 | **25 Critical** | 3-attempt lockout, exponential back-off, IP rate limit, breached-password check, MFA |
| T2 | Doctor or other user reads a patient's health data without permission (I, E) | A1, A2, A3 | 4 | 5 | **20 Critical** | RLS `doctor_can_read`, link approval + scope + expiry, verification gate, audit |
| T3 | Database or backup leak (I) | A1–A6, A9 | 3 | 5 | **15 Critical** | AES-256-GCM fields, blind indexes, Argon2id+pepper, keys outside DB, encrypted backups |
| T4 | Session hijack: stolen token, XSS, CSRF (S, E) | A4, all | 4 | 4 | **16 Critical** | 15-min JWT in memory, HttpOnly `__Host-` cookie, rotation with reuse detection, CSRF token, CSP |
| T5 | Privilege escalation: user sets own role/status/verification (E) | A10, all | 3 | 5 | **15 Critical** | Server-side RBAC, guard triggers, admin-only routes with MFA, no API path to admin |
| T6 | Fake doctor obtains access (S) | A1, A2 | 3 | 5 | **15 Critical** | Admin verification with evidence, licence encrypted + unique, MFA, verification expiry |
| T7 | Tampering with a shared report (T) | A2 | 2 | 5 | **10 High** | Encrypted snapshot, SHA-256 stored at share time, verified on every read, read-only |
| T8 | Insider administrator abuses access (E, I) | A1, A7 | 2 | 5 | **10 High** | No admin RLS on health tables, reason required, self-action blocked, hash-chained audit |
| T9 | Audit log tampering to hide misuse (T, R) | A7 | 2 | 5 | **10 High** | Append-only grants, hash chain, `audit_verify()` in admin UI |
| T10 | Malicious lockout of a real user (D) | A4 | 4 | 3 | **12 High** | Self-unlock by e-mailed OTP, trusted-device cookie bypasses lock, admin unlock |
| T11 | Injection: SQL, XSS, path, header (T, E) | all | 3 | 5 | **15 Critical** | Parameterised SQL only, Zod schemas, React escaping, CSP, IDS filter |
| T12 | Secret leakage from repo, logs, client bundle (I) | A8 | 3 | 5 | **15 Critical** | No secrets in git (gitleaks in CI), fail-closed config, redacted logs, keys only in Vercel env |
| T13 | Account enumeration (I) | A6 | 4 | 2 | **8 Medium** | Identical responses and timing for unknown e-mails |
| T14 | OTP / link-code guessing (S) | A4, A10 | 3 | 4 | **12 High** | 6-digit OTP, 5 tries then burned, 10-min TTL; link code 40-bit, HMAC-stored, single use, 15 min |
| T15 | Malicious file upload (T, E) | A5 | 3 | 4 | **12 High** | Magic-byte type check, size cap, encrypted at rest, never served inline |
| T16 | AI prompt injection or unsafe medical advice (T, safety) | A9, users | 4 | 4 | **16 Critical** | Input guardrails, emergency detection, output filter for diagnosis/prescription, rate limit, encrypted history |
| T17 | Denial of service / cost abuse (D) | A12 | 4 | 3 | **12 High** | Global and per-feature rate limits, statement timeouts, Vercel edge |
| T18 | Wrong or stale AQI shown as current (T, safety) | A12 | 3 | 4 | **12 High** | Missing stays missing, provenance and age shown, freshness thresholds, data-source notices |
| T19 | Re-identification from community posts (I) | A3, A11 | 3 | 3 | **9 Medium** | Pseudonymous authors, blurred locations, moderation |
| T20 | Repudiation: "I never shared that" / "I never viewed that" (R) | A2, A7 | 3 | 3 | **9 Medium** | Audit of approve, share, view, PDF, revoke with actor and time |
| T21 | Vulnerable dependency (all) | all | 3 | 4 | **12 High** | `npm audit` in CI (0 found), pinned lockfiles, minimal dependencies |
| T22 | Weak or reused passwords, old passwords never rotated (S) | A4 | 4 | 4 | **16 Critical** | 12-char policy, strength meter, breached check, 5-history, 90-day aging |

---

# 4. Deliverable 3: Security model and its limitations

## 4.1 Model

AirEyes combines three classic models:

1. **Role-based access control (RBAC)** for *what kind* of action a user may attempt. Roles: PATIENT, DOCTOR, ADMINISTRATOR, MODERATOR, SYSTEM. Permissions are declared once in `backend/src/security/rbac.js` (`can('doctor:clinical')`, `can('admin:users')` …) and checked before any handler runs.
2. **Discretionary, owner-controlled access** for *whose data*: a patient is the owner of their health data and grants a specific doctor a specific scope (`PROFILE`, `ENVIRONMENT`, `SYMPTOMS`, `REPORTS`), location precision and expiry. Only the owner can grant or revoke.
3. **Mandatory enforcement in the reference monitor (the database)**: every query runs as `aireyes_app` inside a transaction that sets `app.user_id` and `app.role` from the *verified JWT*, never from client input. RLS policies are the reference monitor: even a bug in an API route cannot return rows the policy forbids.

Formally, a doctor *d* can read row *r* of patient *p* in category *c* iff

```
role(d)=DOCTOR ∧ verified(d) ∧ ¬expired(verification(d))
∧ ∃ link(p,d): status=ACTIVE ∧ (expires_at is null ∨ expires_at > now) ∧ c ∈ scope
∧ consent(p, DOCTOR_SHARING) = granted
```
which is exactly `app.doctor_can_read(owner, scope)` in the RLS migration.

Integrity follows a **Clark–Wilson** style: users never write sensitive state directly; they call well-formed transactions (approve link, share report, admin decision) that validate input, require a reason where relevant, and write an audit record in the same transaction.

**Principles applied:** least privilege (NOBYPASSRLS DB role, admins have no health access), defence in depth (RBAC + RLS + encryption + audit), fail-safe defaults (RLS deny by default, API refuses to start with missing keys), complete mediation (every request passes JWT, RBAC, validation and RLS), separation of duty (admin verifies doctors but cannot read patients; doctors read but cannot alter), open design (security does not depend on secrecy of code; repo is public).

## 4.2 Limitations (stated honestly)

| # | Limitation | Why it remains | Mitigation / future work |
|---|---|---|---|
| L1 | Encryption keys live in Vercel environment variables, not an HSM/KMS | Free tier, student project | Keys rotate by version (`DATA_ENC_KEYS=1:…,2:…`); move to a KMS |
| L2 | The database owner (Supabase `postgres`) bypasses RLS | Needed for migrations | Owner password is never in the app; used only by the setup script on a trusted machine |
| L3 | A verified doctor who is approved can copy what they see | Read-only is enforced in software, not in the doctor's head | Scoped, time-limited links, audit of every view, revocation |
| L4 | E-mail is the self-unlock and OTP channel | If the e-mail account is compromised, so is the unlock path | MFA still required for privileged roles; TOTP preferred |
| L5 | DB TLS is encrypted but certificate is not pinned unless `DB_CA_CERT` is set | Supabase pooler certificate chain | Set `DB_CA_CERT` for full verification |
| L6 | Doctor verification relies on an admin checking a public register manually | No PMDC API | Evidence text is required and audited; verification expires |
| L7 | AI guardrails are pattern- and policy-based | No model is perfectly steerable | Output filter + fallback; assistant never diagnoses; disclaimers |
| L8 | Rate-limit counters are per deployment database, not a global edge WAF | Free tier | Vercel edge protection; can add a WAF |
| L9 | Browser compromise (malware, malicious extension) defeats any web app | Outside our control | Short token life, MFA, session list with sign-out |

---

# 5. Deliverable 4: Controls, architecture diagram and residual risk

## 5.1 Control architecture

```mermaid
flowchart LR
  U[Browser PWA] -->|HTTPS, HSTS, CSP| E[Vercel edge]
  E --> H[Security headers<br/>helmet, frame deny]
  H --> RL[Rate limits<br/>global, auth/IP, OTP, AI]
  RL --> IDS[Intrusion filter<br/>decoded payload checks]
  IDS --> AUTH[JWT verify<br/>alg, kid, iss, aud, exp<br/>token_version, idle timeout]
  AUTH --> MFA{Privileged role?<br/>MFA enrolled?}
  MFA --> RBAC[RBAC can&#40;&#41;]
  RBAC --> VAL[Zod validation]
  VAL --> MOD[Module logic<br/>guardrails, uploads, consent gate]
  MOD -->|asUser: set app.user_id/role| DB[(Postgres app schema<br/>role aireyes_app NOBYPASSRLS)]
  DB --> RLS[70 RLS policies<br/>doctor_can_read]
  DB --> TRG[Guard triggers<br/>role, status, verification]
  DB --> AUD[Hash-chained audit log]
  MOD --> CRY[AES-256-GCM fields<br/>HMAC blind index<br/>Argon2id + pepper]
  AUD --> SEC[Security events + admin e-mail]
```

## 5.2 Controls by area

### Identification and authentication
| Control | Implementation | Threats |
|---|---|---|
| Password policy | ≥12 chars, ≤128, not containing name/e-mail, not in breach corpus (HIBP k-anonymity range API), strength meter in UI | T1, T22 |
| Password storage | Argon2id (m=19 MiB, t=2, p=1) with a server-side pepper; history of last 5 hashes | T3, T22 |
| **Password aging** | 90-day maximum age; warning banner from day 76; expired password allows only "change password"; daily reminder job | T22 |
| **Brute-force lockout** | Lock after the 3rd consecutive failure for 60 s × 2^(n−1), capped at 24 h; level decays after a quiet day; correct password refused while locked | T1 |
| **Anti-lockout (self-unlock)** | "Locked out?" sends a 6-digit e-mail code (10 min, 5 tries); success unlocks and sets a signed **trusted-device** cookie so attacker failures from elsewhere no longer lock this browser; admins can also unlock with a reason | T10 |
| **MFA** | TOTP (SHA-1, 30 s, ±1 step) with last-used-step replay block; 10 single-use recovery codes stored hashed; e-mail OTP fallback; mandatory and non-removable for DOCTOR/ADMIN/MODERATOR, who are blocked from their console until enrolled | T1, T4, T6, T8 |
| Account enumeration | Same response, status and work factor for unknown e-mails on login, forgot, unlock | T13 |
| E-mail verification | Account stays PENDING_VERIFICATION until the OTP is entered | T6 |

### Sessions and tokens (**JWT**)
| Control | Implementation | Threats |
|---|---|---|
| Access token | HS256 JWT, 15 min, claims `sub, role, sid, tv, mfa`, header `kid`, `iss=aireyes-api`, `aud=aireyes-app`; algorithm pinned so `alg=none` and RS/HS confusion fail; kept **in memory only** (not localStorage) | T4 |
| Key rotation | `JWT_KEYS="kidA:…,kidB:…"`; tokens verify against any listed key, new tokens use `JWT_ACTIVE_KID` | T12 |
| Refresh token | Opaque 256-bit random, stored as SHA-256, `__Host-aireyes_rt` cookie (HttpOnly, Secure, SameSite=Strict, Path=/); **rotates on each use; reuse of an old token revokes the whole session family** | T4 |
| CSRF | Double-submit token (`__Host-aireyes_csrf` + `X-CSRF-Token`) on refresh and logout; API uses bearer tokens, not cookies, for everything else | T4 |
| Timeouts and revocation | 30 min idle, 30 day absolute; `token_version` bump ends all sessions on password change, role change, suspension or "sign out everywhere" | T4, T8 |

### Authorisation and data isolation
| Control | Implementation | Threats |
|---|---|---|
| RBAC | Central permission map; every route declares `can(...)` | T2, T5 |
| Least-privilege DB role | `aireyes_app`: NOSUPERUSER, NOBYPASSRLS, no DDL, cannot UPDATE/DELETE audit log; `anon`/`authenticated` revoked from schema | T2, T3, T9 |
| Row Level Security | 70 policies; owner-only tables; health tables add `doctor_read` via `doctor_can_read(owner, scope)`; **no admin/moderator policy on health tables** | T2, T8 |
| Guard triggers | Users cannot change `role`, `status`, `locked_until`, `mfa_*`, verification fields; doctors may only set provenance to `CLINICIAN_CONFIRMED` | T5 |
| Doctor verification gate | Doctor routes require VERIFIED and unexpired status, checked on every request | T6 |
| Patient-controlled linking | 40-bit single-use code (HMAC-stored, 15 min, rate-limited, wrong guesses logged); doctor gets nothing until the patient approves scope, precision and expiry; revocation is immediate and also revokes shared reports | T2, T14 |
| Admin safeguards | Reason required on every admin action; cannot act on own account; decisions audited and notified | T8 |

### Cryptography and data protection
| Control | Implementation | Threats |
|---|---|---|
| Field encryption | AES-256-GCM, random 96-bit IV, format `v<key>.iv.tag.ct`, **column label as AAD** so ciphertext cannot be moved between columns. Encrypted: `users.email`, `users.full_name`, `users.phone`, `users.mfa`, `symptom.text`, `profile.entry`, `profile.action_plan`, `profile.outdoor`, `loc.label`, `pmon.label`, `pmon.notes`, `report.content`, `ai.msg`, `doctor.license`, `doctor.credential`, `community.photo` | T3 |
| Blind indexes | HMAC-SHA256 for e-mail, licence and link-code lookups without storing plaintext | T3, T14 |
| Report integrity | SHA-256 of the report snapshot stored at preview; checked on every doctor read and PDF; mismatch returns `INTEGRITY` error | T7 |
| Transport | HTTPS only, HSTS (2 years, preload), TLS to Postgres | T4 |
| Backups | Nightly `pg_dump` of the app schema, encrypted with GPG AES-256 in GitHub Actions | T3, V3 |
| Retention | Scheduled purge of expired codes, tokens, soft-deleted records | T3 |

### Application layer
| Control | Implementation | Threats |
|---|---|---|
| Headers | CSP (`default-src 'self'`, no inline script, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` on `/v1` | T4, T11 |
| Validation | Zod schema on every body, query and param; parameterised SQL only | T11 |
| Intrusion detection | URL-decoded request sample checked for SQLi, XSS, path traversal and template-injection patterns; rejected and logged as a security event | T11 |
| Uploads | Type from magic bytes (PDF/PNG/JPEG only), 3 MB cap, SHA-256 recorded, stored encrypted, downloaded as attachment | T15 |
| CSV export | Cells starting with `= + - @` are prefixed to stop spreadsheet formula injection | T11 |
| AI guardrails | Prompt-injection patterns refused before the model; emergencies ("can't breathe", "lips blue", "not breathing") answered with 1122 guidance; outputs containing diagnosis/prescription replaced with a safe fallback; per-user rate limit; history encrypted | T16 |
| Errors | `{error:{code,message,requestId}}` only; no stack, SQL or file paths | T11, T12 |
| Service worker | Caches the static app shell only, never `/v1` responses | T3 |
| Secrets hygiene | `.env*` ignored; gitleaks in CI; config fails closed if a key is missing or short; logs redact tokens | T12 |

### Monitoring and accountability
| Control | Implementation | Threats |
|---|---|---|
| Audit log | Every login, MFA change, link approve/revoke, doctor view, report share/view/PDF, admin action; actor, role, target, request id, hashed IP | T8, T20 |
| Hash chain | Each row stores `SHA-256(prev_hash ‖ row)` under an advisory lock; `app.audit_verify()` walks the chain; admin overview shows "Hash chain intact across N entries" | T9 |
| Security events | Lockouts, invalid link codes, IDS hits, token reuse, with severity, acknowledge workflow and e-mail alert to `SECURITY_ALERT_EMAILS` | T1, T4, T11 |

### Privacy
Consent records per feature (location, monitoring, voice, doctor sharing) gate the matching features in the API; export of all owned data (decrypted, JSON); erase by category; delete account requires password and the phrase `DELETE MY ACCOUNT`.

## 5.3 Residual risk

| Threat | Inherent | Residual | Reason it is acceptable |
|---|---|---|---|
| T1 Password guessing | 25 | **4 Low** | 3 tries per lock window with doubling delay ≈ a handful of guesses per day; MFA for privileged roles |
| T2 Unauthorised health read | 20 | **5 Medium** | Enforced in the DB; remaining risk is an approved doctor copying data (L3) |
| T3 DB/backup leak | 15 | **4 Low** | Ciphertext without keys; keys outside DB (L1 remains) |
| T4 Session hijack | 16 | **6 Medium** | Short-lived memory token; browser malware still possible (L9) |
| T5 Escalation | 15 | **3 Low** | Guard triggers + RBAC, tested |
| T6 Fake doctor | 15 | **6 Medium** | Human verification (L6) |
| T7 Report tampering | 10 | **2 Low** | Hash checked on every read |
| T8 Insider admin | 10 | **4 Low** | No health access; audited |
| T9 Audit tampering | 10 | **3 Low** | Chain verification; owner role could rebuild the chain (L2) |
| T10 Malicious lockout | 12 | **3 Low** | Self-unlock + trusted device |
| T11 Injection | 15 | **3 Low** | Parameterised SQL, CSP, validation |
| T12 Secret leakage | 15 | **4 Low** | gitleaks, env-only keys |
| T16 AI misuse | 16 | **6 Medium** | Guardrails are probabilistic (L7) |
| T22 Weak passwords | 16 | **4 Low** | Policy + aging + breach check |

No residual risk is rated High or Critical.

---

# 6. Deliverable 5: Technical demonstration

## 6.1 Automated tests

Command: `cd backend && npm test` against a real PostgreSQL 16 with the same migrations as production (CI runs the migrations twice to prove they are re-runnable). Full output: [`docs/evidence/test-output.txt`](evidence/test-output.txt).

```
Test Suites: 2 passed, 2 total
Tests:       43 passed, 43 total
```

| Test id | What it proves |
|---|---|
| IA-1 | Weak passwords rejected; hashes are Argon2id with pepper; expired (> 90 days) password blocks everything except changing it; warning 14 days before |
| IA-2 | Lock schedule is exponential and capped; 3rd wrong password locks and even the right password is refused; self-unlock by e-mail code works and trusts the device; unknown e-mails behave like real ones; OTP limited to 5 tries |
| IA-3 | TOTP required after password, codes cannot be replayed, recovery codes single-use; privileged roles blocked without MFA; MFA cannot be removed by doctor/admin/moderator |
| IA-4 | Forged, re-signed and `alg=none` JWTs rejected; refresh rotation with reuse → session revoked; sign-out-everywhere and idle timeout end sessions server-side |
| AC-1…AC-9 | Role matrix; unverified doctor gets nothing; verified doctor without link gets nothing; link code single-use and no data before approval; **scope enforced by the database**; other doctors and admins can never read health data; report preview → share → read-only → revoke with integrity check; users cannot escalate role or unlock themselves in the DB; API DB role is not superuser and cannot bypass RLS |
| CR | Health text, locations and contact data stored as AES-256-GCM ciphertext bound to the column; audit log append-only and tampering detected |
| AP | Security headers present; IDS rejects injection payloads and logs an event; errors leak no stack/SQL; uploads checked by magic bytes; CSV formula neutralised; job endpoints need the cron secret |
| PR | Export contains only the requester's data; erase and delete need confirmation |
| Functional (10) | AQI engine (EPA 2024 breakpoints, missing stays missing), consent gates, symptom safety flag, AI guardrails, planner, community + moderation, admin doctor verification, notifications and jobs |

Dependency scan: `npm audit --omit=dev` → **0 vulnerabilities** in backend and frontend (baseline had 30).

## 6.2 End-to-end screenshots (real UI, `docs/evidence/v2/`)

| # | Screenshot | Control shown |
|---|---|---|
| 01 | register-weak-password | Password policy + strength meter |
| 02 | lockout-after-3-attempts | Lock after 3 failures, time remaining |
| 03 | self-unlock-code | Self-unlock against malicious lockout |
| 04 | patient-home | Consent-first monitoring prompt, disclaimer |
| 05 | mfa-setup-qr | TOTP enrolment |
| 06 | mfa-recovery-codes | One-time recovery codes |
| 07 | journal-safety-reminder | Health-safety prompt on severe entry |
| 08 | privacy-consents | Per-feature consent, export, erase |
| 09 | doctor-link-code | Single-use 15-minute link code + QR |
| 10 | assistant-injection-blocked | AI prompt-injection guardrail |
| 11 | sessions-and-activity | Active sessions, sign-out everywhere, security activity |
| 12 | mfa-challenge | Second factor after password |
| 13 | admin-forced-password-change | Bootstrap admin must change password |
| 14 | admin-blocked-until-mfa | Privileged console blocked without MFA |
| 15 | doctor-gated-until-verified | Doctor module locked before verification |
| 16 | doctor-application | Encrypted licence + magic-byte checked upload with SHA-256 |
| 17 | admin-doctor-verification | Evidence required to approve |
| 18 | patient-approve-scope | Patient chooses scope, location precision, expiry |
| 19 | doctor-scoped-patient-view | Doctor sees only approved categories, read-only |
| 20 | report-preview-and-share | Patient previews exactly what is shared |
| 21 | doctor-reads-shared-report | "Integrity (SHA-256) verified", read-only, expiry |
| 22 | admin-overview-audit-integrity | "Hash chain intact across 627 entries" |
| 23 | admin-security-events | Security event feed with severities |
| 24 | admin-audit-log | Audit trail of logins, links, views |

The scripts that produce these screenshots are in `docs/evidence/scripts/` and can be re-run.

## 6.3 What the demonstration proves, and what it does not

**Proves:** the controls exist and behave as specified under the tested inputs; access decisions are enforced by the database and not only by the UI; tampering with the audit log or a report is detected; secrets are not in the code; known dependency vulnerabilities are absent.

**Does not prove:** absence of all vulnerabilities (testing shows presence, not absence of bugs); resistance to a determined attacker with infrastructure access (Vercel/Supabase owner accounts); security of the user's own device or e-mail; correctness of AI answers in every case; performance under a real DDoS. No external penetration test was performed.

---

# 7. Deliverable 6: Conclusion, team contributions and references

## 7.1 Conclusion

The baseline app was functional but insecure in its foundations: identity was asserted by the client and the database was public. AirEyes moves every trust decision to the server and, for health data, into the database itself, then layers strong authentication, short-lived tokens, encryption, integrity checks and a verifiable audit trail on top. Every threat in the register maps to at least one control and at least one test or screenshot (Appendix A). Remaining risks are mostly organisational (key custody, human doctor verification) and are documented as limitations.

**Future work:** KMS/HSM for keys; WebAuthn passkeys; pinned DB certificate; external penetration test; WAF and bot management; automated PMDC verification; privacy impact assessment with a clinical partner.

## 7.2 Team contributions

| Member | Main responsibility | Deliverables led |
|---|---|---|
| M. Mohid Mughal (lead) | Architecture and integration; authentication (password policy and ageing, lockout, MFA); deployment, CI and secrets | D6, D4 review |
| Sabahat ul Hasan | Asset identification and risk assessment; administrator console and doctor verification | D1, D2 |
| Daniyal Munib | RLS policies, least-privilege database role, guard triggers, encryption, backups | D3 |
| Ahmed Javed | JWT and refresh tokens, CSRF, headers and CSP, validation, intrusion detection and alerting | D4, diagrams |
| Ahmed Zaheer | Patient–doctor linking, report protection, AI guardrails, test suite and evidence | D5, presentation |

All members contributed to the SRS/SDD, reviews, testing and the presentation. The formatted deliverables (Word and PDF) are in `docs/deliverables/out/`.

## 7.3 References

1. OWASP Application Security Verification Standard 4.0.3.
2. OWASP Top 10 (2021) and OWASP Top 10 for LLM Applications (2025).
3. NIST SP 800-63B, Digital Identity Guidelines: Authentication and Lifecycle Management.
4. NIST SP 800-38D, Galois/Counter Mode (GCM).
5. RFC 6238 (TOTP), RFC 7519 (JWT), RFC 8725 (JWT Best Current Practices), RFC 9106 (Argon2).
6. Microsoft STRIDE threat model.
7. US EPA, Technical Assistance Document for the Reporting of Daily Air Quality (AQI), 2024.
8. PostgreSQL 16 documentation: Row Security Policies.
9. AirEyes SRS v1.21 and SDD v1.0 (team documents).

---

# Appendix A: Asset → threat → control → evidence register

| Asset | Threats | Controls | Evidence |
|---|---|---|---|
| A1 Health records | T2, T3, T8, T11 | RLS owner + scoped doctor, AES-GCM, admin no policy, audit | AC-3, AC-5, AC-6, CR; shots 18, 19 |
| A2 Consultation reports | T2, T7, T20 | REPORTS scope + active link, SHA-256 integrity, read-only, expiry, revoke, audit | AC-7; shots 20, 21 |
| A3 Location / exposure | T2, T3, T19 | Consent gate, precision choice (exact/approximate/hidden), encryption, blurred community locations | functional consent test, community test; shots 08, 18 |
| A4 Auth secrets | T1, T4, T10, T14, T22 | Argon2id+pepper, lockout, self-unlock, MFA, JWT + rotation, OTP limits | IA-1…IA-4; shots 01–03, 05, 06, 11, 12 |
| A5 Doctor credentials | T6, T15 | Encrypted licence, blind index, magic-byte upload, admin verification | functional verification test, AP upload test; shots 16, 17 |
| A6 Identity / contact | T3, T13 | Encrypted e-mail/name/phone, blind index, no enumeration | IA-2, CR |
| A7 Audit / events | T8, T9, T20 | Append-only grants, hash chain, verify button | CR audit test; shots 22–24 |
| A8 Platform keys | T12 | Env-only, fail-closed config, gitleaks, key versions | CI gitleaks job; config tests |
| A9 AI conversations | T16, T3 | Guardrails, encryption, rate limit | functional AI tests; shot 10 |
| A10 Links / consents | T2, T5, T14 | Patient-only approve/revoke, single-use code, guard triggers | AC-4, AC-8; shots 09, 18 |
| A11 Community | T19, T11 | Pseudonyms, blurring, moderation, validation | community test |
| A12 AQI / alerts | T17, T18 | Rate limits, missing-stays-missing, provenance, jobs with cron secret | AQI engine test, AP jobs test |

# Appendix B: How a doctor report is protected, end to end

1. **Who can create it.** Only the patient (`can('reports:patient')`), for their own data, for at most 31 days, with a per-user rate limit.
2. **Preview first.** The server builds the report from the patient's own rows and shows it before anything is shared. The snapshot is stored **AES-256-GCM encrypted** (`report.content`) together with its **SHA-256 hash**.
3. **Share to one doctor only.** Sharing requires an **ACTIVE link with the REPORTS scope** to that doctor and sets an expiry (default 7 days). The doctor must be **VERIFIED** with **MFA**.
4. **Database enforcement.** The RLS policy on `consultation_reports` lets the doctor `SELECT` only rows where they are the named recipient, status is `SHARED`, not expired, and `doctor_can_read(patient,'REPORTS')` is true. Any other doctor, an administrator or a moderator gets zero rows, even with a direct SQL query through the API role (test AC-6).
5. **Integrity on every read.** When the doctor opens the report or downloads the PDF, the server decrypts and recomputes the SHA-256; if it differs it refuses with `INTEGRITY`. The UI shows "Integrity (SHA-256) verified" (screenshot 21).
6. **Read-only.** There is no update route for doctors; the PDF is watermarked "verified doctor (read-only)" and carries the non-diagnostic disclaimer.
7. **Accountability.** Preview, share, each view, each PDF download and each revoke are written to the hash-chained audit log with actor, time and request id.
8. **Revocation.** The patient can revoke the report or the whole link at any time; revoking a link also revokes all reports shared to that doctor, effective on the next request.
9. **Transport and storage.** HTTPS with HSTS; `Cache-Control: no-store`; the service worker never caches `/v1`; nightly backups are GPG-encrypted.

# Appendix C: Viva questions and answers

**Why lock after 3 attempts, and doesn't that let an attacker lock users out?** Three failures lock the account with exponential back-off. To stop a malicious lockout, the real user can unlock instantly with a code sent to their e-mail, and that browser gets a signed trusted-device cookie, so further failures from the attacker no longer block it. Admins can also unlock with a recorded reason.

**Why JWT in memory and not localStorage?** localStorage is readable by any script that runs in the page, so one XSS would steal it. A memory token disappears on reload and lives 15 minutes; the long-lived refresh token is an HttpOnly cookie that scripts cannot read, protected by SameSite=Strict and a CSRF token.

**What if someone steals a refresh token?** It rotates on every use. If the old one is presented again, the server knows two parties hold it and revokes the whole session for both.

**Can an administrator read a patient's symptoms?** No. The admin role has no RLS policy on health tables, so the database returns nothing; test AC-6 proves it. Admins see only counts and account metadata.

**What if the database is dumped?** Sensitive fields are AES-256-GCM ciphertext; keys are not in the database. Passwords are Argon2id with a pepper that is also outside the database.

**How do you know the audit log is not edited?** The API role cannot UPDATE or DELETE it, and each row's hash includes the previous row's hash; `audit_verify()` recomputes the chain. The test edits a row directly and the check reports the break.

**Why should we trust the doctor is real?** A doctor must submit a licence number (encrypted, unique) and documents; an administrator approves only with written evidence, the decision is audited, verification expires, and doctors need MFA.

**Is password aging still recommended?** NIST 800-63B discourages forced periodic changes for ordinary users; we implemented 90-day aging because the course brief required it, made the period configurable (`PASSWORD_MAX_AGE_DAYS`), and paired it with a breached-password check and history so users cannot cycle back.
