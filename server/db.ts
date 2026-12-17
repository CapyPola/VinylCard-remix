import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export const DATA_DIR = path.resolve(process.cwd(), "data");
export const UPLOAD_ROOT = path.resolve(DATA_DIR, "uploads");
export const DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.resolve(DATA_DIR, "vinylcard.db");

export const UPLOAD_CATEGORIES = ["covers", "more-albums", "avatars"] as const;
export type UploadCategory = (typeof UPLOAD_CATEGORIES)[number];

let dbInstance: DatabaseSync | null = null;

export function ensureDataDirs(): void {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
  for (const cat of UPLOAD_CATEGORIES) {
    fs.mkdirSync(path.join(UPLOAD_ROOT, cat), { recursive: true });
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  ensureDataDirs();
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  runMigrations(db);
  dbInstance = db;
  return db;
}

function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      nickname TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
      bio TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'member',
      title_tier TEXT NOT NULL DEFAULT 'member',
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_login_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deleted_community_ids (
      entry_id TEXT PRIMARY KEY,
      deleted_by TEXT NOT NULL DEFAULT '',
      deleted_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY,
      default_format TEXT NOT NULL DEFAULT 'lp',
      default_paper_stock TEXT NOT NULL DEFAULT 'crisp-white',
      auto_sync_archive INTEGER NOT NULL DEFAULT 1,
      public_profile INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS personal_cards (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      artist TEXT NOT NULL DEFAULT '',
      card_format TEXT NOT NULL DEFAULT 'lp',
      catalog_number TEXT NOT NULL DEFAULT '',
      cover_url TEXT NOT NULL DEFAULT '',
      card_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_personal_cards_user ON personal_cards(user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS community_cards (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL DEFAULT '',
      author_name TEXT NOT NULL DEFAULT '',
      author_title_tier TEXT NOT NULL DEFAULT 'member',
      source_card_id TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      artist TEXT NOT NULL DEFAULT '',
      card_format TEXT NOT NULL DEFAULT 'lp',
      catalog_number TEXT NOT NULL DEFAULT '',
      cover_url TEXT NOT NULL DEFAULT '',
      card_json TEXT NOT NULL,
      review_status TEXT NOT NULL DEFAULT 'approved',
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_at INTEGER,
      duplicate_of_entry_id TEXT,
      duplicate_catalog_number TEXT,
      published_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_community_cards_status ON community_cards(review_status, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_community_cards_catalog ON community_cards(catalog_number);

    CREATE TABLE IF NOT EXISTS community_favorites (
      user_id TEXT NOT NULL,
      entry_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, entry_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS community_supplements (
      id TEXT PRIMARY KEY,
      entry_id TEXT NOT NULL,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      author_id TEXT NOT NULL DEFAULT '',
      author_name TEXT NOT NULL DEFAULT '',
      author_title_tier TEXT NOT NULL DEFAULT 'member',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_supplements_entry ON community_supplements(entry_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      subject TEXT NOT NULL,
      preview_text TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      sender_name TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      related_entry_id TEXT,
      related_card_json TEXT,
      applicant_user_id TEXT,
      applicant_name TEXT,
      duplicate_of_entry_id TEXT,
      duplicate_catalog_number TEXT,
      review_note TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS media_files (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      filename TEXT NOT NULL,
      public_url TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      uploaded_by TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_media_files_category ON media_files(category, created_at DESC);

    CREATE TABLE IF NOT EXISTS version_updates (
      id TEXT PRIMARY KEY,
      version TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      content_md TEXT NOT NULL DEFAULT '',
      author_id TEXT NOT NULL DEFAULT '',
      author_name TEXT NOT NULL DEFAULT '',
      published_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_version_updates_published ON version_updates(published_at DESC);

    CREATE TABLE IF NOT EXISTS password_reset_codes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_password_reset_email ON password_reset_codes(LOWER(email), created_at DESC);

    CREATE TABLE IF NOT EXISTS registration_email_codes (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_registration_email_codes_email ON registration_email_codes(LOWER(email), created_at DESC);
  `);

  const releaseCountRow = db
    .prepare("SELECT COUNT(*) AS count FROM version_updates")
    .get() as { count: number } | undefined;
  if (Number(releaseCountRow?.count ?? 0) === 0) {
    const seededAt = Date.now();
    db.prepare(
      `INSERT INTO version_updates
       (id, version, title, summary, content_md, author_id, author_name, published_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "rel-v2-4-0",
      "v2.4.0",
      "排版对齐升级、版本更新系统与双端渲染一致性优化",
      "支持默认两端对齐与流体切换动效、版本更新说明 Markdown 专栏及后台发布、优化移动端缩放与导出 1:1 一致性。",
      [
        "### 核心功能更新",
        "- **文字排版与对齐升级**：除「曲目列表」与「更多专辑」保持左对齐、「顶脊」保持居中外，其余文字模块默认采用两端对齐，并配备丝滑粘性流体切换动效。",
        "- **预览与导出 1:1 一致**：统一桌面端与移动端预览排版测量及无损导出路径，避免行尾标点孤立占行，导出成品与预览所见即所得。",
        "- **版本更新公告系统**：支持管理员在后台使用 Markdown 撰写与发布版本更新日志，成员可随时点击「版本更新说明」查看详细更新内容。",
        "- **邮件与社区体验优化**：优化管理员审核邮件未读去重逻辑，并修复移动端放大视图控制栏收起状态显示问题。",
        "",
        "> 提示：管理员可在个人中心「版本更新」页签发布新版本文章，更新前所有成员均可随时查阅最新公告。",
      ].join("\n"),
      "system",
      "CapyPola",
      seededAt,
      seededAt
    );
  }

  const safeIndexes = [
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower_unique ON users(LOWER(username))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_nickname_lower_unique ON users(LOWER(nickname))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_unique ON users(LOWER(email)) WHERE TRIM(email) != ''`,
  ];
  for (const sql of safeIndexes) {
    try {
      db.exec(sql);
    } catch {
      // Ignore if legacy rows have collisions; API routes still enforce uniqueness strictly.
    }
  }
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  if (!stored || !plain) return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actual = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function filterNonCustomModuleIdsServer(raw: unknown): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.filter((id) => typeof id !== "string" || !id.startsWith("custom:"));
}

function filterNonCustomModuleMapServer(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k.startsWith("custom:")) {
      out[k] = v;
    }
  }
  return out;
}

export function sanitizeCardForCommunityServer(
  rawCard: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...rawCard,
    purchaseChannel: "",
    purchaseDate: "",
    purchasePrice: "",
    recordGrade: "",
    cdMoreAlbums: [],
    lpMoreAlbums: [],
    customTextModules: undefined,
    cdModuleOrder: filterNonCustomModuleIdsServer(rawCard.cdModuleOrder),
    lpModuleOrder: filterNonCustomModuleIdsServer(rawCard.lpModuleOrder),
    cdHiddenModules: filterNonCustomModuleIdsServer(rawCard.cdHiddenModules),
    lpHiddenModules: filterNonCustomModuleIdsServer(rawCard.lpHiddenModules),
    moduleFonts: filterNonCustomModuleMapServer(rawCard.moduleFonts),
    moduleFontSizes: filterNonCustomModuleMapServer(rawCard.moduleFontSizes),
    moduleTextAligns: filterNonCustomModuleMapServer(rawCard.moduleTextAligns),
    communityFieldSelections: undefined,
    communitySourceId: undefined,
  };
}

export function resolveSafeUploadPath(
  category: string,
  filename: string
): string | null {
  if (!UPLOAD_CATEGORIES.includes(category as UploadCategory)) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const baseDir = path.resolve(UPLOAD_ROOT, category);
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

export function getDbStats(): {
  dbSizeBytes: number;
  uploadSizeBytes: number;
  uploadFileCount: number;
  tables: Record<string, number>;
} {
  const db = getDb();
  let dbSizeBytes = 0;
  try {
    dbSizeBytes += fs.statSync(DB_PATH).size;
  } catch {
    // ignore
  }
  try {
    dbSizeBytes += fs.statSync(`${DB_PATH}-wal`).size;
  } catch {
    // ignore
  }

  let uploadSizeBytes = 0;
  let uploadFileCount = 0;
  const walkDir = (dir: string) => {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkDir(full);
        } else if (entry.isFile()) {
          uploadFileCount += 1;
          try {
            uploadSizeBytes += fs.statSync(full).size;
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }
  };
  walkDir(UPLOAD_ROOT);

  const tableNames = [
    "users",
    "user_preferences",
    "sessions",
    "personal_cards",
    "community_cards",
    "community_favorites",
    "community_supplements",
    "notifications",
    "media_files",
    "version_updates",
  ];
  const tables: Record<string, number> = {};
  for (const name of tableNames) {
    const row = db.prepare(`SELECT COUNT(*) AS count FROM "${name}"`).get() as
      | { count: number }
      | undefined;
    tables[name] = Number(row?.count ?? 0);
  }

  return { dbSizeBytes, uploadSizeBytes, uploadFileCount, tables };
}

export function createConsistentBackupFile(): string {
  const db = getDb();
  const backupDir = path.join(DATA_DIR, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupDir, `vinylcard-${stamp}.db`);
  // Use parameterized-safe path (strictly generated internally)
  const escaped = backupPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}';`);
  return backupPath;
}
