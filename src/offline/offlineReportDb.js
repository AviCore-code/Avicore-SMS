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

        store.createIndex("status", "sync_status", { unique: false });
        store.createIndex("created_at", "created_at", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function addPendingReport(report) {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(REPORT_STORE, "readwrite");
      const store = tx.objectStore(REPORT_STORE);

      const record = {
        local_id: report.local_id || crypto.randomUUID(),
        payload: report.payload,
        sync_status: report.sync_status || "pending",
        sync_attempts: report.sync_attempts || 0,
        last_error: report.last_error || null,
        created_at: report.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const request = store.put(record);

      request.onsuccess = () => resolve(record);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function getPendingReports() {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(REPORT_STORE, "readonly");
      const store = tx.objectStore(REPORT_STORE);
      const request = store.getAll();

      request.onsuccess = () => {
        const rows = request.result || [];
        resolve(
          rows
            .filter((item) => item.sync_status !== "synced")
            .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
        );
      };

      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function updatePendingReport(localId, changes) {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(REPORT_STORE, "readwrite");
      const store = tx.objectStore(REPORT_STORE);
      const getRequest = store.get(localId);

      getRequest.onsuccess = () => {
        const current = getRequest.result;

        if (!current) {
          reject(new Error(`Offline report not found: ${localId}`));
          return;
        }

        const updated = {
          ...current,
          ...changes,
          updated_at: new Date().toISOString(),
        };

        const putRequest = store.put(updated);
        putRequest.onsuccess = () => resolve(updated);
        putRequest.onerror = () => reject(putRequest.error);
      };

      getRequest.onerror = () => reject(getRequest.error);
    });
  } finally {
    db.close();
  }
}

export async function deletePendingReport(localId) {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(REPORT_STORE, "readwrite");
      const request = tx.objectStore(REPORT_STORE).delete(localId);

      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function countPendingReports() {
  const reports = await getPendingReports();
  return reports.length;
}
