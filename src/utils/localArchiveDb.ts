import type { VinylCardData } from "../types/card";

const DB_NAME = "sleevenote_local_cache_v1";
const DB_VERSION = 1;
const STORE_NAME = "kv";

export interface LocalStudioCache {
  activeCard?: VinylCardData;
  savedCards?: VinylCardData[];
  layout?: {
    isTwoUp: boolean;
    includePurchaseInfo: boolean;
    slotIds: [string, string];
    exportWidth: number;
  };
  updatedAt: number;
}

const KEY_STUDIO_CACHE = "studio_state_v1";
const LS_SAVED_KEY = "sleevenote_saved_cards_v1";
const LS_ACTIVE_KEY = "sleevenote_active_card_v1";
const LS_LAYOUT_KEY = "sleevenote_layout_v1";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export function readSyncLocalStorageCache(): LocalStudioCache | null {
  try {
    const savedRaw = localStorage.getItem(LS_SAVED_KEY);
    const activeRaw = localStorage.getItem(LS_ACTIVE_KEY);
    const layoutRaw = localStorage.getItem(LS_LAYOUT_KEY);

    const savedCards = savedRaw ? (JSON.parse(savedRaw) as VinylCardData[]) : undefined;
    const activeCard = activeRaw ? (JSON.parse(activeRaw) as VinylCardData) : undefined;
    const layout = layoutRaw
      ? (JSON.parse(layoutRaw) as LocalStudioCache["layout"])
      : undefined;

    if (!savedCards && !activeCard && !layout) return null;
    return {
      savedCards: Array.isArray(savedCards) ? savedCards : undefined,
      activeCard,
      layout,
      updatedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

export async function loadLocalStudioCache(): Promise<LocalStudioCache | null> {
  let idbCache: LocalStudioCache | null = null;
  try {
    idbCache = await idbGet<LocalStudioCache>(KEY_STUDIO_CACHE);
  } catch {
    // ignore IndexedDB errors and fallback to localStorage
  }

  const lsCache = readSyncLocalStorageCache();
  if (!idbCache && !lsCache) return null;
  if (!idbCache) return lsCache;
  if (!lsCache) return idbCache;

  // Prefer IndexedDB whenever present because it never drops large uploaded covers
  return {
    savedCards: Array.isArray(idbCache.savedCards)
      ? idbCache.savedCards
      : lsCache.savedCards,
    activeCard: idbCache.activeCard ?? lsCache.activeCard,
    layout: idbCache.layout ?? lsCache.layout,
    updatedAt: idbCache.updatedAt || lsCache.updatedAt,
  };
}

export async function saveLocalStudioCache(cache: LocalStudioCache): Promise<void> {
  // Always persist full payload (including high-res base64 covers) into IndexedDB
  try {
    await idbSet(KEY_STUDIO_CACHE, cache);
  } catch {
    // ignore IndexedDB errors
  }

  // Also mirror compactly into localStorage when within quota
  try {
    if (cache.savedCards) {
      localStorage.setItem(LS_SAVED_KEY, JSON.stringify(cache.savedCards));
    }
  } catch {
    // Quota exceeded on large covers; strip inline data URLs in localStorage fallback
    try {
      if (cache.savedCards) {
        const lightweight = cache.savedCards.map((c) => ({
          ...c,
          coverUrl: c.coverUrl.startsWith("data:") ? "" : c.coverUrl,
        }));
        localStorage.setItem(LS_SAVED_KEY, JSON.stringify(lightweight));
      }
    } catch {
      // ignore
    }
  }

  try {
    if (cache.activeCard) {
      localStorage.setItem(LS_ACTIVE_KEY, JSON.stringify(cache.activeCard));
    }
  } catch {
    // ignore quota error on active draft in localStorage (IndexedDB still keeps full image)
  }

  try {
    if (cache.layout) {
      localStorage.setItem(LS_LAYOUT_KEY, JSON.stringify(cache.layout));
    }
  } catch {
    // ignore
  }
}
