import React from "react";
import "./TopHeader.css";

export default function TopHeader({
  userName = "Admin User",
  userRole = "System Administrator",
  notificationCount = 0,
  onSignOut,
}) {
  return (
    <header className="avicore-top-header">
      <div className="avicore-top-header__spacer" />

      <div className="avicore-top-header__actions">
        <button
          type="button"
          className="avicore-icon-button"
          aria-label="Notifications"
          title="Notifications"
        >
          <span aria-hidden="true">🔔</span>
          {notificationCount > 0 && (
            <span className="avicore-notification-badge">
              {notificationCount > 99 ? "99+" : notificationCount}
            </span>
          )}
        </button>

        <div className="avicore-user-box">
          <div className="avicore-user-avatar" aria-hidden="true">
            {userName.trim().charAt(0).toUpperCase() || "A"}
          </div>

          <div className="avicore-user-info">
            <strong>{userName}</strong>
            <span>{userRole}</span>
          </div>
        </div>

        <button
          type="button"
          className="avicore-signout-button"
          onClick={onSignOut}
        >
          <span className="avicore-signout-icon" aria-hidden="true">↪</span>
          Sign Out
        </button>
      </div>
    </header>
  );
}
