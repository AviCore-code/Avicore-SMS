AviCore SMS Enterprise Admin v2.1
USER MANAGEMENT UPDATE

เพิ่มความสามารถ:
- เพิ่ม User ใหม่
- แก้ไข Name
- User / Email ใช้เป็นชื่อ Login
- ตั้ง Password ตอนสร้าง User
- เปลี่ยน Password ของ User เดิม
- แก้ไข Department
- แก้ไข Role
- เปิด/ปิด Active
- กด Edit และ Save ได้จริง

ข้อสำคัญ:
Password จะไม่ถูกเก็บในตาราง profiles และไม่สามารถแสดง Password เดิมได้
เมื่อแก้ไข User เดิม:
- เว้นช่อง Password ว่าง = ใช้ Password เดิม
- ป้อน Password ใหม่ = เปลี่ยน Password

ติดตั้ง:
1. นำไฟล์ทั้งหมดไปทับโปรเจกต์ Admin เดิม
2. Run SQL:
   supabase/admin_v2_1_user_management.sql

3. Deploy Edge Function:
   supabase functions deploy admin-user-management

4. ทดสอบ:
   npm install
   npm run dev

5. Deploy Hosting:
   npm run build
   firebase deploy --only hosting
