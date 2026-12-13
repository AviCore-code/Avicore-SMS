import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const allowedRoles = new Set([
  "admin",
  "safety_manager",
  "gate_keeper",
  "investigator",
  "action_owner",
  "reporter",
  "viewer"
]);

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResponse({ error: "Missing authorization header." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw new Error("Supabase Edge Function environment is incomplete.");
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });

    const service = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const { data: callerData, error: callerError } = await callerClient.auth.getUser();
    if (callerError || !callerData.user) {
      return jsonResponse({ error: "Invalid login session." }, 401);
    }

    const { data: callerProfile, error: profileError } = await service
      .from("profiles")
      .select("role,is_active")
      .eq("id", callerData.user.id)
      .maybeSingle();

    if (profileError) throw profileError;

    const callerRole = String(callerProfile?.role || "").toLowerCase();
    if (callerRole !== "admin" || callerProfile?.is_active === false) {
      return jsonResponse({ error: "Administrator permission is required." }, 403);
    }

    const body = await req.json();
    const action = body?.action;

    if (action === "list") {
      const allAuthUsers = [];
      let page = 1;

      while (true) {
        const { data, error } = await service.auth.admin.listUsers({
          page,
          perPage: 1000
        });
        if (error) throw error;

        allAuthUsers.push(...data.users);
        if (data.users.length < 1000) break;
        page += 1;
      }

      const { data: profiles, error: profilesError } = await service
        .from("profiles")
        .select("id,full_name,department,role,is_active");
      if (profilesError) throw profilesError;

      const profileMap = new Map((profiles || []).map((profile) => [profile.id, profile]));
      const users = allAuthUsers.map((authUser) => {
        const profile = profileMap.get(authUser.id) || {};
        return {
          id: authUser.id,
          email: authUser.email || "",
          full_name: profile.full_name || authUser.user_metadata?.full_name || "",
          department: profile.department || "",
          role: String(profile.role || "viewer").toLowerCase(),
          is_active: profile.is_active !== false,
          last_sign_in_at: authUser.last_sign_in_at || null,
          created_at: authUser.created_at
        };
      });

      users.sort((a, b) =>
        (a.full_name || a.email).localeCompare(b.full_name || b.email)
      );

      return jsonResponse({ users });
    }

    if (action === "save") {
      const input = body?.user || {};
      const id = input.id || null;
      const fullName = String(input.full_name || "").trim();
      const email = String(input.email || "").trim().toLowerCase();
      const password = input.password ? String(input.password) : null;
      const department = String(input.department || "").trim();
      const role = String(input.role || "reporter").toLowerCase();
      const isActive = input.is_active !== false;

      if (!fullName) return jsonResponse({ error: "Name is required." }, 400);
      if (!email || !email.includes("@")) return jsonResponse({ error: "A valid email is required." }, 400);
      if (!allowedRoles.has(role)) return jsonResponse({ error: "Invalid application role." }, 400);
      if (!id && (!password || password.length < 6)) {
        return jsonResponse({ error: "Password must contain at least 6 characters." }, 400);
      }
      if (password && password.length < 6) {
        return jsonResponse({ error: "Password must contain at least 6 characters." }, 400);
      }

      let userId = id;

      if (id) {
        const updateAttributes: Record<string, unknown> = {
          email,
          email_confirm: true,
          user_metadata: { full_name: fullName }
        };
        if (password) updateAttributes.password = password;

        const { data, error } = await service.auth.admin.updateUserById(id, updateAttributes);
        if (error) throw error;
        userId = data.user.id;
      } else {
        const { data, error } = await service.auth.admin.createUser({
          email,
          password: password!,
          email_confirm: true,
          user_metadata: { full_name: fullName }
        });
        if (error) throw error;
        userId = data.user.id;
      }

      const profilePayload = {
        id: userId,
        full_name: fullName,
        department,
        role,
        is_active: isActive
      };

      // Add email only when the existing profiles table has that column.
      const { error: upsertError } = await service
        .from("profiles")
        .upsert(profilePayload, { onConflict: "id" });

      if (upsertError) throw upsertError;

      await service.from("audit_logs").insert({
        user_id: callerData.user.id,
        action: id ? "USER_UPDATED" : "USER_CREATED",
        entity_type: "profiles",
        entity_id: userId,
        detail: {
          full_name: fullName,
          email,
          department,
          role,
          is_active: isActive,
          password_changed: Boolean(password)
        }
      });

      return jsonResponse({ ok: true, id: userId });
    }

    return jsonResponse({ error: "Unsupported action." }, 400);
  } catch (error) {
    console.error(error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Unexpected error." }, 400);
  }
});
