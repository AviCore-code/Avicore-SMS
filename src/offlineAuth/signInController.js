import {
  offlineSignIn,
  registerThisDeviceForOffline,
} from "./offlineAuthService";

export async function signInOnlineOrOffline({
  supabase,
  email,
  password,
  rememberDevice,
}) {
  if (!navigator.onLine) {
    return offlineSignIn({ email, password });
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) throw error;

  const user = data.user;
  let profile = {
    id: user.id,
    email: user.email,
    full_name: user.user_metadata?.full_name || user.email,
    role: user.user_metadata?.role || "user",
    department: user.user_metadata?.department || null,
  };

  // Prefer the production profiles table when available.
  const { data: dbProfile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, department, role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profileError && dbProfile) {
    profile = {
      ...profile,
      ...dbProfile,
      email: user.email,
    };
  }

  if (rememberDevice) {
    await registerThisDeviceForOffline({
      email,
      password,
      profile,
    });
  }

  return {
    mode: "online",
    user: profile,
    supabaseSession: data.session,
  };
}
