import * as SQLite from "expo-sqlite";
import { Platform } from "react-native";

export interface QueuedCompletion {
  id: number;
  campaign_id: string;
  quest_id: string;
  note: string | null;
  compressed_local_uri: string | null;
  original_local_uri: string | null;
  completed_lat: number | null;
  completed_lng: number | null;
  client_completed_at: string;
  created_at: string;
}

let dbInstance: SQLite.SQLiteDatabase | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase | null> {
  if (Platform.OS === "web") return null;
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabaseAsync("travel_quest_offline.db");
  await dbInstance.execAsync(`
    CREATE TABLE IF NOT EXISTS cache_kv (
      cache_key TEXT PRIMARY KEY NOT NULL,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id TEXT NOT NULL,
      quest_id TEXT NOT NULL,
      note TEXT,
      compressed_local_uri TEXT,
      original_local_uri TEXT,
      completed_lat REAL,
      completed_lng REAL,
      client_completed_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  // Idempotent migration for existing local SQLite databases
  const cols = await dbInstance.getAllAsync<{ name: string }>(`PRAGMA table_info(sync_queue)`);
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has("completed_lat")) {
    await dbInstance.execAsync(`ALTER TABLE sync_queue ADD COLUMN completed_lat REAL;`);
  }
  if (!colNames.has("completed_lng")) {
    await dbInstance.execAsync(`ALTER TABLE sync_queue ADD COLUMN completed_lng REAL;`);
  }
  return dbInstance;
}

export async function setCachedJson(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.runAsync(
    `INSERT OR REPLACE INTO cache_kv (cache_key, payload, updated_at) VALUES (?, ?, ?)`,
    key,
    JSON.stringify(value),
    new Date().toISOString()
  );
}

export async function getCachedJson<T>(key: string): Promise<T | null> {
  const db = await getDb();
  if (!db) return null;
  const row = await db.getFirstAsync<{ payload: string }>(
    `SELECT payload FROM cache_kv WHERE cache_key = ?`,
    key
  );
  if (!row) return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

export async function enqueueOfflineCompletion(item: {
  campaignId: string;
  questId: string;
  note?: string;
  compressedLocalUri?: string;
  originalLocalUri?: string;
  completedLat?: number;
  completedLng?: number;
}): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO sync_queue (campaign_id, quest_id, note, compressed_local_uri, original_local_uri, completed_lat, completed_lng, client_completed_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    item.campaignId,
    item.questId,
    item.note ?? null,
    item.compressedLocalUri ?? null,
    item.originalLocalUri ?? null,
    item.completedLat ?? null,
    item.completedLng ?? null,
    now,
    now
  );
}

export async function getQueuedCompletions(): Promise<QueuedCompletion[]> {
  const db = await getDb();
  if (!db) return [];
  return db.getAllAsync<QueuedCompletion>(`SELECT * FROM sync_queue ORDER BY id ASC`);
}

export async function removeQueuedCompletion(id: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.runAsync(`DELETE FROM sync_queue WHERE id = ?`, id);
}
