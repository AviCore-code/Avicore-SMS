import { APP_INFO } from "../config/appInfo.js";

export default function UpdatePrompt({
  needRefresh,
  serverVersion,
  updating,
  offlineReady,
  onUpdate,
  onDismissRefresh,
  onDismissOfflineReady
}) {
  if (needRefresh) {
    const next = serverVersion?.version && serverVersion.version !== APP_INFO.version ? `v${serverVersion.version}` : "A new version";
    return (
      <div className="pwa-update-bar" role="alert" aria-live="assertive">
        <span className="pwa-update-dot" aria-hidden="true" />
        <div>
          <strong>{next} of AviCore SMS is available</strong>
          <p>You are using v{APP_INFO.version}. Save any open form, then update to load the latest version.</p>
        </div>
        <div className="pwa-toast-actions">
          <button type="button" className="primary-link" disabled={updating} onClick={onUpdate}>
            {updating ? "Updating…" : "Update"}
          </button>
          <button type="button" disabled={updating} onClick={onDismissRefresh}>Later</button>
        </div>
      </div>
    );
  }

  if (!offlineReady) return null;

  return (
    <div className="pwa-toast" role="status" aria-live="polite">
      <div>
        <strong>AviCore SMS is ready for offline use</strong>
        <p>Core screens and application assets are now cached.</p>
      </div>
      <div className="pwa-toast-actions">
        <button type="button" onClick={onDismissOfflineReady}>OK</button>
      </div>
    </div>
  );
}
