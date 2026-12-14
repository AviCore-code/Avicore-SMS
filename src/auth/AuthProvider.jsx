import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { supabase } from "../lib/supabase.js";
import {
  clearOfflineSession,
  getOfflineSession,
  offlineSignIn,
  registerOfflineDevice,
  removeOfflineDevice,
} from "../offlineAuth/offlineAuthService.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [offlineSession, setOfflineSession] = useState(() =>
    getOfflineSession()
  );
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState(() =>
    getOfflineSession() ? "offline" : "online"
  );

  async function loadProfile(userId) {
    if (!userId) {
      setProfile(null);
      return null;
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("id,full_name,department,role,is_active,staff_category,position")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      console.error("Unable to load profile:", error);
      return null;
    }

    setProfile(data || null);
    return data || null;
  }

  useEffect(() => {
    let active = true;

    async function initializeAuth() {
      try {
        if (!navigator.onLine) {
          const localSession = getOfflineSession();

          if (active && localSession) {
            setOfflineSession(localSession);
            setProfile(localSession.profile || null);
            setAuthMode("offline");
          }

          return;
        }

        const { data } = await supabase.auth.getSession();

        if (!active) return;

        setSession(data.session || null);

        if (data.session?.user?.id) {
          const loadedProfile = await loadProfile(data.session.user.id);
          setProfile(loadedProfile);
          setAuthMode("online");
          clearOfflineSession();
          setOfflineSession(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    initializeAuth();

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (_event, nextSession) => {
        if (!active) return;

        setSession(nextSession || null);

        if (nextSession?.user?.id) {
          const loadedProfile = await loadProfile(nextSession.user.id);
          setProfile(loadedProfile);
          setAuthMode("online");
          clearOfflineSession();
          setOfflineSession(null);
        } else if (!getOfflineSession()) {
          setProfile(null);
        }

        setLoading(false);
      }
    );

    function handleOnline() {
      setAuthMode(session ? "online" : offlineSession ? "offline" : "online");
    }

    function handleOffline() {
      if (getOfflineSession()) setAuthMode("offline");
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  async function signIn(email, password, options = {}) {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const rememberDevice = Boolean(options.rememberDevice);

    if (!navigator.onLine) {
      const local = await offlineSignIn({
        email: normalizedEmail,
        password,
      });

      setOfflineSession(local);
      setProfile(local.profile || null);
      setAuthMode("offline");

      return {
        mode: "offline",
        user: local.user,
        profile: local.profile,
      };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (error) throw error;

    const loadedProfile = await loadProfile(data.user?.id);

    if (loadedProfile?.is_active === false) {
      await supabase.auth.signOut();
      throw new Error("This account has been disabled.");
    }

    if (rememberDevice) {
      await registerOfflineDevice({
        email: normalizedEmail,
        password,
        user: {
          id: data.user?.id,
          email: data.user?.email,
        },
        profile: loadedProfile,
      });
    }

    setSession(data.session || null);
    setProfile(loadedProfile);
    setAuthMode("online");

    return {
      mode: "online",
      user: data.user,
      profile: loadedProfile,
    };
  }

  async function signOut() {
    if (navigator.onLine) {
      await supabase.auth.signOut();
    }

    clearOfflineSession();
    setSession(null);
    setOfflineSession(null);
    setProfile(null);
    setAuthMode("online");
  }

  async function forgetOfflineDevice(email) {
    await removeOfflineDevice(email);
    clearOfflineSession();
    setOfflineSession(null);

    if (!session) {
      setProfile(null);
      setAuthMode("online");
    }
  }

  const currentUser =
    session?.user ||
    offlineSession?.user ||
    (offlineSession?.profile
      ? {
          id: offlineSession.profile.id,
          email: offlineSession.profile.email,
        }
      : null);

  const value = useMemo(
    () => ({
      session,
      offlineSession,
      user: currentUser,
      profile,
      loading,
      authMode,
      isOfflineAuthenticated: authMode === "offline",
      signIn,
      signOut,
      forgetOfflineDevice,
    }),
    [
      session,
      offlineSession,
      currentUser,
      profile,
      loading,
      authMode,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }

  return context;
}
