# Setup

## Local development

Requirements: Node 22, PostgreSQL 16 (or Docker).

```bash
# 1. database
createdb aireyes
cd backend && npm ci
ADMIN_DATABASE_URL=postgres://postgres@localhost:5432/aireyes \
AIREYES_APP_DB_PASSWORD=<24+ random chars> npm run db:migrate

# 2. API
cp .env.example .env        # set DATABASE_URL (aireyes_app user), keys, DB_SSL=false
npm run dev                 # http://localhost:5000/v1/health

# 3. first administrator (there is no API path to become admin)
ADMIN_EMAIL=you@example.com ADMIN_NAME="Your Name" ADMIN_PASSWORD=<12+ chars> npm run admin:create

# 4. web app
cd ../frontend && npm ci && npm run dev   # http://localhost:5173, proxies /v1 to :5000
```

Sign in as the admin: you must change the bootstrap password, then enrol MFA before the console opens.

## Tests

```bash
cd backend
# a throwaway Postgres on port 5433 with database aireyes_test (see test/env.js)
ADMIN_DATABASE_URL=postgres://postgres@localhost:5433/aireyes_test \
AIREYES_APP_DB_PASSWORD=local-test-password-0123456789 npm run db:migrate
npm test
```

Re-capture the UI evidence with the Playwright scripts in `docs/evidence/scripts/`.

## Production (Vercel + Supabase)

Run once, on a trusted machine that holds the secrets folder (secrets never pass through anyone else):

```bash
cd backend
node scripts/setup-production.js --secrets "<path to secrets folder>" \
  --admin-email you@example.com --admin-name "Your Name" --vercel
cd .. && npx vercel deploy --prod --yes
```

The secrets folder needs `supabase_new.env` (`NEW_DB_PASSWORD`, `NEW_SUPABASE_URL`) and `aireyes_backend.env` (OpenWeather, Groq, Gemini, e-mail). The script:

1. finds the Supabase connection pooler,
2. applies the migrations with the owner account and gives the `aireyes_app` role a login,
3. proves `aireyes_app` cannot bypass RLS,
4. creates the administrator (bootstrap password saved in `aireyes_v2_prod.env`, must be changed at first sign-in),
5. generates the app keys once and pushes every runtime variable to the Vercel project.

It prints key names only, never values.

Optional GitHub settings: variable `APP_URL` and secret `CRON_SECRET` enable the hourly jobs workflow; `BACKUP_ENABLED`, `BACKUP_DATABASE_URL` and `BACKUP_PASSPHRASE` enable encrypted nightly backups.
