-- v7.24 Role settings: staff category and position on each person, which modules each
-- role may open (role_module_access), and user administration functions that replace the
-- missing "admin-user-management" edge function. Run as supabase_admin.
begin;

-- 1. People: staff category (flight / ground / ...) and position.
alter table public.profiles add column if not exists staff_category text;
alter table public.profiles add column if not exists position text;

alter table public.profiles drop constraint if exists profiles_staff_category_check;
alter table public.profiles add constraint profiles_staff_category_check check (
  staff_category is null or staff_category in
  ('FLIGHT','GROUND','ENGINEERING','MANAGEMENT','SAFETY_QUALITY','OFFICE','EXTERNAL'));

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (
  lower(role) in ('admin','safety_manager','gate_keeper','investigator','action_owner','reporter','viewer'));

-- Only an administrator may change a person's role, active flag or staff category.
-- (profiles_admin_update also lets a safety manager edit profiles; they keep name and
-- department edits but can no longer raise anyone's rights, including their own.)
create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new; -- server-side scripts and the sign-up trigger
  end if;
  if (new.role is distinct from old.role
      or new.is_active is distinct from old.is_active
      or new.staff_category is distinct from old.staff_category)
     and public.current_sms_role() <> 'admin' then
    raise exception 'Only an administrator can change role, status or staff category';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_guard on public.profiles;
create trigger trg_profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- 2. Module access per role. A row overrides the built-in default for that role/module.
create table if not exists public.role_module_access (
  role text not null check (role in ('safety_manager','gate_keeper','investigator','action_owner','reporter','viewer')),
  module text not null check (module in ('createReport','reports','review','investigation','losa','capa',
    'hazardLog','riskAssessment','bowtie','moc','documents','quality')),
  allowed boolean not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (role, module)
);

alter table public.role_module_access enable row level security;

drop policy if exists role_module_access_read on public.role_module_access;
create policy role_module_access_read on public.role_module_access
  for select to authenticated using (true);

drop policy if exists role_module_access_admin_write on public.role_module_access;
create policy role_module_access_admin_write on public.role_module_access
  for all to authenticated
  using (public.current_sms_role() = 'admin')
  with check (public.current_sms_role() = 'admin');

grant select, insert, update, delete on public.role_module_access to authenticated;

create or replace function public.role_module_access_stamp()
returns trigger language plpgsql as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_role_module_access_stamp on public.role_module_access;
create trigger trg_role_module_access_stamp before insert or update on public.role_module_access
  for each row execute function public.role_module_access_stamp();

-- 3. User administration (admin only; a safety manager may list people).
create or replace function public.admin_list_users()
returns table (
  id uuid, email text, full_name text, department text, role text, staff_category text,
  "position" text, is_active boolean, last_sign_in_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if public.current_sms_role() not in ('admin','safety_manager') then
    raise exception 'Only an administrator or safety manager can list users';
  end if;
  return query
    select p.id, coalesce(p.email, u.email)::text, p.full_name, p.department, lower(p.role),
           p.staff_category, p.position, coalesce(p.is_active, true), u.last_sign_in_at, p.created_at
    from public.profiles p
    left join auth.users u on u.id = p.id
    order by coalesce(p.is_active, true) desc, lower(coalesce(nullif(p.full_name, ''), p.email));
end;
$$;

create or replace function public.admin_save_user(p jsonb)
returns uuid language plpgsql security definer set search_path = public, auth, extensions as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_email text := lower(trim(coalesce(p->>'email', '')));
  v_name text := trim(coalesce(p->>'full_name', ''));
  v_role text := lower(trim(coalesce(p->>'role', 'reporter')));
  v_cat text := nullif(trim(coalesce(p->>'staff_category', '')), '');
  v_pos text := nullif(trim(coalesce(p->>'position', '')), '');
  v_dept text := trim(coalesce(p->>'department', ''));
  v_active boolean := coalesce((p->>'is_active')::boolean, true);
  v_pw text := coalesce(p->>'password', '');
  v_old record;
  v_admins int;
begin
  if public.current_sms_role() <> 'admin' then
    raise exception 'Only an administrator can create or change user accounts';
  end if;
  if v_name = '' then raise exception 'Name is required'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'A valid email address is required'; end if;
  if v_role not in ('admin','safety_manager','gate_keeper','investigator','action_owner','reporter','viewer') then
    raise exception 'Unknown role %', v_role;
  end if;
  if v_pw <> '' and length(v_pw) < 8 then raise exception 'Password must have at least 8 characters'; end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email and u.id is distinct from v_id) then
    raise exception 'Another account already uses this email address';
  end if;

  if v_id is null then
    if v_pw = '' then raise exception 'A new account needs a starting password'; end if;
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, reauthentication_token, phone_change, phone_change_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
      crypt(v_pw, gen_salt('bf', 10)), now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', v_name, 'email_verified', true), now(), now(),
      '', '', '', '', '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values (v_id::text, v_id,
      jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
      'email', now(), now());
    -- the sign-up trigger has created the profile; fall through to fill it in
  else
    select lower(pr.role) as role, coalesce(pr.is_active, true) as is_active into v_old
      from public.profiles pr where pr.id = v_id;
    if not found then raise exception 'User not found'; end if;
    if v_id = auth.uid() and (not v_active or v_role <> 'admin') then
      raise exception 'You cannot remove your own administrator role or deactivate yourself';
    end if;
    if v_old.role = 'admin' and v_old.is_active and (v_role <> 'admin' or not v_active) then
      select count(*) into v_admins from public.profiles
        where lower(role) = 'admin' and coalesce(is_active, true) and id <> v_id;
      if v_admins = 0 then raise exception 'At least one active administrator must remain'; end if;
    end if;
    update auth.users set
      email = v_email,
      encrypted_password = case when v_pw <> '' then crypt(v_pw, gen_salt('bf', 10)) else encrypted_password end,
      banned_until = case when v_active then null else now() + interval '100 years' end,
      raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', v_name),
      updated_at = now()
    where id = v_id;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', v_email), updated_at = now()
      where user_id = v_id and provider = 'email';
  end if;

  update public.profiles set
    email = v_email, full_name = v_name, department = v_dept, role = v_role,
    staff_category = v_cat, position = v_pos, is_active = v_active, updated_at = now()
  where id = v_id;
  return v_id;
end;
$$;

revoke all on function public.admin_list_users() from public, anon;
revoke all on function public.admin_save_user(jsonb) from public, anon;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_save_user(jsonb) to authenticated;

commit;
