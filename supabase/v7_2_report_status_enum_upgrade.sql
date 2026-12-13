-- Run this file as a separate SQL query and commit it before
-- running v7_2_security_workflow.sql.
alter type public.report_status add value if not exists 'GATEKEEPER_REVIEW';
alter type public.report_status add value if not exists 'INVESTIGATION';
alter type public.report_status add value if not exists 'CAPA';
alter type public.report_status add value if not exists 'EFFECTIVENESS_CHECK';
alter type public.report_status add value if not exists 'CLOSED';
