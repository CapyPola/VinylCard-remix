import type { CommunityCardEntry } from "../data/communityCards";
import { stripCardForCommunity, type VinylCardData } from "../types/card";
import type {
  CommunitySupplementEntry,
  FavoriteCommunityEntry,
  SystemNotificationMessage,
  UserProfile,
} from "../types/user";

const DB_NAME = "vinylcard_user_library_v1";
const DB_VERSION = 1;
const STORE_NAME = "kv";
const KEY_USER_LIBRARY = "user_library_state_v1";
const LS_USER_LIBRARY_KEY = "vinylcard_user_library_ls_v1";

export interface UserLibraryStoreState {
  creationsByUser: Record<string, VinylCardData[]>;
  favoritesByUser: Record<string, FavoriteCommunityEntry[]>;
  communityUploads: CommunityCardEntry[];
  deletedCommunityIds: string[];
  communitySupplementsByEntry: Record<string, CommunitySupplementEntry[]>;
  notifications: SystemNotificationMessage[];
  updatedAt: number;
}

const EMPTY_STATE: UserLibraryStoreState = {
  creationsByUser: {},
  favoritesByUser: {},
  communityUploads: [],
  deletedCommunityIds: [],
  communitySupplementsByEntry: {},
  notifications: [],
  updatedAt: 0,
};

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

function stripLegacyUploadAvatar(entry: CommunityCardEntry): CommunityCardEntry {
  const raw = entry as CommunityCardEntry & { authorAvatarUrl?: unknown };
  if (!("authorAvatarUrl" in raw)) return entry;
  const { authorAvatarUrl: _removed, ...rest } = raw;
  return rest;
}

function stripLegacySupplementAvatar(
  entry: CommunitySupplementEntry
): CommunitySupplementEntry {
  const raw = entry as CommunitySupplementEntry & { authorAvatarUrl?: unknown };
  if (!("authorAvatarUrl" in raw)) return entry;
  const { authorAvatarUrl: _removed, ...rest } = raw;
  return rest;
}

function sanitizeState(raw: unknown): UserLibraryStoreState {
  if (!raw || typeof raw !== "object") {
    return { ...EMPTY_STATE };
  }
  const obj = raw as Partial<UserLibraryStoreState>;
  const rawSupplements =
    obj.communitySupplementsByEntry &&
    typeof obj.communitySupplementsByEntry === "object"
      ? obj.communitySupplementsByEntry
      : {};
  const cleanedSupplements: Record<string, CommunitySupplementEntry[]> = {};
  for (const [entryId, list] of Object.entries(rawSupplements)) {
    if (Array.isArray(list)) {
      cleanedSupplements[entryId] = list.map(stripLegacySupplementAvatar);
    }
  }

  const rawFavorites =
    obj.favoritesByUser && typeof obj.favoritesByUser === "object"
      ? obj.favoritesByUser
      : {};
  const cleanedFavorites: Record<string, FavoriteCommunityEntry[]> = {};
  for (const [uid, list] of Object.entries(rawFavorites)) {
    if (Array.isArray(list)) {
      cleanedFavorites[uid] = list.map((fav) => ({
        ...fav,
        card: fav.card ? stripCardForCommunity(fav.card) : fav.card,
      }));
    }
  }

  return {
    creationsByUser:
      obj.creationsByUser && typeof obj.creationsByUser === "object"
        ? obj.creationsByUser
        : {},
    favoritesByUser: cleanedFavorites,
    communityUploads: Array.isArray(obj.communityUploads)
      ? obj.communityUploads.map((entry) => {
          const cleaned = stripLegacyUploadAvatar(entry);
          return {
            ...cleaned,
            card: cleaned.card ? stripCardForCommunity(cleaned.card) : cleaned.card,
          };
        })
      : [],
    deletedCommunityIds: Array.isArray(obj.deletedCommunityIds)
      ? obj.deletedCommunityIds.filter((id): id is string => typeof id === "string")
      : [],
    communitySupplementsByEntry: cleanedSupplements,
    notifications: Array.isArray(obj.notifications)
      ? obj.notifications.map((msg) =>
          msg.relatedCardSnapshot
            ? {
                ...msg,
                relatedCardSnapshot: stripCardForCommunity(msg.relatedCardSnapshot),
              }
            : msg
        )
      : [],
    updatedAt: typeof obj.updatedAt === "number" ? obj.updatedAt : Date.now(),
  };
}

export function canUserSeeNotification(
  msg: SystemNotificationMessage,
  user: UserProfile | null
): boolean {
  if (!user) return false;
  if (msg.recipientUserId === "__admins__") {
    return user.role === "admin";
  }
  return msg.recipientUserId === user.id;
}

export function dedupeNotifications(
  list: SystemNotificationMessage[],
  user: UserProfile | null
): SystemNotificationMessage[] {
  const seenIds = new Set<string>();
  const uniqueById: SystemNotificationMessage[] = [];
  for (const item of list) {
    if (!item || !item.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    uniqueById.push(item);
  }
  if (user?.role !== "admin") return uniqueById;

  const adminReviewEntryIds = new Set<string>();
  for (const item of uniqueById) {
    if (item.type === "admin_review_request" && item.relatedEntryId) {
      adminReviewEntryIds.add(item.relatedEntryId);
    }
  }
  return uniqueById.filter(
    (item) =>
      !(
        item.type === "upload_pending_notice" &&
        item.relatedEntryId &&
        adminReviewEntryIds.has(item.relatedEntryId)
      )
  );
}

export function readSyncUserLibraryStore(): UserLibraryStoreState {
  if (typeof window === "undefined") return { ...EMPTY_STATE };
  try {
    const raw = window.localStorage.getItem(LS_USER_LIBRARY_KEY);
    if (!raw) return { ...EMPTY_STATE };
    return sanitizeState(JSON.parse(raw));
  } catch {
    return { ...EMPTY_STATE };
  }
}

export async function loadUserLibraryStore(): Promise<UserLibraryStoreState | null> {
  let idbData: UserLibraryStoreState | null = null;
  try {
    const raw = await idbGet<UserLibraryStoreState>(KEY_USER_LIBRARY);
    if (raw) idbData = sanitizeState(raw);
  } catch {
    // ignore IndexedDB errors
  }
  const lsData = readSyncUserLibraryStore();
  if (!idbData && !lsData.updatedAt) return null;
  if (!idbData) return lsData;
  if (!lsData.updatedAt) return idbData;
  return idbData.updatedAt >= lsData.updatedAt ? idbData : lsData;
}

function stripInlineImages(card: VinylCardData): VinylCardData {
  return {
    ...card,
    coverUrl: card.coverUrl?.startsWith("data:") ? "" : card.coverUrl,
    cdMoreAlbums: Array.isArray(card.cdMoreAlbums)
      ? card.cdMoreAlbums.map((url) =>
          typeof url === "string" && url.startsWith("data:") ? "" : url
        )
      : card.cdMoreAlbums,
    lpMoreAlbums: Array.isArray(card.lpMoreAlbums)
      ? card.lpMoreAlbums.map((url) =>
          typeof url === "string" && url.startsWith("data:") ? "" : url
        )
      : card.lpMoreAlbums,
  };
}

export async function saveUserLibraryStore(
  state: UserLibraryStoreState
): Promise<void> {
  const sanitizedState = sanitizeState(state);
  try {
    await idbSet(KEY_USER_LIBRARY, sanitizedState);
  } catch {
    // ignore IndexedDB errors
  }

  try {
    window.localStorage.setItem(LS_USER_LIBRARY_KEY, JSON.stringify(sanitizedState));
  } catch {
    try {
      const compact: UserLibraryStoreState = {
        creationsByUser: Object.fromEntries(
          Object.entries(sanitizedState.creationsByUser).map(([uid, list]) => [
            uid,
            list.map(stripInlineImages),
          ])
        ),
        favoritesByUser: Object.fromEntries(
          Object.entries(sanitizedState.favoritesByUser).map(([uid, list]) => [
            uid,
            list.map((fav) => ({
              ...fav,
              card: stripInlineImages(fav.card),
            })),
          ])
        ),
        communityUploads: sanitizedState.communityUploads.map((entry) => ({
          ...entry,
          card: stripInlineImages(entry.card),
        })),
        deletedCommunityIds: sanitizedState.deletedCommunityIds,
        communitySupplementsByEntry: sanitizedState.communitySupplementsByEntry,
        notifications: sanitizedState.notifications.map((msg) => ({
          ...msg,
          relatedCardSnapshot: msg.relatedCardSnapshot
            ? stripInlineImages(msg.relatedCardSnapshot)
            : undefined,
        })),
        updatedAt: sanitizedState.updatedAt,
      };
      window.localStorage.setItem(LS_USER_LIBRARY_KEY, JSON.stringify(compact));
    } catch {
      // ignore quota fallback failure
    }
  }
}

export function formatUploadDateTime(ts: number): string {
  if (!ts) return "—";
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export function formatShortDate(ts: number): string {
  if (!ts) return "—";
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
