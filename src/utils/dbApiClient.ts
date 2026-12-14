import type { UserProfile } from "../types/user";

export interface DbStatusResponse {
  ok: boolean;
  engine: "sqlite";
  adminInitialized: boolean;
  envAdminPasswordSet: boolean;
  authenticated: boolean;
  user: UserProfile | null;
}

export interface AdminTableMeta {
  name: string;
  label: string;
  description: string;
  primaryKey: string[];
  columns: string[];
  readonlyColumns: string[];
  jsonColumns: string[];
  allowCreate: boolean;
  allowEdit: boolean;
  allowDelete: boolean;
  rowCount: number;
}

export interface AdminDbMetaResponse {
  ok: boolean;
  dbSizeBytes: number;
  uploadSizeBytes: number;
  uploadFileCount: number;
  tables: AdminTableMeta[];
}

export interface AdminTableRowsResponse {
  ok: boolean;
  table: string;
  total: number;
  page: number;
  pageSize: number;
  rows: Array<Record<string, unknown>>;
}

async function dbFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "X-Requested-With": "fetch",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(url, {
    ...options,
    credentials: "include",
    headers,
  });
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }
  if (!res.ok) {
    const errMsg =
      typeof payload.error === "string"
        ? payload.error
        : `请求失败 (${res.status})`;
    throw new Error(errMsg);
  }
  return payload as T;
}

export function fetchDbStatus(): Promise<DbStatusResponse> {
  return dbFetch<DbStatusResponse>("/api/db/status");
}

export function claimFirstAdmin(input: {
  username: string;
  nickname: string;
  email: string;
  password: string;
}): Promise<{ ok: boolean; user: UserProfile }> {
  return dbFetch("/api/db/admin/claim", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function loginDbAccount(input: {
  identifier: string;
  password: string;
}): Promise<{ ok: boolean; user: UserProfile }> {
  return dbFetch("/api/db/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function logoutDbAccount(): Promise<{ ok: boolean }> {
  return dbFetch("/api/db/auth/logout", {
    method: "POST",
  });
}

export function fetchAdminDbMeta(): Promise<AdminDbMetaResponse> {
  return dbFetch<AdminDbMetaResponse>("/api/admin/db/meta");
}

export function fetchAdminTableRows(params: {
  table: string;
  page?: number;
  pageSize?: number;
  q?: string;
}): Promise<AdminTableRowsResponse> {
  const sp = new URLSearchParams();
  if (params.page) sp.set("page", String(params.page));
  if (params.pageSize) sp.set("pageSize", String(params.pageSize));
  if (params.q && params.q.trim()) sp.set("q", params.q.trim());
  const qs = sp.toString();
  return dbFetch<AdminTableRowsResponse>(
    `/api/admin/db/tables/${encodeURIComponent(params.table)}${qs ? `?${qs}` : ""}`
  );
}

export function createAdminTableRow(
  table: string,
  data: Record<string, unknown>
): Promise<{ ok: boolean }> {
  return dbFetch(`/api/admin/db/tables/${encodeURIComponent(table)}`, {
    method: "POST",
    body: JSON.stringify({ data }),
  });
}

export function updateAdminTableRow(
  table: string,
  pk: Record<string, unknown>,
  data: Record<string, unknown>
): Promise<{ ok: boolean; changes: number }> {
  return dbFetch(`/api/admin/db/tables/${encodeURIComponent(table)}`, {
    method: "PATCH",
    body: JSON.stringify({ pk, data }),
  });
}

export function deleteAdminTableRow(
  table: string,
  pk: Record<string, unknown>
): Promise<{ ok: boolean; changes: number }> {
  return dbFetch(`/api/admin/db/tables/${encodeURIComponent(table)}`, {
    method: "DELETE",
    body: JSON.stringify({ pk }),
  });
}

export function cleanupExpiredSessions(): Promise<{
  ok: boolean;
  removed: number;
}> {
  return dbFetch("/api/admin/db/cleanup-sessions", {
    method: "POST",
  });
}

export async function downloadDbBackup(): Promise<void> {
  const res = await fetch("/api/admin/db/backup", {
    method: "GET",
    credentials: "include",
    headers: { "X-Requested-With": "fetch" },
  });
  if (!res.ok) {
    let msg = `备份下载失败 (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) msg = json.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `vinylcard-backup-${stamp}.db`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
