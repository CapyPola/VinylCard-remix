export type ExportSubfolder = "PNG" | "PDF" | "JSON";

const ROOT_FOLDER_NAME = "VinylCard";
const ALL_SUBFOLDERS: readonly ExportSubfolder[] = ["PNG", "PDF", "JSON"];
const IDB_NAME = "vinylcard-export-prefs";
const IDB_STORE = "handles";
const IDB_KEY = "export-root";

interface FsPermissionOptions {
  mode?: "read" | "readwrite";
}

interface FsHandleWithPermission extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor?: FsPermissionOptions) => Promise<PermissionState>;
  requestPermission?: (descriptor?: FsPermissionOptions) => Promise<PermissionState>;
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: "read" | "readwrite";
    startIn?: "desktop" | "documents" | "downloads" | "music" | "pictures" | "videos";
  }) => Promise<FsHandleWithPermission>;
}

export interface PreparedFolderTarget {
  mode: "folder";
  pathLabel: string;
  writeFile: (blob: Blob, filename: string) => Promise<void>;
}

export interface PreparedDownloadTarget {
  mode: "download";
  reason?: "unsupported" | "iframe" | "error";
}

export interface PreparedCancelledTarget {
  mode: "cancelled";
}

export type PreparedExportTarget =
  | PreparedFolderTarget
  | PreparedDownloadTarget
  | PreparedCancelledTarget;

function isCrossOriginFrame(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export type FolderExportEnvStatus = "supported" | "iframe" | "unsupported";

export function getFolderExportEnvironmentStatus(): FolderExportEnvStatus {
  if (typeof window === "undefined") return "unsupported";
  const w = window as WindowWithDirectoryPicker;
  if (typeof w.showDirectoryPicker !== "function") return "unsupported";
  return isCrossOriginFrame() ? "iframe" : "supported";
}

export function isFolderExportSupported(): boolean {
  return getFolderExportEnvironmentStatus() === "supported";
}

export function sanitizeExportFilename(filename: string): string {
  const cleaned = filename
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "_")
    .replace(/[. ]+$/g, "")
    .trim();
  return cleaned || "vinylcard-export";
}

function openPrefsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readStoredRootHandle(): Promise<FsHandleWithPermission | null> {
  const db = await openPrefsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as FsHandleWithPermission | undefined) ?? null);
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function saveStoredRootHandle(handle: FsHandleWithPermission | null): Promise<void> {
  const db = await openPrefsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      if (handle) {
        store.put(handle, IDB_KEY);
      } else {
        store.delete(IDB_KEY);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function ensureWritePermission(handle: FsHandleWithPermission): Promise<boolean> {
  try {
    if (typeof handle.queryPermission === "function") {
      const status = await handle.queryPermission({ mode: "readwrite" });
      if (status === "granted") return true;
      if (status === "denied") return false;
    }
    if (typeof handle.requestPermission === "function") {
      const reqStatus = await handle.requestPermission({ mode: "readwrite" });
      return reqStatus === "granted";
    }
    return true;
  } catch {
    return false;
  }
}

async function ensureVinylCardStructure(
  rootHandle: FsHandleWithPermission
): Promise<{
  vinylCardDir: FileSystemDirectoryHandle;
  subfolders: Record<ExportSubfolder, FileSystemDirectoryHandle>;
  rootLabel: string;
}> {
  const alreadyInsideVinylCard =
    rootHandle.name.trim().toLowerCase() === ROOT_FOLDER_NAME.toLowerCase();
  const vinylCardDir = alreadyInsideVinylCard
    ? rootHandle
    : await rootHandle.getDirectoryHandle(ROOT_FOLDER_NAME, { create: true });

  const subfolders = {} as Record<ExportSubfolder, FileSystemDirectoryHandle>;
  for (const sub of ALL_SUBFOLDERS) {
    subfolders[sub] = await vinylCardDir.getDirectoryHandle(sub, { create: true });
  }

  const rootLabel = alreadyInsideVinylCard
    ? ROOT_FOLDER_NAME
    : `${rootHandle.name}/${ROOT_FOLDER_NAME}`;

  return { vinylCardDir, subfolders, rootLabel };
}

export async function getSavedExportRootLabel(): Promise<string> {
  if (!isFolderExportSupported()) return "";
  const handle = await readStoredRootHandle();
  if (!handle) return "";
  const alreadyInside =
    handle.name.trim().toLowerCase() === ROOT_FOLDER_NAME.toLowerCase();
  return alreadyInside ? ROOT_FOLDER_NAME : `${handle.name}/${ROOT_FOLDER_NAME}`;
}

export async function pickExportRootDirectory(): Promise<
  | { ok: true; pathLabel: string }
  | { ok: false; cancelled: boolean; error?: string }
> {
  if (!isFolderExportSupported()) {
    return {
      ok: false,
      cancelled: false,
      error: "当前浏览器或预览环境不支持自动创建本地文件夹（建议使用桌面版 Chrome / Edge）",
    };
  }
  const w = window as WindowWithDirectoryPicker;
  try {
    const picked = await w.showDirectoryPicker!({
      id: "vinylcard-export",
      mode: "readwrite",
      startIn: "downloads",
    });
    const { rootLabel } = await ensureVinylCardStructure(picked);
    await saveStoredRootHandle(picked);
    return { ok: true, pathLabel: rootLabel };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false, cancelled: true };
    }
    return {
      ok: false,
      cancelled: false,
      error: err instanceof Error ? err.message : "选择导出目录失败",
    };
  }
}

/**
 * Resolve & prepare VinylCard/{PNG,PDF,JSON} directory BEFORE long async rendering
 * so Chromium preserves transient user activation for showDirectoryPicker / requestPermission.
 */
export async function prepareExportFolder(
  folder: ExportSubfolder
): Promise<PreparedExportTarget> {
  if (typeof window === "undefined") {
    return { mode: "download", reason: "unsupported" };
  }
  const w = window as WindowWithDirectoryPicker;
  if (typeof w.showDirectoryPicker !== "function") {
    return { mode: "download", reason: "unsupported" };
  }
  if (isCrossOriginFrame()) {
    return { mode: "download", reason: "iframe" };
  }

  let rootHandle = await readStoredRootHandle();
  if (rootHandle) {
    const granted = await ensureWritePermission(rootHandle);
    if (granted) {
      try {
        const { subfolders, rootLabel } = await ensureVinylCardStructure(rootHandle);
        const targetDir = subfolders[folder];
        return {
          mode: "folder",
          pathLabel: `${rootLabel}/${folder}`,
          writeFile: async (blob: Blob, filename: string) => {
            const safeName = sanitizeExportFilename(filename);
            const fileHandle = await targetDir.getFileHandle(safeName, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(blob);
            await writable.close();
          },
        };
      } catch (err) {
        const isMissing =
          err instanceof DOMException &&
          (err.name === "NotFoundError" || err.name === "InvalidStateError");
        if (!isMissing) {
          return { mode: "download", reason: "error" };
        }
        await saveStoredRootHandle(null);
        rootHandle = null;
      }
    } else {
      await saveStoredRootHandle(null);
      rootHandle = null;
    }
  }

  try {
    const picked = await w.showDirectoryPicker({
      id: "vinylcard-export",
      mode: "readwrite",
      startIn: "downloads",
    });
    const { subfolders, rootLabel } = await ensureVinylCardStructure(picked);
    await saveStoredRootHandle(picked);
    const targetDir = subfolders[folder];
    return {
      mode: "folder",
      pathLabel: `${rootLabel}/${folder}`,
      writeFile: async (blob: Blob, filename: string) => {
        const safeName = sanitizeExportFilename(filename);
        const fileHandle = await targetDir.getFileHandle(safeName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
      },
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { mode: "cancelled" };
    }
    if (err instanceof DOMException && err.name === "SecurityError") {
      return { mode: "download", reason: "iframe" };
    }
    return { mode: "download", reason: "error" };
  }
}
