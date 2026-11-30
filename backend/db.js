/**
 * Supabase Database Client Module
 *
 * Aireyes hardening:
 *  - The backend now uses the SERVICE ROLE key, which lives only in server
 *    environment variables and is never shipped to the browser.
 *  - Row Level Security is enabled on every table (see
 *    supabase/migrations/20261130000000_aireyes_enable_rls.sql) with no
 *    policies for the `anon`/`authenticated` roles, so the public anon key can
 *    no longer read or write any table directly through the REST API.
 *  - Startup fails closed if the configuration is missing, instead of
 *    calling process.exit() (which would crash a serverless function).
 */

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (server-side only)');
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

module.exports = supabase;
