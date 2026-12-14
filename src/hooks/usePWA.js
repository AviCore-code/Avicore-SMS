import { useEffect, useMemo, useRef, useState } from "react";
import { registerAviCoreServiceWorker } from "../pwa/registerSW.js";
import { applyUpdate, fetchServerVersion, isNewerBuild } from "../pwa/versionCheck.js";

const VERSION_CHECK_MS = 5 * 60 * 1000;

export function usePWA() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateSW, setUpdateSW] = useState(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [serverVersion, setServerVersion] = useState(null);
  const [updating, setUpdating] = useState(false);
  const registrationRef = useRef(null);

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
      () => setOfflineReady(true),
      (registration) => { registrationRef.current = registration; }
    );
    setUpdateSW(() => updater);

    // Ask the server which build it serves: on load, every few minutes, and whenever the
    // tab comes back into view. A different build means a new version was deployed.
    async function checkVersion() {
      if (!navigator.onLine) return;
      try {
        const server = await fetchServerVersion();
        if (isNewerBuild(server)) {
          setServerVersion(server);
          registrationRef.current?.update().catch(() => {});
        }
      } catch {
        // Offline or the file is missing on an older server: try again later.
      }
    }
    const handleVisible = () => { if (document.visibilityState === "visible") checkVersion(); };
    checkVersion();
    const versionTimer = setInterval(checkVersion, VERSION_CHECK_MS);
    document.addEventListener("visibilitychange", handleVisible);
    window.addEventListener("online", checkVersion);

    return () => {
      clearInterval(versionTimer);
      document.removeEventListener("visibilitychange", handleVisible);
      window.removeEventListener("online", checkVersion);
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
    setUpdating(true);
    try {
      if (needRefresh && updateSW) await updateSW(true);
      await applyUpdate();
    } finally {
      setUpdating(false);
    }
  }

  return {
    canInstall: Boolean(deferredPrompt) && !isStandalone,
    install,
    isStandalone,
    isIOS,
    needRefresh: needRefresh || Boolean(serverVersion),
    serverVersion,
    updating,
    offlineReady,
    isOnline,
    update,
    dismissRefresh: () => { setNeedRefresh(false); setServerVersion(null); },
    dismissOfflineReady: () => setOfflineReady(false)
  };
}
