const DB_NAME = "avicore_sms_offline_auth";
const DB_VERSION = 1;
const DEVICE_STORE = "devices";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(DEVICE_STORE)) {
        db.createObjectStore(DEVICE_STORE, {
          keyPath: "email",
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function putOfflineDevice(record) {
  const db = await openDatabase();

  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        DEVICE_STORE,
        "readwrite"
      );
      const request = transaction
        .objectStore(DEVICE_STORE)
        .put(record);

      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function getOfflineDevice(email) {
  const db = await openDatabase();

  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        DEVICE_STORE,
        "readonly"
      );
      const request = transaction
        .objectStore(DEVICE_STORE)
        .get(String(email || "").trim().toLowerCase());

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function deleteOfflineDevice(email) {
  const db = await openDatabase();

  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        DEVICE_STORE,
        "readwrite"
      );
      const request = transaction
        .objectStore(DEVICE_STORE)
        .delete(String(email || "").trim().toLowerCase());

      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
