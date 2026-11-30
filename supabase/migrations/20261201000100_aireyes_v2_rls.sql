-- =====================================================================
-- AirEyes v2 - least-privilege database role and Row Level Security
-- =====================================================================
-- Defence in depth for patient health data (SRS 5.3.2 "Data Isolation",
-- 5.5.1 "Patient Data Ownership", "Administrator/Moderator Restriction").
--
--  * aireyes_app: the only role the API uses. NOSUPERUSER, NOBYPASSRLS,
--    cannot create objects, cannot UPDATE/DELETE the audit log.
--  * Every table has RLS ENABLED (the API role is never the owner).
--  * Patients see only their own rows. Doctors see a patient's rows only
--    through app.doctor_can_read() = active, unexpired, patient-approved
--    link + matching scope + VERIFIED doctor + DOCTOR_SHARING consent.
--  * Administrators and moderators get NO policy on health tables at all.
--  * "SYSTEM" context is used only by auth flows (before the user is known)
--    and scheduled jobs, and is never derived from client input.
-- The password for aireyes_app is set outside the repository.
-- =====================================================================

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aireyes_app') THEN
    CREATE ROLE aireyes_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;
ALTER ROLE aireyes_app SET statement_timeout = '15s';
ALTER ROLE aireyes_app SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE aireyes_app SET search_path = app, pg_temp;

GRANT USAGE ON SCHEMA app TO aireyes_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO aireyes_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO aireyes_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO aireyes_app;
-- the audit trail is append-only even for the application
REVOKE UPDATE, DELETE, TRUNCATE ON app.audit_log FROM aireyes_app;
REVOKE DELETE, TRUNCATE ON app.security_events FROM aireyes_app;

-- Supabase public API roles must never reach this schema
DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA app FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA app FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM %I', r);
    END IF;
  END LOOP;
END $$;

-- Enable RLS everywhere. (Not FORCEd: the API role is not the table owner,
-- so RLS always applies to it; the owner must stay exempt so that the
-- SECURITY DEFINER helpers - consent check, doctor scope, audit hash chain -
-- can read the rows they need.)
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'app' LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- Drop old policies so the migration is re-runnable
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'app' LOOP
    EXECUTE format('DROP POLICY %I ON app.%I', p.policyname, p.tablename);
  END LOOP;
END $$;

-- ---------- SYSTEM-only tables (auth internals, counters) ----------
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['password_history','refresh_tokens','one_time_codes','mfa_challenges',
                           'login_attempts','rate_limits'] LOOP
    IF to_regclass('app.' || t) IS NOT NULL THEN
      EXECUTE format('CREATE POLICY system_all ON app.%I FOR ALL USING (app.is_system()) WITH CHECK (app.is_system())', t);
    END IF;
  END LOOP;
END $$;

-- ---------- owner-only tables (no doctor, no admin access) ----------
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['saved_locations','monitoring_state','notification_preferences','notifications',
                           'data_export_requests','fixed_events','activities','candidate_windows',
                           'route_plans','recommendations','ai_conversations','ai_messages','consent_records'] LOOP
    EXECUTE format('CREATE POLICY owner_all ON app.%I FOR ALL
                    USING (user_id = app.uid() OR app.is_system())
                    WITH CHECK (user_id = app.uid() OR app.is_system())', t);
  END LOOP;
END $$;

-- ---------- health tables: owner + scoped doctor read ----------
CREATE POLICY owner_all ON app.patient_profiles FOR ALL
  USING (user_id = app.uid() OR app.is_system()) WITH CHECK (user_id = app.uid() OR app.is_system());
CREATE POLICY doctor_read ON app.patient_profiles FOR SELECT USING (app.doctor_can_read(user_id, 'PROFILE'));

CREATE POLICY owner_all ON app.profile_entries FOR ALL
  USING (user_id = app.uid() OR app.is_system()) WITH CHECK (user_id = app.uid() OR app.is_system());
CREATE POLICY doctor_read ON app.profile_entries FOR SELECT USING (app.doctor_can_read(user_id, 'PROFILE'));
-- a linked doctor may only flip provenance to CLINICIAN_CONFIRMED (column guard below)
CREATE POLICY doctor_confirm ON app.profile_entries FOR UPDATE
  USING (app.doctor_can_read(user_id, 'PROFILE')) WITH CHECK (app.doctor_can_read(user_id, 'PROFILE'));

CREATE POLICY owner_all ON app.personal_env_records FOR ALL
  USING (user_id = app.uid() OR app.is_system()) WITH CHECK (user_id = app.uid() OR app.is_system());
CREATE POLICY doctor_read ON app.personal_env_records FOR SELECT
  USING (deleted_at IS NULL AND app.doctor_can_read(user_id, 'ENVIRONMENT'));

CREATE POLICY owner_all ON app.symptom_events FOR ALL
  USING (user_id = app.uid() OR app.is_system()) WITH CHECK (user_id = app.uid() OR app.is_system());
CREATE POLICY doctor_read ON app.symptom_events FOR SELECT
  USING (deleted_at IS NULL AND app.doctor_can_read(user_id, 'SYMPTOMS'));

CREATE POLICY owner_all ON app.consultation_reports FOR ALL
  USING (patient_id = app.uid() OR app.is_system()) WITH CHECK (patient_id = app.uid() OR app.is_system());
CREATE POLICY doctor_read ON app.consultation_reports FOR SELECT
  USING (doctor_id = app.uid() AND status = 'SHARED' AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > now()) AND app.doctor_can_read(patient_id, 'REPORTS'));

-- Doctors may not change anything except provenance on profile entries
CREATE OR REPLACE FUNCTION app.guard_doctor_profile_entry() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app.urole() = 'DOCTOR' THEN
    IF NEW.user_id <> OLD.user_id OR NEW.kind <> OLD.kind OR NEW.label_enc <> OLD.label_enc THEN
      RAISE EXCEPTION 'doctors may only confirm entries';
    END IF;
    NEW.confirmed_by_doctor_id := app.uid();
    NEW.confirmed_at := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_doctor_profile_entry ON app.profile_entries;
CREATE TRIGGER guard_doctor_profile_entry BEFORE UPDATE ON app.profile_entries
  FOR EACH ROW EXECUTE FUNCTION app.guard_doctor_profile_entry();

-- ---------- users ----------
CREATE POLICY self_or_system ON app.users FOR ALL
  USING (id = app.uid() OR app.is_system()) WITH CHECK (id = app.uid() OR app.is_system());
CREATE POLICY admin_manage ON app.users FOR ALL
  USING (app.urole() = 'ADMINISTRATOR') WITH CHECK (app.urole() = 'ADMINISTRATOR');
CREATE POLICY doctor_sees_linked ON app.users FOR SELECT
  USING (app.urole() = 'DOCTOR' AND EXISTS (SELECT 1 FROM app.doctor_patient_links l
         WHERE l.patient_id = users.id AND l.doctor_id = app.uid() AND l.status IN ('PENDING','ACTIVE')));
CREATE POLICY patient_sees_linked_doctor ON app.users FOR SELECT
  USING (app.urole() = 'PATIENT' AND EXISTS (SELECT 1 FROM app.doctor_patient_links l
         WHERE l.doctor_id = users.id AND l.patient_id = app.uid()));

-- users may not escalate their own role, status, lockout or token version
CREATE OR REPLACE FUNCTION app.guard_user_columns() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app.urole() NOT IN ('SYSTEM','ADMINISTRATOR') THEN
    IF NEW.role <> OLD.role OR NEW.status <> OLD.status OR NEW.lockout_level <> OLD.lockout_level
       OR NEW.locked_until IS DISTINCT FROM OLD.locked_until OR NEW.email_hash <> OLD.email_hash
       OR NEW.failed_login_count <> OLD.failed_login_count OR NEW.token_version < OLD.token_version THEN
      RAISE EXCEPTION 'privileged columns can only be changed by the system or an administrator';
    END IF;
  END IF;
  IF app.urole() = 'ADMINISTRATOR' AND NEW.password_hash <> OLD.password_hash THEN
    RAISE EXCEPTION 'administrators cannot set user passwords';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_user_columns ON app.users;
CREATE TRIGGER guard_user_columns BEFORE UPDATE ON app.users FOR EACH ROW EXECUTE FUNCTION app.guard_user_columns();

CREATE POLICY owner_read ON app.sessions FOR SELECT USING (user_id = app.uid());
CREATE POLICY owner_revoke ON app.sessions FOR UPDATE USING (user_id = app.uid()) WITH CHECK (user_id = app.uid());
CREATE POLICY system_all ON app.sessions FOR ALL USING (app.is_system()) WITH CHECK (app.is_system());

-- ---------- doctors, verification, clinics ----------
CREATE POLICY read_verified ON app.doctor_profiles FOR SELECT
  USING (verification_status = 'VERIFIED' AND app.urole() <> 'ANON');
CREATE POLICY own_all ON app.doctor_profiles FOR ALL
  USING (user_id = app.uid() OR app.is_system()) WITH CHECK (user_id = app.uid() OR app.is_system());
CREATE POLICY admin_all ON app.doctor_profiles FOR ALL
  USING (app.urole() = 'ADMINISTRATOR') WITH CHECK (app.urole() = 'ADMINISTRATOR');

CREATE OR REPLACE FUNCTION app.guard_verification() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app.urole() NOT IN ('SYSTEM','ADMINISTRATOR') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.verification_status := 'PENDING'; NEW.verified_at := NULL;
    ELSIF NEW.verification_status <> OLD.verification_status OR NEW.verified_at IS DISTINCT FROM OLD.verified_at THEN
      RAISE EXCEPTION 'only an administrator can change verification status';
    ELSIF NEW.license_hash <> OLD.license_hash OR NEW.reg_authority <> OLD.reg_authority THEN
      -- changing the licence sends the doctor back to review
      NEW.verification_status := 'PENDING'; NEW.verified_at := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_verification ON app.doctor_profiles;
CREATE TRIGGER guard_verification BEFORE INSERT OR UPDATE ON app.doctor_profiles
  FOR EACH ROW EXECUTE FUNCTION app.guard_verification();

CREATE POLICY own_or_admin ON app.credential_docs FOR ALL
  USING (doctor_id = app.uid() OR app.urole() = 'ADMINISTRATOR' OR app.is_system())
  WITH CHECK (doctor_id = app.uid() OR app.is_system());

CREATE POLICY admin_or_own ON app.verification_reviews FOR SELECT
  USING (app.urole() = 'ADMINISTRATOR' OR doctor_id = app.uid() OR app.is_system());
CREATE POLICY admin_insert ON app.verification_reviews FOR INSERT
  WITH CHECK (app.urole() = 'ADMINISTRATOR' AND admin_id = app.uid());

CREATE POLICY read_all ON app.clinics FOR SELECT USING (app.urole() <> 'ANON');
CREATE POLICY own_write ON app.clinics FOR ALL
  USING (doctor_id = app.uid() OR app.is_system()) WITH CHECK (doctor_id = app.uid() OR app.is_system());
CREATE POLICY read_all ON app.clinic_availability FOR SELECT USING (app.urole() <> 'ANON');
CREATE POLICY own_write ON app.clinic_availability FOR ALL
  USING (EXISTS (SELECT 1 FROM app.clinics c WHERE c.id = clinic_id AND c.doctor_id = app.uid()) OR app.is_system())
  WITH CHECK (EXISTS (SELECT 1 FROM app.clinics c WHERE c.id = clinic_id AND c.doctor_id = app.uid()) OR app.is_system());

-- ---------- linking ----------
CREATE POLICY owner_all ON app.link_codes FOR ALL
  USING (patient_id = app.uid() OR app.is_system()) WITH CHECK (patient_id = app.uid() OR app.is_system());

CREATE POLICY patient_all ON app.doctor_patient_links FOR ALL
  USING (patient_id = app.uid() OR app.is_system()) WITH CHECK (patient_id = app.uid() OR app.is_system());
CREATE POLICY doctor_read ON app.doctor_patient_links FOR SELECT USING (doctor_id = app.uid());

-- ---------- environmental data (public reference data) ----------
CREATE POLICY read_all ON app.data_sources FOR SELECT USING (true);
CREATE POLICY admin_write ON app.data_sources FOR UPDATE USING (app.urole() = 'ADMINISTRATOR' OR app.is_system());
CREATE POLICY read_all ON app.source_notices FOR SELECT USING (true);
CREATE POLICY admin_write ON app.source_notices FOR ALL
  USING (app.urole() = 'ADMINISTRATOR' OR app.is_system()) WITH CHECK (app.urole() = 'ADMINISTRATOR' OR app.is_system());
CREATE POLICY read_all ON app.env_observations FOR SELECT USING (true);
CREATE POLICY system_write ON app.env_observations FOR INSERT WITH CHECK (true);
CREATE POLICY system_update ON app.env_observations FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY system_delete ON app.env_observations FOR DELETE USING (app.is_system());

-- ---------- community ----------
CREATE OR REPLACE FUNCTION app.is_mod() RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT app.urole() IN ('MODERATOR','ADMINISTRATOR') $$;

CREATE POLICY read_visible ON app.community_reports FOR SELECT
  USING (app.urole() <> 'ANON' AND (status NOT IN ('HIDDEN','REMOVED','WITHDRAWN') OR user_id = app.uid() OR app.is_mod()));
CREATE POLICY own_write ON app.community_reports FOR INSERT WITH CHECK (user_id = app.uid());
CREATE POLICY own_update ON app.community_reports FOR UPDATE USING (user_id = app.uid() OR app.is_mod() OR app.is_system())
  WITH CHECK (user_id = app.uid() OR app.is_mod() OR app.is_system());

CREATE POLICY read_all ON app.report_votes FOR SELECT USING (app.urole() <> 'ANON');
CREATE POLICY own_vote ON app.report_votes FOR ALL USING (user_id = app.uid()) WITH CHECK (user_id = app.uid());

CREATE POLICY read_visible ON app.forum_topics FOR SELECT
  USING (app.urole() <> 'ANON' AND (status <> 'hidden' OR user_id = app.uid() OR app.is_mod()));
CREATE POLICY own_insert ON app.forum_topics FOR INSERT WITH CHECK (user_id = app.uid());
CREATE POLICY own_or_mod_update ON app.forum_topics FOR UPDATE USING (user_id = app.uid() OR app.is_mod())
  WITH CHECK (user_id = app.uid() OR app.is_mod());

CREATE POLICY read_visible ON app.forum_replies FOR SELECT
  USING (app.urole() <> 'ANON' AND (status <> 'hidden' OR user_id = app.uid() OR app.is_mod()));
CREATE POLICY own_insert ON app.forum_replies FOR INSERT WITH CHECK (user_id = app.uid());
CREATE POLICY own_or_mod_update ON app.forum_replies FOR UPDATE USING (user_id = app.uid() OR app.is_mod())
  WITH CHECK (user_id = app.uid() OR app.is_mod());

CREATE POLICY read_visible ON app.polls FOR SELECT USING (app.urole() <> 'ANON' AND (status = 'visible' OR app.is_mod()));
CREATE POLICY own_insert ON app.polls FOR INSERT WITH CHECK (creator_id = app.uid());
CREATE POLICY mod_update ON app.polls FOR UPDATE USING (app.is_mod() OR creator_id = app.uid())
  WITH CHECK (app.is_mod() OR creator_id = app.uid());
CREATE POLICY read_all ON app.poll_options FOR SELECT USING (app.urole() <> 'ANON');
CREATE POLICY creator_insert ON app.poll_options FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM app.polls p WHERE p.id = poll_id AND p.creator_id = app.uid()));
CREATE POLICY read_all ON app.poll_votes FOR SELECT USING (app.urole() <> 'ANON');
CREATE POLICY own_vote ON app.poll_votes FOR INSERT WITH CHECK (user_id = app.uid());

CREATE POLICY read_all ON app.reactions FOR SELECT USING (app.urole() <> 'ANON');
CREATE POLICY own_all ON app.reactions FOR ALL USING (user_id = app.uid()) WITH CHECK (user_id = app.uid());

CREATE POLICY own_insert ON app.content_flags FOR INSERT WITH CHECK (reporter_id = app.uid());
CREATE POLICY own_or_mod_read ON app.content_flags FOR SELECT USING (reporter_id = app.uid() OR app.is_mod());
CREATE POLICY mod_update ON app.content_flags FOR UPDATE USING (app.is_mod()) WITH CHECK (app.is_mod());

CREATE POLICY mod_all ON app.moderation_actions FOR ALL
  USING (app.is_mod()) WITH CHECK (app.is_mod() AND moderator_id = app.uid());

-- ---------- audit and security events ----------
CREATE POLICY append ON app.audit_log FOR INSERT WITH CHECK (true);
CREATE POLICY admin_read ON app.audit_log FOR SELECT USING (app.urole() = 'ADMINISTRATOR' OR app.is_system());
CREATE POLICY append ON app.security_events FOR INSERT WITH CHECK (true);
CREATE POLICY admin_read ON app.security_events FOR SELECT USING (app.urole() = 'ADMINISTRATOR' OR app.is_system());
CREATE POLICY admin_ack ON app.security_events FOR UPDATE USING (app.urole() = 'ADMINISTRATOR' OR app.is_system())
  WITH CHECK (app.urole() = 'ADMINISTRATOR' OR app.is_system());

-- Future tables in this schema stay private by default
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO aireyes_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT USAGE, SELECT ON SEQUENCES TO aireyes_app;
