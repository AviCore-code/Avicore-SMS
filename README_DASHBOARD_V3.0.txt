AviCore SMS Enterprise Admin v3.0
SCHEMA-MATCHED EXECUTIVE DASHBOARD

This release matches the confirmed production columns:

safety_reports:
- report_no
- report_type
- department
- title
- event_date / event_time
- location
- aircraft_registration
- flight_number
- immediate_action
- likelihood
- severity
- risk_score
- status
- assigned_to
- submitted_at
- closed_at
- created_at
- updated_at

capa_actions:
- report_id
- action
- owner
- due_date
- status
- completed_date

Main fixes from v2.3:
- risk_level removed; risk_score is used
- owner_email removed; owner is used
- submitted_at is used for reporting trend
- SQL indexes only use confirmed columns
- investigations table is no longer required
- dashboard works even when the tables have no rows

INSTALL
1. Copy avicore_src over the current project.
2. Run supabase/dashboard_v3_0_indexes.sql in Supabase SQL Editor.
3. Run:
   npm install
   npm run build
   firebase deploy --only hosting
4. Press Ctrl + F5 after deployment.
