AviCore SMS v1.0 - Existing Supabase Patch

ใช้กับฐานข้อมูลเดิมที่มี:
- public.profiles
- role ชนิด app_role
- ค่า role แบบตัวพิมพ์เล็ก เช่น admin, reporter, gate_keeper

ติดตั้ง:
1. สำรอง src เดิม
2. คัดลอก src จาก ZIP ไปทับโปรเจกต์
3. Run SQL: supabase/v1_existing_database_patch.sql
4. ตรวจ .env
5. npm install @supabase/supabase-js
6. npm run dev
7. Deploy ด้วย BAT เดิม
