import React from "react";

export default function OfflineAuthNotice({ isOnline }) {
  return (
    <div
      style={{
        marginBottom: 14,
        padding: "10px 12px",
        borderRadius: 10,
        background: isOnline ? "#ecfdf5" : "#fff7ed",
        border: `1px solid ${isOnline ? "#bbf7d0" : "#fed7aa"}`,
        color: isOnline ? "#166534" : "#9a3412",
        fontSize: 13,
        fontWeight: 700,
      }}
    >
      {isOnline
        ? "Online — Supabase authentication available"
        : "Offline — only users previously enabled on this device can sign in"}
    </div>
  );
}
