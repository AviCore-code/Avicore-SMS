import { useEffect, useState } from "react";
import { loadModuleAccessRows } from "../services/roleSettingsService.js";

// One shared copy of the role/module settings for the menu and the page guards.
// If the settings cannot be read (offline, older database) the built-in defaults apply.
let rows = null;
let pending = null;
const listeners = new Set();

function publish(next) {
  rows = next;
  listeners.forEach((fn) => fn(rows));
}

export function refreshModuleAccess() {
  pending = loadModuleAccessRows()
    .then((data) => publish(data))
    .catch(() => publish(rows || []))
    .finally(() => { pending = null; });
  return pending;
}

export function useModuleAccessRows(enabled = true) {
  const [state, setState] = useState(rows);
  useEffect(() => {
    listeners.add(setState);
    if (enabled && rows === null && !pending) refreshModuleAccess();
    return () => listeners.delete(setState);
  }, [enabled]);
  return state;
}
