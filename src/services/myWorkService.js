import { supabase } from "../lib/supabase.js";
import { loadMyWorkWith } from "./myWorkQueries.js";

export function loadMyWork() {
  return loadMyWorkWith(supabase);
}
