AviCore SMS Enterprise v4.1 FULL REPLACE
========================================

ไฟล์ชุดนี้ทำจาก Login.jsx และ AuthProvider.jsx ที่ผู้ใช้ส่งมา

วิธีติดตั้ง
-----------

1. สำรองโฟลเดอร์ src เดิมก่อน

2. แตก ZIP นี้

3. นำโฟลเดอร์ src ไปวางทับใน root ของโปรเจกต์

4. ตรวจสอบว่าไฟล์เดิมนี้ยังมีอยู่:
   src/lib/supabase.js

5. รัน:
   npm run build

6. Deploy:
   firebase deploy --only hosting

7. เปิดเว็บ แล้วกด:
   Ctrl + Shift + R

8. หากยังเห็นหน้าเก่า:
   F12
   Application
   Service Workers
   Unregister

   จากนั้น:
   Application
   Storage
   Clear site data

ฟังก์ชันที่เพิ่ม
---------------

- Version 4.1.0
- Online / Offline status
- Enable offline sign in on this device
- Offline Sign In
- Offline Auth Session
- AES-GCM 256-bit encryption
- PBKDF2 SHA-256 310,000 iterations
- Offline access expires after 7 days
- ใช้ตาราง profiles เดิม
- ตรวจ is_active เดิม
- ใช้ useAuth() interface เดิม

การทดสอบ
--------

1. ต่ออินเทอร์เน็ต
2. เปิดหน้า Login
3. ต้องเห็น:
   Enable offline sign in on this device
4. ติ๊กไว้และ Sign In
5. Sign Out
6. F12 > Network > Offline
7. Refresh
8. ปุ่มต้องเป็น SIGN IN OFFLINE
9. Login ด้วย Email และ Password เดิม

ข้อจำกัด
--------

ผู้ใช้ต้อง Sign In ออนไลน์บนเครื่องนี้อย่างน้อยหนึ่งครั้งก่อน
การล้าง Browser Data จะลบ Offline Device Credential
ระบบไม่เก็บ Password เป็นข้อความธรรมดา
