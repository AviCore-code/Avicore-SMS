export default function UpdatePrompt({
  needRefresh,
  offlineReady,
  onUpdate,
  onDismissRefresh,
  onDismissOfflineReady
}) {
  if (!needRefresh && !offlineReady) return null;

  return (
    <div className="pwa-toast" role="status" aria-live="polite">
      <div>
        <strong>
          {needRefresh ? "A new AviCore SMS version is available" : "AviCore SMS is ready for offline use"}
        </strong>
        <p>
          {needRefresh
            ? "Update now to load the latest production build."
            : "Core screens and application assets are now cached."}
        </p>
      </div>

      <div className="pwa-toast-actions">
        {needRefresh && (
          <button type="button" className="primary-link" onClick={onUpdate}>
            Update
          </button>
        )}
        <button
          type="button"
          onClick={needRefresh ? onDismissRefresh : onDismissOfflineReady}
        >
          Later
        </button>
      </div>
    </div>
  );
}
