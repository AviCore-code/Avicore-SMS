const DB_NAME = "avicore_sms_offline";
const DB_VERSION = 1;

const REPORT_STORE = "pending_reports";

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(REPORT_STORE)) {
        const store = db.createObjectStore(REPORT_STORE, {
          keyPath: "local_id",
        });

        store.createIndex("created_at", "created_at", { unique: false });
        store.createIndex("sync_status", "sync_status", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function createLocalId() {
  if (crypto?.randomUUID) {
    return crypto.randomUUID();
  }

  return `offline-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function savePendingReport(reportData) {
  const db = await openDb();

  const record = {
    local_id: createLocalId(),
    payload: reportData,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    sync_status: "pending",
    sync_attempts: 0,
    last_error: null,
  };

  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(REPORT_STORE, "readwrite");
      tx.objectStore(REPORT_STORE).put(record);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    window.dispatchEvent(new CustomEvent("avicore-offline-queue-changed"));
    return record;
  } finally {
    db.close();
  }
}

export async function getPendingReports() {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(REPORT_STORE, "readonly");
      const request = tx.objectStore(REPORT_STORE).getAll();

      request.onsuccess = () => {
        const rows = request.result || [];
        resolve(
          rows
            .filter((row) => row.sync_status !== "synced")
            .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
        );
      };

      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function getPendingReportCount() {
  const rows = await getPendingReports();
  return rows.length;
}

export async function updatePendingReport(localId, changes) {
  const db = await openDb();

  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(REPORT_STORE, "readwrite");
      const store = tx.objectStore(REPORT_STORE);
      const getRequest = store.get(localId);

      getRequest.onsuccess = () => {
        const current = getRequest.result;

        if (!current) {
          reject(new Error(`Offline report not found: ${localId}`));
          return;
        }

        store.put({
          ...current,
          ...changes,
          updated_at: new Date().toISOString(),
        });
      };

      getRequest.onerror = () => reject(getRequest.error);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    window.dispatchEvent(new CustomEvent("avicore-offline-queue-changed"));
  } finally {
    db.close();
  }
}

export async function deletePendingReport(localId) {
  const db = await openDb();

  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(REPORT_STORE, "readwrite");
      tx.objectStore(REPORT_STORE).delete(localId);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    window.dispatchEvent(new CustomEvent("avicore-offline-queue-changed"));
  } finally {
    db.close();
  }
}
