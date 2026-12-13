import {
  deleteOfflineDevice,
  getOfflineDevice,
  putOfflineDevice,
} from "./offlineAuthDb.js";
import {
  decryptOfflinePayload,
  encryptOfflinePayload,
} from "./crypto.js";

const OFFLINE_SESSION_KEY = "avicore_sms_offline_session";
const OFFLINE_ACCESS_DAYS = 7;

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function getOfflineSession() {
  try {
    const raw = sessionStorage.getItem(OFFLINE_SESSION_KEY);
    if (!raw) return null;

    const session = JSON.parse(raw);

    if (
      !session?.expiresAt ||
      Date.now() > new Date(session.expiresAt).getTime()
    ) {
      clearOfflineSession();
      return null;
    }

    return session;
  } catch {
    clearOfflineSession();
    return null;
  }
}

export function clearOfflineSession() {
  sessionStorage.removeItem(OFFLINE_SESSION_KEY);
}

export async function registerOfflineDevice({
  email,
  password,
  user,
  profile,
}) {
  const normalizedEmail = normalizeEmail(email);
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() +
      OFFLINE_ACCESS_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  const encrypted = await encryptOfflinePayload(password, {
    user: {
      id: user?.id,
      email: normalizedEmail,
    },
    profile: {
      ...(profile || {}),
      email: normalizedEmail,
    },
  });

  await putOfflineDevice({
    email: normalizedEmail,
    ...encrypted,
    registeredAt: now.toISOString(),
    lastOnlineValidationAt: now.toISOString(),
    expiresAt,
    schemaVersion: 1,
  });
}

export async function offlineSignIn({ email, password }) {
  const normalizedEmail = normalizeEmail(email);
  const device = await getOfflineDevice(normalizedEmail);

  if (!device) {
    throw new Error(
      "Offline sign in is not enabled for this account on this device."
    );
  }

  if (Date.now() > new Date(device.expiresAt).getTime()) {
    throw new Error(
      "Offline access has expired. Connect to the internet and sign in again."
    );
  }

  const payload = await decryptOfflinePayload(password, device);

  if (payload.profile?.is_active === false) {
    throw new Error("This account is disabled.");
  }

  const session = {
    mode: "offline",
    user: payload.user,
    profile: payload.profile,
    signedInAt: new Date().toISOString(),
    expiresAt: device.expiresAt,
  };

  sessionStorage.setItem(
    OFFLINE_SESSION_KEY,
    JSON.stringify(session)
  );

  return session;
}

export async function removeOfflineDevice(email) {
  await deleteOfflineDevice(normalizeEmail(email));
}
