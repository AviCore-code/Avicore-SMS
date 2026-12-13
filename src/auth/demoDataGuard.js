import { isDemoSession } from "./demoAuth";

/**
 * Prevent Demo users from writing to production Supabase tables.
 * Use this before create/update/delete actions.
 */
export function assertProductionWriteAllowed() {
  if (isDemoSession()) {
    throw new Error(
      "Demo Mode is read-only. Production data cannot be changed."
    );
  }
}
