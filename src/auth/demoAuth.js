const DEMO_SESSION_KEY = "avicore_demo_session";

export const DEMO_USER = {
  id: "demo-user",
  email: "demo@avicore.local",
  full_name: "Demo User",
  role: "System Administrator",
  department: "Flight Operations",
  is_demo: true,
};

export function isDemoModeEnabled() {
  return String(import.meta.env.VITE_DEMO_MODE || "").toLowerCase() === "true";
}

export function createDemoSession() {
  if (!isDemoModeEnabled()) {
    throw new Error("Demo mode is disabled.");
  }

  const session = {
    user: DEMO_USER,
    access_token: "demo-session",
    created_at: new Date().toISOString(),
  };

  localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
  return session;
}

export function getDemoSession() {
  try {
    const raw = localStorage.getItem(DEMO_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearDemoSession() {
  localStorage.removeItem(DEMO_SESSION_KEY);
}

export function isDemoSession() {
  return Boolean(getDemoSession()?.user?.is_demo);
}
