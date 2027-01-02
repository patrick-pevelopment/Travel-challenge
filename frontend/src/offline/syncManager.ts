import axios from "axios";
import { completeQuestApi, uploadPolaroid } from "../api/client";
import { useAppStore } from "../store/useAppStore";
import { getQueuedCompletions, removeQueuedCompletion } from "./db";

let isSyncing = false;

/**
 * Flushes all queued offline quest completions in FIFO order.
 * Uploads compressed Polaroids first, then submits completion with client_completed_at
 * so the backend preserves late First-Claim completions as memories.
 */
export async function flushSyncQueue(): Promise<{ synced: number; remaining: number }> {
  if (isSyncing) {
    const items = await getQueuedCompletions();
    return { synced: 0, remaining: items.length };
  }

  isSyncing = true;
  let synced = 0;

  try {
    const items = await getQueuedCompletions();
    useAppStore.getState().setPendingSyncCount(items.length);

    for (const item of items) {
      try {
        let polaroidUrl: string | undefined;
        if (item.compressed_local_uri) {
          polaroidUrl = await uploadPolaroid(item.campaign_id, item.compressed_local_uri);
        }
        await completeQuestApi(item.campaign_id, item.quest_id, {
          note: item.note || undefined,
          polaroid_url: polaroidUrl,
          original_local_uri: item.original_local_uri || undefined,
          completed_lat: item.completed_lat ?? undefined,
          completed_lng: item.completed_lng ?? undefined,
          client_completed_at: item.client_completed_at,
        });
        await removeQueuedCompletion(item.id);
        synced += 1;
      } catch (err) {
        if (axios.isAxiosError(err) && err.response && err.response.status >= 400 && err.response.status < 500) {
          // 409 already completed or 404 quest deleted -> drop from queue to avoid infinite loop
          await removeQueuedCompletion(item.id);
        } else {
          // Network or 5xx error -> stop and retry later
          break;
        }
      }
    }

    const remainingItems = await getQueuedCompletions();
    useAppStore.getState().setPendingSyncCount(remainingItems.length);
    return { synced, remaining: remainingItems.length };
  } finally {
    isSyncing = false;
  }
}
