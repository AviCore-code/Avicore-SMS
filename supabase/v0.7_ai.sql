create table if not exists ai_assistance_logs(

id uuid primary key default gen_random_uuid(),

report_id uuid,

input_text text,

output_text text,

created_at timestamp default now()

);
