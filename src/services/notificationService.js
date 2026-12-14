import { supabase } from "../lib/supabase.js";

// No row yet means both kinds of email are on (the database defaults).
export async function getEmailPreferences(userId) {
  const { data, error } = await supabase.from("notification_preferences").select("daily_digest,immediate").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data || { daily_digest: true, immediate: true };
}

export async function saveEmailPreferences(userId, prefs) {
  const { error } = await supabase.from("notification_preferences")
    .upsert({ user_id: userId, daily_digest: Boolean(prefs.daily_digest), immediate: Boolean(prefs.immediate), updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function listMyEmails(limit = 10) {
  const { data, error } = await supabase.from("notification_outbox").select("id,kind,subject,status,created_at,sent_at").order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  return data || [];
}
