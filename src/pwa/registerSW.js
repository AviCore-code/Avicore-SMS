import { registerSW } from "virtual:pwa-register";

export function registerAviCoreServiceWorker(onNeedRefresh, onOfflineReady) {
  return registerSW({
    immediate: true,
    onNeedRefresh,
    onOfflineReady,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      setInterval(() => {
        registration.update().catch(() => {});
      }, 60 * 60 * 1000);
    },
    onRegisterError(error) {
      console.error("PWA service worker registration failed:", error);
    }
  });
}
