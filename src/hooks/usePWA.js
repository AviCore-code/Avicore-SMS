import { useEffect, useMemo, useState } from "react";
import { registerAviCoreServiceWorker } from "../pwa/registerSW.js";

export function usePWA() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateSW, setUpdateSW] = useState(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const handleBeforeInstall = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };

    const handleInstalled = () => setDeferredPrompt(null);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const updater = registerAviCoreServiceWorker(
      () => setNeedRefresh(true),
      () => setOfflineReady(true)
    );
    setUpdateSW(() => updater);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const isStandalone = useMemo(
    () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true,
    []
  );

  const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

  async function install() {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    return true;
  }

  async function update() {
    if (updateSW) {
      await updateSW(true);
    }
  }

  return {
    canInstall: Boolean(deferredPrompt) && !isStandalone,
    install,
    isStandalone,
    isIOS,
    needRefresh,
    offlineReady,
    isOnline,
    update,
    dismissRefresh: () => setNeedRefresh(false),
    dismissOfflineReady: () => setOfflineReady(false)
  };
}
