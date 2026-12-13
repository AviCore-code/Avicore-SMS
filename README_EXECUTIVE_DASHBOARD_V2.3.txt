AviCore SMS Enterprise Admin v2.3
EXECUTIVE DASHBOARD REPLACE PACK

WHAT IS INCLUDED
- Live KPI cards from Supabase
- Six-month submitted/closed trend chart
- 5x5 live risk exposure matrix
- Action Required priority queue
- Department/category performance
- Latest reports table
- CAPA due-date panel
- Responsive desktop/tablet/mobile layout
- Safe query handling if optional tables or fields are unavailable
- Optional Supabase performance indexes

FILES ADDED / UPDATED
- src/pages/Dashboard.jsx
- src/services/dashboardService.js
- src/components/dashboard/ExecutiveKpiCards.jsx
- src/components/dashboard/SafetyTrendChart.jsx
- src/components/dashboard/ExecutiveRiskHeatMap.jsx
- src/components/dashboard/ActionRequired.jsx
- src/components/dashboard/DepartmentPerformance.jsx
- src/styles.css
- supabase/dashboard_v2_3_indexes.sql

INSTALL
1. Back up the current project.
2. Copy the contents of avicore_src over the current project.
3. Optional: run supabase/dashboard_v2_3_indexes.sql in Supabase SQL Editor.
4. From the project folder:
   npm install
   npm run build
   firebase deploy --only hosting
5. Open the site and press Ctrl + F5.

DATA NOTE
The dashboard reads existing safety_reports, capa_actions, investigations and profiles.
Department performance falls back to report category when a report-level department/base
field is not present. This keeps the dashboard compatible with the current schema.
