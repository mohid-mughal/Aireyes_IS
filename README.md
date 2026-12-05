# AirEyes v2: Information Security Project

AirEyes is an air-quality and asthma companion built to the **AirEyes SRS v1.21 and SDD v1.0**: a patient PWA plus verified-doctor, administrator and moderator consoles. It stores health data, so it was designed security-first: Argon2id passwords with 90-day aging, a 3-strike exponential lockout with self-unlock, mandatory MFA for privileged roles, short-lived JWTs with rotating refresh tokens, Row Level Security for every table, AES-256-GCM field encryption and a hash-chained audit log.

* **Live:** new https://aireyes-is-web.vercel.app · original (unchanged, for comparison) https://airyze-baseline-web.vercel.app
* **Report (all six deliverables):** [`docs/AIREYES_SECURITY_REPORT.md`](docs/AIREYES_SECURITY_REPORT.md)
* **Slides:** [`docs/deck/Aireyes_Security_Project.pptx`](docs/deck/Aireyes_Security_Project.pptx)
* **Evidence:** 43/43 tests ([`docs/evidence/test-output.txt`](docs/evidence/test-output.txt)), 24 screenshots ([`docs/evidence/v2/`](docs/evidence/v2/)), `npm audit` 0 vulnerabilities
* **Setup:** [`SETUP.md`](SETUP.md)

## Layout

| Path | What it is |
|---|---|
| `backend/src/modules/` | One Express router per SRS area (auth, journal, monitoring, assistant, links, reports, doctor, admin, moderation …) |
| `backend/src/security/` | Passwords, lockout, TOTP, tokens, RBAC, crypto, audit, rate limits, middleware |
| `backend/test/` | 33 security + 10 functional tests against real Postgres |
| `backend/scripts/` | `migrate.js`, `create-admin.js`, `setup-production.js` |
| `supabase/migrations/2026120*` | v2 schema, least-privilege role, 70 RLS policies, guard triggers, audit chain |
| `frontend/` | React 19 + Vite + Tailwind 4 PWA (all roles) |
| `api/index.js`, `vercel.json` | Same-origin Vercel deployment (static app + `/v1` serverless API, daily cron) |
| `.github/workflows/` | CI (migrations twice, tests, audit, build, gitleaks), hourly jobs, encrypted nightly backup |
| `docs/legacy/`, `supabase/legacy/` | The original Airyze docs and migrations |

## Team

M. Mohid Mughal, Sabahat ul Hasan, Ahmed Javed, Daniyal Munib, Ahmed Zaheer (BESE-29B). Instructor: Lecturer Hira Khan (NUST MCS).

Deliverables D1–D6 (Word and PDF) are built by `node docs/deliverables/build_docs.js` into `docs/deliverables/out/`; the D5 demonstration is `node backend/scripts/demo-d5.js`.
