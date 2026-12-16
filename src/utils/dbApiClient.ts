import type { CommunityCardEntry } from "../data/communityCards";
import type { VinylCardData } from "../types/card";
import type {
  CommunitySupplementCategory,
  CommunitySupplementEntry,
  SystemNotificationMessage,
  UserPreferences,
  UserProfile,
  UserTitleTier,
} from "../types/user";
import { registerCosPublicDomain } from "../components/VinylCard";

export interface DbStatusResponse {
  ok: boolean;
  engine: "sqlite";
  adminInitialized: boolean;
  envAdminPasswordSet: boolean;
  cosEnabled?: boolean;
  cosPublicDomain?: string;
  authenticated: boolean;
  user: UserProfile | null;
}

export interface AvailabilityResponse {
  ok: boolean;
  usernameAvailable?: boolean;
  nicknameAvailable?: boolean;
  emailAvailable?: boolean;
}

export interface PublicAuthorSummary {
  id: string;
  nickname: string;
  bio: string;
  avatarUrl: string;
  role: "admin" | "member" | "collector";
  titleTier: UserTitleTier;
}

export interface CommunityBootstrapResponse {
  ok: boolean;
  communityUploads: CommunityCardEntry[];
  supplementsByEntry: Record<string, CommunitySupplementEntry[]>;
  deletedCommunityIds: string[];
  publicAuthorsById: Record<string, PublicAuthorSummary>;
}

export interface MyDbLibraryResponse {
  ok: boolean;
  personalCards: VinylCardData[];
  favoriteEntries: Array<{ entryId: string; favoritedAt: number }>;
  myUploads: CommunityCardEntry[];
  notifications: SystemNotificationMessage[];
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
  cosEnabled?: boolean;
  cosPublicDomain?: string;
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

export interface ReleaseUpdateEntry {
  id: string;
  version: string;
  title: string;
  summary: string;
  contentMd: string;
  authorId: string;
  authorName: string;
  publishedAt: number;
  updatedAt: number;
}

export class DbApiError extends Error {
  status: number;
  field?: string;
  constructor(message: string, status: number, field?: string) {
    super(message);
    this.name = "DbApiError";
    this.status = status;
    this.field = field;
  }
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
    const field = typeof payload.field === "string" ? payload.field : undefined;
    throw new DbApiError(errMsg, res.status, field);
  }
  return payload as T;
}

export async function fetchDbStatus(): Promise<DbStatusResponse> {
  const res = await dbFetch<DbStatusResponse>("/api/db/status");
  if (res.cosPublicDomain) {
    registerCosPublicDomain(res.cosPublicDomain);
  }
  return res;
}

export function fetchCurrentDbUser(): Promise<{ ok: boolean; user: UserProfile | null }> {
  return dbFetch("/api/db/auth/me");
}

export function checkAccountAvailability(params: {
  username?: string;
  nickname?: string;
  email?: string;
  excludeUserId?: string;
}): Promise<AvailabilityResponse> {
  const sp = new URLSearchParams();
  if (params.username?.trim()) sp.set("username", params.username.trim());
  if (params.nickname?.trim()) sp.set("nickname", params.nickname.trim());
  if (params.email?.trim()) sp.set("email", params.email.trim());
  if (params.excludeUserId?.trim()) sp.set("excludeUserId", params.excludeUserId.trim());
  const qs = sp.toString();
  return dbFetch<AvailabilityResponse>(`/api/db/auth/check-availability${qs ? `?${qs}` : ""}`);
}

export function requestRegistrationEmailCode(email: string): Promise<{
  ok: boolean;
  cooldownSeconds: number;
  message: string;
}> {
  return dbFetch("/api/db/auth/send-register-code", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function registerDbAccount(input: {
  username: string;
  nickname: string;
  email: string;
  emailCode: string;
  password: string;
  autoLogin?: boolean;
}): Promise<{ ok: boolean; user: UserProfile | null }> {
  return dbFetch("/api/db/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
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

export function requestPasswordResetCode(email: string): Promise<{
  ok: boolean;
  cooldownSeconds: number;
  message: string;
}> {
  return dbFetch("/api/db/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function confirmPasswordReset(input: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<{ ok: boolean; message: string }> {
  return dbFetch("/api/db/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateDbProfile(patch: {
  nickname?: string;
  email?: string;
  bio?: string;
  avatarUrl?: string;
  preferences?: Partial<UserPreferences>;
}): Promise<{ ok: boolean; user: UserProfile }> {
  return dbFetch("/api/db/auth/profile", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function updateDbPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return dbFetch("/api/db/auth/password", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function fetchCommunityBootstrap(): Promise<CommunityBootstrapResponse> {
  return dbFetch<CommunityBootstrapResponse>("/api/db/community/bootstrap");
}

export function fetchMyDbLibrary(): Promise<MyDbLibraryResponse> {
  return dbFetch<MyDbLibraryResponse>("/api/db/library/me");
}

export function upsertPersonalCardDb(card: VinylCardData): Promise<{ ok: boolean; id: string; updatedAt: number }> {
  return dbFetch("/api/db/library/cards", {
    method: "POST",
    body: JSON.stringify({ card }),
  });
}

export function batchUpsertPersonalCardsDb(cards: VinylCardData[]): Promise<{ ok: boolean; count: number }> {
  return dbFetch("/api/db/library/cards/batch", {
    method: "POST",
    body: JSON.stringify({ cards }),
  });
}

export function deletePersonalCardDb(cardId: string): Promise<{ ok: boolean; id: string }> {
  return dbFetch(`/api/db/library/cards/${encodeURIComponent(cardId)}`, {
    method: "DELETE",
  });
}

export function submitCommunityCardDb(
  card: VinylCardData,
  sourceCardId?: string
): Promise<{
  ok: boolean;
  entry: CommunityCardEntry;
  notifications: SystemNotificationMessage[];
}> {
  return dbFetch("/api/db/community/cards", {
    method: "POST",
    body: JSON.stringify({ card, sourceCardId }),
  });
}

export function reviewCommunityCardDb(
  entryId: string,
  decision: "approved" | "rejected",
  note?: string
): Promise<{ ok: boolean; entry: CommunityCardEntry }> {
  return dbFetch(`/api/db/community/cards/${encodeURIComponent(entryId)}/review`, {
    method: "POST",
    body: JSON.stringify({ decision, note }),
  });
}

export function deleteCommunityCardDb(entryId: string): Promise<{ ok: boolean; deletedId: string }> {
  return dbFetch(`/api/db/community/cards/${encodeURIComponent(entryId)}`, {
    method: "DELETE",
  });
}

export function toggleFavoriteDb(entryId: string): Promise<{
  ok: boolean;
  favorited: boolean;
  entryId: string;
  favoritedAt?: number;
}> {
  return dbFetch("/api/db/community/favorites/toggle", {
    method: "POST",
    body: JSON.stringify({ entryId }),
  });
}

export function addSupplementDb(
  entryId: string,
  category: CommunitySupplementCategory,
  content: string
): Promise<{ ok: boolean; supplement: CommunitySupplementEntry }> {
  return dbFetch("/api/db/community/supplements", {
    method: "POST",
    body: JSON.stringify({ entryId, category, content }),
  });
}

export function deleteSupplementDb(supplementId: string): Promise<{ ok: boolean; id: string; entryId: string }> {
  return dbFetch(`/api/db/community/supplements/${encodeURIComponent(supplementId)}`, {
    method: "DELETE",
  });
}

export function markNotificationReadDb(id: string): Promise<{ ok: boolean }> {
  return dbFetch(`/api/db/notifications/${encodeURIComponent(id)}/read`, {
    method: "PATCH",
  });
}

export function markAllNotificationsReadDb(): Promise<{ ok: boolean }> {
  return dbFetch("/api/db/notifications/read-all", {
    method: "POST",
  });
}

export function deleteNotificationDb(id: string): Promise<{ ok: boolean }> {
  return dbFetch(`/api/db/notifications/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function fetchAdminDbMeta(): Promise<AdminDbMetaResponse> {
  const res = await dbFetch<AdminDbMetaResponse>("/api/admin/db/meta");
  if (res.cosPublicDomain) {
    registerCosPublicDomain(res.cosPublicDomain);
  }
  return res;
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

export function optimizeDatabase(): Promise<{
  ok: boolean;
  beforeBytes: number;
  afterBytes: number;
  extractedImages: number;
  migratedToCos?: number;
}> {
  return dbFetch("/api/admin/db/optimize", {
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

export function fetchLatestRelease(): Promise<{
  ok: boolean;
  release: ReleaseUpdateEntry | null;
}> {
  return dbFetch("/api/db/releases/latest");
}

export function fetchReleases(): Promise<{
  ok: boolean;
  releases: ReleaseUpdateEntry[];
}> {
  return dbFetch("/api/db/releases");
}

export function createAdminRelease(input: {
  version: string;
  title: string;
  summary?: string;
  contentMd: string;
}): Promise<{ ok: boolean; release: ReleaseUpdateEntry }> {
  return dbFetch("/api/admin/releases", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateAdminRelease(
  id: string,
  input: {
    version: string;
    title: string;
    summary?: string;
    contentMd: string;
  }
): Promise<{ ok: boolean; release: ReleaseUpdateEntry }> {
  return dbFetch(`/api/admin/releases/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function deleteAdminRelease(id: string): Promise<{ ok: boolean; id: string }> {
  return dbFetch(`/api/admin/releases/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export interface WeComAdminStatus {
  configured: boolean;
  toUser: string;
  missingFields: string[];
}

export function fetchAdminWeComStatus(): Promise<{
  ok: boolean;
  status: WeComAdminStatus;
}> {
  return dbFetch("/api/admin/wecom/status");
}

export function sendAdminWeComTest(): Promise<{
  ok: boolean;
  message: string;
}> {
  return dbFetch("/api/admin/wecom/test", {
    method: "POST",
  });
}
