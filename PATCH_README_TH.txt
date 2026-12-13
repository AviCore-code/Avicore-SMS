AviCore SMS — ย้าย Sign Out ไปมุมขวาบน

ไฟล์ในชุดนี้
1) src/components/TopHeader.jsx
2) src/components/TopHeader.css
3) src/components/AppShellExample.jsx

วิธีติดตั้ง
1. คัดลอก TopHeader.jsx และ TopHeader.css ไปไว้ใน src/components
2. เปิด Layout/AppShell/MainLayout ของโปรเจกต์
3. import:
   import TopHeader from "./components/TopHeader";

4. เพิ่ม TopHeader ไว้ก่อนพื้นที่เนื้อหา Dashboard:
   <TopHeader
     userName={profile?.full_name || "Admin User"}
     userRole={profile?.role || "System Administrator"}
     notificationCount={7}
     onSignOut={handleSignOut}
   />

5. ใช้ Supabase logout:
   const handleSignOut = async () => {
     const { error } = await supabase.auth.signOut();
     if (error) {
       alert(error.message);
       return;
     }
     localStorage.removeItem("avicore-user");
     sessionStorage.clear();
     navigate("/login", { replace: true });
   };

6. ลบเมนู Sign Out เดิมออกจาก Sidebar

หมายเหตุ
- ปรับ import ของ supabase ให้ตรงกับไฟล์จริง เช่น:
  ../lib/supabase
  ../services/supabaseClient
  ../config/supabase
- หาก Layout มี Header เดิม ให้ใส่ปุ่ม Sign Out ใน Header เดิมแทนการสร้างซ้ำ
- ชุดนี้ไม่เพิ่ม dependency ใหม่ จึงไม่กระทบ npm build
