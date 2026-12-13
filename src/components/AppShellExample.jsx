import React from "react";
import { useNavigate } from "react-router-dom";
import TopHeader from "./TopHeader";

// ปรับ path นี้ให้ตรงกับโปรเจกต์ของคุณ
import { supabase } from "../lib/supabase";

export default function AppShellExample({ children, profile }) {
  const navigate = useNavigate();

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error("Sign out failed:", error.message);
      alert("Sign out failed. Please try again.");
      return;
    }

    localStorage.removeItem("avicore-user");
    sessionStorage.clear();
    navigate("/login", { replace: true });
  };

  return (
    <div className="app-shell">
      {/* Sidebar เดิมของคุณอยู่ตรงนี้ */}

      <main className="app-main">
        <TopHeader
          userName={profile?.full_name || "Admin User"}
          userRole={profile?.role || "System Administrator"}
          notificationCount={7}
          onSignOut={handleSignOut}
        />

        <section className="app-content">
          {children}
        </section>
      </main>
    </div>
  );
}
