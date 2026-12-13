# AviCore SMS Admin App v1.1

โมดูลหลัก:
- Executive Dashboard
- All Reports
- Gate Keeper Review
- Investigation
- CAPA
- Risk Matrix 5x5
- Notification Center
- User Management
- Organization
- Master Data
- Audit Log
- Settings

สิทธิ์ผู้ใช้:
- admin: ทุกเมนู
- safety_manager: Dashboard, Reports, Gate Keeper, Investigation, CAPA, Notifications
- gate_keeper: Dashboard, Reports, Gate Keeper
- investigator: Dashboard, Reports, Investigation
- action_owner: Dashboard, Reports, CAPA
- reporter: Dashboard แบบจำกัด, New Report, My Reports
- viewer: ดู Dashboard และ Reports อย่างเดียว

ติดตั้ง:
1. สำรองโปรเจกต์เดิม
2. คัดลอกโฟลเดอร์ src ไปทับ
3. Run SQL: supabase/admin_app_v1_1.sql
4. npm install
5. npm run dev
