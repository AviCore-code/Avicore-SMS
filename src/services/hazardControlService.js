import { supabase } from "../lib/supabase.js";

export async function listControls() {
  const { data, error } = await supabase.from("hazard_controls").select("*").order("sort_order").order("created_at");
  if (error) throw error;
  return data || [];
}

export async function addControl(hazardId, input) {
  const { error } = await supabase.from("hazard_controls").insert({
    hazard_id: hazardId,
    kind: input.kind,
    description: input.description.trim(),
    owner_id: input.owner_id || null
  });
  if (error) throw error;
}

export async function rateControl(id, input) {
  const { error } = await supabase.from("hazard_controls")
    .update({ effectiveness: input.effectiveness, effectiveness_note: input.effectiveness_note.trim() })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteControl(id) {
  const { error } = await supabase.from("hazard_controls").delete().eq("id", id);
  if (error) throw error;
}

// Editors (admin, safety manager, gate keeper) get active people's names through
// the same lookup report processing uses; others get an empty list.
export async function listOwners() {
  const { data, error } = await supabase.rpc("rp_directory");
  if (error) return [];
  return data || [];
}
