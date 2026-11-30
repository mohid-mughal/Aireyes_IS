# Aireyes: Information Security Project Report

**System under study:** Airyze, an intelligent air-quality (AQI) monitoring web application
**Hardened version:** Aireyes (this repository)
**Course:** Information Security
**Team members and contributions:** `[Member 1 name, roll no. – contribution]`, `[Member 2 name, roll no. – contribution]`, `[Member 3 name, roll no. – contribution]`, `[Member 4 name, roll no. – contribution]`
**Date:** 30 November 2026

---

## Contents

1. Deliverable 1: System description and CIA security requirements
2. Deliverable 2: Threat and vulnerability analysis (likelihood × impact)
3. Deliverable 3: Security model and its limitations
4. Deliverable 4: Proposed solution and architecture diagrams
5. Deliverable 5: Technical demonstration (test cases and evidence)
6. Deliverable 6: Conclusion, future work and references

---

## Executive summary

Airyze is a React + Express + Supabase application that shows live and historical air quality for Pakistani cities, sends personalised email alerts, runs community polls and crowd-sourced pollution reports, and uses generative AI (Gemini, Groq) for health advice, quizzes and a chatbot.

A security review of the original code found **16 vulnerabilities**: three rated *Critical* and three *High*. The most serious were:

* **Committed secrets.** Working API keys and a Gmail app password were committed to the public repository in an example env file and design documents.
* **No real authentication.** Login returned only a user object. Every "protected" route trusted a `user_id` chosen by the client, so any visitor could read or change any user's health profile, badges and alert settings, or make the server email any user.
* **No database access control.** Row Level Security was off and the backend used the public *anon* key. Using only that key (which is designed to be public), the team retrieved **all 598 user rows, including bcrypt password hashes**, directly from the Supabase REST API, bypassing the application entirely.

Aireyes fixes these with signed JWT sessions and owner checks, a server-only service-role key plus RLS default-deny, rate limiting, input validation, output escaping, secure headers, safer error handling, dependency upgrades and secret removal. **26 automated security regression tests** cover the fixes, and dependency vulnerabilities fell from **30 to 0** (`npm audit`). The original and hardened versions are deployed side by side with separate databases, so the difference can be demonstrated live.

---

# Deliverable 1: System description and CIA security requirements

## 1.1 System overview

| Component | Technology | Role |
|---|---|---|
| Web client | React 19, Vite, Tailwind, Leaflet, Chart.js | Dashboard, map, charts, polls, reports, quizzes, badges, chatbot |
| API server | Node.js 22, Express 5 | Auth, AQI proxy, history, polls, reports, alerts, AI features |
| Database | Supabase (PostgreSQL 17) | `users`, `aqi_data`, `user_reports`, `report_votes`, `polls`, `poll_votes` |
| Email | Gmail SMTP via Nodemailer | Daily, change-triggered and instant AQI alert emails |
| External APIs | OpenWeather Air Pollution, Open-Meteo, OpenStreetMap / Nominatim | AQI data, history, map tiles, geocoding |
| AI providers | Google Gemini, Groq | Personalised advice, quiz feedback, chatbot |
| Scheduler | node-cron (in-process) | Hourly daily-alert job, 30-minute change-detection job |
| Hosting (this project) | Vercel (frontend static + backend serverless) | Side-by-side deployment of original and hardened versions |

### Main user functions

1. Anonymous visitors view live AQI, the map, city rankings, historical charts and community data.
2. Registered users sign up and log in, complete a **health profile** (age group, conditions such as asthma, heart issues or pregnancy, activity level), and set **alert preferences**.
3. Users vote in polls, post and vote on pollution reports, take quizzes and earn badges.
4. The system emails users AQI alerts personalised to their health profile.
5. A chatbot and other AI features answer air-quality questions.

### Data inventory and classification

| Asset | Examples | Classification | Why it matters |
|---|---|---|---|
| A1 Credentials | password hashes, sessions | **Secret** | Account takeover; password reuse on other sites |
| A2 Health profile | asthma, heart issues, pregnancy, age group | **Sensitive personal (health) data** | Special-category data under GDPR Art. 9 and Pakistan's draft PDPB |
| A3 Contact data | name, email, city | **Personal** | Phishing, spam, profiling |
| A4 Alert preferences, badges | schedule, opt-ins | Internal | Tampering stops or forges alerts |
| A5 Community content | polls, reports, votes | Public, integrity-critical | Manipulated public information |
| A6 Service secrets | OpenWeather, Gemini, Groq keys, SMTP password, DB keys | **Secret** | Financial abuse, email spoofing from the project account, DB takeover |
| A7 AQI and health advice | AQI values, recommendations | Public, integrity- and availability-critical | Wrong advice can cause physical harm to vulnerable users |

## 1.2 Stakeholders and trust boundaries

* **Anonymous visitor** (untrusted, internet).
* **Registered user** (authenticated, trusted only for their own data).
* **Administrator / operator** (manages polls, keys and deployments).
* **Third-party processors:** Supabase, Vercel, Google (Gmail, Gemini), Groq, OpenWeather.

Trust boundaries: browser ↔ API (internet), API ↔ database, API ↔ third-party APIs, and the source repository (public GitHub).

### Security assumptions

1. The hosting platforms (Vercel, Supabase) are trusted to isolate tenants, terminate TLS correctly and keep environment variables confidential.
2. Third-party APIs (OpenWeather, Gemini, Groq, Gmail) return non-malicious data, but their text output is still treated as untrusted when rendered.
3. Users' devices and browsers are not compromised; a malware-infected browser is out of scope.
4. Operators keep `.env` files and the Supabase service-role key private and rotate them when exposed.
5. Only the team's own deployments and databases are tested. All testing used test accounts and the team's own Supabase projects, as the project brief requires.

## 1.3 CIA security requirements

| ID | Property | Requirement | Applies to |
|---|---|---|---|
| C1 | Confidentiality | A user's health profile, email and preferences are readable only by that user and the backend. | A2, A3, A4 |
| C2 | Confidentiality | Password hashes are never returned by any API and never readable with public credentials. | A1 |
| C3 | Confidentiality | Service secrets never appear in source control, client bundles or logs. | A6 |
| C4 | Confidentiality | Logs and error messages contain no personal data or internal details. | A3, A6 |
| C5 | Confidentiality | Traffic is encrypted in transit (HTTPS, verified TLS to SMTP). | all |
| I1 | Integrity | Only an authenticated owner can change their profile, preferences and badges. | A2, A4 |
| I2 | Integrity | One vote per user per poll or report; votes are attributed to the authenticated user only. | A5 |
| I3 | Integrity | Only administrators can create polls or trigger bulk data jobs. | A5, A7 |
| I4 | Integrity | All input is validated (type, length, format, allowed values) server-side. | all |
| I5 | Integrity | User- or AI-supplied text cannot inject markup into emails or pages. | A3, A7 |
| I6 | Integrity | Third-party dependencies have no known high or critical vulnerabilities. | all |
| A1 | Availability | Login and signup resist brute force and credential stuffing. | A1 |
| A2 | Availability | Paid or limited resources (AI calls, email, upstream AQI quota) cannot be exhausted by one client. | A6, A7 |
| A3 | Availability | Request size and batch size are bounded. | API |
| A4 | Availability | The app degrades gracefully when AI or AQI providers fail (static fallbacks). | A7 |
| AU1 | Accountability | Security-relevant events (failed logins, alert sends) are logged by user id, without PII. | all |

---

# Deliverable 2: Threat and vulnerability analysis

## 2.1 Method

1. **Asset and data-flow modelling** (section 1.1 and the diagrams in Deliverable 4).
2. **STRIDE** threat identification per trust boundary.
3. **Manual code review** of all routes, controllers, middleware and services (≈ 4,600 lines of backend code).
4. **Secret scanning** of the repository and its documentation.
5. **Dependency scanning** with `npm audit`.
6. **Live verification** against the original Supabase project (read-only) and the deployed baseline.

Risk = **Likelihood × Impact**, each scored 1 (Low) to 3 (High):

| Score | Rating |
|---|---|
| 9 | Critical |
| 6 | High |
| 3–4 | Medium |
| 1–2 | Low |

## 2.2 STRIDE summary

| STRIDE | Threat in Airyze | Vulnerabilities |
|---|---|---|
| **S**poofing | Pretend to be another user by sending their `user_id` | V2, V3 |
| **T**ampering | Change others' profiles, badges, prefs; forge votes; create polls | V2, V3, V12 |
| **R**epudiation | No reliable identity behind actions, so nothing can be attributed | V2, V3 |
| **I**nformation disclosure | Dump the users table; leaked keys; verbose errors; PII in logs | V1, V4, V9 |
| **D**enial of service | Brute force, email bombing, AI cost exhaustion, large batches | V5, V14 |
| **E**levation of privilege | Any user acts as admin; anon key gives full DB access | V4, V12 |

## 2.3 Vulnerability register (original Airyze)

| ID | Vulnerability | Where | CWE / OWASP | L | I | Risk |
|---|---|---|---|---|---|---|
| V1 | Live secrets committed (OpenWeather, Gemini, Groq keys, Gmail app password, Supabase URL and anon key) | `backend/.env.example`, `.kiro/specs/*`, `supabase/*.md`, task docs | CWE-798, CWE-540; A02:2021 | 3 | 3 | **Critical (9)** |
| V2 | Missing authentication and authorization on per-user routes (IDOR): `GET/PATCH /auth/profile/:userId`, `/auth/alert-prefs/:userId`, `/auth/badges/:userId`, `POST /api/alerts/instant/:userId` | `routes/authRoutes.js`, `alertsRoutes.js` | CWE-639, CWE-306; API1:2023, A01:2021 | 3 | 3 | **Critical (9)** |
| V3 | Identity asserted by the client: "auth" middleware only checks that a numeric `user_id` exists in body or query | `middleware/auth.js`, polls and report controllers | CWE-290, CWE-603; API2:2023 | 3 | 2 | **High (6)** |
| V4 | Database exposed: RLS disabled and backend uses the public anon key, so anyone with the key can read and write every table directly. **Verified: 598 user rows with bcrypt hashes retrieved.** | Supabase project, `db.js` | CWE-284, CWE-1220; A01:2021 | 3 | 3 | **Critical (9)** |
| V5 | No rate limiting on login, signup, email sending or AI endpoints (brute force, email bombing, cost exhaustion) | `server.js` | CWE-307, CWE-770; API4:2023 | 3 | 2 | **High (6)** |
| V6 | Weak signup validation: no email format check, 6-character client-only password rule, unbounded name and city | `authControllers.signup` | CWE-20, CWE-521 | 2 | 2 | Medium (4) |
| V7 | HTML injection in alert emails: `name`, `city` and AI text are interpolated unescaped into HTML | `services/email.js` | CWE-79, CWE-116 | 2 | 2 | Medium (4) |
| V8 | Missing security headers (no HSTS, CSP, nosniff, frame protection; `X-Powered-By: Express`) | `server.js`, frontend hosting | CWE-693; A05:2021 | 2 | 1 | Low (2) |
| V9 | Information disclosure: raw `err.message` returned to clients; logs include user emails and full chatbot messages | controllers, `email.js`, `jobs/aqiAlerts.js` | CWE-209, CWE-532 | 2 | 2 | Medium (4) |
| V10 | SMTP TLS certificate validation disabled (`rejectUnauthorized: false`) | `services/email.js` | CWE-295 | 1 | 3 | Medium (3) |
| V11 | Vulnerable dependencies: backend 11 (1 critical, 6 high), frontend 19 (14 high), e.g. `proxy-addr`, `path-to-regexp`, `body-parser`, `axios`, `nodemailer`, `ws` | `package-lock.json` | CWE-1104; A06:2021 | 2 | 3 | **High (6)** |
| V12 | Missing function-level authorization: any client can create polls or trigger the bulk `POST /api/history/fetch` job | `pollsRoutes.js`, `historyRoutes.js` | CWE-285; API5:2023 | 2 | 2 | Medium (4) |
| V13 | Email tracking link embeds the user id, and the endpoint accepts any id unauthenticated | `trackAlertOpen` | CWE-200 | 1 | 1 | Low (1) |
| V14 | Unbounded batch endpoints (`/api/aqi/batch`) fan out to the paid upstream API | `aqiController.js` | CWE-770 | 2 | 2 | Medium (4) |
| V15 | Login leaks account existence through timing (no bcrypt work for unknown emails); bcrypt cost 10 | `authControllers.login` | CWE-204, CWE-916 | 2 | 1 | Low (2) |
| V16 | Hard-coded `http://localhost` URLs and CORS origins; deployment forces insecure workarounds | frontend, `server.js` | CWE-1188 | 2 | 1 | Low (2) |

### Risk heat map (original)

| Likelihood \ Impact | Low (1) | Medium (2) | High (3) |
|---|---|---|---|
| **High (3)** | | V3, V5 | **V1, V2, V4** |
| **Medium (2)** | V8, V15, V16 | V6, V7, V9, V12, V14 | V11 |
| **Low (1)** | V13 | | V10 |

## 2.4 Attack scenarios

**Scenario A: read anyone's health data (V2).** An attacker logs in or simply skips login and requests `GET /auth/profile/1`, `/2`, `/3` and so on. Each response returns that user's health conditions (for example asthma or pregnancy). No credentials are needed.

**Scenario B: dump the database (V1 + V4).** The Supabase URL and anon key are in the public repository. A single REST request, `GET https://<project>.supabase.co/rest/v1/users?select=*`, returns every user including password hashes, which can then be cracked offline. The team verified this against the original project: 598 rows.

**Scenario C: email bombing and reputation damage (V2 + V5).** A script calls `POST /api/alerts/instant/<id>` in a loop for every id. Each call sends a real email from the project's Gmail account. Gmail suspends the account and recipients receive spam.

**Scenario D: AI cost exhaustion (V5 + V14).** Unlimited calls to `/api/chatbot/message` or `/api/gemini/*` burn the Gemini and Groq quotas, making AI features unavailable for everyone (availability) and incurring cost.

**Scenario E: phishing via email injection (V6 + V7).** An attacker registers with a name such as `<a href="https://evil.example">Verify your account</a>`. Every alert email to that account (or any victim whose profile they can edit via V2) renders the link inside a legitimate Airyze email.

---

# Deliverable 3: Security model and its limitations

## 3.1 Security model adopted by Aireyes

Aireyes follows a **defence-in-depth** model with four layers, built on **least privilege** and **fail-closed** defaults.

| Layer | Control | Mechanism |
|---|---|---|
| L1 Edge / transport | HTTPS + HSTS, CSP, frame denial, nosniff, referrer policy | Vercel TLS; `helmet` on the API; headers in `frontend/vercel.json` |
| L2 Identity | Stateless signed sessions | HS256 JWT (`sub` = user id, issuer and audience pinned, 2 h expiry, algorithm pinned, ≥ 32-char secret). bcrypt cost 12. Constant-time login responses. |
| L3 Authorization | Owner-based access control (a form of discretionary access control) plus an admin role | `requireAuth` (identity only from the token), `requireSelf` (`:userId` must equal the token subject), `requireAdmin` (`ADMIN_USER_IDS`), `requireCronSecret` (timing-safe shared secret) |
| L4 Data | Default-deny database | RLS enabled and forced on every table with no anon/authenticated policies; privileges revoked; backend uses the server-only service-role key. CHECK constraints as a second validation layer. |
| Cross-cutting | Input validation, output encoding, rate limits, safe errors, secret hygiene, dependency hygiene | `utils/validation.js`, `escapeHtml`, `express-rate-limit`, generic error handler, `.env` only, `npm audit` clean |

### Access control matrix (Aireyes)

| Resource / action | Anonymous | User (own data) | User (other's data) | Admin | Cron |
|---|---|---|---|---|---|
| View AQI, map, history, polls, reports | ✅ | ✅ | n/a | ✅ | |
| Sign up / log in | ✅ (rate-limited) | | | | |
| Read or update profile, alert prefs, badges | ❌ 401 | ✅ | ❌ 403 | ❌ 403 | |
| Send instant alert email | ❌ 401 | ✅ (5/hour) | ❌ 403 | ❌ 403 | |
| Vote in polls, post and vote on reports | ❌ 401 | ✅ (as self) | n/a | ✅ | |
| Create poll | ❌ | ❌ 403 | | ✅ | |
| Bulk history fetch, run alert jobs | ❌ | ❌ | | ❌ | ✅ |
| Direct database REST access with anon key | ❌ (RLS) | ❌ (RLS) | ❌ (RLS) | ❌ (RLS) | |

### How the model maps to the CIA requirements

| Requirement | Satisfied by |
|---|---|
| C1, I1 | L2 + L3 (`requireAuth` + `requireSelf`) and L4 (RLS) |
| C2 | Explicit column selection, hash stripping in responses, RLS |
| C3 | Secrets only in environment variables; docs scrubbed; new repository history |
| C4 | Generic error handler; PII removed from logs |
| C5 | HSTS; SMTP `rejectUnauthorized: true` |
| I2 | Identity from the token; unique constraints on votes |
| I3 | `requireAdmin`, `requireCronSecret` |
| I4 | Server-side validators, length caps, coordinate checks, URL scheme checks, DB CHECK constraints |
| I5 | `escapeHtml` before markdown formatting; CSP on the frontend |
| I6 | Upgraded `nodemailer` 10, `node-cron` 4, `npm audit fix` (0 findings) |
| A1–A3 | Rate limiters (auth 10 / 15 min per IP+email, general 300 / 15 min, AI 60 / h, email 5 / h); 100 kB body limit; batch ≤ 50 |
| A4 | Existing static fallbacks retained |
| AU1 | Logs keyed by user id only |

## 3.2 Limitations of the model (residual risk)

| # | Limitation | Residual risk | Recommended next step |
|---|---|---|---|
| L1 | The JWT is stored in `localStorage`, so an XSS bug would expose it. CSP and output encoding reduce but do not remove this risk. | Medium | Move to `HttpOnly; Secure; SameSite=Strict` cookies behind a same-origin proxy, with CSRF protection. |
| L2 | Tokens cannot be revoked before expiry (2 h); there is no logout-everywhere or refresh rotation. | Low–Medium | Short access tokens plus rotating refresh tokens stored server-side; a token version column. |
| L3 | Rate limits use an in-memory store, which on serverless is per instance and resets on cold start. | Medium | Shared store (Upstash Redis or Vercel KV) or Vercel Firewall rate-limit rules. |
| L4 | Secrets that were committed to the old repository remain in its git history and in old deployments. | **High until rotated** | Rotate the OpenWeather, Gemini and Groq keys, the Gmail app password and the old Supabase keys; purge history with `git filter-repo`. |
| L5 | The 598 password hashes were already readable in the old database. | High for reused passwords | Force a password reset for migrated users and notify them. |
| L6 | No MFA, email verification or account lockout notification. | Medium | Email verification on signup; optional TOTP MFA; alert on suspicious logins. |
| L7 | AI prompt injection is limited (length caps, escaping) but not prevented; AI advice could still be wrong. | Medium (safety) | Output filtering, a medical-advice disclaimer, and fixed advice for high-risk AQI levels. |
| L8 | The service-role key bypasses RLS, so a backend compromise still means full database access. | Medium | Per-user Supabase Auth with RLS policies (`auth.uid() = user_id`) so the backend acts with the user's rights. |
| L9 | Health data is not encrypted at the column level and there is no retention policy or consent record. | Medium (compliance) | pgcrypto or application-level encryption; consent and data-retention policy; data export and delete endpoints. |
| L10 | Scheduled alert jobs do not run on Vercel serverless; they need a protected cron call or a long-running host. | Availability | Vercel Cron or an external scheduler calling `/api/cron/*` with `CRON_SECRET`. |
| L11 | No centralised security monitoring, WAF or intrusion detection. | Medium | Log drain to a SIEM; alerts on 401/403/429 spikes; Vercel Firewall. |

---

# Deliverable 4: Proposed solution and diagrams

## 4.1 Architecture before (Airyze)

```mermaid
flowchart LR
  U[Browser / attacker] -- "HTTP, user_id in body/query/URL" --> API[Express API<br/>no auth, no rate limit]
  API -- "anon key" --> DB[(Supabase Postgres<br/>RLS OFF)]
  U -. "anon key from public repo<br/>GET /rest/v1/users" .-> DB
  API --> SMTP[Gmail SMTP<br/>TLS not verified]
  API --> AI[Gemini / Groq]
  API --> OW[OpenWeather]
  GH[(Public GitHub repo<br/>keys + passwords committed)] -. leaks .-> U
```

## 4.2 Architecture after (Aireyes)

```mermaid
flowchart LR
  U[Browser] -- "HTTPS + CSP/HSTS<br/>Authorization: Bearer JWT" --> EDGE
  subgraph EDGE[Aireyes API on Vercel]
    H[helmet headers<br/>CORS allow-list] --> RL[rate limiters<br/>body size limits]
    RL --> AUTH[requireAuth<br/>JWT verify]
    AUTH --> AZ[requireSelf / requireAdmin<br/>requireCronSecret]
    AZ --> V[input validation<br/>output escaping]
  end
  V -- "service-role key<br/>(server env only)" --> DB[(Supabase Postgres<br/>RLS ON, default deny)]
  U -. "anon key → 401 / empty" .-x DB
  V --> SMTP[Gmail SMTP<br/>TLS verified]
  V --> AI[Gemini / Groq<br/>60 req/h per IP]
  V --> OW[OpenWeather<br/>batch ≤ 50]
```

## 4.3 Authentication and authorization flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Aireyes API
  participant D as Supabase (RLS on)
  B->>A: POST /auth/login {email, password}
  A->>A: authLimiter (10 / 15 min per IP+email)
  A->>D: select user by email (service role)
  A->>A: bcrypt.compare (dummy compare if no user)
  A-->>B: 200 {user, token (HS256, 2h, iss/aud)}
  B->>A: GET /auth/profile/7  (Authorization: Bearer token)
  A->>A: requireAuth: verify signature, alg, iss, aud, exp → req.userId = 7
  A->>A: requireSelf: params.userId (7) == req.userId (7)?
  A->>D: select health_profile where id = 7
  A-->>B: 200 {health_profile}
  B->>A: GET /auth/profile/8 (same token)
  A-->>B: 403 "You can only access your own account"
```

## 4.4 Fix-to-vulnerability mapping

| Vulnerability | Fix in Aireyes | Files |
|---|---|---|
| V1 | Fresh repository history; secrets scrubbed from all docs; `.env.example` with placeholders only; secrets supplied through Vercel encrypted env vars; rotation recommended | `.gitignore`, `backend/.env.example`, `docs/` |
| V2 | `requireAuth` + `requireSelf` on every `/:userId` route | `middleware/auth.js`, `routes/authRoutes.js`, `routes/alertsRoutes.js` |
| V3 | Controllers use `req.userId` from the verified token and ignore client `user_id` | `controllers/pollsController.js`, `controllers/userReportsController.js` |
| V4 | Service-role key server-side; RLS enabled and forced, privileges revoked, default privileges locked | `db.js`, `supabase/migrations/20261130000000_aireyes_enable_rls.sql` |
| V5 | `express-rate-limit`: general, auth (IP+email key), AI, email limiters | `middleware/security.js` |
| V6 | Email format, normalisation, password policy (8–72 bytes, letter + digit), length and character limits, DB CHECK constraints | `utils/validation.js`, `authControllers.js`, `AuthModal.jsx` |
| V7 | `escapeHtml` for name, city and AI text before markdown formatting | `services/email.js` |
| V8 | `helmet` (CSP, HSTS, nosniff, frameguard, no-referrer); `x-powered-by` disabled; frontend CSP and headers | `middleware/security.js`, `frontend/vercel.json` |
| V9 | Generic client errors; global error handler; PII removed from logs | controllers, `server.js`, `jobs/aqiAlerts.js` |
| V10 | `rejectUnauthorized: true` | `services/email.js` |
| V11 | `npm audit fix`; `nodemailer` 6.9 → 10.6, `node-cron` 3 → 4; Tailwind PostCSS dependency declared | `package.json` files |
| V12 | `requireAdmin` on poll creation; `requireCronSecret` on bulk jobs | `routes/pollsRoutes.js`, `routes/historyRoutes.js`, `server.js` |
| V13 | Tracking link has no id; redirects only to `FRONTEND_URL` | `authControllers.trackAlertOpen` |
| V14 | Batch ≤ 50; coordinate validation | `aqiController.js`, `historyRoutes.js` |
| V15 | Dummy bcrypt compare, identical error messages, cost 12 | `authControllers.login` |
| V16 | `VITE_API_URL`, `ALLOWED_ORIGINS`, `FRONTEND_URL`, `BACKEND_URL` configuration | `frontend/src/api/config.js`, `server.js` |

## 4.5 Before / after risk

| ID | Before | After | Residual note |
|---|---|---|---|
| V1 | Critical | Low* | *High until old keys are rotated (L4) |
| V2 | Critical | Low | |
| V3 | High | Low | |
| V4 | Critical | Low | Service role still all-powerful (L8) |
| V5 | High | Low–Medium | Per-instance limiter (L3) |
| V6 | Medium | Low | |
| V7 | Medium | Low | |
| V8 | Low | Low | |
| V9 | Medium | Low | |
| V10 | Medium | Low | |
| V11 | High | Low | Needs ongoing patching |
| V12 | Medium | Low | |
| V13 | Low | Low | |
| V14 | Medium | Low | |
| V15 | Low | Low | |
| V16 | Low | Low | |

---

# Deliverable 5: Technical demonstration

## 5.1 Environments

| | Original (Airyze baseline) | Hardened (Aireyes) |
|---|---|---|
| Code | branch `baseline` (original code + a deploy-only patch for URLs, CORS origin and the serverless entry point) | branch `main` |
| Database | original Supabase project (untouched) | new Supabase project with a copy of the data + RLS migration |
| Email | mock mode (logged, not sent) to avoid real spam during demos | real SMTP, own address only, 5 per hour |
| Frontend URL | https://airyze-baseline-web.vercel.app | https://aireyes-is-web.vercel.app |
| API URL | https://airyze-baseline-api.vercel.app | https://aireyes-is-api.vercel.app |
| Source | `git checkout baseline` | `git checkout main` |

## 5.2 Automated security regression suite

Run with `cd backend && npm install && npm run test:security`. The suite runs offline against an in-memory fake database, so it is safe and repeatable. **Result: 26 / 26 passed.**

| TC | Threat | Test | Expected (Aireyes) | Original behaviour |
|---|---|---|---|---|
| TC01 | V2 | `GET /auth/profile/2` without a token | 401 | 200 + health data |
| TC02 | V2 | Alice's token reads Bob's profile | 403 | 200 |
| TC03 | V2 | Alice's token changes Bob's alert prefs | 403, Bob unchanged | 200, changed |
| TC04 | V2 | Alice's token overwrites Bob's badges | 403 | 200 |
| TC05 | V2 | Alice reads her own profile | 200 | 200 |
| TC06 | V2/V5 | Alice triggers an instant email for Bob | 403 | email sent |
| TC07 | V3 | Token signed with the wrong secret | 401 | n/a (no tokens) |
| TC08 | V3 | `alg: none` token | 401 | n/a |
| TC09 | V3 | Expired token | 401 | n/a |
| TC10 | V3 | Vote with token for Alice + body `user_id: 2` | Vote recorded for user 1 | recorded for user 2 |
| TC11 | V3 | Vote with `user_id` but no token | 401 | 201 |
| TC12 | V12 | Non-admin creates a poll | 403 | 201 |
| TC13 | V12 | `POST /api/history/fetch` without the cron secret | 401 | job runs |
| TC14 | V6 | Signup with password `123` | 400 | 201 |
| TC15 | V6 | Signup with email `not-an-email` | 400 | 201 |
| TC16 | V6/V7 | Signup with name `<img src=x onerror=alert(1)>` | 400 | 201 |
| TC17 | C2 | Valid signup: token returned, no hash, email normalised | 201, no `$2a$` in body | 201 |
| TC18 | A3 | 200 KB JSON body | 413 | 413 (Express default) |
| TC19 | A2 | 1,500-character chatbot message | 400 | sent to AI |
| TC20 | I4 | Report with `photo_url: javascript:alert(1)` | 400 | stored |
| TC21 | V7 | `escapeHtml('<script>…')` | entities escaped | n/a (raw HTML) |
| TC22 | V15 | Unknown email vs wrong password | same 401 message | same message, different timing |
| TC23 | V8 | Security headers on `/health` | CSP, nosniff, HSTS, X-Frame-Options, Referrer-Policy; no X-Powered-By | only the HSTS header Vercel adds by default; `X-Powered-By: Express` |
| TC24 | V8/V16 | CORS from `https://evil.example` | no ACAO header | not allowed (hard-coded) |
| TC25 | V13 | `/auth/track-alert/2` redirect | no `user_id` in Location | `user_id=2` in Location |
| TC26 | V5 | 9 wrong logins from one IP | first 6 → 401, then 429 | unlimited 401 |

## 5.3 Live demonstration script (side by side)

Run against the live deployments: `OLD_API=https://airyze-baseline-api.vercel.app`, `NEW_API=https://aireyes-is-api.vercel.app`. Use the demo account created for this purpose, never real users. Personal values are redacted in every screenshot.

**Demo 1: IDOR on health data (V2).**
```bash
# Original: no token needed, any id works
curl -s "$OLD_API/auth/profile/1"
# Aireyes: rejected without a token, and with someone else's token
curl -s -i "$NEW_API/auth/profile/1"                                   # 401
curl -s -i -H "Authorization: Bearer $ALICE_TOKEN" "$NEW_API/auth/profile/1"   # 403 unless Alice is id 1
```

**Demo 2: direct database dump with the public anon key (V4).**
```bash
# Original project: returns user rows (show only the count in the report)
curl -s "$OLD_SUPABASE/rest/v1/users?select=id" -H "apikey: $OLD_ANON" -H "Prefer: count=exact" -I | grep -i content-range
# Aireyes project: RLS default deny
curl -s "$NEW_SUPABASE/rest/v1/users?select=id" -H "apikey: $NEW_ANON"   # [] or 401/permission denied
```

**Demo 3: brute force (V5).**
```bash
for i in $(seq 1 12); do curl -s -o /dev/null -w "%{http_code} " -X POST "$NEW_API/auth/login" \
  -H "Content-Type: application/json" -d '{"email":"demo@example.com","password":"wrong'$i'"}'; done
# Aireyes: 401 ×10 then 429. Original: 401 ×12.
```

**Demo 4: security headers (V8).** `curl -s -I $OLD_API/health` vs `curl -s -I $NEW_API/health`.

**Demo 5: weak signup (V6).** Sign up with password `123` in both UIs; the original accepts it and Aireyes rejects it with a policy message.

## 5.4 Live results (30 November 2026)

| Demo | Original Airyze | Aireyes |
|---|---|---|
| `GET /auth/profile/<another user>` with no token | **200**, full health profile returned | **401** Authentication required |
| Same request with a valid token for a different user | n/a | **403** You can only access your own account |
| Token forged with a guessed secret | n/a | **401** Invalid token |
| `GET /rest/v1/users?select=id,email,password` with the public anon key | **200**, 598 rows, 598 bcrypt hashes | **401** permission denied for table users |
| 12 wrong-password logins | 401 × 12 | 401 × 10, then **429** |
| Signup with password `123` / HTML name | accepted by the API | **400** with policy message |
| `/health` response headers | `X-Powered-By: Express`, no CSP/nosniff/frame headers | CSP, HSTS, nosniff, X-Frame-Options, Referrer-Policy, COOP/CORP |
| Full user flow in the browser (log in, onboarding, profile saved, dashboard) | works | works, every call carries the bearer token |

## 5.5 Evidence and screenshots

| # | Screenshot | File |
|---|---|---|
| S1 | Security test suite: 26 passed | `docs/evidence/s1-security-tests.png` |
| S2 | `npm audit` before (30 findings) and after (0) | `docs/evidence/s2-npm-audit.png` |
| S3 | Original API returns another user's profile without a token | `docs/evidence/s3-idor-before.png` |
| S4 | Aireyes returns 401 / 403 for the same request | `docs/evidence/s4-idor-after.png` |
| S5 | Original DB answers the anon key; Aireyes DB denies it | `docs/evidence/s5-rls.png` |
| S6 | Login rate limiting (429) | `docs/evidence/s6-rate-limit.png` |
| S7 | Response headers before and after | `docs/evidence/s7-headers.png` |
| S8 | Both apps running side by side | `docs/evidence/s8-side-by-side.png` |

![S1 security tests](evidence/s1-security-tests.png)

![S2 npm audit](evidence/s2-npm-audit.png)

![S3 IDOR before](evidence/s3-idor-before.png)

![S4 IDOR after](evidence/s4-idor-after.png)

![S5 RLS](evidence/s5-rls.png)

![S6 rate limit](evidence/s6-rate-limit.png)

![S7 headers](evidence/s7-headers.png)

![S8 side by side](evidence/s8-side-by-side.png)

## 5.6 What the demonstration proves and what it does not

**It proves** that, for the tested endpoints and inputs: requests without a valid token are rejected; a valid token cannot be used on another user's resources; forged, `alg: none` and expired tokens fail; client-supplied identities are ignored; privileged actions need the admin role or cron secret; weak passwords, malformed emails, HTML names, oversized bodies and non-https URLs are rejected; repeated failed logins are throttled; security headers and the CORS allow-list are in place; and the public anon key can no longer read the database.

**It does not prove** that the system is free of vulnerabilities. The tests cover known attack paths, not unknown ones; they run against an in-memory fake database, so the real RLS behaviour is shown separately by the live demo; rate limits are per serverless instance, so a distributed attacker could exceed them; there is no penetration test of the frontend for XSS, no load test, and no check of third-party platform security. Leaked credentials remain valid until they are rotated.

## 5.7 Measured results

| Metric | Airyze | Aireyes |
|---|---|---|
| Critical / High vulnerabilities (register) | 3 / 3 | 0 / 0 (residual items in Deliverable 3) |
| `npm audit` findings (backend + frontend) | 11 + 19 = 30 | 0 + 0 = 0 |
| Routes requiring authentication | 0 real (7 only checked that a numeric `user_id` was present) | 15 |
| User rows readable with the public anon key | 598 (incl. hashes) | 0 |
| Security regression tests | 0 | 26 (all passing) |
| Files containing live secrets | 10 (API keys, SMTP password, DB URL and key) | 0 |

---

# Deliverable 6: Conclusion, future work and references

## 6.1 Conclusion

Airyze delivered useful functionality but was built on an implicit trust model: the client said who it was, the database trusted anyone holding a public key, and secrets lived in documentation. Three independent critical paths (V1, V2, V4) each allowed full compromise of the confidentiality of users' health data.

Aireyes keeps every user-facing feature but moves trust to verifiable places: identity comes from a signed token, access to rows depends on ownership checked by the server, the database denies by default, and every boundary validates and limits its input. The improvement is measurable: no critical or high findings remain in the register, `npm audit` is clean, and 26 automated tests guard against regressions. The remaining risks are documented honestly in Deliverable 3, chiefly rotating the leaked keys, forcing a password reset for users whose hashes were exposed, and moving tokens into HttpOnly cookies.

## 6.2 Future work

1. Rotate all leaked credentials and purge the old repository history (owner action).
2. Migrate to Supabase Auth so RLS policies can enforce `auth.uid() = user_id` (removes reliance on the service-role key).
3. HttpOnly cookie sessions with refresh-token rotation and CSRF protection.
4. Distributed rate limiting (Redis) and Vercel Firewall rules.
5. Email verification, optional TOTP MFA, suspicious-login notifications.
6. Column-level encryption for health data, a consent and retention policy, and data export and delete endpoints (GDPR Art. 15 and 17).
7. CI pipeline running `npm audit`, secret scanning (gitleaks) and the security test suite on every push.
8. Centralised logging and alerting on 401/403/429 spikes.

## 6.3 Team contributions

| Member | Contribution |
|---|---|
| `[Member 1]` | `[e.g. threat modelling and vulnerability register]` |
| `[Member 2]` | `[e.g. authentication and authorization implementation]` |
| `[Member 3]` | `[e.g. database RLS migration and deployment]` |
| `[Member 4]` | `[e.g. testing, demo and report]` |

## 6.4 References

1. OWASP Foundation. *OWASP Top 10: 2021.* https://owasp.org/Top10/
2. OWASP Foundation. *OWASP API Security Top 10: 2023.* https://owasp.org/API-Security/editions/2023/en/0x11-t10/
3. OWASP. *Authentication Cheat Sheet.* https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
4. OWASP. *Password Storage Cheat Sheet.* https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
5. OWASP. *JSON Web Token for Java Cheat Sheet* (algorithm pinning, `alg: none`). https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_for_Java_Cheat_Sheet.html
6. OWASP. *HTTP Security Response Headers Cheat Sheet.* https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html
7. MITRE. *Common Weakness Enumeration (CWE).* https://cwe.mitre.org/ (CWE-79, 200, 209, 284, 285, 290, 295, 306, 307, 521, 532, 639, 770, 798, 1104)
8. Jones, M., Bradley, J., Sakimura, N. *RFC 7519: JSON Web Token (JWT).* IETF, 2015.
9. Sheffer, Y., Hardt, D., Jones, M. *RFC 8725: JSON Web Token Best Current Practices.* IETF, 2020.
10. Grassi, P. et al. *NIST SP 800-63B: Digital Identity Guidelines, Authentication and Lifecycle Management.* NIST, 2017 (rev. 2024).
11. Shostack, A. *Threat Modeling: Designing for Security.* Wiley, 2014 (STRIDE).
12. Supabase. *Row Level Security.* https://supabase.com/docs/guides/database/postgres/row-level-security
13. Supabase. *Understanding API keys (anon vs service_role).* https://supabase.com/docs/guides/api/api-keys
14. Express.js. *Production Best Practices: Security.* https://expressjs.com/en/advanced/best-practice-security.html
15. Helmet.js documentation. https://helmetjs.github.io/
16. Stallings, W., Brown, L. *Computer Security: Principles and Practice*, 4th ed. Pearson, 2018 (CIA triad, access control models).
17. European Union. *General Data Protection Regulation*, Art. 9 (special categories of data), Art. 32 (security of processing).
18. Ministry of IT & Telecom, Pakistan. *Personal Data Protection Bill* (draft, 2023).

---

## Appendix A: Configuration reference

See `backend/.env.example` and `frontend/.env.example`. Required in production: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET` (≥ 32 random characters), `ALLOWED_ORIGINS`, `FRONTEND_URL`, `BACKEND_URL`, and the provider keys. Optional: `ADMIN_USER_IDS`, `CRON_SECRET`, rate-limit overrides.

## Appendix B: Reproducing the analysis

```bash
git clone https://github.com/mohid-mughal/Aireyes_IS && cd Aireyes_IS
git diff --stat baseline main          # every change made for security
cd backend && npm ci && npm audit --omit=dev && npm run test:security
```
