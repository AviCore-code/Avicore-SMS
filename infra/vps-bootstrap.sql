CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SEQUENCE IF NOT EXISTS safety_report_number_seq START 1;
CREATE OR REPLACE FUNCTION public.next_report_number() RETURNS text LANGUAGE sql VOLATILE AS 'SELECT ''SMS-'' || to_char(current_date, ''YYYY'') || ''-'' || lpad(nextval(''public.safety_report_number_seq'')::text, 6, ''0'')';
CREATE TABLE IF NOT EXISTS public.profiles (id uuid PRIMARY KEY, full_name text, department text, role text NOT NULL DEFAULT 'user', is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.safety_reports (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), report_no text NOT NULL UNIQUE, reporter_id uuid, report_type text, department text, title text, event_date date, event_time time, location text, aircraft_registration text, flight_num text, description text, immediate_action text, form_data jsonb NOT NULL DEFAULT '{}'::jsonb, likelihood numeric, severity numeric, risk_score numeric, risk text, status text NOT NULL DEFAULT 'GATEKEEPER_REVIEW', is_confidential boolean NOT NULL DEFAULT false, submitted_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.workflow_history (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), report_id uuid NOT NULL REFERENCES public.safety_reports(id) ON DELETE CASCADE, action text NOT NULL, from_status text, to_status text, performed_by uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.investigations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), report_id uuid NOT NULL UNIQUE REFERENCES public.safety_reports(id) ON DELETE CASCADE, immediate_cause text, contributing_factors text, root_cause text, recommendation text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.capa_actions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), report_id uuid NOT NULL REFERENCES public.safety_reports(id) ON DELETE CASCADE, action text NOT NULL, owner_email text, due_date date, status text NOT NULL DEFAULT 'OPEN', completed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.attachments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), report_id uuid NOT NULL REFERENCES public.safety_reports(id) ON DELETE CASCADE, file_name text NOT NULL, storage_path text NOT NULL, file_url text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.hazard_threat_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), register text NOT NULL, hazard_no text, hazard_description text, type_of_operation text, activity_area text, hse_category_no numeric, sources_of_harm text, applicable_in_operation boolean NOT NULL DEFAULT false, date_register date, target_review_date date, date_review_completed date, remark text, is_confidential boolean NOT NULL DEFAULT false, status text NOT NULL DEFAULT 'OPEN', created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.hazard_risk_assessment (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hazard_id uuid NOT NULL UNIQUE REFERENCES public.hazard_threat_log(id) ON DELETE CASCADE, consequence_description text, existing_mitigation text, current_likelihood numeric, current_severity numeric, current_tolerability text, further_mitigation text, revised_likelihood numeric, revised_severity numeric, revised_tolerability text, action_by text, action_due_date date, accepted_by uuid, accepted_at timestamptz, acceptance_note text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.hazard_report_link (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), hazard_id uuid NOT NULL REFERENCES public.hazard_threat_log(id) ON DELETE CASCADE, report_id uuid NOT NULL REFERENCES public.safety_reports(id) ON DELETE CASCADE, link_note text, linked_by uuid, linked_at timestamptz NOT NULL DEFAULT now(), UNIQUE (hazard_id, report_id));
CREATE TABLE IF NOT EXISTS public.notification_center (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text, message text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), action text, entity text, entity_id uuid, actor_id uuid, details jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS idx_sms_reports_created_at ON public.safety_reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sms_reports_status ON public.safety_reports(status);
CREATE INDEX IF NOT EXISTS idx_sms_capa_report_due ON public.capa_actions(report_id, due_date);
CREATE INDEX IF NOT EXISTS idx_sms_hazard_register_no ON public.hazard_threat_log(register, hazard_no);
CREATE INDEX IF NOT EXISTS idx_sms_workflow_report_created ON public.workflow_history(report_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sms_hazard_link_report ON public.hazard_report_link(report_id, linked_at DESC);

-- Supabase-compatible roles and claims for the VPS-hosted API.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN NOINHERIT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN NOINHERIT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS; END IF; END $$;

CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  -- PostgREST v12 passes the user only as request.jwt.claims (JSON); older versions
  -- used request.jwt.claim.sub. Read both, as Supabase's own definition does.
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), ''),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.current_sms_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT lower(coalesce((SELECT role::text FROM public.profiles WHERE id = auth.uid()), 'viewer'))
$$;
REVOKE ALL ON FUNCTION public.current_sms_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_sms_role() TO authenticated;

DROP POLICY IF EXISTS profiles_read_own ON public.profiles;
DROP POLICY IF EXISTS profiles_read_own ON public.profiles;
CREATE POLICY profiles_read_own ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.current_sms_role() IN ('admin','safety_manager'));
DROP POLICY IF EXISTS profiles_admin_update ON public.profiles;
DROP POLICY IF EXISTS profiles_admin_update ON public.profiles;
CREATE POLICY profiles_admin_update ON public.profiles FOR UPDATE TO authenticated
USING (public.current_sms_role() IN ('admin','safety_manager'))
WITH CHECK (public.current_sms_role() IN ('admin','safety_manager'));

CREATE OR REPLACE FUNCTION public.handle_sms_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, department, role, is_active)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name',''), '', 'VIEWER', true)
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_sms_new_user();

GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

ALTER TABLE public.safety_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS reports_read_authenticated ON public.safety_reports;
DROP POLICY IF EXISTS reports_read_authenticated ON public.safety_reports;
CREATE POLICY reports_read_authenticated ON public.safety_reports FOR SELECT TO authenticated
USING (coalesce(is_confidential,false)=false OR reporter_id=auth.uid() OR public.current_sms_role() IN ('admin','safety_manager','gate_keeper','investigator'));
DROP POLICY IF EXISTS reports_insert_authenticated ON public.safety_reports;
DROP POLICY IF EXISTS reports_insert_authenticated ON public.safety_reports;
CREATE POLICY reports_insert_authenticated ON public.safety_reports FOR INSERT TO authenticated
WITH CHECK (reporter_id=auth.uid() OR reporter_id IS NULL);
DROP POLICY IF EXISTS reports_update_authenticated ON public.safety_reports;
DROP POLICY IF EXISTS reports_update_authenticated ON public.safety_reports;
CREATE POLICY reports_update_authenticated ON public.safety_reports FOR UPDATE TO authenticated
USING (public.current_sms_role() IN ('admin','safety_manager','gate_keeper','investigator','action_owner'))
WITH CHECK (public.current_sms_role() IN ('admin','safety_manager','gate_keeper','investigator','action_owner'));

ALTER TABLE public.workflow_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workflow_read_authenticated ON public.workflow_history;
CREATE POLICY workflow_read_authenticated ON public.workflow_history FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS workflow_insert_authenticated ON public.workflow_history;
CREATE POLICY workflow_insert_authenticated ON public.workflow_history FOR INSERT TO authenticated WITH CHECK (performed_by=auth.uid() OR performed_by IS NULL);

ALTER TABLE public.investigations ADD COLUMN IF NOT EXISTS tem_assessment jsonb;
ALTER TABLE public.investigations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS investigations_role_access ON public.investigations;
CREATE POLICY investigations_role_access ON public.investigations FOR ALL TO authenticated
USING (public.current_sms_role() IN ('admin','safety_manager','investigator'))
WITH CHECK (public.current_sms_role() IN ('admin','safety_manager','investigator'));

ALTER TABLE public.capa_actions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS capa_role_access ON public.capa_actions;
CREATE POLICY capa_role_access ON public.capa_actions FOR ALL TO authenticated
USING (public.current_sms_role() IN ('admin','safety_manager','action_owner'))
WITH CHECK (public.current_sms_role() IN ('admin','safety_manager','action_owner'));

ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attachments_authenticated_access ON public.attachments;
CREATE POLICY attachments_authenticated_access ON public.attachments FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.safety_reports r WHERE r.id=report_id))
WITH CHECK (EXISTS (SELECT 1 FROM public.safety_reports r WHERE r.id=report_id));

ALTER TABLE public.hazard_threat_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hazard_log_read_authenticated ON public.hazard_threat_log;
CREATE POLICY hazard_log_read_authenticated ON public.hazard_threat_log FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS hazard_log_write_roles ON public.hazard_threat_log;
CREATE POLICY hazard_log_write_roles ON public.hazard_threat_log FOR ALL TO authenticated
USING (public.current_sms_role() IN ('admin','safety_manager','gate_keeper'))
WITH CHECK (public.current_sms_role() IN ('admin','safety_manager','gate_keeper'));

ALTER TABLE public.hazard_risk_assessment ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hazard_risk_read_authenticated ON public.hazard_risk_assessment;
CREATE POLICY hazard_risk_read_authenticated ON public.hazard_risk_assessment FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS hazard_risk_write_roles ON public.hazard_risk_assessment;
CREATE POLICY hazard_risk_write_roles ON public.hazard_risk_assessment FOR ALL TO authenticated
USING (public.current_sms_role() IN ('admin','safety_manager','gate_keeper'))
WITH CHECK (public.current_sms_role() IN ('admin','safety_manager','gate_keeper'));

ALTER TABLE public.hazard_report_link ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS hazard_link_read_authenticated ON public.hazard_report_link;
CREATE POLICY hazard_link_read_authenticated ON public.hazard_report_link FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS hazard_link_write_roles ON public.hazard_report_link;
CREATE POLICY hazard_link_write_roles ON public.hazard_report_link FOR ALL TO authenticated
USING (public.current_sms_role() IN ('admin','safety_manager','gate_keeper','investigator'))
WITH CHECK (public.current_sms_role() IN ('admin','safety_manager','gate_keeper','investigator'));

ALTER TABLE public.notification_center ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notification_read_authenticated ON public.notification_center;
CREATE POLICY notification_read_authenticated ON public.notification_center FOR SELECT TO authenticated USING (true);
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_read_managers ON public.audit_logs;
CREATE POLICY audit_read_managers ON public.audit_logs FOR SELECT TO authenticated USING (public.current_sms_role() IN ('admin','safety_manager'));
DROP POLICY IF EXISTS audit_insert_authenticated ON public.audit_logs;
CREATE POLICY audit_insert_authenticated ON public.audit_logs FOR INSERT TO authenticated WITH CHECK (actor_id=auth.uid() OR actor_id IS NULL);

NOTIFY pgrst, 'reload schema';
