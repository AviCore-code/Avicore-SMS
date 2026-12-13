create table if not exists audit_logs(
 id uuid primary key default gen_random_uuid(),
 user_email text,
 action text,
 detail text,
 created_at timestamp default now()
);

create table if not exists attachments(
 id uuid primary key default gen_random_uuid(),
 report_id uuid,
 file_name text,
 file_url text,
 created_at timestamp default now()
);
