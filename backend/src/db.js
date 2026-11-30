/**
 * PostgreSQL access layer.
 *
 * - Connects as the least-privilege role aireyes_app over TLS.
 * - All SQL is parameterised ($1, $2 ...) - no string concatenation of input.
 * - Every unit of work runs in a transaction that first sets the RLS context
 *   (app.user_id, app.role) with set_config(..., true) so it is scoped to the
 *   transaction and cannot leak to the next request on a pooled connection.
 */
const { Pool } = require('pg');
const config = require('./config');

let pool;
function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: config.databaseUrl,
      // TLS always on in production. With DB_CA_CERT (Supabase root CA, PEM) the
      // server certificate is fully verified; without it the channel is still
      // encrypted but not pinned (documented residual risk).
      ssl: !config.dbSsl ? false
        : process.env.DB_CA_CERT ? { ca: process.env.DB_CA_CERT.replace(/\\n/g, '\n'), rejectUnauthorized: true }
          : { rejectUnauthorized: false },
      max: Number(process.env.DB_POOL_MAX || 5),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000,
      statement_timeout: 15_000,
    });
    pool.on('error', (err) => console.error('[db] idle client error', err.code || err.message));
  }
  return pool;
}

const ROLES = new Set(['PATIENT', 'DOCTOR', 'ADMINISTRATOR', 'MODERATOR', 'SYSTEM', 'ANON']);

/**
 * Run fn(client) inside a transaction with the given security context.
 * @param {{userId?:string|null, role:string}} ctx
 */
async function withContext(ctx, fn) {
  const role = ROLES.has(ctx.role) ? ctx.role : 'ANON';
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(
      "SELECT set_config('app.user_id', $1, true), set_config('app.role', $2, true)",
      [ctx.userId || '', role],
    );
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
}

/** System context: only for auth flows before identity is known, and jobs. */
const asSystem = (fn) => withContext({ userId: null, role: 'SYSTEM' }, fn);

/** Context for the authenticated request user. */
const asUser = (req, fn) => withContext({ userId: req.user.id, role: req.user.role }, fn);

async function end() {
  if (pool) await pool.end();
  pool = undefined;
}

module.exports = { getPool, withContext, asSystem, asUser, end };
