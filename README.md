# Aireyes: security-hardened Airyze

Aireyes is the Information Security course project built on **Airyze**, an intelligent air-quality monitoring app (React + Express + Supabase + Gmail SMTP + OpenWeather + Gemini/Groq). The original app works, but a review found 16 vulnerabilities (3 critical, 3 high). Aireyes keeps every feature and fixes them.

* **Live demo:** original https://airyze-baseline-web.vercel.app (API https://airyze-baseline-api.vercel.app) vs hardened https://aireyes-is-web.vercel.app (API https://aireyes-is-api.vercel.app)
* Slides: [`docs/deck/Aireyes_Security_Project.pptx`](docs/deck/Aireyes_Security_Project.pptx)
* Full report (all six deliverables): [`docs/AIREYES_SECURITY_REPORT.md`](docs/AIREYES_SECURITY_REPORT.md)
* Original code for comparison: branch [`baseline`](../../tree/baseline) (`git diff baseline main` shows every change)
* Original project README: [`docs/legacy/README_AIRYZE.md`](docs/legacy/README_AIRYZE.md)

## What changed

| Area | Airyze (before) | Aireyes (after) |
|---|---|---|
| Sessions | none: client sends `user_id` | signed JWT (HS256, 2 h, iss/aud and algorithm pinned) |
| Authorization | any user can read or change any profile | `requireAuth` + `requireSelf`, admin and cron guards |
| Database | RLS off, public anon key used by backend | RLS on + forced, privileges revoked, server-only service-role key |
| Abuse | no rate limits | auth 10/15 min, AI 60/h, email 5/h, general 300/15 min |
| Input | almost none | email/password policy, length and format checks, DB CHECKs |
| Output | raw HTML in emails, raw errors | escaped email HTML, generic errors, no PII in logs |
| Transport / headers | no headers, SMTP TLS unverified | helmet + CSP/HSTS, TLS verified |
| Secrets | API keys and SMTP password in docs | none in repo; env vars only |
| Dependencies | 30 known vulnerabilities | 0 (`npm audit`) |
| Tests | none for security | 26 security regression tests |

## Run locally

```bash
# backend
cd backend
cp .env.example .env      # fill in values; JWT_SECRET must be 32+ random characters
npm install
npm run test:security     # offline, no real DB needed
npm run dev

# frontend
cd ../frontend
cp .env.example .env      # VITE_API_URL=http://localhost:5000
npm install
npm run dev
```

Apply the database migrations in `supabase/migrations/` (including `20261130000000_aireyes_enable_rls.sql`) to your Supabase project.

## Deploy on Vercel

Create two projects from this repo: `backend/` (framework: Other; uses `api/index.js` + `vercel.json`) and `frontend/` (framework: Vite). Set the backend env vars from `backend/.env.example` and `VITE_API_URL` on the frontend.

## Team

`[Member names and roll numbers]`
