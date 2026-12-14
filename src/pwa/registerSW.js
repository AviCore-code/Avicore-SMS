import { registerSW } from "virtual:pwa-register";

export function registerAviCoreServiceWorker(onNeedRefresh, onOfflineReady, onRegistered) {
  return registerSW({
    immediate: true,
    onNeedRefresh,
    onOfflineReady,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      onRegistered?.(registration);
      setInterval(() => {
        registration.update().catch(() => {});
      }, 15 * 60 * 1000);
    },
    onRegisterError(error) {
      console.error("PWA service worker registration failed:", error);
    }
  });
}
