-- AviCore SMS v7.10 — Threat and Error Management (TEM) on investigations
--
-- The reporter's TEM is stored inside safety_reports.form_data.tem (JSONB, no schema
-- change). The investigator's validated TEM is stored here, so the original report is
-- never overwritten and the dashboard can prefer the validated view.
-- Shape (see src/domain/tem.js):
--   { "threats": [{category,type,management,note}],
--     "errors":  [{category,type,management,outcome,note}],
--     "uas":     [{category,type,management,note}],
--     "countermeasures": ["BRIEFING", ...] }
--
-- Additive only. Also applied in infra/vps-bootstrap.sql for the VPS stack.

begin;

alter table public.investigations add column if not exists tem_assessment jsonb;

alter table public.investigations drop constraint if exists investigations_tem_assessment_shape;
alter table public.investigations add constraint investigations_tem_assessment_shape check (
  tem_assessment is null or (
    jsonb_typeof(tem_assessment) = 'object'
    and jsonb_typeof(coalesce(tem_assessment->'threats', '[]'::jsonb)) = 'array'
    and jsonb_typeof(coalesce(tem_assessment->'errors', '[]'::jsonb)) = 'array'
    and jsonb_typeof(coalesce(tem_assessment->'uas', '[]'::jsonb)) = 'array'
    and jsonb_typeof(coalesce(tem_assessment->'countermeasures', '[]'::jsonb)) = 'array'
  )
);

notify pgrst, 'reload schema';
commit;
