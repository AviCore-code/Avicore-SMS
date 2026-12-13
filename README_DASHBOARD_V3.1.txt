AviCore SMS Enterprise Admin v3.1
EXECUTIVE REALTIME DASHBOARD

Added in v3.1:
- Realtime refresh from safety_reports and capa_actions
- Live / Paused control
- Search by report number, title, aircraft, flight number and location
- Department filter
- Workflow status filter
- Risk band filter
- Notification Center generated from high-risk reports, overdue CAPA and review queue
- Management Snapshot
- Responsive filter bar
- Uses the confirmed production schema only
- Does not require a notifications table

INSTALL
1. Copy the contents of avicore_src over the current project.
2. Keep the existing .env.local.
3. Run:
   npm install
   npm run build
   firebase deploy --only hosting
4. Press Ctrl + F5.

SUPABASE
The v3.0 index SQL remains valid:
supabase/dashboard_v3_0_indexes.sql

REALTIME NOTE
For instant updates, Supabase Realtime must allow the tables:
- public.safety_reports
- public.capa_actions

The dashboard still works normally if Realtime is not enabled; use the Refresh button.
