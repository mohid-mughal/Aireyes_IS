-- =====================================================================
-- Aireyes security migration: Row Level Security on every public table
-- =====================================================================
-- Problem (original Airyze): RLS was disabled, and the backend used the
-- public "anon" key. Anyone holding that key (it was committed to the repo
-- and is designed to be public) could call the Supabase REST API directly
-- and read or modify every table, including users.password hashes.
--
-- Fix: enable (and force) RLS on every table and define NO policies for the
-- anon / authenticated roles => default deny. Only the backend, which uses
-- the server-side service_role key (it bypasses RLS), can access data.
-- Explicit REVOKEs add defence in depth in case a permissive policy is ever
-- added by mistake.
-- =====================================================================

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','aqi_data','user_reports','polls','poll_votes','report_votes']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', t);
  END LOOP;
END $$;

-- Sequences used by SERIAL ids must not be usable by public roles either
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- New objects created later in this schema are private by default
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

-- Data integrity constraints (defence in depth for input validation)
ALTER TABLE public.users
  ADD CONSTRAINT users_name_len CHECK (char_length(name) BETWEEN 1 AND 255) NOT VALID,
  ADD CONSTRAINT users_email_format CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$') NOT VALID;
ALTER TABLE public.user_reports
  ADD CONSTRAINT user_reports_desc_len CHECK (char_length(description) BETWEEN 1 AND 1000) NOT VALID,
  ADD CONSTRAINT user_reports_photo_https CHECK (photo_url IS NULL OR photo_url ~ '^https://') NOT VALID;
