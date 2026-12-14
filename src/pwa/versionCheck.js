import { APP_INFO } from "../config/appInfo.js";

// Every build publishes version.json next to index.html (see vite.config.js). It is kept
// out of the service-worker precache and fetched with no-store, so it always reflects
// what the server is serving now.
export async function fetchServerVersion() {
  const url = `${import.meta.env.BASE_URL}version.json?t=${Date.now()}`;
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`version.json ${response.status}`);
  const data = await response.json();
  if (!data?.version || !data?.build) throw new Error("version.json is incomplete");
  return { version: String(data.version), build: String(data.build) };
}

/** True when the server serves a different build from the one running in this page. */
export function isNewerBuild(server, running = APP_INFO) {
  return Boolean(server?.build) && String(server.build) !== String(running.build);
}

function waitFor(condition, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (condition() || Date.now() - started > timeoutMs) { clearInterval(timer); resolve(); }
    }, 200);
  });
}

/**
 * Loads the newest build: asks the service worker to fetch it, activates the waiting
 * worker, then reloads. Falls back to a plain reload when there is no service worker.
 */
export async function applyUpdate() {
  const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : null;
  const registration = sw ? await sw.getRegistration(import.meta.env.BASE_URL).catch(() => null) : null;
  if (registration) {
    await registration.update().catch(() => {});
    // A new worker may still be downloading the new files.
    await waitFor(() => registration.waiting || !registration.installing, 10000);
    if (registration.waiting) {
      const reloaded = new Promise((resolve) => sw.addEventListener("controllerchange", resolve, { once: true }));
      registration.waiting.postMessage({ type: "SKIP_WAITING" });
      await Promise.race([reloaded, new Promise((r) => setTimeout(r, 4000))]);
    }
  }
  window.location.reload();
}
