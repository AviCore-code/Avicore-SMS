create table if not exists ai_analysis_logs(
 id uuid primary key default gen_random_uuid(),
 report_id uuid,
 input_text text,
 ai_result jsonb,
 created_at timestamp default now()
);


create table if not exists audit_logs(
 id uuid primary key default gen_random_uuid(),
 user_email text,
 action text,
 detail text,
 created_at timestamp default now()
);


-- Storage bucket:
-- safety-attachments
