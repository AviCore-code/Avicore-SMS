AviCore SMS Enterprise Admin v2.0

นี่คือโปรเจกต์เดิมที่อัปเกรดโดยตรง ไม่ใช่โปรเจกต์ใหม่

เพิ่มแล้ว:
- Executive Safety Dashboard
- KPI 5 รายการ
- Six-month Safety Trend
- Risk Heat Map 5x5
- Workflow Stepper และ Safety Timeline
- Notification Center
- User Management
- Audit Log
- System Settings
- Role guard แบบตัวพิมพ์เล็ก
- reporter: Dashboard, New Report, Reports
- viewer: Dashboard และ Reports แบบดูอย่างเดียว

ติดตั้ง:
1. สำรองโปรเจกต์ปัจจุบัน
2. Run supabase/admin_v2_upgrade.sql ใน Supabase SQL Editor
3. คัดลอก .env เดิมกลับมา หรือสร้างจาก .env.example
4. npm install
5. npm run dev
6. npm run build
7. firebase deploy --only hosting

หมายเหตุ:
- ไฟล์ .env ไม่รวมใน ZIP เพื่อความปลอดภัย
- Settings ในเวอร์ชันนี้บันทึกใน browser localStorage ก่อน
