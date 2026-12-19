const DB_NAME = "storeflow_replacement_statistics";
const DB_VERSION = 1;
const STORE_NAME = "snapshots";

export type ReplacementStatisticsSignature = {
  count: number | null;
  updatedAt: string | null;
  id: string | null;
};

export type ReplacementStatisticsTableCache = {
  signature: ReplacementStatisticsSignature;
  data: Record<string, any>[];
};

export type ReplacementStatisticsCache = {
  deliveries: ReplacementStatisticsTableCache;
  reclamations: ReplacementStatisticsTableCache;
  shelfLife: ReplacementStatisticsTableCache;
};

export type ReplacementPageCache = {
  products: Record<string, any>[];
  shelfLife: Record<string, any>[];
  deliveries: Record<string, any>[];
  reclamations: Record<string, any>[];
  categoryMappings: Record<string, any>[];
  deliveryCategories: string[];
  hiddenCategories: string[];
  globalHiddenCategories: string[];
  totalProductCount: number;
};

export function canIncrementallyMergeReplacementStatistics(
  cached: ReplacementStatisticsTableCache | undefined,
  signature: ReplacementStatisticsSignature,
): boolean {
  return Boolean(
    cached &&
    (cached.signature.count === null || cached.data.length === cached.signature.count) &&
    signature.count !== null &&
    signature.count >= cached.data.length &&
    cached.signature.updatedAt,
  );
}

export function mergeReplacementStatisticsRows(
  cached: ReplacementStatisticsTableCache,
  changedRows: Record<string, any>[],
  signature: ReplacementStatisticsSignature,
): ReplacementStatisticsTableCache | null {
  const rows = new Map<string, Record<string, any>>();
  for (const row of cached.data) rows.set(String(row.id), row);
  for (const row of changedRows) rows.set(String(row.id), row);
  if (signature.count !== null && rows.size !== signature.count) return null;
  return { signature, data: Array.from(rows.values()) };
}

function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readReplacementStatisticsCache(
  userId: string,
): Promise<ReplacementStatisticsCache | null> {
  try {
    const db = await openCache();
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(userId);
      request.onsuccess = () =>
        resolve((request.result as ReplacementStatisticsCache | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.warn("Could not read replacement statistics cache:", error);
    return null;
  }
}

export async function writeReplacementStatisticsCache(
  userId: string,
  cache: ReplacementStatisticsCache,
): Promise<void> {
  try {
    const db = await openCache();
    await new Promise<void>((resolve, reject) => {
      const request = db
        .transaction(STORE_NAME, "readwrite")
        .objectStore(STORE_NAME)
        .put(cache, userId);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.warn("Could not write replacement statistics cache:", error);
  }
}

export async function readReplacementPageCache(
  userId: string,
  storeId: string,
): Promise<ReplacementPageCache | null> {
  try {
    const db = await openCache();
    return await new Promise((resolve, reject) => {
      const request = db
        .transaction(STORE_NAME, "readonly")
        .objectStore(STORE_NAME)
        .get(`page:${userId}:${storeId}`);
      request.onsuccess = () =>
        resolve((request.result as ReplacementPageCache | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.warn("Could not read replacement page cache:", error);
    return null;
  }
}

export async function writeReplacementPageCache(
  userId: string,
  storeId: string,
  cache: ReplacementPageCache,
): Promise<void> {
  try {
    const db = await openCache();
    await new Promise<void>((resolve, reject) => {
      const request = db
        .transaction(STORE_NAME, "readwrite")
        .objectStore(STORE_NAME)
        .put(cache, `page:${userId}:${storeId}`);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.warn("Could not write replacement page cache:", error);
  }
}
