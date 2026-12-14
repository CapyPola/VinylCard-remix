import type { Express, NextFunction, Request, Response } from "express";
import crypto from "node:crypto";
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

const SESSION_COOKIE_NAME = "vc_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

const ALLOWED_IMAGE_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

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
    searchColumns: ["id", "category", "filename", "uploaded_by"],
    orderBy: "created_at DESC",
    allowCreate: false,
    allowEdit: false,
    allowDelete: true,
  },
  sessions: {
    label: "登录会话",
    description: "当前有效的用户登录令牌哈希与过期时间",
    primaryKey: ["token_hash"],
    columns: ["token_hash", "user_id", "created_at", "expires_at"],
    readonlyColumns: ["token_hash", "user_id", "created_at", "expires_at"],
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
  app.use("/api/admin/db", (req: Request, res: Response, next: NextFunction) => {
    if (!isSameOriginMutationAllowed(req)) {
      res.status(403).json({ error: "跨站请求已被拒绝" });
      return;
    }
    next();
  });

  app.use("/api/db", attachAuth);
  app.use("/api/admin/db", attachAuth);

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
    const email = String(req.body?.email || "").trim();
    const password = String(req.body?.password || "");

    if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) {
      res.status(400).json({ error: "用户名需为 3-24 位字母、数字或下划线" });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: "管理员密码长度至少需要 6 位" });
      return;
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get(username) as { id: string } | undefined;
    if (existing) {
      res.status(409).json({ error: "该用户名已存在" });
      return;
    }

    const now = Date.now();
    const id = `user-admin-${now}`;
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
      `INSERT OR REPLACE INTO system_meta (key, value, updated_at) VALUES ('admin_claimed_at', ?, ?)`
    ).run(String(now), now);

    const { token } = createSessionForUser(id);
    setSessionCookie(req, res, token);
    const loaded = loadUserWithPrefs(id);
    res.status(201).json({ ok: true, user: loaded?.profile ?? null });
  });

  // ---------------- Authentication Routes ----------------
  app.get("/api/db/auth/me", (req: AuthRequest, res: Response) => {
    res.json({ ok: true, user: req.authUser ?? null });
  });

  app.post("/api/db/auth/register", (req: Request, res: Response) => {
    const username = String(req.body?.username || "").trim();
    const nickname = String(req.body?.nickname || username).trim() || username;
    const email = String(req.body?.email || "").trim();
    const password = String(req.body?.password || "");

    if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) {
      res.status(400).json({ error: "用户名需为 3-24 位字母、数字或下划线" });
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: "邮箱格式不正确" });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: "密码长度至少需要 6 位" });
      return;
    }

    const db = getDb();
    const dupUser = db
      .prepare("SELECT id FROM users WHERE username = ?")
      .get(username) as { id: string } | undefined;
    if (dupUser) {
      res.status(409).json({ error: "该用户名已被注册" });
      return;
    }
    if (email) {
      const dupEmail = db
        .prepare("SELECT id FROM users WHERE email = ?")
        .get(email) as { id: string } | undefined;
      if (dupEmail) {
        res.status(409).json({ error: "该邮箱已被注册" });
        return;
      }
    }

    const now = Date.now();
    const id = `user-${now}-${crypto.randomBytes(3).toString("hex")}`;
    db.prepare(
      `INSERT INTO users (id, username, nickname, email, bio, avatar_url, role, title_tier, password_hash, created_at, last_login_at)
       VALUES (?, ?, ?, ?, '', '', 'member', 'member', ?, ?, ?)`
    ).run(id, username, nickname, email, hashPassword(password), now, now);
    db.prepare(
      `INSERT INTO user_preferences (user_id, default_format, default_paper_stock, auto_sync_archive, public_profile, updated_at)
       VALUES (?, 'lp', 'crisp-white', 1, 1, ?)`
    ).run(id, now);

    const { token } = createSessionForUser(id);
    setSessionCookie(req, res, token);
    const loaded = loadUserWithPrefs(id);
    res.status(201).json({ ok: true, user: loaded?.profile ?? null });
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
      .prepare("SELECT * FROM users WHERE username = ? OR (email != '' AND email = ?)")
      .get(identifier, identifier) as DbUserRow | undefined;

    // If ADMIN_PASSWORD is set via env, allow env-backed admin login & sync hash safely
    if (
      envAdminPassword &&
      identifier.toLowerCase() === envAdminUsername.toLowerCase() &&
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

  app.patch("/api/db/auth/profile", requireAuth, (req: AuthRequest, res: Response) => {
    const userId = req.authUser!.id;
    const db = getDb();
    const nickname =
      typeof req.body?.nickname === "string" ? req.body.nickname.trim().slice(0, 40) : null;
    const email =
      typeof req.body?.email === "string" ? req.body.email.trim().slice(0, 120) : null;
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

    if (email !== null && email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: "邮箱格式不正确" });
      return;
    }

    const current = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as unknown as DbUserRow;
    db.prepare(
      `UPDATE users SET nickname = ?, email = ?, bio = ?, avatar_url = ? WHERE id = ?`
    ).run(
      nickname ?? current.nickname,
      email ?? current.email,
      bio ?? current.bio,
      avatarUrl ?? current.avatar_url,
      userId
    );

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
    if (newPassword.length < 6) {
      res.status(400).json({ error: "新密码长度至少需要 6 位" });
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

  // ---------------- Media Upload API (Local Disk, Ready for COS Migration) ----------------
  app.post("/api/db/media/upload", requireAuth, (req: AuthRequest, res: Response) => {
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
    const destPath = resolveSafeUploadPath(category, filename);
    if (!destPath) {
      res.status(400).json({ error: "非法文件路径" });
      return;
    }

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, buffer);
    const publicUrl = `/uploads/${category}/${filename}`;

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
      sizeBytes: buffer.length,
      mimeType: mime,
    });
  });

  // ---------------- Community & Library API ----------------
  app.get("/api/db/community/cards", (_req: Request, res: Response) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM community_cards WHERE review_status = 'approved' ORDER BY published_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const entries = rows.map((r) => ({
      id: r.id,
      authorId: r.author_id || undefined,
      authorName: r.author_name,
      authorTitleTier: r.author_title_tier,
      sourceCardId: r.source_card_id || undefined,
      publishedAt: Number(r.published_at),
      reviewStatus: r.review_status,
      reviewNote: r.review_note || undefined,
      reviewedAt: r.reviewed_at ? Number(r.reviewed_at) : undefined,
      duplicateOfEntryId: r.duplicate_of_entry_id || undefined,
      duplicateCatalogNumber: r.duplicate_catalog_number || undefined,
      card: sanitizeCardForCommunityServer(
        (safeJsonParse(r.card_json, {}) as Record<string, unknown>) || {}
      ),
    }));

    res.json({ ok: true, entries });
  });

  app.post("/api/db/community/cards", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const rawCard = req.body?.card;
    if (!rawCard || typeof rawCard !== "object") {
      res.status(400).json({ error: "缺少卡片数据" });
      return;
    }
    const cleanCard = sanitizeCardForCommunityServer(rawCard as Record<string, unknown>);
    const catalogNumber = String(cleanCard.catalogNumber || "").trim();
    const normCat = catalogNumber.replace(/\s+/g, "").toUpperCase();
    const now = Date.now();
    const id = `community-user-${req.authUser!.id}-${now}-${crypto
      .randomBytes(2)
      .toString("hex")}`;

    let duplicateEntry: { id: string; catalog_number: string } | undefined;
    if (normCat) {
      duplicateEntry = db
        .prepare(
          `SELECT id, catalog_number FROM community_cards
           WHERE UPPER(REPLACE(catalog_number, ' ', '')) = ? LIMIT 1`
        )
        .get(normCat) as { id: string; catalog_number: string } | undefined;
    }

    const reviewStatus = duplicateEntry ? "pending" : "approved";
    const title = String(cleanCard.title || "").trim();
    const artist = String(cleanCard.personnel || "").trim();
    const cardFormat = cleanCard.cardFormat === "cd" ? "cd" : "lp";
    const coverUrl = String(cleanCard.coverUrl || "").trim();

    db.prepare(
      `INSERT INTO community_cards
       (id, author_id, author_name, author_title_tier, source_card_id, title, artist, card_format, catalog_number, cover_url, card_json, review_status, review_note, duplicate_of_entry_id, duplicate_catalog_number, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?)`
    ).run(
      id,
      req.authUser!.id,
      req.authUser!.nickname || req.authUser!.username,
      req.authUser!.titleTier,
      String(req.body?.sourceCardId || cleanCard.id || ""),
      title,
      artist,
      cardFormat,
      catalogNumber,
      coverUrl,
      JSON.stringify(cleanCard),
      reviewStatus,
      duplicateEntry?.id ?? null,
      duplicateEntry?.catalog_number ?? (catalogNumber || null),
      now
    );

    res.status(201).json({
      ok: true,
      id,
      reviewStatus,
      duplicateOfEntryId: duplicateEntry?.id ?? null,
      card: cleanCard,
    });
  });

  app.get("/api/db/library/me", requireAuth, (req: AuthRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.id;
    const personalRows = db
      .prepare("SELECT card_json FROM personal_cards WHERE user_id = ? ORDER BY updated_at DESC")
      .all(userId) as Array<{ card_json: string }>;
    const favRows = db
      .prepare("SELECT entry_id, created_at FROM community_favorites WHERE user_id = ? ORDER BY created_at DESC")
      .all(userId) as Array<{ entry_id: string; created_at: number }>;
    const uploadRows = db
      .prepare("SELECT * FROM community_cards WHERE author_id = ? ORDER BY published_at DESC")
      .all(userId) as Array<Record<string, unknown>>;

    res.json({
      ok: true,
      personalCards: personalRows.map((r) => safeJsonParse(r.card_json, {})),
      favoriteEntryIds: favRows.map((r) => r.entry_id),
      myUploads: uploadRows.map((r) => ({
        id: r.id,
        reviewStatus: r.review_status,
        reviewNote: r.review_note,
        publishedAt: Number(r.published_at),
        card: sanitizeCardForCommunityServer(
          (safeJsonParse(r.card_json, {}) as Record<string, unknown>) || {}
        ),
      })),
    });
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

    for (const col of schema.columns) {
      if (col === "id" && !record[col] && schema.primaryKey.includes("id")) {
        insertCols.push(col);
        insertVals.push(`${tableName}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`);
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
      if (val === undefined || val === "") {
        val = null;
      } else if (typeof val === "boolean") {
        val = val ? 1 : 0;
      } else if (typeof val === "object" && val !== null) {
        val = JSON.stringify(val);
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

    for (const col of schema.columns) {
      if (pkSet.has(col) || readonlySet.has(col) || !(col in patch)) continue;
      let val = patch[col];
      if (schema.jsonColumns?.includes(col) && typeof val === "string" && val.trim()) {
        try {
          JSON.parse(val);
        } catch {
          res.status(400).json({ error: `字段 ${col} 不是合法的 JSON 格式` });
          return;
        }
      }
      if (val === undefined) continue;
      if (typeof val === "boolean") {
        val = val ? 1 : 0;
      } else if (typeof val === "object" && val !== null) {
        val = JSON.stringify(val);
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

  app.delete("/api/admin/db/tables/:table", requireAdmin, (req: AuthRequest, res: Response) => {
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

    let mediaToRemove: { category: string; filename: string } | undefined;
    if (tableName === "media_files") {
      mediaToRemove = db
        .prepare("SELECT category, filename FROM media_files WHERE id = ?")
        .get(String(pkValues.id)) as { category: string; filename: string } | undefined;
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
      }
      res.json({ ok: true, changes: Number(result.changes) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "删除失败",
      });
    }
  });

  app.post("/api/admin/db/cleanup-sessions", requireAdmin, (_req: AuthRequest, res: Response) => {
    const result = getDb()
      .prepare("DELETE FROM sessions WHERE expires_at < ?")
      .run(Date.now());
    res.json({ ok: true, removed: Number(result.changes) });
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
}
