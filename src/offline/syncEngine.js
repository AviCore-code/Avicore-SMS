import {
  getPendingQueue,
  removeQueueItem,
  updateQueueItem,
} from "./offlineDb";

let syncing = false;

export async function syncOfflineQueue(supabase) {
  if (syncing || !navigator.onLine) {
    return { synced: 0, failed: 0, skipped: true };
  }

  syncing = true;
  let synced = 0;
  let failed = 0;

  try {
    const queue = await getPendingQueue();

    for (const item of queue) {
      try {
        await updateQueueItem(item.queue_id, { status: "syncing" });

        if (item.action !== "insert") {
          throw new Error(`Unsupported offline action: ${item.action}`);
        }

        const { error } = await supabase
          .from(item.table)
          .insert(item.payload);

        if (error) throw error;

        await removeQueueItem(item.queue_id);
        synced += 1;
      } catch (error) {
        failed += 1;
        await updateQueueItem(item.queue_id, {
          status: "failed",
          retry_count: (item.retry_count || 0) + 1,
          last_error: error?.message || "Unknown sync error",
        });
      }
    }

    return { synced, failed, skipped: false };
  } finally {
    syncing = false;
  }
}
