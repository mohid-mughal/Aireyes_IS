/**
 * One-time production setup, run on a trusted machine that holds the secrets.
 * Secrets never leave that machine except to Supabase (migrations) and to
 * Vercel (encrypted project env vars). Nothing is printed except key NAMES.
 *
 *   node scripts/setup-production.js --secrets "D:\path\Aireyes_IS_secrets" \
 *        --admin-email you@example.com --admin-name "Your Name" [--vercel]
 *
 * Reads   <secrets>/supabase_new.env   NEW_DB_PASSWORD, NEW_SUPABASE_URL
 *         <secrets>/aireyes_backend.env  OPENWEATHER_*, GROQ_API_KEY, GEMINI_API_KEY, EMAIL_*
 * Creates <secrets>/aireyes_v2_prod.env  generated app keys (kept; reused on re-run)
 *         <secrets>/vercel.production.env every runtime variable for Vercel
 * Steps   1 find the Supabase pooler  2 apply migrations + set aireyes_app password
 *         3 prove the runtime role connects (NOBYPASSRLS)  4 bootstrap the administrator
 *         5 (--vercel) push env vars to the Vercel project with the Vercel CLI
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { Client } = require('pg');

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true) : d; };
const SECRETS = arg('secrets');
const PROJECT = arg('vercel-project', 'aireyes-is-web');
const APP_URL = arg('app-url', 'https://aireyes-is-web.vercel.app');
if (!SECRETS || !fs.existsSync(SECRETS)) throw new Error('--secrets <folder> is required');

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const writeEnv = (file, obj) => fs.writeFileSync(file, `${Object.entries(obj).map(([k, v]) => `${k}=${v}`).join('\n')}\n`, { mode: 0o600 });
const step = (s) => console.log(`\n== ${s}`);

const sb = readEnv(path.join(SECRETS, 'supabase_new.env'));
const be = readEnv(path.join(SECRETS, 'aireyes_backend.env'));
if (!sb.NEW_DB_PASSWORD || !sb.NEW_SUPABASE_URL) throw new Error('supabase_new.env must define NEW_DB_PASSWORD and NEW_SUPABASE_URL');
const REF = new URL(sb.NEW_SUPABASE_URL).hostname.split('.')[0];

// ---- generated application secrets (stable across re-runs)
const prodFile = path.join(SECRETS, 'aireyes_v2_prod.env');
const prod = readEnv(prodFile);
const rnd = (n, enc = 'hex') => crypto.randomBytes(n).toString(enc);
prod.DATA_ENC_KEYS ||= `1:${rnd(32, 'base64')}`;
prod.HMAC_KEY ||= rnd(32);
prod.JWT_KEYS ||= `k2026a:${rnd(32)}`;
prod.JWT_ACTIVE_KID ||= 'k2026a';
prod.CRON_SECRET ||= rnd(24);
prod.AIREYES_APP_DB_PASSWORD ||= rnd(18);
prod.ADMIN_BOOTSTRAP_PASSWORD ||= `Boot-${rnd(9, 'base64url')}-${rnd(3)}`;
writeEnv(prodFile, prod);

const enc = encodeURIComponent;
const REGIONS = ['ap-south-1', 'ap-southeast-1', 'ap-southeast-2', 'ap-northeast-1', 'ap-northeast-2', 'eu-central-1', 'eu-central-2', 'eu-west-1', 'eu-west-2', 'eu-west-3', 'eu-north-1', 'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'ca-central-1', 'sa-east-1'];

async function tryConnect(cfg) {
  const c = new Client({ ...cfg, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 7000 });
  try { await c.connect(); const r = await c.query('select current_user, version()'); await c.end(); return r.rows[0]; }
  catch (e) { try { await c.end(); } catch { /* ignore */ } return { error: e.message }; }
}

(async () => {
  step('1. Locate the Supabase connection pooler');
  let pooler = prod.SUPABASE_POOLER_HOST;
  if (!pooler) {
    for (const pre of ['aws-0', 'aws-1']) {
      for (const r of REGIONS) {
        const host = `${pre}-${r}.pooler.supabase.com`;
        const res = await tryConnect({ host, port: 5432, user: `postgres.${REF}`, password: sb.NEW_DB_PASSWORD, database: 'postgres' });
        if (!res.error) { pooler = host; break; }
        if (!/tenant|not found|ENOTFOUND/i.test(res.error)) console.log(`  ${host}: ${res.error.slice(0, 90)}`);
      }
      if (pooler) break;
    }
    if (!pooler) throw new Error('Could not reach the Supabase pooler in any region. Check NEW_DB_PASSWORD and network.');
    prod.SUPABASE_POOLER_HOST = pooler;
    writeEnv(prodFile, prod);
  }
  console.log(`  pooler: ${pooler}`);

  step('2. Apply migrations (owner connection, session mode) and enable the runtime role');
  const adminUrl = `postgres://postgres.${REF}:${enc(sb.NEW_DB_PASSWORD)}@${pooler}:5432/postgres`;
  const mig = spawnSync(process.execPath, [path.join(__dirname, 'migrate.js')], { stdio: 'inherit', env: { ...process.env, ADMIN_DATABASE_URL: adminUrl, AIREYES_APP_DB_PASSWORD: prod.AIREYES_APP_DB_PASSWORD } });
  if (mig.status !== 0) throw new Error('migration failed');

  step('3. Prove the least-privilege runtime role connects through the transaction pooler');
  const DATABASE_URL = `postgres://aireyes_app.${REF}:${enc(prod.AIREYES_APP_DB_PASSWORD)}@${pooler}:6543/postgres`;
  let who;
  for (let i = 0; i < 6; i += 1) { // the pooler can take a few seconds to see a new role password
    who = await tryConnect({ connectionString: DATABASE_URL });
    if (!who.error) break;
    await new Promise((r) => setTimeout(r, 5000));
  }
  if (who.error) throw new Error(`runtime role cannot connect: ${who.error}`);
  const c = new Client({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  const r = (await c.query("SELECT current_user, rolbypassrls, rolsuper FROM pg_roles WHERE rolname = current_user")).rows[0];
  await c.end();
  console.log(`  connected as ${r.current_user} (bypassrls=${r.rolbypassrls}, superuser=${r.rolsuper})`);
  if (r.rolbypassrls || r.rolsuper) throw new Error('runtime role must not bypass RLS');

  const runtime = {
    NODE_ENV: 'production',
    DATABASE_URL,
    DATA_ENC_KEYS: prod.DATA_ENC_KEYS,
    HMAC_KEY: prod.HMAC_KEY,
    JWT_KEYS: prod.JWT_KEYS,
    JWT_ACTIVE_KID: prod.JWT_ACTIVE_KID,
    CRON_SECRET: prod.CRON_SECRET,
    APP_URL,
    ALLOWED_ORIGINS: APP_URL,
    OPENWEATHER_API_KEY: be.OPENWEATHER_API_KEY || be.OPENWEATHER_KEY || '',
    GROQ_API_KEY: be.GROQ_API_KEY || '',
    GEMINI_API_KEY: be.GEMINI_API_KEY || '',
    EMAIL_HOST: be.EMAIL_HOST || '',
    EMAIL_PORT: be.EMAIL_PORT || '465',
    EMAIL_USER: be.EMAIL_USER || '',
    EMAIL_PASS: be.EMAIL_PASS || '',
    EMAIL_FROM: be.EMAIL_FROM || be.EMAIL_USER || '',
    EMAIL_MOCK_MODE: 'false',
    SECURITY_ALERT_EMAILS: arg('admin-email', be.EMAIL_USER || ''),
  };
  for (const [k, v] of Object.entries(runtime)) if (!v) delete runtime[k];
  writeEnv(path.join(SECRETS, 'vercel.production.env'), runtime);
  console.log(`  wrote vercel.production.env with: ${Object.keys(runtime).join(', ')}`);

  step('4. Bootstrap the first administrator');
  const email = arg('admin-email');
  if (email && email !== true) {
    const a = spawnSync(process.execPath, [path.join(__dirname, 'create-admin.js')], { stdio: 'inherit', env: {
      ...process.env, ...runtime, ADMIN_EMAIL: email, ADMIN_NAME: arg('admin-name', 'AirEyes Administrator'), ADMIN_PASSWORD: prod.ADMIN_BOOTSTRAP_PASSWORD } });
    if (a.status !== 0) throw new Error('admin bootstrap failed');
    console.log(`  bootstrap password is ADMIN_BOOTSTRAP_PASSWORD in ${prodFile}; it must be changed at first sign-in, then MFA is required.`);
  } else console.log('  skipped (pass --admin-email)');

  if (arg('vercel')) {
    step(`5. Push env vars to Vercel project ${PROJECT} (production)`);
    const cwd = path.join(__dirname, '..', '..');
    const sh = process.platform === 'win32';
    const v = (args, input) => spawnSync('vercel', args, { cwd, input, encoding: 'utf8', shell: sh });
    if (!fs.existsSync(path.join(cwd, '.vercel', 'project.json'))) {
      const l = v(['link', '--yes', '--project', PROJECT]);
      if (l.status !== 0) throw new Error(`vercel link failed: ${(l.stderr || '').slice(0, 300)}`);
    }
    for (const [k, val] of Object.entries(runtime)) {
      v(['env', 'rm', k, 'production', '--yes']);
      const res = v(['env', 'add', k, 'production'], val);
      console.log(`  ${k}: ${res.status === 0 ? 'set' : `FAILED ${(res.stderr || '').trim().slice(0, 160)}`}`);
    }
  }
  console.log('\nDone. No secret values were printed.');
})().catch((e) => { console.error(`\nSETUP FAILED: ${e.message}`); process.exit(1); });
