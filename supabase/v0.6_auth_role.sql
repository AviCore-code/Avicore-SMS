alter table users
add column if not exists role text default 'VIEWER';

-- Roles:
-- ADMIN
-- SAFETY_MANAGER
-- GATE_KEEPER
-- INVESTIGATOR
-- ACTION_OWNER
-- VIEWER

create table if not exists email_notifications(
 id uuid primary key default gen_random_uuid(),
 report_id uuid,
 recipient text,
 subject text,
 status text default 'PENDING',
 created_at timestamp default now()
);
