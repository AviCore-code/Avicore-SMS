const DB_NAME = "avicore_sms_offline";
const DB_VERSION = 1;
const STORE_NAME = "sync_queue";

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, {
          keyPath: "queue_id",
          autoIncrement: true,
        });
        store.createIndex("created_at", "created_at");
        store.createIndex("status", "status");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, callback) {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);
      const result = callback(store);

      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function addToSyncQueue(item) {
  const payload = {
    ...item,
    status: "pending",
    retry_count: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const request = tx.objectStore(STORE_NAME).add(payload);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function getPendingQueue() {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).getAll();

      request.onsuccess = () => {
        const rows = (request.result || [])
          .filter((row) => row.status === "pending" || row.status === "failed")
          .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        resolve(rows);
      };

      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function updateQueueItem(queueId, updates) {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getRequest = store.get(queueId);

      getRequest.onsuccess = () => {
        const existing = getRequest.result;
        if (!existing) {
          resolve(false);
          return;
        }

        store.put({
          ...existing,
          ...updates,
          updated_at: new Date().toISOString(),
        });
        resolve(true);
      };

      getRequest.onerror = () => reject(getRequest.error);
    });
  } finally {
    db.close();
  }
}

export async function removeQueueItem(queueId) {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const request = tx.objectStore(STORE_NAME).delete(queueId);
      request.onsuccess = () => resolve(true);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function clearCompletedQueue() {
  const db = await openDb();

  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();

      request.onsuccess = () => {
        for (const row of request.result || []) {
          if (row.status === "completed") {
            store.delete(row.queue_id);
          }
        }
        resolve(true);
      };

      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}
