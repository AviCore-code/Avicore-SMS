import { supabase } from "../lib/supabase.js";
import { accessChanges } from "../domain/roleSettings.js";

// Rows of role_module_access; an empty list means "use the built-in defaults".
export async function loadModuleAccessRows() {
  const { data, error } = await supabase.from("role_module_access").select("role,module,allowed,updated_at");
  if (error) throw error;
  return data || [];
}

// Stores the cells that differ from the default and removes the ones that are back to default.
export async function saveModuleAccess(matrix) {
  const changes = accessChanges(matrix);
  const keep = changes.filter((c) => !c.isDefault).map(({ role, module, allowed }) => ({ role, module, allowed }));
  const reset = changes.filter((c) => c.isDefault);
  if (keep.length) {
    const { error } = await supabase.from("role_module_access").upsert(keep, { onConflict: "role,module" });
    if (error) throw error;
  }
  for (const c of reset) {
    const { error } = await supabase.from("role_module_access").delete().eq("role", c.role).eq("module", c.module);
    if (error) throw error;
  }
  return keep.length;
}

export async function listUsers() {
  const { data, error } = await supabase.rpc("admin_list_users");
  if (error) throw error;
  return data || [];
}

export async function saveUser(form) {
  const { data, error } = await supabase.rpc("admin_save_user", {
    p: {
      id: form.id || null,
      email: String(form.email || "").trim().toLowerCase(),
      full_name: String(form.full_name || "").trim(),
      department: String(form.department || "").trim(),
      role: form.role,
      staff_category: form.staff_category || null,
      position: String(form.position || "").trim(),
      is_active: form.is_active !== false,
      password: form.password || ""
    }
  });
  if (error) throw error;
  return data;
}
