alter table public.document_revisions add column if not exists review_due_date date;
create index if not exists idx_document_revisions_review_due on public.document_revisions(review_due_date) where review_due_date is not null;
comment on column public.document_revisions.review_due_date is 'Date by which the controlled document revision must be formally reviewed.';
