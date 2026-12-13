AviCore SMS v6.0 Full Compatibility Patch
=========================================

ปัญหาที่แก้
------------

1. Could not find a relationship between safety_reports and investigations
2. ป้องกัน Error แบบเดียวกันจาก:
   - workflow_history
   - capa_actions
   - attachments
3. คืน export ฟังก์ชันครบ:
   - listReports
   - getReport
   - createReport
   - updateReportStatus
   - addWorkflow
   - queueGateKeeperEmail
4. ไม่ส่ง risk_score เพราะเป็น Generated Column
5. รองรับชื่อ field เก่าและใหม่:
   - category -> report_type
   - occurrence_date -> event_date
   - aircraft -> aircraft_registration
6. ถ้า Workflow หรือ Email ล้มเหลว รายงานหลักยังถือว่าบันทึกสำเร็จ

วิธีติดตั้ง
----------

1. สำรองไฟล์เดิม:
   src/services/reportService.js

2. แตก ZIP นี้

3. นำโฟลเดอร์ src ไปวางทับโฟลเดอร์ src เดิม

4. รัน:
   npm run build

5. ถ้า Build ผ่าน:
   firebase deploy

หลักการทำงานใหม่
-----------------

getReport() จะอ่าน safety_reports ก่อนด้วย select("*")
จากนั้นจึงอ่านตารางย่อยแยกทีละ Query โดยใช้ report_id

จึงไม่ต้องพึ่ง Foreign Key Relationship ใน PostgREST Schema Cache

หมายเหตุ
--------

ถ้าตารางย่อยไม่มีอยู่ หรือ column report_id ไม่มีอยู่:
ระบบจะเตือนใน Console และคืนค่า [] แทน
หน้า Report Detail จึงยังสามารถเปิดรายงานหลักได้
