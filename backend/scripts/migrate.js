/**
 * Apply supabase/migrations/2026120*.sql with an OWNER connection
 * (ADMIN_DATABASE_URL, e.g. the Supabase "postgres" user), then give the
 * least-privilege runtime role a login password (AIREYES_APP_DB_PASSWORD).
 * The runtime API never uses the owner credentials.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

(async () => {
  const url = process.env.ADMIN_DATABASE_URL;
  if (!url) throw new Error('ADMIN_DATABASE_URL is required');
  const ssl = /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false };
  const c = new Client({ connectionString: url, ssl });
  await c.connect();
  const dir = path.join(__dirname, '..', '..', 'supabase', 'migrations');
  const files = fs.readdirSync(dir).filter((f) => /^2026120\d+_.*\.sql$/.test(f)).sort();
  for (const f of files) {
    process.stdout.write(`applying ${f} ... `);
    await c.query(fs.readFileSync(path.join(dir, f), 'utf8'));
    console.log('ok');
  }
  const pw = process.env.AIREYES_APP_DB_PASSWORD;
  if (pw) {
    if (pw.length < 24) throw new Error('AIREYES_APP_DB_PASSWORD must be at least 24 characters');
    await c.query(`ALTER ROLE aireyes_app WITH LOGIN PASSWORD ${c.escapeLiteral(pw)}`);
    console.log('aireyes_app login enabled');
  }
  const { rows } = await c.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'app' AND rowsecurity");
  console.log(`tables with RLS enabled in schema app: ${rows[0].n}`);
  await c.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
