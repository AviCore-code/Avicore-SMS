-- AviCore SMS v7.23 - recognise signed-in users under PostgREST v12
-- PostgREST v12 passes the signed-in user only as request.jwt.claims (JSON). The
-- auth.uid() set by infra/vps-bootstrap.sql read only the older request.jwt.claim.sub,
-- so every signed-in user was treated as anonymous: current_sms_role() fell back to
-- 'viewer' and access rules that check auth.uid() refused them. Read both forms, as
-- Supabase's own definition (and auth.role/email/jwt here) already do. Idempotent.
begin;

create or replace function auth.uid()
returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;

commit;
