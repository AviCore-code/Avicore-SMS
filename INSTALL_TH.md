# AviCore SMS v5 — Report Submit Fix

แพตช์นี้สร้างจากไฟล์จริง:

- `NewReport.jsx`
- `reportService.js`

## ปัญหาที่แก้

Frontend เดิมส่งชื่อ field ที่ไม่มีในตาราง:

- `category`
- `occurrence_date`
- `risk_level`

แพตช์ใหม่ใช้ชื่อที่ตรงกับ Supabase:

- `report_type`
- `event_date`
- `aircraft_registration`
- `risk_score`

และแปลง Likelihood / Severity เป็นตัวเลข 1–5 ตามชนิด `smallint`

## วิธีติดตั้ง

1. สำรองไฟล์เดิมก่อน
2. คัดลอกไฟล์:

```text
src/pages/NewReport.jsx
src/services/reportService.js
```

ไปแทนไฟล์เดิมในโปรเจกต์

3. รัน:

```bash
npm run build
firebase deploy
```

## ข้อควรตรวจ

ฟังก์ชัน `next_report_number()` ต้องมีอยู่ใน Supabase

ทดสอบใน SQL Editor:

```sql
select public.next_report_number();
```

## จุดสำคัญ

แพตช์นี้ไม่ส่งคอลัมน์:

```text
category
occurrence_date
risk_level
aircraft
```

จึงไม่ควรเกิด Schema Cache Error จากชื่อเหล่านี้อีก

ระบบใช้:

```text
aircraft_registration
```

แทน `aircraft` เพราะเป็นคอลัมน์เดิมในฐานข้อมูล

## หาก status enum มีปัญหา

ไฟล์นี้ไม่กำหนด `status` ตอน Insert เพื่อให้ฐานข้อมูลใช้ Default ของตารางเอง
หลังบันทึกแล้วจึงเพิ่ม Workflow History ไปยัง `GATEKEEPER_REVIEW`
