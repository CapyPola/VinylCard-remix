import type { VinylCardData } from "../types/card";
import type { SheetCardSlotConfig, SheetOrientation } from "./sheetLayout";

const DB_NAME = "sleevenote_local_cache_v1";
const DB_VERSION = 1;
const STORE_NAME = "kv";

export interface LocalSheetLayoutCache {
  sheetItems?: SheetCardSlotConfig[];
  orientation?: SheetOrientation;
  pngWithA4Border?: boolean;
  exportWidth: number;
  // Legacy fields kept optional for seamless migration
  isTwoUp?: boolean;
  includePurchaseInfo?: boolean;
  slotIds?: [string, string];
}

export interface LocalStudioCache {
  activeCard?: VinylCardData;
  activeCdCard?: VinylCardData;
  activeFormat?: "lp" | "cd";
  savedCards?: VinylCardData[];
  layout?: LocalSheetLayoutCache;
  cdLayout?: LocalSheetLayoutCache;
  updatedAt: number;
}

const KEY_STUDIO_CACHE = "studio_state_v1";
const LS_SAVED_KEY = "sleevenote_saved_cards_v1";
const LS_ACTIVE_KEY = "sleevenote_active_card_v1";
const LS_ACTIVE_CD_KEY = "sleevenote_active_cd_card_v1";
const LS_ACTIVE_FMT_KEY = "sleevenote_active_format_v1";
const LS_LAYOUT_KEY = "sleevenote_layout_v1";
const LS_CD_LAYOUT_KEY = "sleevenote_cd_layout_v1";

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
    const activeCdRaw = localStorage.getItem(LS_ACTIVE_CD_KEY);
    const activeFmtRaw = localStorage.getItem(LS_ACTIVE_FMT_KEY);
    const layoutRaw = localStorage.getItem(LS_LAYOUT_KEY);
    const cdLayoutRaw = localStorage.getItem(LS_CD_LAYOUT_KEY);

    const savedCards = savedRaw ? (JSON.parse(savedRaw) as VinylCardData[]) : undefined;
    const activeCard = activeRaw ? (JSON.parse(activeRaw) as VinylCardData) : undefined;
    const activeCdCard = activeCdRaw ? (JSON.parse(activeCdRaw) as VinylCardData) : undefined;
    const activeFormat = activeFmtRaw === "cd" ? "cd" : activeFmtRaw === "lp" ? "lp" : undefined;
    const layout = layoutRaw
      ? (JSON.parse(layoutRaw) as LocalStudioCache["layout"])
      : undefined;
    const cdLayout = cdLayoutRaw
      ? (JSON.parse(cdLayoutRaw) as LocalStudioCache["cdLayout"])
      : undefined;

    if (!savedCards && !activeCard && !activeCdCard && !layout && !cdLayout) return null;
    return {
      savedCards: Array.isArray(savedCards) ? savedCards : undefined,
      activeCard,
      activeCdCard,
      activeFormat,
      layout,
      cdLayout,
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
    activeCdCard: idbCache.activeCdCard ?? lsCache.activeCdCard,
    activeFormat: idbCache.activeFormat ?? lsCache.activeFormat,
    layout: idbCache.layout ?? lsCache.layout,
    cdLayout: idbCache.cdLayout ?? lsCache.cdLayout,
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
    if (cache.activeCdCard) {
      localStorage.setItem(LS_ACTIVE_CD_KEY, JSON.stringify(cache.activeCdCard));
    }
  } catch {
    // ignore
  }

  try {
    if (cache.activeFormat) {
      localStorage.setItem(LS_ACTIVE_FMT_KEY, cache.activeFormat);
    }
  } catch {
    // ignore
  }

  try {
    if (cache.layout) {
      localStorage.setItem(LS_LAYOUT_KEY, JSON.stringify(cache.layout));
    }
  } catch {
    // ignore
  }

  try {
    if (cache.cdLayout) {
      localStorage.setItem(LS_CD_LAYOUT_KEY, JSON.stringify(cache.cdLayout));
    }
  } catch {
    // ignore
  }
}
