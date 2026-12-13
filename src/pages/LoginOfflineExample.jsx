import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import OfflineAuthNotice from "../components/OfflineAuthNotice";
import { signInOnlineOrOffline } from "../offlineAuth/signInController";

export default function LoginOfflineExample() {
  const navigate = useNavigate();
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberDevice, setRememberDevice] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setErrorMessage("");

    try {
      const result = await signInOnlineOrOffline({
        supabase,
        email,
        password,
        rememberDevice: isOnline && rememberDevice,
      });

      localStorage.setItem(
        "avicore_user_profile",
        JSON.stringify(result.user)
      );
      localStorage.setItem("avicore_auth_mode", result.mode);

      navigate("/dashboard", { replace: true });
    } catch (error) {
      setErrorMessage(error.message || "Unable to sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <OfflineAuthNotice isOnline={isOnline} />

      <label>
        Email
        <input
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>

      <label>
        Password
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>

      {isOnline && (
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            margin: "12px 0",
          }}
        >
          <input
            type="checkbox"
            checked={rememberDevice}
            onChange={(event) => setRememberDevice(event.target.checked)}
          />
          Enable offline sign in on this device
        </label>
      )}

      {errorMessage && (
        <div style={{ color: "#dc2626", marginBottom: 12 }}>
          {errorMessage}
        </div>
      )}

      <button type="submit" disabled={loading}>
        {loading
          ? "SIGNING IN..."
          : isOnline
            ? "SIGN IN"
            : "SIGN IN OFFLINE"}
      </button>
    </form>
  );
}
