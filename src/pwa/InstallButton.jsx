export default function InstallButton({ canInstall, onInstall, isIOS, isStandalone }) {
  if (isStandalone) return null;

  if (canInstall) {
    return (
      <button type="button" className="pwa-install-button" onClick={onInstall}>
        Install AviCore SMS
      </button>
    );
  }

  if (isIOS) {
    return (
      <div className="pwa-ios-hint">
        iPhone/iPad: tap Share, then choose Add to Home Screen.
      </div>
    );
  }

  return null;
}
