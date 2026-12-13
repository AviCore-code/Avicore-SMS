AviCore SMS v5.2 — Full reportService Fix

สาเหตุ Build Failed:
แพตช์ v5.1 ตัด export เดิมออก ทำให้ ReportList.jsx import listReports ไม่ได้

เวอร์ชันนี้คืนฟังก์ชันครบทั้งหมด:
- listReports
- getReport
- createReport
- updateReportStatus
- addWorkflow
- queueGateKeeperEmail

พร้อมแก้ Error:
cannot insert a non-DEFAULT value into column "risk_score"

โดยไม่ส่ง risk_score เข้า Supabase เพราะฐานข้อมูลคำนวณเอง

วิธีติดตั้ง:
1. แตก ZIP
2. คัดลอกโฟลเดอร์ src ไปทับ src เดิม
3. รัน:
   npm run build
4. ถ้าผ่าน ให้รัน:
   firebase deploy
