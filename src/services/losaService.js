import { supabase } from "../lib/supabase.js";
import { normalizeObservation } from "../domain/losa.js";

const COLUMNS = "id,observation_no,observer_id,observed_on,operation_type,aircraft_type,route,phases,tem,crm_ratings,notes,status,submitted_at,created_at";

// The database returns only the caller's own observations, or all of them for the
// safety office (v7.21).
export async function listObservations() {
  const { data, error } = await supabase.from("losa_observations").select(COLUMNS).order("observed_on", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function saveObservation(id, form, { submit = false } = {}) {
  const row = { ...normalizeObservation(form), status: submit ? "SUBMITTED" : "DRAFT" };
  const query = id
    ? supabase.from("losa_observations").update(row).eq("id", id)
    : supabase.from("losa_observations").insert(row);
  const { data, error } = await query.select(COLUMNS).single();
  if (error) throw error;
  return data;
}

export async function deleteObservation(id) {
  const { error } = await supabase.from("losa_observations").delete().eq("id", id);
  if (error) throw error;
}
