import type { Express, NextFunction, Request, Response } from "express";
import crypto from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import path from "node:path";
import {
  createConsistentBackupFile,
  getDb,
  getDbStats,
  hashPassword,
  hashSessionToken,
  resolveSafeUploadPath,
  sanitizeCardForCommunityServer,
  UPLOAD_CATEGORIES,
  UPLOAD_ROOT,
  verifyPassword,
  type UploadCategory,
} from "./db.ts";
import {
  deleteObjectFromCos,
  getCosPublicBaseUrl,
  isCosConfigured,
  uploadBufferToCos,
} from "./cos.ts";
import {
  getWeComSafeStatus,
  sendWeComReviewNotification,
  sendWeComTestNotification,
} from "./wecom.ts";
import {
  formatSafeSmtpError,
  isSmtpConfigured,
  sendPasswordResetCodeEmail,
  sendRegistrationVerifyCodeEmail,
} from "./mailer.ts";

function resolvePublicAppUrl(): string {
  const raw = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (!raw || raw === "MY_APP_URL") return "";
  return /^https?:\/\//i.test(raw) ? raw : "";
}

const SESSION_COOKIE_NAME = "vc_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

const ALLOWED_IMAGE_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const STRICT_USERNAME_REGEX = /^[a-z0-9]{6,12}$/;
const STRICT_PASSWORD_REGEX =
  /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d!@#$%^&*()_+\-=[\]{};':",.<>/?\\|`~]{8,16}$/;
const STRICT_EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

function validatePasswordFormat(password: string): string | null {
  if (!password) return "请输入密码";
  if (password.length < 8 || password.length > 16) {
    return "密码长度需为 8-16 位";
  }
  if (!STRICT_PASSWORD_REGEX.test(password)) {
    return "密码需为 8-16 位，必须包含字母和数字，可包含常用标点符号";
  }
  return null;
}

function validateEmailFormat(email: string): boolean {
  if (!email || email.length > 120) return false;
  if (!STRICT_EMAIL_REGEX.test(email)) return false;
  const [local, domain] = email.split("@");
  if (!local || !domain || local.length > 64 || domain.length > 253) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (domain.includes("..")) return false;
  return true;
}

async function verifyEmailDomainDeliverable(
  email: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const domain = email.split("@")[1]?.toLowerCase() || "";
  if (!domain) {
    return { ok: false, error: "邮箱域名无效" };
  }
  const timeoutPromise = new Promise<"timeout">((resolve) =>
    setTimeout(() => resolve("timeout"), 2500)
  );
  try {
    const mxResult = await Promise.race([dns.resolveMx(domain), timeoutPromise]);
    if (mxResult === "timeout") {
      // Allow valid-format emails if resolver is slow/offline rather than blocking real users.
      return { ok: true };
    }
    if (Array.isArray(mxResult) && mxResult.length > 0) {
      return { ok: true };
    }
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "ENOTFOUND" || code === "ENODATA" || code === "NXDOMAIN") {
      // Fallback check A/AAAA records (some smaller domains accept mail on A record)
      try {
        const aResult = await Promise.race([dns.resolve4(domain), timeoutPromise]);
        if (aResult === "timeout") return { ok: true };
        if (Array.isArray(aResult) && aResult.length > 0) return { ok: true };
      } catch {
        return { ok: false, error: "该邮箱域名不存在或无法接收邮件，请填写真实有效的邮箱" };
      }
      return { ok: false, error: "该邮箱域名不存在或无法接收邮件，请填写真实有效的邮箱" };
    }
    // Transient DNS failures (EAI_AGAIN, ESERVFAIL, etc.) should not break signup
    return { ok: true };
  }
  return { ok: false, error: "该邮箱域名无法接收邮件，请填写真实有效的邮箱" };
}

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

async function persistDataUrlMedia(
  category: UploadCategory,
  dataUrl: string,
  uploadedBy: string
): Promise<{ url: string; extracted: boolean } | null> {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) return null;
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext = ALLOWED_IMAGE_MIME_EXT[mime];
  if (!ext) return null;
  const cleanB64 = match[2].replace(/\s+/g, "");
  const buffer = Buffer.from(cleanB64, "base64");
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) return null;

  const hash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 20);
  const id = `media-${category}-${hash}`;
  const filename = `${id}.${ext}`;
  const db = getDb();

  const existingRow = db
    .prepare("SELECT public_url FROM media_files WHERE id = ?")
    .get(id) as { public_url: string } | undefined;

  if (isCosConfigured()) {
    if (existingRow?.public_url && /^https?:\/\//i.test(existingRow.public_url)) {
      return { url: existingRow.public_url, extracted: false };
    }
    try {
      const uploaded = await uploadBufferToCos({
        category,
        filename,
        buffer,
        mimeType: mime,
      });
      db.prepare(
        `INSERT INTO media_files (id, category, filename, public_url, mime_type, size_bytes, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET public_url = excluded.public_url`
      ).run(id, category, filename, uploaded.url, mime, buffer.length, uploadedBy, Date.now());
      return { url: uploaded.url, extracted: true };
    } catch (err) {
      console.error("[COS] Upload failed in persistDataUrlMedia, falling back to local disk:", err);
    }
  }

  const destPath = resolveSafeUploadPath(category, filename);
  if (!destPath) return null;
  const publicUrl = `/uploads/${category}/${filename}`;

  let extracted = false;
  if (!fs.existsSync(destPath)) {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, buffer);
    db.prepare(
      `INSERT OR IGNORE INTO media_files (id, category, filename, public_url, mime_type, size_bytes, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, category, filename, publicUrl, mime, buffer.length, uploadedBy, Date.now());
    extracted = true;
  }
  return { url: publicUrl, extracted };
}

async function migrateLocalUploadUrlToCos(
  localUrl: string,
  uploadedBy: string,
  localToCosCache?: Map<string, string>
): Promise<string | null> {
  if (!isCosConfigured()) return null;
  const trimmed = (localUrl || "").trim();
  const match = trimmed.match(/^\/uploads\/(covers|more-albums|avatars)\/([a-zA-Z0-9._-]+)$/);
  if (!match) return null;

  const cached = localToCosCache?.get(trimmed);
  if (cached) return cached;

  const category = match[1] as UploadCategory;
  const filename = match[2];
  const localPath = resolveSafeUploadPath(category, filename);
  if (!localPath || !fs.existsSync(localPath)) return null;

  const ext = path.extname(filename).replace(/^\./, "").toLowerCase();
  const mime = EXT_TO_MIME[ext] || "image/jpeg";
  const buffer = fs.readFileSync(localPath);
  if (buffer.length === 0) return null;

  try {
    const uploaded = await uploadBufferToCos({
      category,
      filename,
      buffer,
      mimeType: mime,
    });
    const db = getDb();
    const updated = db
      .prepare("UPDATE media_files SET public_url = ? WHERE public_url = ?")
      .run(uploaded.url, trimmed);
    if (Number(updated.changes) === 0) {
      const id = path.basename(filename, path.extname(filename)) || `media-${category}-${Date.now()}`;
      db.prepare(
        `INSERT OR IGNORE INTO media_files (id, category, filename, public_url, mime_type, size_bytes, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, category, filename, uploaded.url, mime, buffer.length, uploadedBy, Date.now());
    }
    localToCosCache?.set(trimmed, uploaded.url);
    return uploaded.url;
  } catch (err) {
    console.warn(`[COS] Failed to migrate ${trimmed}:`, err instanceof Error ? err.message : err);
    return null;
  }
}

async function externalizeCardDataUrls(
  card: Record<string, unknown>,
  uploadedBy: string,
  options?: { migrateLocalUploadsToCos?: boolean; localToCosCache?: Map<string, string> }
): Promise<{
  card: Record<string, unknown>;
  extractedCount: number;
  migratedCount: number;
  changed: boolean;
}> {
  const next: Record<string, unknown> = { ...card };
  let extractedCount = 0;
  let migratedCount = 0;
  let changed = false;

  const replaceSingle = async (val: unknown, category: UploadCategory): Promise<unknown> => {
    if (typeof val === "string") {
      if (val.startsWith("data:image/")) {
        const saved = await persistDataUrlMedia(category, val, uploadedBy);
        if (saved) {
          changed = true;
          if (saved.extracted) extractedCount += 1;
          return saved.url;
        }
      } else if (options?.migrateLocalUploadsToCos && val.startsWith("/uploads/")) {
        const cosUrl = await migrateLocalUploadUrlToCos(
          val,
          uploadedBy,
          options.localToCosCache
        );
        if (cosUrl) {
          changed = true;
          migratedCount += 1;
          return cosUrl;
        }
      }
    }
    return val;
  };

  if ("coverUrl" in next) {
    next.coverUrl = await replaceSingle(next.coverUrl, "covers");
  }
  if (Array.isArray(next.allImages)) {
    next.allImages = await Promise.all(
      next.allImages.map((item) => replaceSingle(item, "covers"))
    );
  }
  if (Array.isArray(next.cdMoreAlbums)) {
    next.cdMoreAlbums = await Promise.all(
      next.cdMoreAlbums.map((item) => replaceSingle(item, "more-albums"))
    );
  }
  if (Array.isArray(next.lpMoreAlbums)) {
    next.lpMoreAlbums = await Promise.all(
      next.lpMoreAlbums.map((item) => replaceSingle(item, "more-albums"))
    );
  }

  return { card: next, extractedCount, migratedCount, changed };
}

function mapCommunityCardRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    authorId: r.author_id ? String(r.author_id) : undefined,
    authorName: String(r.author_name || "社区用户"),
    authorTitleTier: String(r.author_title_tier || "member"),
    sourceCardId: r.source_card_id ? String(r.source_card_id) : undefined,
    publishedAt: Number(r.published_at || 0),
    reviewStatus: String(r.review_status || "approved"),
    reviewNote: r.review_note ? String(r.review_note) : undefined,
    reviewedAt: r.reviewed_at ? Number(r.reviewed_at) : undefined,
    duplicateOfEntryId: r.duplicate_of_entry_id ? String(r.duplicate_of_entry_id) : undefined,
    duplicateCatalogNumber: r.duplicate_catalog_number
      ? String(r.duplicate_catalog_number)
      : undefined,
    card: sanitizeCardForCommunityServer(
      (safeJsonParse(r.card_json, {}) as Record<string, unknown>) || {}
    ),
  };
}

function mapNotificationRow(r: Record<string, unknown>) {
  const rawCard = r.related_card_json ? safeJsonParse(r.related_card_json, null) : null;
  return {
    id: String(r.id),
    recipientUserId: String(r.recipient_user_id),
    type: String(r.type),
    subject: String(r.subject),
    previewText: String(r.preview_text || ""),
    body: String(r.body || ""),
    senderName: String(r.sender_name || ""),
    read: Number(r.is_read) === 1,
    relatedEntryId: r.related_entry_id ? String(r.related_entry_id) : undefined,
    relatedCardSnapshot:
      rawCard && typeof rawCard === "object"
        ? sanitizeCardForCommunityServer(rawCard as Record<string, unknown>)
        : undefined,
    applicantUserId: r.applicant_user_id ? String(r.applicant_user_id) : undefined,
    applicantName: r.applicant_name ? String(r.applicant_name) : undefined,
    duplicateOfEntryId: r.duplicate_of_entry_id
      ? String(r.duplicate_of_entry_id)
      : undefined,
    duplicateCatalogNumber: r.duplicate_catalog_number
      ? String(r.duplicate_catalog_number)
      : undefined,
    reviewNote: r.review_note ? String(r.review_note) : undefined,
    createdAt: Number(r.created_at || 0),
  };
}

interface DbUserRow {
  id: string;
  username: string;
  nickname: string;
  email: string;
  bio: string;
  avatar_url: string;
  role: "admin" | "member" | "collector";
  title_tier: "admin" | "test" | "member";
  password_hash: string;
  created_at: number;
  last_login_at: number;
}

interface DbPrefsRow {
  user_id: string;
  default_format: "lp" | "cd";
  default_paper_stock: "crisp-white" | "warm-alabaster" | "vintage-cream";
  auto_sync_archive: number;
  public_profile: number;
  updated_at: number;
}

interface AuthRequest extends Request {
  authUser?: ReturnType<typeof formatPublicUser>;
  sessionTokenHash?: string;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  if (proto === "https") return true;
  if (req.secure) return true;
  return false;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    `Path=/`,
    `Max-Age=${maxAgeSec}`,
    `HttpOnly`,
  ];
  if (isHttpsRequest(req)) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    `Path=/`,
    `Max-Age=0`,
    `HttpOnly`,
  ];
  if (isHttpsRequest(req)) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function isSameOriginMutationAllowed(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;
  // Requests carrying Authorization Bearer or explicit X-Requested-With header pass CSRF guard
  if (req.headers.authorization?.startsWith("Bearer ")) return true;
  if (req.headers["x-requested-with"]) return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(
      req.headers["x-forwarded-host"] || req.headers.host || ""
    )
      .split(",")[0]
      .trim()
      .toLowerCase();
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

function formatPublicUser(user: DbUserRow, prefs?: DbPrefsRow | null) {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    email: user.email,
    bio: user.bio,
    avatarUrl: user.avatar_url,
    role: user.role,
    titleTier: user.title_tier,
    createdAt: Number(user.created_at),
    lastLoginAt: Number(user.last_login_at),
    preferences: {
      defaultFormat: prefs?.default_format === "cd" ? "cd" : "lp",
      defaultPaperStock:
        prefs?.default_paper_stock === "warm-alabaster" ||
        prefs?.default_paper_stock === "vintage-cream"
          ? prefs.default_paper_stock
          : "crisp-white",
      autoSyncArchive: prefs ? Boolean(prefs.auto_sync_archive) : true,
      publicProfile: prefs ? Boolean(prefs.public_profile) : true,
    },
  };
}

function loadUserWithPrefs(userId: string) {
  const db = getDb();
  const user = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(userId) as DbUserRow | undefined;
  if (!user) return null;
  const prefs = db
    .prepare("SELECT * FROM user_preferences WHERE user_id = ?")
    .get(userId) as DbPrefsRow | undefined;
  return { user, prefs: prefs ?? null, profile: formatPublicUser(user, prefs) };
}

function createSessionForUser(userId: string): { token: string; tokenHash: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)"
  ).run(tokenHash, userId, now, now + SESSION_TTL_MS);
  return { token, tokenHash };
}

function extractAuth(req: Request): {
  userId: string;
  tokenHash: string;
} | null {
  const db = getDb();
  let rawToken = "";
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    rawToken = authHeader.slice(7).trim();
  }
  if (!rawToken) {
    const cookies = parseCookies(req.headers.cookie);
    rawToken = cookies[SESSION_COOKIE_NAME] ?? "";
  }
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash = ?")
    .get(tokenHash) as { user_id: string; expires_at: number } | undefined;
  if (!row) return null;
  if (Number(row.expires_at) < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }
  return { userId: row.user_id, tokenHash };
}

function attachAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  try {
    const found = extractAuth(req);
    if (found) {
      const loaded = loadUserWithPrefs(found.userId);
      if (loaded) {
        req.authUser = loaded.profile;
        req.sessionTokenHash = found.tokenHash;
      }
    }
  } catch {
    // ignore auth lookup errors
  }
  next();
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: "请先登录账号" });
    return;
  }
  next();
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: "请先登录管理员账号" });
    return;
  }
  if (req.authUser.role !== "admin") {
    res.status(403).json({ error: "仅管理员可访问数据库管理面板" });
    return;
  }
  next();
}

function hasAnyAdminAccount(): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")
    .get() as { count: number } | undefined;
  return Number(row?.count ?? 0) > 0;
}

function safeJsonParse(raw: unknown, fallback: unknown = null): unknown {
  if (typeof raw !== "string") return raw ?? fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

interface AdminTableSchema {
  label: string;
  description: string;
  primaryKey: string[];
  columns: string[];
  hiddenColumns?: string[];
  readonlyColumns?: string[];
  nullableColumns?: string[];
  integerColumns?: string[];
  jsonColumns?: string[];
  searchColumns: string[];
  orderBy: string;
  allowCreate: boolean;
  allowEdit: boolean;
  allowDelete: boolean;
}

const ADMIN_TABLE_SCHEMAS: Record<string, AdminTableSchema> = {
  users: {
    label: "用户账户",
    description: "注册账号、昵称、邮箱、简介、头像、角色与称号",
    primaryKey: ["id"],
    columns: [
      "id",
      "username",
      "nickname",
      "email",
      "bio",
      "avatar_url",
      "role",
      "title_tier",
      "created_at",
      "last_login_at",
    ],
    hiddenColumns: ["password_hash"],
    readonlyColumns: ["id", "created_at", "last_login_at"],
    integerColumns: ["created_at", "last_login_at"],
    searchColumns: ["id", "username", "nickname", "email", "bio"],
    orderBy: "created_at DESC",
    allowCreate: false,
    allowEdit: true,
    allowDelete: true,
  },
  user_preferences: {
    label: "创作偏好",
    description: "各用户的默认制式、纸张与隐私偏好设置",
    primaryKey: ["user_id"],
    columns: [
      "user_id",
      "default_format",
      "default_paper_stock",
      "auto_sync_archive",
      "public_profile",
      "updated_at",
    ],
    readonlyColumns: ["user_id"],
    integerColumns: ["auto_sync_archive", "public_profile", "updated_at"],
    searchColumns: ["user_id", "default_format", "default_paper_stock"],
    orderBy: "updated_at DESC",
    allowCreate: false,
    allowEdit: true,
    allowDelete: true,
  },
  personal_cards: {
    label: "个人卡片档案",
    description: "用户的「我的制作」完整卡片（含购买信息、成色等私人数据）",
    primaryKey: ["id"],
    columns: [
      "id",
      "user_id",
      "title",
      "artist",
      "card_format",
      "catalog_number",
      "cover_url",
      "card_json",
      "updated_at",
    ],
    readonlyColumns: ["id"],
    integerColumns: ["updated_at"],
    jsonColumns: ["card_json"],
    searchColumns: ["id", "user_id", "title", "artist", "catalog_number"],
    orderBy: "updated_at DESC",
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
  },
  community_cards: {
    label: "社区卡片",
    description: "公开发布及待审核的社区卡片（已自动剥离购买信息、成色与更多专辑）",
    primaryKey: ["id"],
    columns: [
      "id",
      "author_id",
      "author_name",
      "author_title_tier",
      "source_card_id",
      "title",
      "artist",
      "card_format",
      "catalog_number",
      "cover_url",
      "card_json",
      "review_status",
      "review_note",
      "reviewed_at",
      "duplicate_of_entry_id",
      "duplicate_catalog_number",
      "published_at",
    ],
    readonlyColumns: ["id"],
    nullableColumns: [
      "reviewed_at",
      "duplicate_of_entry_id",
      "duplicate_catalog_number",
    ],
    integerColumns: ["reviewed_at", "published_at"],
    jsonColumns: ["card_json"],
    searchColumns: [
      "id",
      "author_name",
      "title",
      "artist",
      "catalog_number",
      "review_status",
    ],
    orderBy: "published_at DESC",
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
  },
  community_favorites: {
    label: "社区收藏关联",
    description: "用户与社区卡片之间的收藏关系（联合主键）",
    primaryKey: ["user_id", "entry_id"],
    columns: ["user_id", "entry_id", "created_at"],
    integerColumns: ["created_at"],
    searchColumns: ["user_id", "entry_id"],
    orderBy: "created_at DESC",
    allowCreate: true,
    allowEdit: false,
    allowDelete: true,
  },
  community_supplements: {
    label: "补充词条",
    description: "社区成员提交的导语摘要、版本说明、奖项与音乐特性补充",
    primaryKey: ["id"],
    columns: [
      "id",
      "entry_id",
      "category",
      "content",
      "author_id",
      "author_name",
      "author_title_tier",
      "created_at",
    ],
    readonlyColumns: ["id"],
    integerColumns: ["created_at"],
    searchColumns: ["id", "entry_id", "category", "content", "author_name"],
    orderBy: "created_at DESC",
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
  },
  notifications: {
    label: "通知与审核邮件",
    description: "系统欢迎邮件、投稿审核请求及审核结果通知",
    primaryKey: ["id"],
    columns: [
      "id",
      "recipient_user_id",
      "type",
      "subject",
      "preview_text",
      "body",
      "sender_name",
      "is_read",
      "related_entry_id",
      "related_card_json",
      "applicant_user_id",
      "applicant_name",
      "duplicate_of_entry_id",
      "duplicate_catalog_number",
      "review_note",
      "created_at",
    ],
    readonlyColumns: ["id"],
    nullableColumns: [
      "related_entry_id",
      "related_card_json",
      "applicant_user_id",
      "applicant_name",
      "duplicate_of_entry_id",
      "duplicate_catalog_number",
      "review_note",
    ],
    integerColumns: ["is_read", "created_at"],
    jsonColumns: ["related_card_json"],
    searchColumns: ["id", "recipient_user_id", "type", "subject", "sender_name"],
    orderBy: "created_at DESC",
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
  },
  media_files: {
    label: "图片文件库",
    description: "已上传至服务器磁盘的专辑封面、更多专辑缩略图与用户头像索引",
    primaryKey: ["id"],
    columns: [
      "id",
      "category",
      "filename",
      "public_url",
      "mime_type",
      "size_bytes",
      "uploaded_by",
      "created_at",
    ],
    readonlyColumns: ["id", "category", "filename", "public_url", "mime_type", "size_bytes"],
    integerColumns: ["size_bytes", "created_at"],
    searchColumns: ["id", "category", "filename", "uploaded_by"],
    orderBy: "created_at DESC",
    allowCreate: false,
    allowEdit: false,
    allowDelete: true,
  },
  version_updates: {
    label: "版本更新文章",
    description: "平台发布的版本更新说明与 Markdown 详细更新日志",
    primaryKey: ["id"],
    columns: [
      "id",
      "version",
      "title",
      "summary",
      "content_md",
      "author_id",
      "author_name",
      "published_at",
      "updated_at",
    ],
    readonlyColumns: ["id"],
    integerColumns: ["published_at", "updated_at"],
    searchColumns: ["id", "version", "title", "summary", "content_md", "author_name"],
    orderBy: "published_at DESC",
    allowCreate: true,
    allowEdit: true,
    allowDelete: true,
  },
  sessions: {
    label: "登录会话",
    description: "当前有效的用户登录令牌哈希与过期时间",
    primaryKey: ["token_hash"],
    columns: ["token_hash", "user_id", "created_at", "expires_at"],
    readonlyColumns: ["token_hash", "user_id", "created_at", "expires_at"],
    integerColumns: ["created_at", "expires_at"],
    searchColumns: ["user_id"],
    orderBy: "created_at DESC",
    allowCreate: false,
    allowEdit: false,
    allowDelete: true,
  },
};

function sanitizeRecordForAdmin(
  schema: AdminTableSchema,
  row: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const col of schema.columns) {
    out[col] = row[col] ?? null;
  }
  return out;
}

export function registerDatabaseApi(app: Express): void {
  // Initialize SQLite schema immediately on boot
  getDb();

  // Serve uploaded media safely with strict path confinement & nosniff
  app.get("/uploads/:category/:filename", (req: Request, res: Response) => {
    const category = String(req.params.category || "");
    const filename = String(req.params.filename || "");
    const resolved = resolveSafeUploadPath(category, filename);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).send("Not found");
      return;
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.sendFile(resolved);
  });

  // CSRF / Origin check for mutating API routes
  app.use("/api/db", (req: Request, res: Response, next: NextFunction) => {
    if (!isSameOriginMutationAllowed(req)) {
      res.status(403).json({ error: "跨站请求已被拒绝" });
      return;
    }
    next();
  });
  app.use("/api/admin", (req: Request, res: Response, next: NextFunction) => {
    if (!isSameOriginMutationAllowed(req)) {
      res.status(403).json({ error: "跨站请求已被拒绝" });
      return;
    }
    next();
  });

  app.use("/api/db", attachAuth);
  app.use("/api/admin", attachAuth);

  // ---------------- Public Status & First-Run Admin Setup ----------------
  app.get("/api/db/status", (req: AuthRequest, res: Response) => {
    const envAdminPasswordSet = Boolean(
      (process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSCODE || "").trim()
    );
    res.json({
      ok: true,
      engine: "sqlite",
      adminInitialized: hasAnyAdminAccount() || envAdminPasswordSet,
      envAdminPasswordSet,
      cosEnabled: isCosConfigured(),
      cosPublicDomain: getCosPublicBaseUrl(),
      authenticated: Boolean(req.authUser),
      user: req.authUser ?? null,
    });
  });

  app.post("/api/db/admin/claim", (req: Request, res: Response) => {
    const envPass = (process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSCODE || "").trim();
    if (envPass) {
      res.status(403).json({
        error: "已通过环境变量 ADMIN_PASSWORD 配置管理员密钥，请直接使用管理员登录",
      });
      return;
    }
    if (hasAnyAdminAccount()) {
      res.status(409).json({ error: "管理员账户已完成初始化，请直接登录" });
      return;
    }
    const username = String(req.body?.username || "CapyPola").trim();
    const nickname = String(req.body?.nickname || username).trim() || username;
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");

    if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) {
      res.status(400).json({ error: "用户名需为 3-24 位字母、数字或下划线" });
      return;
    }
    if (nickname.length < 2 || nickname.length > 24) {
      res.status(400).json({ error: "显示昵称长度需为 2-24 个字符" });
      return;
    }
    if (email && !validateEmailFormat(email)) {
      res.status(400).json({ error: "联系邮箱格式不正确，请留空或填写真实有效的邮箱地址" });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: "管理员密码长度至少需要 6 位" });
      return;
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?)")
      .get(username) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({ error: "该用户名已存在" });
      return;
    }
    const existingNick = db
      .prepare("SELECT id FROM users WHERE LOWER(nickname) = LOWER(?)")
      .get(nickname) as { id: string } | undefined;
    if (existingNick) {
      res.status(409).json({ error: "该昵称已被占用，请更换显示昵称" });
      return;
    }
    if (email) {
      const existingEmail = db
        .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?)")
        .get(email) as { id: string } | undefined;
      if (existingEmail) {
        res.status(409).json({ error: "该邮箱已被注册，请更换联系邮箱" });
        return;
      }
    }

    const now = Date.now();
    const id = `user-admin-${now}`;
    try {
      db.prepare(
        `INSERT INTO users (id, username, nickname, email, bio, avatar_url, role, title_tier, password_hash, created_at, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?, 'admin', 'admin', ?, ?, ?)`
      ).run(
        id,
        username,
        nickname,
        email,
        "数据库与社区管理员",
        "",
        hashPassword(password),
        now,
        now
      );
      db.prepare(
        `INSERT INTO user_preferences (user_id, default_format, default_paper_stock, auto_sync_archive, public_profile, updated_at)
         VALUES (?, 'lp', 'crisp-white', 1, 1, ?)`
      ).run(id, now);
      db.prepare(
        `INSERT INTO notifications (id, recipient_user_id, type, subject, preview_text, body, sender_name, is_read, created_at)
         VALUES (?, ?, 'welcome', ?, ?, ?, 'VinylCard 系统中心', 0, ?)`
      ).run(
        `mail-welcome-${id}-${now}`,
        id,
        `欢迎启用 VinylCard 管理控制台，${nickname}`,
        `管理员账户与 SQLite 数据库已初始化完成，现可在「用户中心 → 数据库」及「卡片审核」执行管理操作。`,
        `你好 ${nickname}：\n\n你已成功初始化 VinylCard 服务端 SQLite 数据库管理员账户。\n\n你现在可以：\n1. 在「用户中心 → 数据库」实时查看、检索、编辑、备份与优化所有数据表。\n2. 在「用户中心 → 卡片审核」核验社区投稿及重复唱片编号申请。\n3. 管理「我的制作」「我的上传」与「我的收藏」个人云端档案。`,
        now
      );
      db.prepare(
        `INSERT OR REPLACE INTO system_meta (key, value, updated_at) VALUES ('admin_claimed_at', ?, ?)`
      ).run(String(now), now);
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error ? err.message : "初始化管理员失败，请检查账号信息是否冲突",
      });
      return;
    }

    const { token } = createSessionForUser(id);
    setSessionCookie(req, res, token);
    const loaded = loadUserWithPrefs(id);
    res.status(201).json({ ok: true, user: loaded?.profile ?? null });
  });

  // ---------------- Authentication Routes ----------------
  app.get("/api/db/auth/me", (req: AuthRequest, res: Response) => {
    res.json({ ok: true, user: req.authUser ?? null });
  });

  app.get("/api/db/auth/check-availability", (req: Request, res: Response) => {
    const db = getDb();
    const rawUsername = String(req.query.username || "").trim();
    const rawNickname = String(req.query.nickname || "").trim();
    const rawEmail = String(req.query.email || "").trim().toLowerCase();
    const excludeUserId = String(req.query.excludeUserId || "").trim();

    let usernameAvailable: boolean | undefined;
    if (rawUsername) {
      const existing = excludeUserId
        ? db
            .prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?")
            .get(rawUsername, excludeUserId)
        : db
            .prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?)")
            .get(rawUsername);
      usernameAvailable = !existing;
    }

    let nicknameAvailable: boolean | undefined;
    if (rawNickname) {
      const existing = excludeUserId
        ? db
            .prepare("SELECT id FROM users WHERE LOWER(nickname) = LOWER(?) AND id != ?")
            .get(rawNickname, excludeUserId)
        : db
            .prepare("SELECT id FROM users WHERE LOWER(nickname) = LOWER(?)")
            .get(rawNickname);
      nicknameAvailable = !existing;
    }

    let emailAvailable: boolean | undefined;
    if (rawEmail) {
      const existing = excludeUserId
        ? db
            .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ?")
            .get(rawEmail, excludeUserId)
        : db
            .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?)")
            .get(rawEmail);
      emailAvailable = !existing;
    }

    res.json({
      ok: true,
      usernameAvailable,
      nicknameAvailable,
      emailAvailable,
    });
  });

  // In-memory rate limits for email verification & password reset endpoints (per IP)
  const resetRateMap = new Map<string, number[]>();
  const isResetRateLimited = (bucket: string, maxHits: number, windowMs: number): boolean => {
    const now = Date.now();
    const list = (resetRateMap.get(bucket) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxHits) {
      resetRateMap.set(bucket, list);
      return true;
    }
    list.push(now);
    resetRateMap.set(bucket, list);
    return false;
  };
  const hashResetCode = (userId: string, code: string): string =>
    crypto.createHash("sha256").update(`vc_reset:${userId}:${code}`).digest("hex");
  const hashRegisterCode = (email: string, code: string): string =>
    crypto.createHash("sha256").update(`vc_reg:${email.toLowerCase()}:${code}`).digest("hex");

  app.post("/api/db/auth/send-register-code", async (req: Request, res: Response) => {
    if (!isSmtpConfigured()) {
      res.status(503).json({
        error: "服务器尚未配置发信邮箱（SMTP），请联系管理员配置后再进行邮箱验证",
      });
      return;
    }

    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!validateEmailFormat(email)) {
      res.status(400).json({ field: "email", error: "邮箱格式不正确，请输入真实有效的邮箱地址" });
      return;
    }

    const clientIp =
      (String(req.headers["x-forwarded-for"] || "").split(",")[0] || "").trim() ||
      req.socket.remoteAddress ||
      "unknown";
    if (isResetRateLimited(`regcode:${clientIp}`, 6, 10 * 60 * 1000)) {
      res.status(429).json({ error: "发送过于频繁，请 10 分钟后再试" });
      return;
    }

    const db = getDb();
    const dupEmail = db
      .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?)")
      .get(email) as { id: string } | undefined;
    if (dupEmail) {
      res.status(409).json({ field: "email", error: "该邮箱已被注册，请更换其他邮箱" });
      return;
    }

    const now = Date.now();
    const cooldownMs = 60 * 1000;
    const recent = db
      .prepare(
        `SELECT created_at FROM registration_email_codes
         WHERE LOWER(email) = LOWER(?) ORDER BY created_at DESC LIMIT 1`
      )
      .get(email) as { created_at: number } | undefined;
    if (recent && now - Number(recent.created_at) < cooldownMs) {
      const waitSec = Math.max(1, Math.ceil((cooldownMs - (now - Number(recent.created_at))) / 1000));
      res.status(429).json({ error: `发送过于频繁，请 ${waitSec} 秒后再试` });
      return;
    }

    const mxCheck = await verifyEmailDomainDeliverable(email);
    if (!mxCheck.ok) {
      res.status(400).json({ field: "email", error: mxCheck.error });
      return;
    }

    // Invalidate previous unused codes for this email
    db.prepare(
      "UPDATE registration_email_codes SET used = 1 WHERE LOWER(email) = LOWER(?) AND used = 0"
    ).run(email);

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeId = `reg-${now}-${crypto.randomBytes(6).toString("hex")}`;
    const expiresMinutes = 15;
    const expiresAt = now + expiresMinutes * 60 * 1000;

    db.prepare(
      `INSERT INTO registration_email_codes (id, email, code_hash, attempts, used, expires_at, created_at)
       VALUES (?, ?, ?, 0, 0, ?, ?)`
    ).run(codeId, email, hashRegisterCode(email, code), expiresAt, now);

    try {
      await sendRegistrationVerifyCodeEmail({
        to: email,
        code,
        expiresMinutes,
      });
    } catch (err) {
      db.prepare("DELETE FROM registration_email_codes WHERE id = ?").run(codeId);
      console.error("[SMTP][register] 发送失败:", formatSafeSmtpError(err));
      res.status(502).json({
        error: "验证码邮件发送失败，请稍后重试或联系管理员检查 SMTP 发信配置",
      });
      return;
    }

    res.json({
      ok: true,
      cooldownSeconds: 60,
      message: "验证码已发送至你的邮箱，请在 15 分钟内查收（含垃圾箱）",
    });
  });

  app.post("/api/db/auth/register", async (req: Request, res: Response) => {
    const username = String(req.body?.username ?? "").trim();
    const nickname = String(req.body?.nickname ?? "").trim();
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const emailCode = String(req.body?.emailCode ?? "").trim();
    const password = String(req.body?.password ?? "");
    const autoLogin = req.body?.autoLogin !== false;

    if (!username) {
      res.status(400).json({ field: "username", error: "请输入用户名" });
      return;
    }
    if (!STRICT_USERNAME_REGEX.test(username)) {
      res.status(400).json({
        field: "username",
        error: "用户名必须为 6-12 位小写字母和数字组合",
      });
      return;
    }
    if (!nickname) {
      res.status(400).json({ field: "nickname", error: "请输入用户昵称" });
      return;
    }
    if (nickname.length < 2 || nickname.length > 24) {
      res.status(400).json({
        field: "nickname",
        error: "用户昵称长度需为 2-24 个字符",
      });
      return;
    }
    if (!email) {
      res.status(400).json({ field: "email", error: "请输入邮箱地址" });
      return;
    }
    if (!validateEmailFormat(email)) {
      res.status(400).json({
        field: "email",
        error: "邮箱格式不正确，请输入真实有效的邮箱地址",
      });
      return;
    }
    if (!/^\d{6}$/.test(emailCode)) {
      res.status(400).json({
        field: "emailCode",
        error: "请输入邮件中的 6 位数字邮箱验证码",
      });
      return;
    }
    const passwordError = validatePasswordFormat(password);
    if (passwordError) {
      res.status(400).json({ field: "password", error: passwordError });
      return;
    }

    const clientIp =
      (String(req.headers["x-forwarded-for"] || "").split(",")[0] || "").trim() ||
      req.socket.remoteAddress ||
      "unknown";
    if (isResetRateLimited(`register:${clientIp}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ error: "尝试次数过多，请 10 分钟后再试" });
      return;
    }

    const db = getDb();
    const dupUser = db
      .prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?)")
      .get(username) as { id: string } | undefined;
    if (dupUser) {
      res.status(409).json({
        field: "username",
        error: "该用户名已被注册，请更换其他用户名",
      });
      return;
    }
    const dupNickname = db
      .prepare("SELECT id FROM users WHERE LOWER(nickname) = LOWER(?)")
      .get(nickname) as { id: string } | undefined;
    if (dupNickname) {
      res.status(409).json({
        field: "nickname",
        error: "该昵称已被使用，请更换其他昵称",
      });
      return;
    }
    const dupEmail = db
      .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?)")
      .get(email) as { id: string } | undefined;
    if (dupEmail) {
      res.status(409).json({
        field: "email",
        error: "该邮箱已被注册，请更换其他邮箱",
      });
      return;
    }

    const now = Date.now();
    const codeRecord = db
      .prepare(
        `SELECT * FROM registration_email_codes
         WHERE LOWER(email) = LOWER(?) AND used = 0
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(email) as
      | {
          id: string;
          code_hash: string;
          attempts: number;
          expires_at: number;
        }
      | undefined;

    if (!codeRecord || Number(codeRecord.expires_at) < now || Number(codeRecord.attempts) >= 5) {
      if (codeRecord) {
        db.prepare("UPDATE registration_email_codes SET used = 1 WHERE id = ?").run(codeRecord.id);
      }
      res.status(400).json({
        field: "emailCode",
        error: "邮箱验证码已失效或错误次数过多，请重新获取",
      });
      return;
    }

    const expectedBuf = Buffer.from(codeRecord.code_hash, "hex");
    const actualBuf = Buffer.from(hashRegisterCode(email, emailCode), "hex");
    const codeMatched =
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!codeMatched) {
      const nextAttempts = Number(codeRecord.attempts) + 1;
      db.prepare(
        "UPDATE registration_email_codes SET attempts = ?, used = ? WHERE id = ?"
      ).run(nextAttempts, nextAttempts >= 5 ? 1 : 0, codeRecord.id);
      res.status(400).json({
        field: "emailCode",
        error: "邮箱验证码不正确，请检查邮件后重试",
      });
      return;
    }

    const mxCheck = await verifyEmailDomainDeliverable(email);
    if (!mxCheck.ok) {
      res.status(400).json({ field: "email", error: mxCheck.error });
      return;
    }

    const id = `user-${now}-${crypto.randomBytes(3).toString("hex")}`;
    try {
      db.prepare(
        "UPDATE registration_email_codes SET used = 1 WHERE LOWER(email) = LOWER(?)"
      ).run(email);
      db.prepare(
        `INSERT INTO users (id, username, nickname, email, bio, avatar_url, role, title_tier, password_hash, created_at, last_login_at)
         VALUES (?, ?, ?, ?, '', '', 'member', 'member', ?, ?, ?)`
      ).run(id, username, nickname, email, hashPassword(password), now, now);
      db.prepare(
        `INSERT INTO user_preferences (user_id, default_format, default_paper_stock, auto_sync_archive, public_profile, updated_at)
         VALUES (?, 'lp', 'crisp-white', 1, 1, ?)`
      ).run(id, now);
      db.prepare(
        `INSERT INTO notifications (id, recipient_user_id, type, subject, preview_text, body, sender_name, is_read, created_at)
         VALUES (?, ?, 'welcome', ?, ?, ?, 'VinylCard 系统中心', 0, ?)`
      ).run(
        `mail-welcome-${id}-${now}`,
        id,
        `欢迎加入 VinylCard，${nickname}`,
        `你的账号已激活，现在可以同步「我的制作」、发布卡片至社区并收藏喜爱作品。`,
        `你好 ${nickname}：\n\n欢迎注册成为 VinylCard 唱片档案创作者！\n\n现在你可以使用以下个人空间功能：\n1. 我的制作：自动归档并云端同步你编辑的黑胶 LP 与 CD 唱片档案卡片。\n2. 我的上传：以你的昵称「${nickname}」署名投稿至「卡片社区」，并实时追踪审核通知。\n3. 我的收藏：在「卡片社区」随时收藏其他藏家的优质卡片。\n\n祝你在 VinylCard 记录更多珍贵的实体音乐记忆！`,
        now
      );
    } catch {
      res.status(409).json({
        error: "用户名、昵称或邮箱已被占用，请更换后重试",
      });
      return;
    }

    if (autoLogin) {
      const { token } = createSessionForUser(id);
      setSessionCookie(req, res, token);
      const loaded = loadUserWithPrefs(id);
      res.status(201).json({ ok: true, user: loaded?.profile ?? null });
      return;
    }
    res.status(201).json({ ok: true, user: null });
  });

  app.post("/api/db/auth/login", (req: Request, res: Response) => {
    const identifier = String(req.body?.identifier || "").trim();
    const password = String(req.body?.password || "");
    if (!identifier || !password) {
      res.status(400).json({ error: "请输入账号与密码" });
      return;
    }

    const db = getDb();
    const envAdminPassword = (
      process.env.ADMIN_PASSWORD ||
      process.env.ADMIN_PASSCODE ||
      ""
    ).trim();
    const envAdminUsername = (process.env.ADMIN_USERNAME || "CapyPola").trim();

    let user = db
      .prepare(
        `SELECT * FROM users
         WHERE LOWER(TRIM(username)) = LOWER(?)
            OR (TRIM(email) != '' AND LOWER(TRIM(email)) = LOWER(?))
         ORDER BY CASE WHEN LOWER(TRIM(username)) = LOWER(?) THEN 0 ELSE 1 END
         LIMIT 1`
      )
      .get(identifier, identifier, identifier) as DbUserRow | undefined;

    const identifierMatchesEnvAdmin =
      identifier.toLowerCase() === envAdminUsername.toLowerCase() ||
      Boolean(
        user &&
          user.role === "admin" &&
          user.email.trim() &&
          user.email.trim().toLowerCase() === identifier.toLowerCase()
      );

    // If ADMIN_PASSWORD is set via env, allow env-backed admin login & sync hash safely
    if (
      envAdminPassword &&
      identifierMatchesEnvAdmin &&
      password.length === envAdminPassword.length &&
      crypto.timingSafeEqual(Buffer.from(password), Buffer.from(envAdminPassword))
    ) {
      const now = Date.now();
      if (!user) {
        const adminId = `user-admin-env`;
        db.prepare(
          `INSERT INTO users (id, username, nickname, email, bio, avatar_url, role, title_tier, password_hash, created_at, last_login_at)
           VALUES (?, ?, ?, '', '数据库与社区管理员', '', 'admin', 'admin', ?, ?, ?)`
        ).run(adminId, envAdminUsername, envAdminUsername, hashPassword(envAdminPassword), now, now);
        db.prepare(
          `INSERT OR IGNORE INTO user_preferences (user_id, default_format, default_paper_stock, auto_sync_archive, public_profile, updated_at)
           VALUES (?, 'lp', 'crisp-white', 1, 1, ?)`
        ).run(adminId, now);
        user = db.prepare("SELECT * FROM users WHERE id = ?").get(adminId) as unknown as DbUserRow;
      } else {
        db.prepare("UPDATE users SET role = 'admin', title_tier = 'admin', last_login_at = ? WHERE id = ?").run(
          now,
          user.id
        );
      }
      const { token } = createSessionForUser(user.id);
      setSessionCookie(req, res, token);
      const loaded = loadUserWithPrefs(user.id);
      res.json({ ok: true, user: loaded?.profile ?? null });
      return;
    }

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: "账号或密码不正确" });
      return;
    }

    db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(Date.now(), user.id);
    const { token } = createSessionForUser(user.id);
    setSessionCookie(req, res, token);
    const loaded = loadUserWithPrefs(user.id);
    res.json({ ok: true, user: loaded?.profile ?? null });
  });

  app.post("/api/db/auth/logout", (req: AuthRequest, res: Response) => {
    if (req.sessionTokenHash) {
      getDb()
        .prepare("DELETE FROM sessions WHERE token_hash = ?")
        .run(req.sessionTokenHash);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });



  app.post("/api/db/auth/forgot-password", async (req: Request, res: Response) => {
    if (!isSmtpConfigured()) {
      res.status(503).json({
        error: "服务器尚未配置发信邮箱（SMTP），请联系管理员配置后再使用邮箱找回密码",
      });
      return;
    }

    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!validateEmailFormat(email)) {
      res.status(400).json({ field: "email", error: "请输入真实有效的绑定邮箱地址" });
      return;
    }

    const clientIp =
      (String(req.headers["x-forwarded-for"] || "").split(",")[0] || "").trim() ||
      req.socket.remoteAddress ||
      "unknown";
    if (isResetRateLimited(`forgot:${clientIp}`, 6, 10 * 60 * 1000)) {
      res.status(429).json({ error: "操作过于频繁，请 10 分钟后再试" });
      return;
    }

    const db = getDb();
    const now = Date.now();
    const cooldownMs = 60 * 1000;
    const genericOkMessage =
      "若该邮箱已绑定账号，我们已发送 6 位一次性验证码，请在 15 分钟内查收邮件（含垃圾箱）";

    const user = db
      .prepare("SELECT id, nickname, username, email FROM users WHERE email != '' AND LOWER(email) = LOWER(?)")
      .get(email) as { id: string; nickname: string; username: string; email: string } | undefined;

    if (!user) {
      res.json({ ok: true, cooldownSeconds: 60, message: genericOkMessage });
      return;
    }

    const recent = db
      .prepare(
        `SELECT created_at FROM password_reset_codes
         WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`
      )
      .get(user.id) as { created_at: number } | undefined;
    if (recent && now - Number(recent.created_at) < cooldownMs) {
      const waitSec = Math.max(1, Math.ceil((cooldownMs - (now - Number(recent.created_at))) / 1000));
      res.status(429).json({ error: `发送过于频繁，请 ${waitSec} 秒后再试` });
      return;
    }

    // Invalidate previous unused codes for this user
    db.prepare("UPDATE password_reset_codes SET used = 1 WHERE user_id = ? AND used = 0").run(
      user.id
    );

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeId = `rst-${now}-${crypto.randomBytes(6).toString("hex")}`;
    const expiresMinutes = 15;
    const expiresAt = now + expiresMinutes * 60 * 1000;

    db.prepare(
      `INSERT INTO password_reset_codes (id, user_id, email, code_hash, attempts, used, expires_at, created_at)
       VALUES (?, ?, ?, ?, 0, 0, ?, ?)`
    ).run(codeId, user.id, user.email.toLowerCase(), hashResetCode(user.id, code), expiresAt, now);

    try {
      await sendPasswordResetCodeEmail({
        to: user.email,
        nickname: user.nickname || user.username,
        code,
        expiresMinutes,
      });
    } catch (err) {
      db.prepare("DELETE FROM password_reset_codes WHERE id = ?").run(codeId);
      console.error("[SMTP][forgot-password] 发送失败:", formatSafeSmtpError(err));
      res.status(502).json({
        error: "验证码邮件发送失败，请稍后重试或联系管理员检查 SMTP 发信配置",
      });
      return;
    }

    res.json({ ok: true, cooldownSeconds: 60, message: genericOkMessage });
  });

  app.post("/api/db/auth/reset-password", (req: Request, res: Response) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const code = String(req.body?.code || "").trim();
    const newPassword = String(req.body?.newPassword || "");

    if (!validateEmailFormat(email)) {
      res.status(400).json({ field: "email", error: "请输入有效的绑定邮箱地址" });
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ field: "code", error: "请输入 6 位数字验证码" });
      return;
    }
    const pwErr = validatePasswordFormat(newPassword);
    if (pwErr) {
      res.status(400).json({ field: "password", error: pwErr });
      return;
    }

    const clientIp =
      (String(req.headers["x-forwarded-for"] || "").split(",")[0] || "").trim() ||
      req.socket.remoteAddress ||
      "unknown";
    if (isResetRateLimited(`reset:${clientIp}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ error: "尝试次数过多，请 10 分钟后再试" });
      return;
    }

    const db = getDb();
    const now = Date.now();
    const record = db
      .prepare(
        `SELECT * FROM password_reset_codes
         WHERE LOWER(email) = LOWER(?) AND used = 0
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(email) as
      | {
          id: string;
          user_id: string;
          code_hash: string;
          attempts: number;
          expires_at: number;
        }
      | undefined;

    if (!record || Number(record.expires_at) < now || Number(record.attempts) >= 5) {
      if (record) {
        db.prepare("UPDATE password_reset_codes SET used = 1 WHERE id = ?").run(record.id);
      }
      res.status(400).json({ error: "验证码已失效或错误次数过多，请重新获取" });
      return;
    }

    const expectedHex = record.code_hash;
    const actualHex = hashResetCode(record.user_id, code);
    const expectedBuf = Buffer.from(expectedHex, "hex");
    const actualBuf = Buffer.from(actualHex, "hex");
    const matched =
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!matched) {
      const nextAttempts = Number(record.attempts) + 1;
      db.prepare("UPDATE password_reset_codes SET attempts = ?, used = ? WHERE id = ?").run(
        nextAttempts,
        nextAttempts >= 5 ? 1 : 0,
        record.id
      );
      res.status(400).json({ error: "验证码不正确，请检查邮件后重试" });
      return;
    }

    // Atomically mark code used, update password hash, revoke all old sessions, and log security notice
    db.prepare("UPDATE password_reset_codes SET used = 1 WHERE user_id = ?").run(record.user_id);
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      hashPassword(newPassword),
      record.user_id
    );
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(record.user_id);
    db.prepare(
      `INSERT INTO notifications (id, recipient_user_id, type, subject, preview_text, body, sender_name, is_read, created_at)
       VALUES (?, ?, 'security', ?, ?, ?, 'VinylCard 安全中心', 0, ?)`
    ).run(
      `mail-pw-reset-${record.user_id}-${now}`,
      record.user_id,
      "账号密码已通过邮箱验证重置",
      "你的登录密码刚刚完成重置，所有旧设备登录状态已自动退出。",
      "你好：\n\n你的 VinylCard 账号密码刚刚通过绑定邮箱验证码完成重置。为了保障账号安全，所有此前的登录会话已自动注销，请使用新密码重新登录。\n\n如非本人操作，请立即再次重置密码并检查邮箱安全。",
      now
    );

    clearSessionCookie(req, res);
    res.json({ ok: true, message: "密码已重置，请使用新密码登录" });
  });

  app.patch("/api/db/auth/profile", requireAuth, async (req: AuthRequest, res: Response) => {
    const userId = req.authUser!.id;
    const db = getDb();
    const current = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as unknown as DbUserRow;

    const nicknameRaw =
      typeof req.body?.nickname === "string" ? req.body.nickname.trim() : null;
    const emailRaw =
      typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : null;
    const bio =
      typeof req.body?.bio === "string" ? req.body.bio.trim().slice(0, 300) : null;
    const avatarUrl =
      typeof req.body?.avatarUrl === "string" ? req.body.avatarUrl.trim() : null;

    if (avatarUrl !== null && avatarUrl !== "") {
      if (
        !/^(https?:\/\/|\/uploads\/|data:image\/(jpeg|jpg|png|webp|gif);base64,)/i.test(
          avatarUrl
        )
      ) {
        res.status(400).json({ error: "无效的头像地址格式" });
        return;
      }
    }

    if (nicknameRaw !== null) {
      if (!nicknameRaw) {
        res.status(400).json({ field: "nickname", error: "用户昵称不能为空" });
        return;
      }
      if (nicknameRaw.length < 2 || nicknameRaw.length > 24) {
        res.status(400).json({
          field: "nickname",
          error: "用户昵称长度需为 2-24 个字符",
        });
        return;
      }
      const dupNickname = db
        .prepare("SELECT id FROM users WHERE LOWER(nickname) = LOWER(?) AND id != ?")
        .get(nicknameRaw, userId) as { id: string } | undefined;
      if (dupNickname) {
        res.status(409).json({
          field: "nickname",
          error: "该昵称已被使用，请更换其他昵称",
        });
        return;
      }
    }

    if (emailRaw !== null) {
      if (!emailRaw) {
        res.status(400).json({ field: "email", error: "邮箱地址不能为空" });
        return;
      }
      if (!validateEmailFormat(emailRaw)) {
        res.status(400).json({
          field: "email",
          error: "邮箱格式不正确，请输入真实有效的邮箱地址",
        });
        return;
      }
      const dupEmail = db
        .prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ?")
        .get(emailRaw, userId) as { id: string } | undefined;
      if (dupEmail) {
        res.status(409).json({
          field: "email",
          error: "该邮箱已被注册，请更换其他邮箱",
        });
        return;
      }
      if (emailRaw !== (current.email || "").toLowerCase()) {
        const mxCheck = await verifyEmailDomainDeliverable(emailRaw);
        if (!mxCheck.ok) {
          res.status(400).json({ field: "email", error: mxCheck.error });
          return;
        }
      }
    }

    const nextNickname = nicknameRaw ?? current.nickname;
    const nextEmail = emailRaw ?? current.email;
    let nextAvatarUrl = avatarUrl ?? current.avatar_url;
    if (typeof nextAvatarUrl === "string" && nextAvatarUrl.startsWith("data:image/")) {
      const savedAvatar = await persistDataUrlMedia("avatars", nextAvatarUrl, userId);
      if (savedAvatar) nextAvatarUrl = savedAvatar.url;
    }
    try {
      db.prepare(
        `UPDATE users SET nickname = ?, email = ?, bio = ?, avatar_url = ? WHERE id = ?`
      ).run(
        nextNickname,
        nextEmail,
        bio ?? current.bio,
        nextAvatarUrl,
        userId
      );
      if (nicknameRaw !== null && nextNickname !== current.nickname) {
        db.prepare(`UPDATE community_cards SET author_name = ? WHERE author_id = ?`).run(
          nextNickname,
          userId
        );
        db.prepare(
          `UPDATE community_supplements SET author_name = ? WHERE author_id = ?`
        ).run(nextNickname, userId);
      }
    } catch {
      res.status(409).json({ error: "昵称或邮箱已被其他账号占用" });
      return;
    }

    if (req.body?.preferences && typeof req.body.preferences === "object") {
      const p = req.body.preferences as Record<string, unknown>;
      const fmt = p.defaultFormat === "cd" ? "cd" : "lp";
      const paper =
        p.defaultPaperStock === "warm-alabaster" || p.defaultPaperStock === "vintage-cream"
          ? p.defaultPaperStock
          : "crisp-white";
      const autoSync = p.autoSyncArchive === false ? 0 : 1;
      const pubProfile = p.publicProfile === false ? 0 : 1;
      db.prepare(
        `INSERT INTO user_preferences (user_id, default_format, default_paper_stock, auto_sync_archive, public_profile, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           default_format = excluded.default_format,
           default_paper_stock = excluded.default_paper_stock,
           auto_sync_archive = excluded.auto_sync_archive,
           public_profile = excluded.public_profile,
           updated_at = excluded.updated_at`
      ).run(userId, fmt, paper, autoSync, pubProfile, Date.now());
    }

    const loaded = loadUserWithPrefs(userId);
    res.json({ ok: true, user: loaded?.profile ?? null });
  });

  app.post("/api/db/auth/password", requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.authUser!.id;
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");
    const newPasswordError = validatePasswordFormat(newPassword);
    if (newPasswordError) {
      res.status(400).json({ error: newPasswordError });
      return;
    }
    const db = getDb();
    const row = db
      .prepare("SELECT password_hash FROM users WHERE id = ?")
      .get(userId) as { password_hash: string } | undefined;
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({ error: "当前密码验证失败" });
      return;
    }
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      hashPassword(newPassword),
      userId
    );
    res.json({ ok: true });
  });

  // ---------------- Media Upload API (Tencent Cloud COS when configured, local disk fallback) ----------------
  app.post("/api/db/media/upload", requireAuth, async (req: AuthRequest, res: Response) => {
    const categoryRaw = String(req.body?.category || "");
    if (!UPLOAD_CATEGORIES.includes(categoryRaw as UploadCategory)) {
      res.status(400).json({ error: "无效的上传分类" });
      return;
    }
    const category = categoryRaw as UploadCategory;
    const dataUrl = typeof req.body?.dataUrl === "string" ? req.body.dataUrl : "";
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: "仅支持 Base64 图片格式上传" });
      return;
    }
    const mime = match[1].toLowerCase();
    const ext = ALLOWED_IMAGE_MIME_EXT[mime];
    if (!ext) {
      res.status(400).json({ error: "仅支持 JPG、PNG、WebP 或 GIF 图片" });
      return;
    }

    const buffer = Buffer.from(match[2], "base64");
    const maxBytes =
      category === "covers"
        ? Math.round(1.55 * 1024 * 1024) // slightly above 1.5MB for safety margin
        : category === "more-albums"
          ? Math.round(1.2 * 1024 * 1024)
          : Math.round(512 * 1024);

    if (buffer.length === 0) {
      res.status(400).json({ error: "图片内容为空" });
      return;
    }
    if (buffer.length > maxBytes) {
      res.status(413).json({
        error:
          category === "covers"
            ? "封面图片超过 1.5MB 上限，请先压缩后再上传"
            : category === "avatars"
              ? "头像图片超过 512KB 上限"
              : "更多专辑图片超过 1.2MB 上限",
      });
      return;
    }

    const id = `media-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
    const filename = `${id}.${ext}`;
    let publicUrl = `/uploads/${category}/${filename}`;
    let storage: "cos" | "local" = "local";

    if (isCosConfigured()) {
      try {
        const uploaded = await uploadBufferToCos({
          category,
          filename,
          buffer,
          mimeType: mime,
        });
        publicUrl = uploaded.url;
        storage = "cos";
      } catch (err) {
        console.error("[COS] /api/db/media/upload failed:", err);
        res.status(502).json({
          error: "上传图片到腾讯云 COS 失败，请检查 COS 密钥、存储桶与地域配置",
        });
        return;
      }
    } else {
      const destPath = resolveSafeUploadPath(category, filename);
      if (!destPath) {
        res.status(400).json({ error: "非法文件路径" });
        return;
      }
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, buffer);
    }

    getDb()
      .prepare(
        `INSERT INTO media_files (id, category, filename, public_url, mime_type, size_bytes, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, category, filename, publicUrl, mime, buffer.length, req.authUser!.id, Date.now());

    res.status(201).json({
      ok: true,
      id,
      url: publicUrl,
      storage,
      sizeBytes: buffer.length,
      mimeType: mime,
    });
  });

  // ---------------- Community & Personal Library SQLite API ----------------
  app.get("/api/db/community/bootstrap", (req: AuthRequest, res: Response) => {
    const db = getDb();
    const isAdmin = req.authUser?.role === "admin";
    const userId = req.authUser?.id;

    const cardRows = isAdmin
      ? (db
          .prepare("SELECT * FROM community_cards ORDER BY published_at DESC")
          .all() as Array<Record<string, unknown>>)
      : userId
        ? (db
            .prepare(
              `SELECT * FROM community_cards
               WHERE review_status = 'approved' OR author_id = ?
               ORDER BY published_at DESC`
            )
            .all(userId) as Array<Record<string, unknown>>)
        : (db
            .prepare(
              "SELECT * FROM community_cards WHERE review_status = 'approved' ORDER BY published_at DESC"
            )
            .all() as Array<Record<string, unknown>>);

    const suppRows = db
      .prepare("SELECT * FROM community_supplements ORDER BY created_at DESC")
      .all() as Array<Record<string, unknown>>;

    const supplementsByEntry: Record<string, Array<Record<string, unknown>>> = {};
    for (const r of suppRows) {
      const entryId = String(r.entry_id);
      if (!supplementsByEntry[entryId]) supplementsByEntry[entryId] = [];
      supplementsByEntry[entryId].push({
        id: String(r.id),
        entryId,
        category: String(r.category),
        content: String(r.content),
        authorId: r.author_id ? String(r.author_id) : undefined,
        authorName: String(r.author_name || "社区用户"),
        authorTitleTier: String(r.author_title_tier || "member"),
        createdAt: Number(r.created_at || 0),
      });
    }

    const deletedRows = db
      .prepare("SELECT entry_id FROM deleted_community_ids ORDER BY deleted_at DESC")
      .all() as Array<{ entry_id: string }>;

    // Public profiles keyed by user id — strictly expose nickname/bio/avatar/role/tier (NO username/email)
    const userRows = db
      .prepare("SELECT id, nickname, bio, avatar_url, role, title_tier FROM users")
      .all() as Array<Record<string, unknown>>;
    const publicAuthorsById: Record<string, Record<string, unknown>> = {};
    for (const u of userRows) {
      const uid = String(u.id);
      publicAuthorsById[uid] = {
        id: uid,
        nickname: String(u.nickname || "社区用户"),
        bio: String(u.bio || ""),
        avatarUrl: String(u.avatar_url || ""),
        role: String(u.role || "member"),
        titleTier: String(u.title_tier || "member"),
      };
    }

    res.json({
      ok: true,
      communityUploads: cardRows.map(mapCommunityCardRow),
      supplementsByEntry,
      deletedCommunityIds: deletedRows.map((r) => r.entry_id),
      publicAuthorsById,
    });
  });

  app.get("/api/db/community/cards", (_req: Request, res: Response) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM community_cards WHERE review_status = 'approved' ORDER BY published_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    res.json({ ok: true, entries: rows.map(mapCommunityCardRow) });
  });

  app.post("/api/db/community/cards", requireAuth, async (req: AuthRequest, res: Response) => {
    const db = getDb();
    const rawCard = req.body?.card;
    if (!rawCard || typeof rawCard !== "object") {
      res.status(400).json({ error: "缺少卡片数据" });
      return;
    }
    const sanitizedCard = sanitizeCardForCommunityServer(rawCard as Record<string, unknown>);
    const { card: cleanCard } = await externalizeCardDataUrls(sanitizedCard, req.authUser!.id);
    const catalogNumber = String(cleanCard.catalogNumber || "").trim();
    const normCat = catalogNumber.replace(/\s+/g, "").toUpperCase();
    const now = Date.now();
    const authorNickname = (req.authUser!.nickname || req.authUser!.username || "社区用户").trim();
    const id = `community-user-${req.authUser!.id}-${now}-${crypto
      .randomBytes(2)
      .toString("hex")}`;

    let duplicateEntry: { id: string; catalog_number: string } | undefined;
    if (normCat) {
      duplicateEntry = db
        .prepare(
          `SELECT id, catalog_number FROM community_cards
           WHERE UPPER(REPLACE(catalog_number, ' ', '')) = ?
             AND review_status != 'rejected'
           LIMIT 1`
        )
        .get(normCat) as { id: string; catalog_number: string } | undefined;
    }

    const reviewStatus = "pending";
    const title = String(cleanCard.title || "").trim();
    const artist = String(cleanCard.personnel || "").trim();
    const cardFormat = cleanCard.cardFormat === "cd" ? "cd" : "lp";
    const coverUrl = String(cleanCard.coverUrl || "").trim();
    const sourceCardId = String(req.body?.sourceCardId || cleanCard.id || "");
    const cleanCardJson = JSON.stringify(cleanCard);
    const albumTitle = title || "未命名专辑";
    const dupCatalog = duplicateEntry
      ? duplicateEntry.catalog_number || catalogNumber || null
      : null;

    db.prepare(
      `INSERT INTO community_cards
       (id, author_id, author_name, author_title_tier, source_card_id, title, artist, card_format, catalog_number, cover_url, card_json, review_status, review_note, duplicate_of_entry_id, duplicate_catalog_number, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
    ).run(
      id,
      req.authUser!.id,
      authorNickname,
      req.authUser!.titleTier,
      sourceCardId,
      title,
      artist,
      cardFormat,
      catalogNumber,
      coverUrl,
      cleanCardJson,
      reviewStatus,
      duplicateEntry?.id ?? null,
      dupCatalog,
      now
    );

    // Create notifications in SQLite (strictly displaying nickname)
    const createdNotifications: Array<Record<string, unknown>> = [];
    const userMailId = `mail-user-pending-${now}-${crypto.randomBytes(2).toString("hex")}`;
    const adminMailId = `mail-admin-review-${now}-${crypto.randomBytes(2).toString("hex")}`;
    const hasDuplicate = Boolean(duplicateEntry);
    const submitterIsAdmin = req.authUser!.role === "admin";

    if (!submitterIsAdmin) {
      db.prepare(
        `INSERT INTO notifications
         (id, recipient_user_id, type, subject, preview_text, body, sender_name, is_read, related_entry_id, related_card_json, duplicate_of_entry_id, duplicate_catalog_number, created_at)
         VALUES (?, ?, 'upload_pending_notice', ?, ?, ?, 'VinylCard 审核中心', 0, ?, ?, ?, ?, ?)`
      ).run(
        userMailId,
        req.authUser!.id,
        hasDuplicate
          ? `已发送管理员审核提醒（编号重复）：《${albumTitle}》`
          : `已提交管理员审核：《${albumTitle}》`,
        hasDuplicate
          ? `编号 ${dupCatalog || "—"} 与社区现有卡片重合，已发送至管理员账户审核。`
          : `你上传的《${albumTitle}》已发送至管理员审核，通过后将在卡片社区上线。`,
        hasDuplicate
          ? `你好 ${authorNickname}：\n\n你提交的《${albumTitle}》（唱片编号：${dupCatalog || "未填写"}）已发送至管理员账户审核，同时系统检测到该编号与卡片社区现有条目重合。\n\n所有上传卡片均须通过管理员审核后方可在「卡片社区」上线显示，审核结果将第一时间发送至你的通知信箱。`
          : `你好 ${authorNickname}：\n\n你提交的唱片档案卡片《${albumTitle}》已发送至管理员账户等待审核。\n\n为保障社区内容质量，所有上传卡片均须经管理员审核通过后方可在「卡片社区」显示。审核通过或驳回后，系统将第一时间向你发送结果通知。`,
        id,
        cleanCardJson,
        duplicateEntry?.id ?? null,
        dupCatalog,
        now
      );
    }

    db.prepare(
      `INSERT INTO notifications
       (id, recipient_user_id, type, subject, preview_text, body, sender_name, is_read, related_entry_id, related_card_json, applicant_user_id, applicant_name, duplicate_of_entry_id, duplicate_catalog_number, created_at)
       VALUES (?, '__admins__', 'admin_review_request', ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      adminMailId,
      hasDuplicate
        ? `【用户审核邮件 · 编号重复】${authorNickname} 投稿《${albumTitle}》`
        : `【用户审核邮件】${authorNickname} 投稿《${albumTitle}》`,
      hasDuplicate
        ? `唱片编号 ${dupCatalog || "—"} 与社区已有卡片重合，请核验后决定是否通过上线。`
        : `用户 ${authorNickname} 上传了新卡片《${albumTitle}》${catalogNumber ? `（编号 ${catalogNumber}）` : ""}，请审核后决定是否上线。`,
      hasDuplicate
        ? `管理员你好：\n\n用户 ${authorNickname} 提交了卡片《${albumTitle}》申请上线至卡片社区。系统检测到该卡片的唱片编号（${dupCatalog || "—"}）与社区已有作品重合，请核验后决定「通过并上线」或「驳回」。`
        : `管理员你好：\n\n用户 ${authorNickname} 提交了卡片《${albumTitle}》${catalogNumber ? `（唱片编号：${catalogNumber}）` : ""}申请发布至卡片社区。\n\n请查看卡片详情并核验内容完整性，审核通过后该卡片才会在「卡片社区」公开显示。`,
      authorNickname,
      id,
      cleanCardJson,
      req.authUser!.id,
      authorNickname,
      duplicateEntry?.id ?? null,
      dupCatalog,
      now
    );

    if (submitterIsAdmin) {
      const adminMail = db.prepare("SELECT * FROM notifications WHERE id = ?").get(adminMailId) as
        | Record<string, unknown>
        | undefined;
      if (adminMail) createdNotifications.push(mapNotificationRow(adminMail));
    } else {
      const userMail = db.prepare("SELECT * FROM notifications WHERE id = ?").get(userMailId) as
        | Record<string, unknown>
        | undefined;
      if (userMail) createdNotifications.push(mapNotificationRow(userMail));
    }

    const row = db
      .prepare("SELECT * FROM community_cards WHERE id = ?")
      .get(id) as Record<string, unknown>;

    void sendWeComReviewNotification({
      entryId: id,
      albumTitle,
      artist,
      cardFormat,
      catalogNumber,
      authorNickname,
      hasDuplicate,
      dupCatalog,
      submittedAt: now,
      siteUrl: resolvePublicAppUrl(),
    }).catch((err) => {
      console.warn("[WeCom] review notify failed:", err instanceof Error ? err.message : err);
    });

    res.status(201).json({
      ok: true,
      entry: mapCommunityCardRow(row),
      notifications: createdNotifications,
    });
  });

  app.post("/api/db/community/cards/:id/review", requireAdmin, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const entryId = String(req.params.id || "");
    const decision = String(req.body?.decision || "");
    const note = String(req.body?.note || "").trim();
    if (decision !== "approved" && decision !== "rejected") {
      res.status(400).json({ error: "无效的审核决定" });
      return;
    }
    const target = db
      .prepare("SELECT * FROM community_cards WHERE id = ?")
      .get(entryId) as Record<string, unknown> | undefined;
    if (!target) {
      res.status(404).json({ error: "未找到待审核卡片" });
      return;
    }
    const now = Date.now();
    const adminName = (req.authUser!.nickname || req.authUser!.username || "管理员").trim();
    const cleanNote =
      note ||
      (decision === "rejected"
        ? target.duplicate_catalog_number
          ? "专辑编号与社区已有卡片重复，请核对版本或编号后重新提交。"
          : "未通过管理员上线审核，请完善卡片信息或封面后重新提交。"
        : "");
    db.prepare(
      `UPDATE community_cards SET review_status = ?, review_note = ?, reviewed_at = ? WHERE id = ?`
    ).run(decision, cleanNote, now, entryId);
    db.prepare(
      `UPDATE notifications SET is_read = 1 WHERE related_entry_id = ? AND type = 'admin_review_request'`
    ).run(entryId);

    const authorId = String(target.author_id || "");
    const authorName = String(target.author_name || "社区用户");
    const albumTitle = String(target.title || "未命名专辑");
    if (authorId) {
      const mailId = `mail-${decision}-${now}-${crypto.randomBytes(2).toString("hex")}`;
      db.prepare(
        `INSERT INTO notifications
         (id, recipient_user_id, type, subject, preview_text, body, sender_name, is_read, related_entry_id, related_card_json, review_note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
      ).run(
        mailId,
        authorId,
        decision === "approved" ? "upload_approved" : "upload_rejected",
        decision === "approved"
          ? `审核通过通知：《${albumTitle}》已通过审核并上线`
          : `审核驳回通知：《${albumTitle}》未通过社区上线审核`,
        decision === "approved"
          ? cleanNote
            ? `审核通过 · ${cleanNote}`
            : `你提交的《${albumTitle}》已通过管理员审核，现已在卡片社区公开展示。`
          : `驳回理由：${cleanNote}`,
        decision === "approved"
          ? `你好 ${authorName}：\n\n管理员（${adminName}）已核验你提交的《${albumTitle}》，审核结论为：通过并上线。${cleanNote ? `\n\n审核备注：${cleanNote}` : ""}`
          : `你好 ${authorName}：\n\n很抱歉，管理员（${adminName}）未能批准你提交的《${albumTitle}》上线。\n\n驳回原因：${cleanNote}`,
        `社区管理员 · ${adminName}`,
        entryId,
        String(target.card_json || "{}"),
        cleanNote || null,
        now
      );
    }

    const updated = db
      .prepare("SELECT * FROM community_cards WHERE id = ?")
      .get(entryId) as Record<string, unknown>;
    res.json({ ok: true, entry: mapCommunityCardRow(updated) });
  });

  app.delete("/api/db/community/cards/:id", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const entryId = String(req.params.id || "");
    if (!entryId) {
      res.status(400).json({ error: "缺少条目 ID" });
      return;
    }
    const existing = db
      .prepare("SELECT author_id FROM community_cards WHERE id = ?")
      .get(entryId) as { author_id: string } | undefined;

    if (existing && req.authUser!.role !== "admin" && existing.author_id !== req.authUser!.id) {
      res.status(403).json({ error: "无权删除他人的社区卡片" });
      return;
    }
    if (!existing && req.authUser!.role !== "admin") {
      res.status(403).json({ error: "仅管理员可移除内置示例卡片" });
      return;
    }

    if (existing) {
      db.prepare("DELETE FROM community_cards WHERE id = ?").run(entryId);
      db.prepare("DELETE FROM community_supplements WHERE entry_id = ?").run(entryId);
      db.prepare("DELETE FROM community_favorites WHERE entry_id = ?").run(entryId);
    }
    db.prepare(
      `INSERT OR REPLACE INTO deleted_community_ids (entry_id, deleted_by, deleted_at)
       VALUES (?, ?, ?)`
    ).run(entryId, req.authUser!.id, Date.now());

    res.json({ ok: true, deletedId: entryId });
  });

  app.post("/api/db/community/favorites/toggle", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.id;
    const entryId = String(req.body?.entryId || "").trim();
    if (!entryId) {
      res.status(400).json({ error: "缺少卡片 ID" });
      return;
    }
    const exists = db
      .prepare("SELECT entry_id FROM community_favorites WHERE user_id = ? AND entry_id = ?")
      .get(userId, entryId) as { entry_id: string } | undefined;

    if (exists) {
      db.prepare("DELETE FROM community_favorites WHERE user_id = ? AND entry_id = ?").run(
        userId,
        entryId
      );
      res.json({ ok: true, favorited: false, entryId });
      return;
    }
    const now = Date.now();
    db.prepare(
      "INSERT INTO community_favorites (user_id, entry_id, created_at) VALUES (?, ?, ?)"
    ).run(userId, entryId, now);
    res.json({ ok: true, favorited: true, entryId, favoritedAt: now });
  });

  app.post("/api/db/community/supplements", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const entryId = String(req.body?.entryId || "").trim();
    const category = String(req.body?.category || "").trim();
    const content = String(req.body?.content || "").trim().slice(0, 1200);
    const allowedCategories = new Set([
      "tagline",
      "editionInfo",
      "awards",
      "characteristics",
    ]);
    if (!entryId || !allowedCategories.has(category) || !content) {
      res.status(400).json({ error: "补充词条内容或分类无效" });
      return;
    }
    const now = Date.now();
    const id = `supp-${now}-${crypto.randomBytes(3).toString("hex")}`;
    const authorName = (req.authUser!.nickname || req.authUser!.username || "社区用户").trim();
    db.prepare(
      `INSERT INTO community_supplements (id, entry_id, category, content, author_id, author_name, author_title_tier, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      entryId,
      category,
      content,
      req.authUser!.id,
      authorName,
      req.authUser!.titleTier,
      now
    );

    res.status(201).json({
      ok: true,
      supplement: {
        id,
        entryId,
        category,
        content,
        authorId: req.authUser!.id,
        authorName,
        authorTitleTier: req.authUser!.titleTier,
        createdAt: now,
      },
    });
  });

  app.delete("/api/db/community/supplements/:id", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const suppId = String(req.params.id || "");
    const row = db
      .prepare("SELECT id, entry_id, author_id FROM community_supplements WHERE id = ?")
      .get(suppId) as { id: string; entry_id: string; author_id: string } | undefined;
    if (!row) {
      res.status(404).json({ error: "补充词条不存在" });
      return;
    }
    if (req.authUser!.role !== "admin" && row.author_id !== req.authUser!.id) {
      res.status(403).json({ error: "无权删除他人的补充词条" });
      return;
    }
    db.prepare("DELETE FROM community_supplements WHERE id = ?").run(suppId);
    res.json({ ok: true, id: suppId, entryId: row.entry_id });
  });

  app.get("/api/db/library/me", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.id;
    const isAdmin = req.authUser!.role === "admin";

    const personalRows = db
      .prepare("SELECT card_json FROM personal_cards WHERE user_id = ? ORDER BY updated_at DESC")
      .all(userId) as Array<{ card_json: string }>;

    const favRows = db
      .prepare("SELECT entry_id, created_at FROM community_favorites WHERE user_id = ? ORDER BY created_at DESC")
      .all(userId) as Array<{ entry_id: string; created_at: number }>;

    const uploadRows = db
      .prepare("SELECT * FROM community_cards WHERE author_id = ? ORDER BY published_at DESC")
      .all(userId) as Array<Record<string, unknown>>;

    const notifRows = isAdmin
      ? (db
          .prepare(
            `SELECT * FROM notifications
             WHERE recipient_user_id = ? OR recipient_user_id = '__admins__'
             ORDER BY created_at DESC LIMIT 200`
          )
          .all(userId) as Array<Record<string, unknown>>)
      : (db
          .prepare(
            `SELECT * FROM notifications
             WHERE recipient_user_id = ?
             ORDER BY created_at DESC LIMIT 200`
          )
          .all(userId) as Array<Record<string, unknown>>);

    const mappedNotifications = notifRows.map(mapNotificationRow);
    const dedupedNotifications = isAdmin
      ? (() => {
          const adminReviewEntryIds = new Set(
            mappedNotifications
              .filter((m) => m.type === "admin_review_request" && m.relatedEntryId)
              .map((m) => String(m.relatedEntryId))
          );
          return mappedNotifications.filter(
            (m) =>
              !(
                m.type === "upload_pending_notice" &&
                m.relatedEntryId &&
                adminReviewEntryIds.has(String(m.relatedEntryId))
              )
          );
        })()
      : mappedNotifications;

    res.json({
      ok: true,
      personalCards: personalRows.map((r) => safeJsonParse(r.card_json, {})),
      favoriteEntries: favRows.map((r) => ({
        entryId: r.entry_id,
        favoritedAt: Number(r.created_at),
      })),
      myUploads: uploadRows.map(mapCommunityCardRow),
      notifications: dedupedNotifications,
    });
  });

  app.post("/api/db/library/cards", requireAuth, async (req: AuthRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.id;
    const rawCard = req.body?.card as Record<string, unknown> | undefined;
    if (!rawCard || typeof rawCard !== "object") {
      res.status(400).json({ error: "缺少卡片数据" });
      return;
    }
    const cardId = String(rawCard.id || "").trim();
    if (!cardId) {
      res.status(400).json({ error: "缺少卡片 ID" });
      return;
    }
    // Check ownership if overwriting existing id
    const existing = db
      .prepare("SELECT user_id FROM personal_cards WHERE id = ?")
      .get(cardId) as { user_id: string } | undefined;
    if (existing && existing.user_id !== userId) {
      res.status(403).json({ error: "无权修改他人的个人卡片" });
      return;
    }
    const { card: cleanCard } = await externalizeCardDataUrls(rawCard, userId);
    const now = Number(cleanCard.updatedAt) || Date.now();
    const title = String(cleanCard.title || "").trim();
    const artist = String(cleanCard.personnel || "").trim();
    const cardFormat = cleanCard.cardFormat === "cd" ? "cd" : "lp";
    const catalogNumber = String(cleanCard.catalogNumber || "").trim();
    const coverUrl = String(cleanCard.coverUrl || "").trim();

    db.prepare(
      `INSERT INTO personal_cards (id, user_id, title, artist, card_format, catalog_number, cover_url, card_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         artist = excluded.artist,
         card_format = excluded.card_format,
         catalog_number = excluded.catalog_number,
         cover_url = excluded.cover_url,
         card_json = excluded.card_json,
         updated_at = excluded.updated_at`
    ).run(cardId, userId, title, artist, cardFormat, catalogNumber, coverUrl, JSON.stringify(cleanCard), now);

    res.json({ ok: true, id: cardId, updatedAt: now });
  });

  app.post("/api/db/library/cards/batch", requireAuth, async (req: AuthRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.id;
    const cards = Array.isArray(req.body?.cards)
      ? (req.body.cards as Array<Record<string, unknown>>)
      : [];
    if (cards.length === 0) {
      res.json({ ok: true, count: 0 });
      return;
    }
    const stmt = db.prepare(
      `INSERT INTO personal_cards (id, user_id, title, artist, card_format, catalog_number, cover_url, card_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         artist = excluded.artist,
         card_format = excluded.card_format,
         catalog_number = excluded.catalog_number,
         cover_url = excluded.cover_url,
         card_json = excluded.card_json,
         updated_at = excluded.updated_at
       WHERE personal_cards.user_id = excluded.user_id`
    );
    let synced = 0;
    for (const rawCard of cards.slice(0, 200)) {
      if (!rawCard || typeof rawCard !== "object") continue;
      const cardId = String(rawCard.id || "").trim();
      if (!cardId) continue;
      const { card: cleanCard } = await externalizeCardDataUrls(rawCard, userId);
      const now = Number(cleanCard.updatedAt) || Date.now();
      stmt.run(
        cardId,
        userId,
        String(cleanCard.title || "").trim(),
        String(cleanCard.personnel || "").trim(),
        cleanCard.cardFormat === "cd" ? "cd" : "lp",
        String(cleanCard.catalogNumber || "").trim(),
        String(cleanCard.coverUrl || "").trim(),
        JSON.stringify(cleanCard),
        now
      );
      synced += 1;
    }
    res.json({ ok: true, count: synced });
  });

  app.delete("/api/db/library/cards/:id", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const cardId = String(req.params.id || "");
    const userId = req.authUser!.id;
    db.prepare("DELETE FROM personal_cards WHERE id = ? AND user_id = ?").run(cardId, userId);
    res.json({ ok: true, id: cardId });
  });

  app.patch("/api/db/notifications/:id/read", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const id = String(req.params.id || "");
    const userId = req.authUser!.id;
    if (req.authUser!.role === "admin") {
      db.prepare(
        "UPDATE notifications SET is_read = 1 WHERE id = ? AND (recipient_user_id = ? OR recipient_user_id = '__admins__')"
      ).run(id, userId);
    } else {
      db.prepare(
        "UPDATE notifications SET is_read = 1 WHERE id = ? AND recipient_user_id = ?"
      ).run(id, userId);
    }
    res.json({ ok: true });
  });

  app.post("/api/db/notifications/read-all", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.id;
    if (req.authUser!.role === "admin") {
      db.prepare(
        "UPDATE notifications SET is_read = 1 WHERE recipient_user_id = ? OR recipient_user_id = '__admins__'"
      ).run(userId);
    } else {
      db.prepare("UPDATE notifications SET is_read = 1 WHERE recipient_user_id = ?").run(
        userId
      );
    }
    res.json({ ok: true });
  });

  app.delete("/api/db/notifications/:id", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const id = String(req.params.id || "");
    const userId = req.authUser!.id;
    if (req.authUser!.role === "admin") {
      db.prepare(
        "DELETE FROM notifications WHERE id = ? AND (recipient_user_id = ? OR recipient_user_id = '__admins__')"
      ).run(id, userId);
    } else {
      db.prepare(
        "DELETE FROM notifications WHERE id = ? AND recipient_user_id = ?"
      ).run(id, userId);
    }
    res.json({ ok: true });
  });

  // ---------------- Admin Database Management Console API ----------------
  app.get("/api/admin/db/meta", requireAdmin, (_req: AuthRequest, res: Response) => {
    const stats = getDbStats();
    const tables = Object.entries(ADMIN_TABLE_SCHEMAS).map(([name, schema]) => ({
      name,
      label: schema.label,
      description: schema.description,
      primaryKey: schema.primaryKey,
      columns: schema.columns,
      readonlyColumns: schema.readonlyColumns ?? [],
      jsonColumns: schema.jsonColumns ?? [],
      allowCreate: schema.allowCreate,
      allowEdit: schema.allowEdit,
      allowDelete: schema.allowDelete,
      rowCount: stats.tables[name] ?? 0,
    }));
    res.json({
      ok: true,
      dbSizeBytes: stats.dbSizeBytes,
      uploadSizeBytes: stats.uploadSizeBytes,
      uploadFileCount: stats.uploadFileCount,
      cosEnabled: isCosConfigured(),
      cosPublicDomain: getCosPublicBaseUrl(),
      tables,
    });
  });

  app.get("/api/admin/db/tables/:table", requireAdmin, (req: AuthRequest, res: Response) => {
    const tableName = String(req.params.table || "");
    const schema = ADMIN_TABLE_SCHEMAS[tableName];
    if (!schema) {
      res.status(404).json({ error: "未知的数据表" });
      return;
    }
    const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
    const pageSize = Math.min(
      100,
      Math.max(10, Number.parseInt(String(req.query.pageSize || "20"), 10) || 20)
    );
    const search = String(req.query.q || "").trim();
    const db = getDb();

    let whereSql = "";
    const params: Array<string | number> = [];
    if (search && schema.searchColumns.length > 0) {
      const clauses = schema.searchColumns.map((col) => `CAST("${col}" AS TEXT) LIKE ?`);
      whereSql = `WHERE (${clauses.join(" OR ")})`;
      const pattern = `%${search}%`;
      for (let i = 0; i < schema.searchColumns.length; i++) {
        params.push(pattern);
      }
    }

    const totalRow = db
      .prepare(`SELECT COUNT(*) AS count FROM "${tableName}" ${whereSql}`)
      .get(...params) as { count: number } | undefined;
    const total = Number(totalRow?.count ?? 0);

    const colSql = schema.columns.map((c) => `"${c}"`).join(", ");
    const offset = (page - 1) * pageSize;
    const rows = db
      .prepare(
        `SELECT ${colSql} FROM "${tableName}" ${whereSql} ORDER BY ${schema.orderBy} LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset) as Array<Record<string, unknown>>;

    res.json({
      ok: true,
      table: tableName,
      total,
      page,
      pageSize,
      rows: rows.map((r) => sanitizeRecordForAdmin(schema, r)),
    });
  });

  app.post("/api/admin/db/tables/:table", requireAdmin, (req: AuthRequest, res: Response) => {
    const tableName = String(req.params.table || "");
    const schema = ADMIN_TABLE_SCHEMAS[tableName];
    if (!schema || !schema.allowCreate) {
      res.status(403).json({ error: "该数据表不支持直接新增记录" });
      return;
    }
    const payload = req.body?.data;
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "缺少写入字段数据" });
      return;
    }

    const record = payload as Record<string, unknown>;
    const insertCols: string[] = [];
    const insertVals: Array<string | number | null> = [];
    const nullableSet = new Set(schema.nullableColumns ?? []);
    const integerSet = new Set(schema.integerColumns ?? []);
    const now = Date.now();

    for (const col of schema.columns) {
      if (col === "id" && !record[col] && schema.primaryKey.includes("id")) {
        insertCols.push(col);
        insertVals.push(`${tableName}-${now}-${crypto.randomBytes(3).toString("hex")}`);
        continue;
      }
      if (!(col in record)) continue;
      let val = record[col];
      if (schema.jsonColumns?.includes(col) && typeof val === "string" && val.trim()) {
        try {
          JSON.parse(val);
        } catch {
          res.status(400).json({ error: `字段 ${col} 不是合法的 JSON 格式` });
          return;
        }
      }
      const isNullable = nullableSet.has(col);
      const isInteger = integerSet.has(col);
      const isEmpty = val === undefined || val === null || (typeof val === "string" && val.trim() === "");

      if (isEmpty) {
        if (isNullable) {
          val = null;
        } else if (isInteger) {
          val = col === "is_read" ? 0 : col.endsWith("_at") ? now : 0;
        } else {
          val = "";
        }
      } else if (typeof val === "boolean") {
        val = val ? 1 : 0;
      } else if (isInteger) {
        const parsed = Number(val);
        if (!Number.isFinite(parsed)) {
          res.status(400).json({ error: `字段 ${col} 必须为有效整数` });
          return;
        }
        val = Math.trunc(parsed);
      } else if (typeof val === "object" && val !== null) {
        val = JSON.stringify(val);
      } else {
        val = String(val);
      }

      insertCols.push(col);
      insertVals.push(val as string | number | null);
    }

    if (insertCols.length === 0) {
      res.status(400).json({ error: "没有可写入的有效字段" });
      return;
    }

    try {
      const colSql = insertCols.map((c) => `"${c}"`).join(", ");
      const qs = insertCols.map(() => "?").join(", ");
      getDb()
        .prepare(`INSERT INTO "${tableName}" (${colSql}) VALUES (${qs})`)
        .run(...insertVals);
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "新增记录失败",
      });
    }
  });

  app.patch("/api/admin/db/tables/:table", requireAdmin, (req: AuthRequest, res: Response) => {
    const tableName = String(req.params.table || "");
    const schema = ADMIN_TABLE_SCHEMAS[tableName];
    if (!schema || !schema.allowEdit) {
      res.status(403).json({ error: "该数据表不支持编辑" });
      return;
    }
    const pkValues = req.body?.pk as Record<string, unknown> | undefined;
    const patch = req.body?.data as Record<string, unknown> | undefined;
    if (!pkValues || typeof pkValues !== "object" || !patch || typeof patch !== "object") {
      res.status(400).json({ error: "缺少主键或更新字段" });
      return;
    }

    const whereClauses: string[] = [];
    const whereParams: Array<string | number> = [];
    for (const pk of schema.primaryKey) {
      const v = pkValues[pk];
      if (v === undefined || v === null || v === "") {
        res.status(400).json({ error: `缺少主键字段 ${pk}` });
        return;
      }
      whereClauses.push(`"${pk}" = ?`);
      whereParams.push(typeof v === "number" ? v : String(v));
    }

    const setClauses: string[] = [];
    const setParams: Array<string | number | null> = [];
    const readonlySet = new Set(schema.readonlyColumns ?? []);
    const pkSet = new Set(schema.primaryKey);
    const nullableSet = new Set(schema.nullableColumns ?? []);
    const integerSet = new Set(schema.integerColumns ?? []);

    for (const col of schema.columns) {
      if (pkSet.has(col) || readonlySet.has(col) || !(col in patch)) continue;
      let val = patch[col];
      if (val === undefined) continue;
      if (schema.jsonColumns?.includes(col) && typeof val === "string" && val.trim()) {
        try {
          JSON.parse(val);
        } catch {
          res.status(400).json({ error: `字段 ${col} 不是合法的 JSON 格式` });
          return;
        }
      }
      const isNullable = nullableSet.has(col);
      const isInteger = integerSet.has(col);
      const isEmpty = val === null || (typeof val === "string" && val.trim() === "");

      if (isEmpty) {
        if (isNullable) {
          val = null;
        } else if (isInteger) {
          res.status(400).json({ error: `字段 ${col} 不能为空且必须为整数` });
          return;
        } else {
          val = "";
        }
      } else if (typeof val === "boolean") {
        val = val ? 1 : 0;
      } else if (isInteger) {
        const parsed = Number(val);
        if (!Number.isFinite(parsed)) {
          res.status(400).json({ error: `字段 ${col} 必须为有效整数` });
          return;
        }
        val = Math.trunc(parsed);
      } else if (typeof val === "object" && val !== null) {
        val = JSON.stringify(val);
      } else {
        val = String(val);
      }

      setClauses.push(`"${col}" = ?`);
      setParams.push((val as string | number | null) ?? null);
    }

    if (setClauses.length === 0) {
      res.status(400).json({ error: "没有需要更新的可编辑字段" });
      return;
    }

    try {
      const result = getDb()
        .prepare(
          `UPDATE "${tableName}" SET ${setClauses.join(", ")} WHERE ${whereClauses.join(" AND ")}`
        )
        .run(...setParams, ...whereParams);
      if (Number(result.changes) === 0) {
        res.status(404).json({ error: "未找到对应记录" });
        return;
      }
      res.json({ ok: true, changes: Number(result.changes) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "更新失败",
      });
    }
  });

  app.delete("/api/admin/db/tables/:table", requireAdmin, async (req: AuthRequest, res: Response) => {
    const tableName = String(req.params.table || "");
    const schema = ADMIN_TABLE_SCHEMAS[tableName];
    if (!schema || !schema.allowDelete) {
      res.status(403).json({ error: "该数据表不支持删除" });
      return;
    }
    const pkValues = req.body?.pk as Record<string, unknown> | undefined;
    if (!pkValues || typeof pkValues !== "object") {
      res.status(400).json({ error: "缺少主键参数" });
      return;
    }

    const whereClauses: string[] = [];
    const whereParams: Array<string | number> = [];
    for (const pk of schema.primaryKey) {
      const v = pkValues[pk];
      if (v === undefined || v === null || v === "") {
        res.status(400).json({ error: `缺少主键字段 ${pk}` });
        return;
      }
      whereClauses.push(`"${pk}" = ?`);
      whereParams.push(typeof v === "number" ? v : String(v));
    }

    const db = getDb();
    // Prevent deleting the currently signed-in admin account from UI
    if (tableName === "users" && String(pkValues.id) === req.authUser!.id) {
      res.status(400).json({ error: "不能删除当前正在登录的管理员账户" });
      return;
    }

    let mediaToRemove: { category: string; filename: string; public_url: string } | undefined;
    if (tableName === "media_files") {
      mediaToRemove = db
        .prepare("SELECT category, filename, public_url FROM media_files WHERE id = ?")
        .get(String(pkValues.id)) as
        | { category: string; filename: string; public_url: string }
        | undefined;
    }

    try {
      const result = db
        .prepare(
          `DELETE FROM "${tableName}" WHERE ${whereClauses.join(" AND ")}`
        )
        .run(...whereParams);
      if (mediaToRemove) {
        const safePath = resolveSafeUploadPath(
          mediaToRemove.category,
          mediaToRemove.filename
        );
        if (safePath && fs.existsSync(safePath)) {
          fs.unlinkSync(safePath);
        }
        if (isCosConfigured() && mediaToRemove.public_url) {
          await deleteObjectFromCos(mediaToRemove.public_url);
        }
      }
      res.json({ ok: true, changes: Number(result.changes) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "删除失败",
      });
    }
  });

  app.post("/api/admin/db/cleanup-sessions", requireAdmin, (_req: AuthRequest, res: Response) => {
    const db = getDb();
    const result = db
      .prepare("DELETE FROM sessions WHERE expires_at < ?")
      .run(Date.now());
    try {
      db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // ignore if busy
    }
    res.json({ ok: true, removed: Number(result.changes) });
  });

  app.post("/api/admin/db/optimize", requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const db = getDb();
      const beforeBytes = getDbStats().dbSizeBytes;
      let extractedImages = 0;
      let migratedToCos = 0;
      const cosActive = isCosConfigured();
      const localToCosCache = new Map<string, string>();

      // 1. Externalize legacy Base64 avatars & migrate local /uploads avatars to COS
      const userRows = db
        .prepare(
          cosActive
            ? "SELECT id, avatar_url FROM users WHERE avatar_url LIKE 'data:image/%' OR avatar_url LIKE '/uploads/%'"
            : "SELECT id, avatar_url FROM users WHERE avatar_url LIKE 'data:image/%'"
        )
        .all() as Array<{ id: string; avatar_url: string }>;
      for (const u of userRows) {
        if (u.avatar_url.startsWith("data:image/")) {
          const saved = await persistDataUrlMedia("avatars", u.avatar_url, u.id);
          if (saved) {
            db.prepare("UPDATE users SET avatar_url = ? WHERE id = ?").run(saved.url, u.id);
            if (saved.extracted) extractedImages += 1;
          }
        } else if (cosActive && u.avatar_url.startsWith("/uploads/")) {
          const cosUrl = await migrateLocalUploadUrlToCos(u.avatar_url, u.id, localToCosCache);
          if (cosUrl) {
            db.prepare("UPDATE users SET avatar_url = ? WHERE id = ?").run(cosUrl, u.id);
            migratedToCos += 1;
          }
        }
      }

      // 2. Externalize legacy Base64 & migrate local /uploads images inside personal_cards
      const personalRows = db
        .prepare(
          cosActive
            ? "SELECT id, user_id, card_json FROM personal_cards WHERE card_json LIKE '%data:image/%' OR cover_url LIKE 'data:image/%' OR card_json LIKE '%/uploads/%' OR cover_url LIKE '/uploads/%'"
            : "SELECT id, user_id, card_json FROM personal_cards WHERE card_json LIKE '%data:image/%' OR cover_url LIKE 'data:image/%'"
        )
        .all() as Array<{ id: string; user_id: string; card_json: string }>;
      for (const r of personalRows) {
        const parsed = safeJsonParse(r.card_json, null) as Record<string, unknown> | null;
        if (!parsed) continue;
        const out = await externalizeCardDataUrls(parsed, r.user_id, {
          migrateLocalUploadsToCos: cosActive,
          localToCosCache,
        });
        if (out.changed) {
          db.prepare("UPDATE personal_cards SET cover_url = ?, card_json = ? WHERE id = ?").run(
            String(out.card.coverUrl || "").trim(),
            JSON.stringify(out.card),
            r.id
          );
          extractedImages += out.extractedCount;
          migratedToCos += out.migratedCount;
        }
      }

      // 3. Externalize legacy Base64 & migrate local /uploads images inside community_cards
      const commRows = db
        .prepare(
          cosActive
            ? "SELECT id, author_id, card_json FROM community_cards WHERE card_json LIKE '%data:image/%' OR cover_url LIKE 'data:image/%' OR card_json LIKE '%/uploads/%' OR cover_url LIKE '/uploads/%'"
            : "SELECT id, author_id, card_json FROM community_cards WHERE card_json LIKE '%data:image/%' OR cover_url LIKE 'data:image/%'"
        )
        .all() as Array<{ id: string; author_id: string; card_json: string }>;
      for (const r of commRows) {
        const parsed = safeJsonParse(r.card_json, null) as Record<string, unknown> | null;
        if (!parsed) continue;
        const out = await externalizeCardDataUrls(parsed, r.author_id || "", {
          migrateLocalUploadsToCos: cosActive,
          localToCosCache,
        });
        if (out.changed) {
          db.prepare("UPDATE community_cards SET cover_url = ?, card_json = ? WHERE id = ?").run(
            String(out.card.coverUrl || "").trim(),
            JSON.stringify(out.card),
            r.id
          );
          extractedImages += out.extractedCount;
          migratedToCos += out.migratedCount;
        }
      }

      // 4. Externalize legacy Base64 & migrate local /uploads images inside notifications.related_card_json
      const notifRows = db
        .prepare(
          cosActive
            ? "SELECT id, recipient_user_id, related_card_json FROM notifications WHERE related_card_json LIKE '%data:image/%' OR related_card_json LIKE '%/uploads/%'"
            : "SELECT id, recipient_user_id, related_card_json FROM notifications WHERE related_card_json LIKE '%data:image/%'"
        )
        .all() as Array<{ id: string; recipient_user_id: string; related_card_json: string }>;
      for (const r of notifRows) {
        const parsed = safeJsonParse(r.related_card_json, null) as Record<string, unknown> | null;
        if (!parsed) continue;
        const out = await externalizeCardDataUrls(parsed, r.recipient_user_id || "", {
          migrateLocalUploadsToCos: cosActive,
          localToCosCache,
        });
        if (out.changed) {
          db.prepare("UPDATE notifications SET related_card_json = ? WHERE id = ?").run(
            JSON.stringify(out.card),
            r.id
          );
          extractedImages += out.extractedCount;
          migratedToCos += out.migratedCount;
        }
      }

      // 5. Clean up local files that were successfully migrated to COS
      if (cosActive && localToCosCache.size > 0) {
        for (const localUrl of localToCosCache.keys()) {
          const m = localUrl.match(/^\/uploads\/(covers|more-albums|avatars)\/([a-zA-Z0-9._-]+)$/);
          if (!m) continue;
          const localPath = resolveSafeUploadPath(m[1], m[2]);
          if (localPath && fs.existsSync(localPath)) {
            try {
              fs.unlinkSync(localPath);
            } catch {
              // ignore unlink error
            }
          }
        }
      }

      // 6. Reclaim WAL & freed SQLite pages
      db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
      db.exec("VACUUM;");
      db.exec("PRAGMA wal_checkpoint(TRUNCATE);");

      const afterBytes = getDbStats().dbSizeBytes;
      res.json({
        ok: true,
        beforeBytes,
        afterBytes,
        extractedImages,
        migratedToCos,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "数据库优化失败",
      });
    }
  });

  app.get("/api/admin/db/backup", requireAdmin, (_req: AuthRequest, res: Response) => {
    try {
      const backupPath = createConsistentBackupFile();
      const filename = path.basename(backupPath);
      res.download(backupPath, filename, () => {
        // Keep only the generated snapshot temporarily or clean right after download
        try {
          if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
        } catch {
          // ignore
        }
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "生成数据库备份失败",
      });
    }
  });

  // ---------------- Version Updates & Markdown Release Notes API ----------------
  const mapReleaseRow = (r: Record<string, unknown>) => ({
    id: String(r.id || ""),
    version: String(r.version || ""),
    title: String(r.title || ""),
    summary: String(r.summary || ""),
    contentMd: String(r.content_md || ""),
    authorId: String(r.author_id || ""),
    authorName: String(r.author_name || "管理员"),
    publishedAt: Number(r.published_at || 0),
    updatedAt: Number(r.updated_at || 0),
  });

  app.get("/api/db/releases/latest", (_req: Request, res: Response) => {
    const db = getDb();
    const row = db
      .prepare("SELECT * FROM version_updates ORDER BY published_at DESC, updated_at DESC LIMIT 1")
      .get() as Record<string, unknown> | undefined;
    res.json({
      ok: true,
      release: row ? mapReleaseRow(row) : null,
    });
  });

  app.get("/api/db/releases", (_req: Request, res: Response) => {
    const db = getDb();
    const rows = db
      .prepare("SELECT * FROM version_updates ORDER BY published_at DESC, updated_at DESC LIMIT 50")
      .all() as Array<Record<string, unknown>>;
    res.json({
      ok: true,
      releases: rows.map(mapReleaseRow),
    });
  });

  app.post("/api/admin/releases", requireAdmin, (req: AuthRequest, res: Response) => {
    const version = String(req.body?.version || "").trim().slice(0, 40);
    const title = String(req.body?.title || "").trim().slice(0, 120);
    const summaryRaw = String(req.body?.summary || "").trim().slice(0, 400);
    const contentMd = String(req.body?.contentMd || "")
      .replace(/\r\n?/g, "\n")
      .slice(0, 40000);

    if (!version) {
      res.status(400).json({ error: "请填写版本号（例如 v2.4.1）" });
      return;
    }
    if (!title) {
      res.status(400).json({ error: "请填写更新标题" });
      return;
    }
    if (!contentMd.trim()) {
      res.status(400).json({ error: "请填写 Markdown 更新详情正文" });
      return;
    }

    const summary =
      summaryRaw ||
      contentMd
        .replace(/[#>*`[\]()\-_]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120);

    const now = Date.now();
    const id = `rel-${now}-${crypto.randomBytes(3).toString("hex")}`;
    const authorName = (req.authUser!.nickname || req.authUser!.username || "管理员").trim();
    const db = getDb();
    db.prepare(
      `INSERT INTO version_updates
       (id, version, title, summary, content_md, author_id, author_name, published_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, version, title, summary, contentMd, req.authUser!.id, authorName, now, now);

    const created = db
      .prepare("SELECT * FROM version_updates WHERE id = ?")
      .get(id) as Record<string, unknown>;
    res.status(201).json({ ok: true, release: mapReleaseRow(created) });
  });

  app.patch("/api/admin/releases/:id", requireAdmin, (req: AuthRequest, res: Response) => {
    const id = String(req.params.id || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少更新记录 ID" });
      return;
    }
    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM version_updates WHERE id = ?")
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: "未找到对应的版本更新文章" });
      return;
    }

    const version = String(req.body?.version ?? existing.version ?? "").trim().slice(0, 40);
    const title = String(req.body?.title ?? existing.title ?? "").trim().slice(0, 120);
    const summaryRaw = String(req.body?.summary ?? existing.summary ?? "").trim().slice(0, 400);
    const contentMd = String(req.body?.contentMd ?? existing.content_md ?? "")
      .replace(/\r\n?/g, "\n")
      .slice(0, 40000);

    if (!version || !title || !contentMd.trim()) {
      res.status(400).json({ error: "版本号、更新标题与 Markdown 正文不能为空" });
      return;
    }
    const summary =
      summaryRaw ||
      contentMd
        .replace(/[#>*`[\]()\-_]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120);

    const now = Date.now();
    db.prepare(
      `UPDATE version_updates
       SET version = ?, title = ?, summary = ?, content_md = ?, updated_at = ?
       WHERE id = ?`
    ).run(version, title, summary, contentMd, now, id);

    const updated = db
      .prepare("SELECT * FROM version_updates WHERE id = ?")
      .get(id) as Record<string, unknown>;
    res.json({ ok: true, release: mapReleaseRow(updated) });
  });

  app.delete("/api/admin/releases/:id", requireAdmin, (req: AuthRequest, res: Response) => {
    const id = String(req.params.id || "").trim();
    if (!id) {
      res.status(400).json({ error: "缺少更新记录 ID" });
      return;
    }
    const db = getDb();
    const result = db.prepare("DELETE FROM version_updates WHERE id = ?").run(id);
    if (Number(result.changes) === 0) {
      res.status(404).json({ error: "未找到对应的版本更新文章" });
      return;
    }
    res.json({ ok: true, id });
  });

  app.get("/api/admin/wecom/status", requireAdmin, (_req: AuthRequest, res: Response) => {
    res.json({ ok: true, status: getWeComSafeStatus() });
  });

  app.post("/api/admin/wecom/test", requireAdmin, async (req: AuthRequest, res: Response) => {
    const status = getWeComSafeStatus();
    if (!status.configured) {
      res.status(400).json({
        error: `服务端尚未配置企业微信环境变量（缺少：${status.missingFields.join("、")}）`,
      });
      return;
    }
    const adminName = (req.authUser!.nickname || req.authUser!.username || "管理员").trim();
    try {
      await sendWeComTestNotification({
        adminName,
        siteUrl: resolvePublicAppUrl(),
      });
      res.json({
        ok: true,
        message: "测试通知已推送至企业微信，请查看微信或企业微信通知提醒",
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "企业微信通知推送失败",
      });
    }
  });
}
