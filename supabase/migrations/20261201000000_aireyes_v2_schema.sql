-- =====================================================================
-- AirEyes v2 (final-year scope, SRS v1.21 / SDD v1.0) - core schema
-- =====================================================================
-- Everything lives in the private schema "app". Supabase only exposes the
-- "public" schema through its REST API, so none of these tables can be
-- reached with the anon key at all. The API connects as the dedicated
-- least-privilege role "aireyes_app" (no BYPASSRLS, no DDL) and every
-- request runs inside a transaction that sets:
--     app.user_id  = the authenticated user (uuid) or ''
--     app.role     = PATIENT | DOCTOR | ADMINISTRATOR | MODERATOR | SYSTEM | ANON
-- Row Level Security policies (next migration) use these settings, so even
-- a bug in the API (or SQL injection) cannot read another patient's data.
--
-- Columns ending in _enc hold AES-256-GCM ciphertext produced by the API
-- (format "v<keyVersion>.<iv>.<tag>.<ciphertext>", base64url). Columns
-- ending in _hash hold HMAC-SHA256 blind indexes or SHA-256 token hashes.
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;

-- ---------- request context helpers ----------
CREATE OR REPLACE FUNCTION app.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION app.urole() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.role', true), ''), 'ANON')
$$;

CREATE OR REPLACE FUNCTION app.is_system() RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT app.urole() = 'SYSTEM' $$;

CREATE OR REPLACE FUNCTION app.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

-- ---------- enumerations (SDD Table 4.6) ----------
DO $$ BEGIN
  CREATE TYPE app.user_role AS ENUM ('PATIENT','DOCTOR','ADMINISTRATOR','MODERATOR');
  CREATE TYPE app.user_status AS ENUM ('PENDING_VERIFICATION','ACTIVE','LOCKED','SUSPENDED','DELETED');
  CREATE TYPE app.verification_status AS ENUM ('PENDING','VERIFIED','REJECTED','SUSPENDED_OR_EXPIRED');
  CREATE TYPE app.source_type AS ENUM ('OBSERVED','MODELED','FORECAST','COMMUNITY','USER_ENTERED');
  CREATE TYPE app.obs_status AS ENUM ('FRESH','STALE','UNAVAILABLE');
  CREATE TYPE app.provenance AS ENUM ('SELF_REPORTED','CLINICIAN_CONFIRMED');
  CREATE TYPE app.consent_type AS ENUM ('LOCATION','PERSONAL_MONITORING','AI_PERSONALISATION','DOCTOR_SHARING','COMMUNITY_LOCATION','NOTIFICATIONS','MICROPHONE');
  CREATE TYPE app.symptom_category AS ENUM ('COUGH','WHEEZE','TIGHT_CHEST','BREATHLESSNESS','OTHER');
  CREATE TYPE app.symptom_intensity AS ENUM ('MILD','MODERATE','SEVERE');
  CREATE TYPE app.activity_status AS ENUM ('DRAFT','PLANNED','CANCELLED','DONE');
  CREATE TYPE app.guardrail_result AS ENUM ('PASSED','REGENERATED','FALLBACK','BLOCKED_INPUT');
  CREATE TYPE app.link_status AS ENUM ('PENDING','ACTIVE','REJECTED','REVOKED','EXPIRED');
  CREATE TYPE app.report_status AS ENUM ('UNVERIFIED','SUPPORTED','DISPUTED','REVIEWED','HIDDEN','REMOVED','WITHDRAWN');
  CREATE TYPE app.flag_status AS ENUM ('OPEN','RESOLVED','ESCALATED');
  CREATE TYPE app.notif_status AS ENUM ('QUEUED','SENT','FAILED','SUPPRESSED','READ');
  CREATE TYPE app.otp_purpose AS ENUM ('EMAIL_VERIFY','PASSWORD_RESET','ACCOUNT_UNLOCK','LOGIN_EMAIL_OTP');
  CREATE TYPE app.severity AS ENUM ('INFO','LOW','MEDIUM','HIGH','CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- =====================================================================
-- D1 Users and credentials
-- =====================================================================
CREATE TABLE IF NOT EXISTS app.users (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_hash            text NOT NULL UNIQUE,             -- HMAC blind index of lower(email)
  email_enc             text NOT NULL,                    -- AES-GCM
  phone_hash            text UNIQUE,
  phone_enc             text,
  full_name_enc         text NOT NULL,
  password_hash         text NOT NULL,                    -- Argon2id (PHC string)
  password_changed_at   timestamptz NOT NULL DEFAULT now(),
  must_change_password  boolean NOT NULL DEFAULT false,
  role                  app.user_role NOT NULL DEFAULT 'PATIENT',
  status                app.user_status NOT NULL DEFAULT 'PENDING_VERIFICATION',
  email_verified_at     timestamptz,
  mfa_enabled           boolean NOT NULL DEFAULT false,
  mfa_totp_secret_enc   text,
  mfa_recovery_hashes   text[] NOT NULL DEFAULT '{}',
  mfa_last_step         bigint NOT NULL DEFAULT 0,          -- replay protection for TOTP
  failed_login_count    integer NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  lockout_level         integer NOT NULL DEFAULT 0 CHECK (lockout_level >= 0),
  locked_until          timestamptz,
  last_failed_at        timestamptz,
  last_login_at         timestamptz,
  token_version         integer NOT NULL DEFAULT 0,       -- bump = invalidate every session
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  deleted_at            timestamptz
);
DROP TRIGGER IF EXISTS users_touch ON app.users;
CREATE TRIGGER users_touch BEFORE UPDATE ON app.users FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TABLE IF NOT EXISTS app.password_history (
  id            bigserial PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS password_history_user ON app.password_history(user_id, created_at DESC);

-- A session = one refresh-token family (one device login)
CREATE TABLE IF NOT EXISTS app.sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz NOT NULL,                 -- absolute lifetime
  revoked_at      timestamptz,
  revoke_reason   text,
  user_agent      text,
  ip_hash         text,
  mfa_passed      boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS sessions_user ON app.sessions(user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS app.refresh_tokens (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    uuid NOT NULL REFERENCES app.sessions(id) ON DELETE CASCADE,
  token_hash    text NOT NULL UNIQUE,                   -- SHA-256 of the opaque token
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  used_at       timestamptz                             -- set when rotated; reuse => theft
);

CREATE TABLE IF NOT EXISTS app.one_time_codes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  purpose     app.otp_purpose NOT NULL,
  code_hash   text NOT NULL,                            -- HMAC of the 6-digit code / link token
  expires_at  timestamptz NOT NULL,
  attempts    integer NOT NULL DEFAULT 0,
  consumed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS otc_user_purpose ON app.one_time_codes(user_id, purpose) WHERE consumed_at IS NULL;

-- Password verified, second factor pending
CREATE TABLE IF NOT EXISTS app.mfa_challenges (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  attempts    integer NOT NULL DEFAULT 0,
  consumed_at timestamptz,
  ip_hash     text,
  user_agent  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.login_attempts (
  id          bigserial PRIMARY KEY,
  email_hash  text,
  user_id     uuid REFERENCES app.users(id) ON DELETE SET NULL,
  ip_hash     text,
  success     boolean NOT NULL,
  reason      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_ip ON app.login_attempts(ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS login_attempts_user ON app.login_attempts(user_id, created_at DESC);

-- Fixed-window counters shared by every serverless instance
CREATE TABLE IF NOT EXISTS app.rate_limits (
  bucket        text NOT NULL,
  window_start  timestamptz NOT NULL,
  hits          integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);

-- =====================================================================
-- D9 Audit log (append-only, hash-chained) and security events
-- =====================================================================
CREATE TABLE IF NOT EXISTS app.audit_log (
  id           bigserial PRIMARY KEY,
  created_at   timestamptz NOT NULL DEFAULT now(),
  actor_id     uuid,
  actor_role   text,
  action       text NOT NULL,
  target_type  text,
  target_id    text,
  outcome      text NOT NULL DEFAULT 'SUCCESS',
  ip_hash      text,
  request_id   text,
  details      jsonb NOT NULL DEFAULT '{}'::jsonb,
  prev_hash    text NOT NULL,
  row_hash     text NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_created ON app.audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS audit_actor ON app.audit_log(actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_target ON app.audit_log(target_type, target_id);

CREATE OR REPLACE FUNCTION app.audit_chain() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE last text;
BEGIN
  -- serialize writers so the chain has no forks
  PERFORM pg_advisory_xact_lock(424242);
  -- take the id only once we hold the lock, so id order = chain order
  NEW.id := nextval(pg_get_serial_sequence('app.audit_log', 'id'));
  SELECT row_hash INTO last FROM app.audit_log ORDER BY id DESC LIMIT 1;
  NEW.prev_hash := COALESCE(last, repeat('0', 64));
  NEW.created_at := now();
  NEW.row_hash := encode(sha256(convert_to(
      NEW.prev_hash || '|' || to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' || COALESCE(NEW.actor_id::text,'') || '|' ||
      COALESCE(NEW.actor_role,'') || '|' || NEW.action || '|' || COALESCE(NEW.target_type,'') || '|' ||
      COALESCE(NEW.target_id,'') || '|' || NEW.outcome || '|' || NEW.details::text, 'UTF8')), 'hex');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS audit_chain ON app.audit_log;
CREATE TRIGGER audit_chain BEFORE INSERT ON app.audit_log FOR EACH ROW EXECUTE FUNCTION app.audit_chain();

CREATE OR REPLACE FUNCTION app.audit_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_log is append-only'; END $$;
DROP TRIGGER IF EXISTS audit_no_update ON app.audit_log;
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON app.audit_log FOR EACH ROW EXECUTE FUNCTION app.audit_immutable();
DROP TRIGGER IF EXISTS audit_no_truncate ON app.audit_log;
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON app.audit_log FOR EACH STATEMENT EXECUTE FUNCTION app.audit_immutable();

-- Verify the whole chain; returns the first broken id or NULL when intact
CREATE OR REPLACE FUNCTION app.audit_verify() RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE r record; prev text := repeat('0', 64); h text;
BEGIN
  FOR r IN SELECT * FROM app.audit_log ORDER BY id LOOP
    h := encode(sha256(convert_to(
      r.prev_hash || '|' || to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' || COALESCE(r.actor_id::text,'') || '|' ||
      COALESCE(r.actor_role,'') || '|' || r.action || '|' || COALESCE(r.target_type,'') || '|' ||
      COALESCE(r.target_id,'') || '|' || r.outcome || '|' || r.details::text, 'UTF8')), 'hex');
    IF r.prev_hash <> prev OR r.row_hash <> h THEN RETURN r.id; END IF;
    prev := r.row_hash;
  END LOOP;
  RETURN NULL;
END $$;

CREATE TABLE IF NOT EXISTS app.security_events (
  id               bigserial PRIMARY KEY,
  created_at       timestamptz NOT NULL DEFAULT now(),
  severity         app.severity NOT NULL,
  event_type       text NOT NULL,
  user_id          uuid REFERENCES app.users(id) ON DELETE SET NULL,
  ip_hash          text,
  details          jsonb NOT NULL DEFAULT '{}'::jsonb,
  alerted          boolean NOT NULL DEFAULT false,
  acknowledged_by  uuid REFERENCES app.users(id) ON DELETE SET NULL,
  acknowledged_at  timestamptz
);
CREATE INDEX IF NOT EXISTS sec_events_open ON app.security_events(created_at DESC) WHERE acknowledged_at IS NULL;

-- =====================================================================
-- D2 Profiles, consents, locations, notifications
-- =====================================================================
CREATE TABLE IF NOT EXISTS app.patient_profiles (
  user_id             uuid PRIMARY KEY REFERENCES app.users(id) ON DELETE CASCADE,
  age_group           text CHECK (age_group IN ('child','teen','adult','senior')),
  activity_prefs      text[] NOT NULL DEFAULT '{}',
  outdoor_pattern_enc text,
  usual_duration_min  smallint CHECK (usual_duration_min BETWEEN 5 AND 600),
  timezone            text NOT NULL DEFAULT 'Asia/Karachi',
  action_plan_enc     text,                              -- clinician action plan summary (FR-07.13)
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.profile_entries (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  kind                   text NOT NULL CHECK (kind IN ('CONDITION','SENSITIVITY','TRIGGER','MEDICATION_NOTE')),
  label_enc              text NOT NULL,
  provenance             app.provenance NOT NULL DEFAULT 'SELF_REPORTED',
  confirmed_by_doctor_id uuid REFERENCES app.users(id) ON DELETE SET NULL,
  confirmed_at           timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profile_entries_user ON app.profile_entries(user_id);

CREATE TABLE IF NOT EXISTS app.saved_locations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  label_enc   text NOT NULL,
  coords_enc  text NOT NULL,                              -- {"lat":..,"lon":..}
  is_frequent boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS saved_locations_user ON app.saved_locations(user_id);

CREATE TABLE IF NOT EXISTS app.consent_records (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  consent_type     app.consent_type NOT NULL,
  granted          boolean NOT NULL,
  precision_level  text CHECK (precision_level IN ('exact','approximate','none')),
  changed_at       timestamptz NOT NULL DEFAULT now(),
  policy_version   text NOT NULL DEFAULT '2026-12'
);
CREATE INDEX IF NOT EXISTS consent_user_type ON app.consent_records(user_id, consent_type, changed_at DESC);

-- current consent state per user and purpose
CREATE OR REPLACE VIEW app.current_consents WITH (security_invoker = true) AS
SELECT DISTINCT ON (user_id, consent_type) user_id, consent_type, granted, precision_level, changed_at
FROM app.consent_records ORDER BY user_id, consent_type, changed_at DESC;

CREATE OR REPLACE FUNCTION app.has_consent(p_user uuid, p_type app.consent_type) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT COALESCE((SELECT granted FROM app.consent_records
                   WHERE user_id = p_user AND consent_type = p_type
                   ORDER BY changed_at DESC LIMIT 1), false)
$$;

CREATE TABLE IF NOT EXISTS app.monitoring_state (
  user_id               uuid PRIMARY KEY REFERENCES app.users(id) ON DELETE CASCADE,
  active                boolean NOT NULL DEFAULT false,
  paused                boolean NOT NULL DEFAULT false,
  last_coords_enc       text,
  last_location_at      timestamptz,
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.notification_preferences (
  user_id          uuid PRIMARY KEY REFERENCES app.users(id) ON DELETE CASCADE,
  email_enabled    boolean NOT NULL DEFAULT true,
  inapp_enabled    boolean NOT NULL DEFAULT true,
  quiet_start      time,
  quiet_end        time,
  aqi_threshold    smallint NOT NULL DEFAULT 150 CHECK (aqi_threshold BETWEEN 0 AND 500),
  subscribed_types text[] NOT NULL DEFAULT ARRAY['AQI_ALERT','LINK','REPORT','SECURITY','PLAN'],
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  type        text NOT NULL,
  title       text NOT NULL,
  body        text NOT NULL,
  channel     text NOT NULL DEFAULT 'inapp' CHECK (channel IN ('inapp','email')),
  dedupe_key  text NOT NULL,
  status      app.notif_status NOT NULL DEFAULT 'QUEUED',
  created_at  timestamptz NOT NULL DEFAULT now(),
  sent_at     timestamptz,
  read_at     timestamptz,
  UNIQUE (user_id, channel, dedupe_key)
);

CREATE TABLE IF NOT EXISTS app.data_export_requests (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('export','erase')),
  scope        text NOT NULL,
  status       text NOT NULL DEFAULT 'DONE',
  requested_at timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- Doctors, verification, clinics, links, consultation reports (D1, D7)
-- =====================================================================
CREATE TABLE IF NOT EXISTS app.doctor_profiles (
  user_id             uuid PRIMARY KEY REFERENCES app.users(id) ON DELETE CASCADE,
  full_name           text NOT NULL,                     -- public once verified (FR-11.02)
  qualification       text NOT NULL,
  specialty           text NOT NULL,
  license_no_enc      text NOT NULL,
  license_hash        text NOT NULL,
  reg_authority       text NOT NULL,
  affiliation         text NOT NULL,
  clinic_address      text NOT NULL,
  clinic_contact      text NOT NULL,
  verification_status app.verification_status NOT NULL DEFAULT 'PENDING',
  verified_at         timestamptz,
  verification_expires_at timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (license_hash, reg_authority)
);

CREATE TABLE IF NOT EXISTS app.credential_docs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id    uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  doc_type     text NOT NULL CHECK (doc_type IN ('LICENSE','DEGREE','ID','OTHER')),
  mime         text NOT NULL CHECK (mime IN ('application/pdf','image/png','image/jpeg')),
  size_bytes   integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 3145728),
  sha256       text NOT NULL,
  content_enc  text NOT NULL,                            -- AES-GCM encrypted file (base64)
  uploaded_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.verification_reviews (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id   uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  admin_id    uuid REFERENCES app.users(id) ON DELETE SET NULL,
  decision    app.verification_status NOT NULL,
  reason      text NOT NULL,
  decided_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.clinics (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id     uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  name          text NOT NULL,
  address       text NOT NULL,
  latitude      numeric(9,6),
  longitude     numeric(9,6),
  consult_mode  text NOT NULL DEFAULT 'in-person' CHECK (consult_mode IN ('in-person','remote','both')),
  contact       text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.clinic_availability (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   uuid NOT NULL REFERENCES app.clinics(id) ON DELETE CASCADE,
  weekday     smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_time  time NOT NULL,
  end_time    time NOT NULL CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS app.link_codes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id        uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  code_hash         text NOT NULL UNIQUE,
  expires_at        timestamptz NOT NULL,
  used_by_doctor_id uuid REFERENCES app.users(id) ON DELETE SET NULL,
  used_at           timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.doctor_patient_links (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id    uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  doctor_id     uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  status        app.link_status NOT NULL DEFAULT 'PENDING',
  scope         text[] NOT NULL DEFAULT '{}' CHECK (scope <@ ARRAY['PROFILE','ENVIRONMENT','SYMPTOMS','REPORTS']::text[]),
  location_precision text NOT NULL DEFAULT 'approximate' CHECK (location_precision IN ('exact','approximate','none')),
  requested_at  timestamptz NOT NULL DEFAULT now(),
  approved_at   timestamptz,
  expires_at    timestamptz,
  revoked_at    timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_link ON app.doctor_patient_links(patient_id, doctor_id)
  WHERE status IN ('PENDING','ACTIVE');

CREATE TABLE IF NOT EXISTS app.consultation_reports (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id         uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  doctor_id          uuid REFERENCES app.users(id) ON DELETE SET NULL,
  period_start       date NOT NULL,
  period_end         date NOT NULL CHECK (period_end >= period_start),
  included_sections  text[] NOT NULL,
  location_precision text NOT NULL DEFAULT 'approximate',
  content_enc        text NOT NULL,                      -- frozen, encrypted snapshot the patient previewed
  content_sha256     text NOT NULL,                      -- integrity of the shared snapshot
  status             text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SHARED','REVOKED','EXPIRED')),
  share_token_hash   text UNIQUE,
  shared_at          timestamptz,
  expires_at         timestamptz,
  revoked_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now()
);

-- Doctor access check used by RLS (scope + time + status)
CREATE OR REPLACE FUNCTION app.doctor_can_read(p_patient uuid, p_category text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT app.urole() = 'DOCTOR' AND EXISTS (
    SELECT 1 FROM app.doctor_patient_links l
    JOIN app.doctor_profiles d ON d.user_id = l.doctor_id
    WHERE l.patient_id = p_patient AND l.doctor_id = app.uid()
      AND l.status = 'ACTIVE' AND l.revoked_at IS NULL
      AND (l.expires_at IS NULL OR l.expires_at > now())
      AND p_category = ANY(l.scope)
      AND d.verification_status = 'VERIFIED')
    AND app.has_consent(p_patient, 'DOCTOR_SHARING')
$$;

-- =====================================================================
-- D3 Environmental data
-- =====================================================================
CREATE TABLE IF NOT EXISTS app.data_sources (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL UNIQUE,
  source_type  app.source_type NOT NULL,
  coverage     text,
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active','degraded','down'))
);

CREATE TABLE IF NOT EXISTS app.source_notices (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id   uuid REFERENCES app.data_sources(id) ON DELETE CASCADE,
  admin_id    uuid REFERENCES app.users(id) ON DELETE SET NULL,
  message     text NOT NULL CHECK (char_length(message) <= 500),
  valid_from  timestamptz NOT NULL DEFAULT now(),
  valid_to    timestamptz
);

CREATE TABLE IF NOT EXISTS app.env_observations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id       uuid NOT NULL REFERENCES app.data_sources(id),
  cell            text NOT NULL,                          -- lat/lon rounded to 0.05 deg (cache key)
  latitude        numeric(9,6) NOT NULL,
  longitude       numeric(9,6) NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('CURRENT','FORECAST','HISTORY')),
  observed_at     timestamptz NOT NULL,
  fetched_at      timestamptz NOT NULL DEFAULT now(),
  aqi             smallint,
  aqi_scale       text NOT NULL DEFAULT 'US-EPA-2024',
  main_pollutant  text,
  pollutants      jsonb NOT NULL,                         -- {pm2_5:{value,unit,available}, ...}
  UNIQUE (cell, kind, observed_at)
);
CREATE INDEX IF NOT EXISTS env_obs_cell_time ON app.env_observations(cell, kind, observed_at DESC);

-- =====================================================================
-- D4 Personal history and symptoms
-- =====================================================================
CREATE TABLE IF NOT EXISTS app.personal_env_records (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  hour_start            timestamptz NOT NULL,
  coords_enc            text,
  location_label_enc    text,
  location_recorded_at  timestamptz,
  location_stale        boolean NOT NULL DEFAULT false,
  transition_flag       boolean NOT NULL DEFAULT false,
  obs_id                uuid REFERENCES app.env_observations(id) ON DELETE SET NULL,
  observed_at           timestamptz,
  source_name           text,
  source_type           app.source_type,
  status                app.obs_status NOT NULL,
  aqi                   smallint,
  pollutants            jsonb,
  notes_enc             text,
  indoor                boolean,
  edited_at             timestamptz,
  manual                boolean NOT NULL DEFAULT false,
  deleted_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, hour_start)
);

CREATE TABLE IF NOT EXISTS app.symptom_events (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  original_text_enc  text NOT NULL,
  occurred_at        timestamptz NOT NULL,
  timezone           text NOT NULL DEFAULT 'Asia/Karachi',
  entered_at         timestamptz NOT NULL DEFAULT now(),
  category           app.symptom_category,
  intensity          app.symptom_intensity,
  input_mode         text NOT NULL DEFAULT 'text' CHECK (input_mode IN ('text','voice')),
  safety_flag        boolean NOT NULL DEFAULT false,
  edited_at          timestamptz,
  deleted_at         timestamptz
);
CREATE INDEX IF NOT EXISTS symptoms_user_time ON app.symptom_events(user_id, occurred_at DESC);

-- =====================================================================
-- D5 Plans, routes and AI
-- =====================================================================
CREATE TABLE IF NOT EXISTS app.fixed_events (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id   uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  title     text NOT NULL,
  start_at  timestamptz NOT NULL,
  end_at    timestamptz NOT NULL CHECK (end_at > start_at)
);

CREATE TABLE IF NOT EXISTS app.activities (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  title           text NOT NULL,
  destination     text,
  dest_lat        numeric(9,6),
  dest_lon        numeric(9,6),
  duration_min    smallint NOT NULL CHECK (duration_min BETWEEN 5 AND 720),
  earliest_start  timestamptz NOT NULL,
  latest_end      timestamptz NOT NULL CHECK (latest_end > earliest_start),
  venue_open      time,
  venue_close     time,
  status          app.activity_status NOT NULL DEFAULT 'DRAFT',
  chosen_start    timestamptz,
  chosen_aqi      smallint,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.candidate_windows (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id  uuid NOT NULL REFERENCES app.activities(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  start_at     timestamptz NOT NULL,
  end_at       timestamptz NOT NULL,
  mean_aqi     numeric,
  peak_aqi     numeric,
  score        numeric,
  rank         smallint,
  explanation  text
);

CREATE TABLE IF NOT EXISTS app.route_plans (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  origin_enc    text NOT NULL,
  dest_enc      text NOT NULL,
  travel_mode   text NOT NULL CHECK (travel_mode IN ('driving','walking','cycling')),
  depart_at     timestamptz NOT NULL,
  latest_arrival timestamptz,
  result        jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.recommendations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  source       text NOT NULL CHECK (source IN ('planner','assistant','route')),
  ref_id       uuid,
  text         text NOT NULL,
  reasoning    text,
  status       text NOT NULL DEFAULT 'SUGGESTED' CHECK (status IN ('SUGGESTED','ACCEPTED','REJECTED','EDITED','IGNORED')),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.ai_conversations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  started_at       timestamptz NOT NULL DEFAULT now(),
  is_personalised  boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS app.ai_messages (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conv_id           uuid NOT NULL REFERENCES app.ai_conversations(id) ON DELETE CASCADE,
  user_id           uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  role              text NOT NULL CHECK (role IN ('user','assistant')),
  content_enc       text NOT NULL,
  guardrail_result  app.guardrail_result,
  stages            jsonb,
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- D6 Community content
-- =====================================================================
CREATE TABLE IF NOT EXISTS app.community_reports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  category     text NOT NULL CHECK (category IN ('smoke','fire','dust','burning','odour','other')),
  observed_at  timestamptz NOT NULL,
  approx_lat   numeric(6,2) NOT NULL,                     -- blurred to ~1 km (FR-10.18)
  approx_lon   numeric(6,2) NOT NULL,
  area_label   text,
  description  text NOT NULL CHECK (char_length(description) BETWEEN 3 AND 1000),
  photo_enc    text,                                     -- EXIF-stripped image, encrypted
  photo_mime   text,
  status       app.report_status NOT NULL DEFAULT 'UNVERIFIED',
  corrected_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.report_votes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id   uuid NOT NULL REFERENCES app.community_reports(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  vote        text NOT NULL CHECK (vote IN ('support','dispute')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_id, user_id)
);

CREATE TABLE IF NOT EXISTS app.forum_topics (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  title       text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  area        text,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','hidden')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.forum_replies (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id    uuid NOT NULL REFERENCES app.forum_topics(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  status      text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app.polls (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id  uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  question    text NOT NULL CHECK (char_length(question) BETWEEN 5 AND 200),
  opens_at    timestamptz NOT NULL DEFAULT now(),
  closes_at   timestamptz NOT NULL,
  status      text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (closes_at > opens_at)
);

CREATE TABLE IF NOT EXISTS app.poll_options (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id   uuid NOT NULL REFERENCES app.polls(id) ON DELETE CASCADE,
  text      text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 120),
  position  smallint NOT NULL
);

CREATE TABLE IF NOT EXISTS app.poll_votes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id    uuid NOT NULL REFERENCES app.polls(id) ON DELETE CASCADE,
  option_id  uuid NOT NULL REFERENCES app.poll_options(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (poll_id, user_id)                               -- FR-10.12
);

CREATE TABLE IF NOT EXISTS app.reactions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  target_type  text NOT NULL CHECK (target_type IN ('reply','report','topic')),
  target_id    uuid NOT NULL,
  reaction     text NOT NULL CHECK (reaction IN ('like','helpful','concern')),
  UNIQUE (user_id, target_type, target_id, reaction)
);

CREATE TABLE IF NOT EXISTS app.content_flags (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id  uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  target_type  text NOT NULL CHECK (target_type IN ('report','topic','reply','poll')),
  target_id    uuid NOT NULL,
  reason       text NOT NULL CHECK (reason IN ('misleading','abusive','spam','harmful','fabricated','privacy','other')),
  note         text CHECK (char_length(note) <= 500),
  status       app.flag_status NOT NULL DEFAULT 'OPEN',
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (reporter_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS app.moderation_actions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flag_id       uuid REFERENCES app.content_flags(id) ON DELETE SET NULL,
  target_type   text NOT NULL,
  target_id     uuid NOT NULL,
  moderator_id  uuid REFERENCES app.users(id) ON DELETE SET NULL,
  action        text NOT NULL CHECK (action IN ('hide','keep','warn','escalate','remove','restore')),
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------- seed reference data ----------
INSERT INTO app.data_sources (name, source_type, coverage) VALUES
  ('OpenWeather Air Pollution API', 'MODELED', 'Global, ~11 km grid (CAMS model)'),
  ('OpenWeather Air Pollution Forecast', 'FORECAST', 'Global, hourly, 4 days'),
  ('AirEyes Community Reports', 'COMMUNITY', 'User submitted, unverified'),
  ('Patient manual entry', 'USER_ENTERED', 'Entered by the patient')
ON CONFLICT (name) DO NOTHING;
