import { createClient } from "@supabase/supabase-js";

// The anonymous key is public by design. Row-level security and Auth protect data.
export const AUTH_API_URL = import.meta.env.VITE_SUPABASE_URL || "https://sms-api.avicore.systems";
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJvbGUiOiJhbm9uIiwiaWF0IjoxNzk3MTQzNjM0LCJleHAiOjIxMTI1MDM2MzR9.7l20i3frmzs6QT08XQLzPnXgGiPvtM4hJJJPh5_ayG0";

if (!AUTH_API_URL || !anonKey) {
  console.warn("AviCore sign-in API environment variables are missing.");
}

export const supabase = createClient(AUTH_API_URL, anonKey);
