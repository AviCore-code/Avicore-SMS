import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider.jsx";
import { APP_INFO } from "../config/appInfo.js";
import { AUTH_API_URL } from "../lib/supabase.js";

export default function Login() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();

  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("avicore-login-theme");
      return ["morning", "afternoon", "evening"].includes(saved) ? saved : "evening";
    } catch {
      return "evening";
    }
  });

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberDevice, setRememberDevice] = useState(true);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [authServiceStatus, setAuthServiceStatus] = useState("checking");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkAuthService() {
      if (!navigator.onLine) {
        if (active) setAuthServiceStatus("offline");
        return;
      }

      if (active) setAuthServiceStatus("checking");
      try {
        const response = await fetch(
          `${AUTH_API_URL.replace(/\/+$/, "")}/auth/v1/health`,
          { headers: { Accept: "application/json" }, cache: "no-store" }
        );
        if (!response.ok) throw new Error("Sign-in service health check failed.");
        if (active) setAuthServiceStatus("available");
      } catch {
        if (active) setAuthServiceStatus("unavailable");
      }
    }

    function handleOnline() {
      setIsOnline(true);
      checkAuthService();
    }

    function handleOffline() {
      setIsOnline(false);
      setAuthServiceStatus("offline");
    }

    checkAuthService();
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (user) return <Navigate to="/dashboard" replace />;

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      await signIn(email, password, {
        rememberDevice: isOnline && rememberDevice,
      });

      navigate("/dashboard", { replace: true });
    } catch (err) {
      const message = err?.message || "Unable to sign in.";
      setError(
        message === "Failed to fetch"
          ? "Could not reach the AviCore sign-in service. Check the connection and try again."
          : message
      );
    } finally {
      setLoading(false);
    }
  }

  function chooseTheme(nextTheme) {
    setTheme(nextTheme);
    try {
      localStorage.setItem("avicore-login-theme", nextTheme);
    } catch {
      // Keep the selected theme for this visit if storage is unavailable.
    }
  }

  return (
    <div
      className="login-page"
      data-theme={theme}
      style={{
        "--login-background-image": `url("${import.meta.env.BASE_URL}avicore-sms-login-background.png")`,
      }}
    >
      <form className="login-card" onSubmit={submit}>
        <div className="login-accent" aria-hidden="true" />
        <div className="login-kicker"><span>SECURE SAFETY OPERATIONS</span><b>SMS</b></div>
        <div className="login-brandline"><img className="login-logo" src={`${import.meta.env.BASE_URL}sundance-thailand.svg`} alt="Sundance Thailand" /><div><h1>Avi<span>Core</span> SMS</h1><p>Sundance Thailand</p></div></div>
        <fieldset className="login-theme-picker" aria-label="เลือกรูปแบบพื้นหลัง">
          <legend>พื้นหลัง</legend>
          {[
            { id: "morning", label: "เช้า", icon: "☀️" },
            { id: "afternoon", label: "บ่าย", icon: "🌤️" },
            { id: "evening", label: "เย็น", icon: "🌙" },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              className={theme === option.id ? "active" : ""}
              aria-pressed={theme === option.id}
              onClick={() => chooseTheme(option.id)}
            >
              <span aria-hidden="true">{option.icon}</span>{option.label}
            </button>
          ))}
        </fieldset>
        <h2>Welcome back<span>.</span></h2>
        <p className="login-copy">Report hazards, assess risk and manage investigations and corrective actions in one secure workspace.</p>

        <div
          className={`login-connection-status ${
            authServiceStatus === "available" ? "is-online" : "is-offline"
          }`}
        >
          <span className="connection-dot" />
          {authServiceStatus === "available"
            ? "ONLINE — VPS sign-in service available"
            : authServiceStatus === "checking"
              ? "CHECKING VPS SIGN-IN SERVICE"
              : authServiceStatus === "offline"
                ? "OFFLINE — local sign-in only"
                : "VPS SIGN-IN SERVICE UNAVAILABLE"}
        </div>

        <label>
          <span>EMAIL ADDRESS</span>
          <div className="sms-login-field"><i>@</i><input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="username"
            required
          /></div>
        </label>

        <label>
          <span>PASSWORD</span>
          <div className="sms-login-field password-field"><i>●</i><input
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            required
          /><button type="button" onClick={() => setShowPassword(value => !value)}>{showPassword ? "HIDE" : "SHOW"}</button></div>
        </label>

        {isOnline && (
          <label className="offline-device-option">
            <input
              type="checkbox"
              checked={rememberDevice}
              onChange={(event) =>
                setRememberDevice(event.target.checked)
              }
            />
            <span>Enable offline sign in on this device</span>
          </label>
        )}

        {!isOnline && (
          <div className="offline-login-help">
            Use the same email and password previously registered on
            this device.
          </div>
        )}

        {error && <div className="error-message">{error}</div>}

        <button className="login-primary" disabled={loading}>
          {loading
            ? "SIGNING IN..."
            : isOnline
              ? "SIGN IN"
              : "SIGN IN OFFLINE"}
          <i>→</i></button>

        <div className="login-product-info">
          <strong>Version {APP_INFO.version}</strong>
          <span>
            Build {APP_INFO.build} · {APP_INFO.environment}
          </span>
          <a
            href={APP_INFO.website}
            target="_blank"
            rel="noreferrer"
          >
            {APP_INFO.website.replace(/^https?:\/\//, "")}
          </a>
        </div>

        <div className="login-copyright">
          <span>
            © {APP_INFO.copyrightYear} {APP_INFO.owner}
          </span>
          <span>All Rights Reserved.</span>
          <a href={`mailto:${APP_INFO.email}`}>
            {APP_INFO.email}
          </a>
        </div>
      </form>

      <style>{`
        .login-connection-status {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          width: 100%;
          box-sizing: border-box;
          margin: 4px 0 18px;
          padding: 10px 12px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.2px;
        }

        .login-connection-status.is-online {
          color: #166534;
          background: #ecfdf5;
          border: 1px solid #bbf7d0;
        }

        .login-connection-status.is-offline {
          color: #9a3412;
          background: #fff7ed;
          border: 1px solid #fed7aa;
        }

        .connection-dot {
          width: 9px;
          height: 9px;
          border-radius: 999px;
          background: currentColor;
          box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.45);
        }

        .offline-device-option {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 4px 0 16px;
          cursor: pointer;
          font-size: 14px;
          font-weight: 600;
        }

        .offline-device-option input {
          width: 18px;
          height: 18px;
          min-width: 18px;
          accent-color: #2563eb;
          cursor: pointer;
        }

        .offline-login-help {
          margin: 2px 0 15px;
          padding: 10px 12px;
          border-radius: 9px;
          background: rgba(255, 247, 237, 0.95);
          border: 1px solid #fed7aa;
          color: #9a3412;
          font-size: 12px;
          line-height: 1.45;
        }
      `}</style>
    </div>
  );
}
