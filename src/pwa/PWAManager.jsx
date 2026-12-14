import { usePWA } from "../hooks/usePWA.js";
import InstallButton from "./InstallButton.jsx";
import UpdatePrompt from "./UpdatePrompt.jsx";

export default function PWAManager() {
  const pwa = usePWA();

  return (
    <>
      {!pwa.isOnline && (
        <div className="offline-banner">
          Offline mode — cached content remains available. New server changes will load after reconnection.
        </div>
      )}

      <div className="pwa-install-shell">
        <InstallButton
          canInstall={pwa.canInstall}
          onInstall={pwa.install}
          isIOS={pwa.isIOS}
          isStandalone={pwa.isStandalone}
        />
      </div>

      <UpdatePrompt
        needRefresh={pwa.needRefresh}
        serverVersion={pwa.serverVersion}
        updating={pwa.updating}
        offlineReady={pwa.offlineReady}
        onUpdate={pwa.update}
        onDismissRefresh={pwa.dismissRefresh}
        onDismissOfflineReady={pwa.dismissOfflineReady}
      />
    </>
  );
}
