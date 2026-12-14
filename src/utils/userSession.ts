import {
  resolveUserTitleTier,
  type UserPreferences,
  type UserProfile,
  type UserTitleTier,
} from "../types/user";

export const STRICT_USERNAME_REGEX = /^[a-z0-9]{6,12}$/;
export const STRICT_EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

export function validateUsernameFormat(raw: string): string | null {
  const val = raw.trim();
  if (!val) return "请输入用户名";
  if (!STRICT_USERNAME_REGEX.test(val)) {
    return "用户名必须为 6-12 位小写字母和数字组合";
  }
  return null;
}

export function validateNicknameFormat(raw: string): string | null {
  const val = raw.trim();
  if (!val) return "请输入用户昵称";
  if (val.length < 2 || val.length > 24) {
    return "用户昵称长度需为 2-24 个字符";
  }
  return null;
}

export function validateEmailFormat(raw: string): string | null {
  const val = raw.trim().toLowerCase();
  if (!val) return "请输入邮箱地址";
  if (val.length > 120 || !STRICT_EMAIL_REGEX.test(val)) {
    return "邮箱格式不正确，请输入真实有效的邮箱地址";
  }
  const [local, domain] = val.split("@");
  if (!local || !domain || local.startsWith(".") || local.endsWith(".") || local.includes("..") || domain.includes("..")) {
    return "邮箱格式不正确，请输入真实有效的邮箱地址";
  }
  return null;
}

export const STRICT_PASSWORD_REGEX =
  /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d!@#$%^&*()_+\-=[\]{};':",.<>/?\\|`~]{8,16}$/;

export function validatePasswordFormat(raw: string): string | null {
  if (!raw) return "请输入密码";
  if (raw.length < 8 || raw.length > 16) {
    return "密码长度需为 8-16 位";
  }
  if (!STRICT_PASSWORD_REGEX.test(raw)) {
    return "密码需为 8-16 位，必须包含字母和数字，可包含常用标点符号";
  }
  return null;
}

let cachedPublicAuthorsById: Record<string, UserProfile> = {};

export function setPublicAuthorsCache(
  authorsById: Record<
    string,
    {
      id: string;
      nickname: string;
      bio: string;
      avatarUrl: string;
      role: "admin" | "member" | "collector";
      titleTier: UserTitleTier;
    }
  >
): void {
  const next: Record<string, UserProfile> = {};
  for (const [id, info] of Object.entries(authorsById)) {
    next[id] = {
      id: info.id,
      username: "",
      nickname: info.nickname || "社区用户",
      email: "",
      bio: info.bio || "",
      avatarUrl: info.avatarUrl || "",
      role: info.role || "member",
      titleTier: info.titleTier || "member",
      createdAt: 0,
      lastLoginAt: 0,
      preferences: { ...DEFAULT_PREFERENCES },
    };
  }
  cachedPublicAuthorsById = next;
}

const ACCOUNTS_STORAGE_KEY = "vinylcard_auth_accounts_v1";
const SESSION_STORAGE_KEY = "vinylcard_auth_session_v1";

interface StoredAccountRecord {
  profile: UserProfile;
  passwordHash: string;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  defaultFormat: "lp",
  defaultPaperStock: "crisp-white",
  autoSyncArchive: true,
  publicProfile: true,
};

function simpleLocalHash(raw: string): string {
  // Lightweight deterministic client hash for local framework preview only.
  // Replace with server-side bcrypt/argon2 verification when connecting MySQL/PostgreSQL.
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `local_${(h >>> 0).toString(16)}`;
}

function getDemoSeedAccount(): StoredAccountRecord {
  const now = Date.now();
  return {
    profile: {
      id: "user-demo-test",
      username: "test",
      nickname: "test",
      email: "test@vinylcard.studio",
      bio: "收藏日系 City Pop、融合爵士与独立发行实体唱片。",
      avatarUrl: "https://bu.dusays.com/2025/12/28/695147de20c81.jpg",
      role: "member",
      titleTier: "test",
      createdAt: now - 1000 * 60 * 60 * 24 * 30,
      lastLoginAt: now,
      preferences: { ...DEFAULT_PREFERENCES },
    },
    passwordHash: simpleLocalHash("123123"),
  };
}

function getAdminSeedAccount(): StoredAccountRecord {
  const now = Date.now();
  return {
    profile: {
      id: "user-admin-capypola",
      username: "CapyPola",
      nickname: "CapyPola",
      email: "capypola@vinylcard.studio",
      bio: "卡片社区管理员，负责社区内容审核与重复唱片编号核验。",
      avatarUrl: "https://bu.dusays.com/2025/12/28/695147de20c81.jpg",
      role: "admin",
      titleTier: "admin",
      createdAt: now - 1000 * 60 * 60 * 24 * 60,
      lastLoginAt: now,
      preferences: { ...DEFAULT_PREFERENCES },
    },
    passwordHash: simpleLocalHash("xwj18550647894"),
  };
}

const LEGACY_SEED_IDS = new Set(["user-demo-collector", "user-admin-master"]);

function readAccounts(): StoredAccountRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) {
      const seeded = [getDemoSeedAccount(), getAdminSeedAccount()];
      window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      const seeded = [getDemoSeedAccount(), getAdminSeedAccount()];
      window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    let changed = false;
    const cleaned = parsed.filter((a: StoredAccountRecord) => {
      if (a?.profile?.id && LEGACY_SEED_IDS.has(a.profile.id)) {
        changed = true;
        return false;
      }
      return true;
    });
    const hasDemoTest = cleaned.some(
      (a: StoredAccountRecord) =>
        a?.profile?.id === "user-demo-test" ||
        a?.profile?.username?.toLowerCase() === "test"
    );
    if (!hasDemoTest) {
      cleaned.push(getDemoSeedAccount());
      changed = true;
    }
    const hasCapyPolaAdmin = cleaned.some(
      (a: StoredAccountRecord) =>
        a?.profile?.id === "user-admin-capypola" ||
        a?.profile?.username === "CapyPola"
    );
    if (!hasCapyPolaAdmin) {
      cleaned.push(getAdminSeedAccount());
      changed = true;
    }
    const normalized = cleaned.map((a: StoredAccountRecord) => {
      if (!a?.profile) return a;
      const expectedTier = resolveUserTitleTier(a.profile);
      if (a.profile.titleTier !== expectedTier) {
        changed = true;
        return {
          ...a,
          profile: { ...a.profile, titleTier: expectedTier },
        };
      }
      return a;
    });
    if (changed) {
      window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(normalized));
    }
    return normalized;
  } catch {
    return [getDemoSeedAccount(), getAdminSeedAccount()];
  }
}

function writeAccounts(accounts: StoredAccountRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // ignore quota errors
  }
}

export function readCurrentUser(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const sessionRaw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!sessionRaw) return null;
    const session = JSON.parse(sessionRaw) as { userId?: string };
    if (!session?.userId) return null;
    const accounts = readAccounts();
    const matched = accounts.find((a) => a.profile.id === session.userId);
    return matched ? matched.profile : null;
  } catch {
    return null;
  }
}

export function findPublicUserProfile(query: {
  userId?: string;
  authorName?: string;
}): UserProfile | null {
  if (query.userId && cachedPublicAuthorsById[query.userId]) {
    return cachedPublicAuthorsById[query.userId];
  }
  const cleanName = (query.authorName ?? "").trim().toLowerCase();
  if (cleanName) {
    const liveMatch = Object.values(cachedPublicAuthorsById).find(
      (p) => p.nickname.toLowerCase() === cleanName
    );
    if (liveMatch) return liveMatch;
  }
  const accounts = readAccounts();
  if (query.userId) {
    const byId = accounts.find((a) => a.profile.id === query.userId);
    if (byId) return byId.profile;
  }
  if (cleanName) {
    const byName = accounts.find(
      (a) => a.profile.nickname.toLowerCase() === cleanName
    );
    if (byName) return byName.profile;
  }
  return null;
}

export function resolveAuthorUserProfile(query: {
  userId?: string;
  authorName?: string;
  titleTier?: UserTitleTier;
  currentUser?: UserProfile | null;
}): UserProfile {
  const cleanName = (query.authorName ?? "").trim();
  const cleanLower = cleanName.toLowerCase();

  if (query.currentUser) {
    const matchesCurrent =
      (query.userId && query.currentUser.id === query.userId) ||
      (cleanLower &&
        (query.currentUser.username.toLowerCase() === cleanLower ||
          query.currentUser.nickname.toLowerCase() === cleanLower));
    if (matchesCurrent) {
      return query.currentUser;
    }
  }

  const liveProfile = findPublicUserProfile({
    userId: query.userId,
    authorName: cleanName,
  });
  if (liveProfile) {
    return liveProfile;
  }

  const displayName = cleanName || "社区用户";
  const resolvedTier = resolveUserTitleTier({
    id: query.userId,
    authorName: displayName,
    titleTier: query.titleTier,
  });

  return {
    id: query.userId || `author-${displayName.toLowerCase()}`,
    username: displayName,
    nickname: displayName,
    email: "",
    bio: "",
    avatarUrl: "",
    role: resolvedTier === "admin" ? "admin" : "member",
    titleTier: resolvedTier,
    createdAt: 0,
    lastLoginAt: 0,
    preferences: { ...DEFAULT_PREFERENCES },
  };
}

function saveSession(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        token: `local-session-${Date.now()}`,
        userId,
        loggedInAt: Date.now(),
      })
    );
  } catch {
    // ignore quota errors
  }
}

export function logoutCurrentUser(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loginWithCredentials(
  identifier: string,
  password: string
): { ok: true; user: UserProfile } | { ok: false; error: string } {
  const cleanId = identifier.trim().toLowerCase();
  if (!cleanId) {
    return { ok: false, error: "请输入用户名或邮箱" };
  }
  if (!password) {
    return { ok: false, error: "请输入登录密码" };
  }

  const accounts = readAccounts();
  const idx = accounts.findIndex(
    (a) =>
      a.profile.username.toLowerCase() === cleanId ||
      a.profile.email.toLowerCase() === cleanId
  );

  if (idx === -1) {
    return { ok: false, error: "未找到该账号，请检查输入或先注册新账号" };
  }

  if (accounts[idx].passwordHash !== simpleLocalHash(password)) {
    return { ok: false, error: "密码不正确，请重试" };
  }

  const updatedProfile: UserProfile = {
    ...accounts[idx].profile,
    lastLoginAt: Date.now(),
  };
  accounts[idx] = { ...accounts[idx], profile: updatedProfile };
  writeAccounts(accounts);
  saveSession(updatedProfile.id);

  return { ok: true, user: updatedProfile };
}

export function registerAccount(input: {
  username: string;
  email: string;
  nickname: string;
  password: string;
}): { ok: true; user: UserProfile } | { ok: false; error: string } {
  const username = input.username.trim();
  const email = input.email.trim();
  const nickname = input.nickname.trim() || username;
  const password = input.password;

  if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) {
    return { ok: false, error: "用户名需为 3-24 位字母、数字或下划线" };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "邮箱格式不正确" };
  }
  if (password.length < 6) {
    return { ok: false, error: "密码长度至少需要 6 位" };
  }

  const accounts = readAccounts();
  const duplicateUsername = accounts.some(
    (a) => a.profile.username.toLowerCase() === username.toLowerCase()
  );
  if (duplicateUsername) {
    return { ok: false, error: "该用户名已被注册" };
  }
  if (email) {
    const duplicateEmail = accounts.some(
      (a) => a.profile.email.toLowerCase() === email.toLowerCase()
    );
    if (duplicateEmail) {
      return { ok: false, error: "该邮箱已被注册" };
    }
  }

  const now = Date.now();
  const profile: UserProfile = {
    id: `user-${now}-${Math.random().toString(36).slice(2, 6)}`,
    username,
    nickname,
    email,
    bio: "",
    avatarUrl: "",
    role: "member",
    titleTier: "member",
    createdAt: now,
    lastLoginAt: now,
    preferences: { ...DEFAULT_PREFERENCES },
  };

  accounts.unshift({
    profile,
    passwordHash: simpleLocalHash(password),
  });
  writeAccounts(accounts);
  saveSession(profile.id);

  return { ok: true, user: profile };
}

export function updateCurrentUserProfile(
  userId: string,
  patch: Partial<Pick<UserProfile, "nickname" | "email" | "bio" | "avatarUrl" | "preferences">>
): UserProfile | null {
  const accounts = readAccounts();
  const idx = accounts.findIndex((a) => a.profile.id === userId);
  if (idx === -1) return null;

  const updated: UserProfile = {
    ...accounts[idx].profile,
    ...patch,
    preferences: patch.preferences
      ? { ...accounts[idx].profile.preferences, ...patch.preferences }
      : accounts[idx].profile.preferences,
  };
  accounts[idx] = { ...accounts[idx], profile: updated };
  writeAccounts(accounts);
  return updated;
}

export function updateAccountPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): { ok: true } | { ok: false; error: string } {
  if (newPassword.length < 6) {
    return { ok: false, error: "新密码长度至少需要 6 位" };
  }
  const accounts = readAccounts();
  const idx = accounts.findIndex((a) => a.profile.id === userId);
  if (idx === -1) {
    return { ok: false, error: "当前账号不存在" };
  }
  if (accounts[idx].passwordHash !== simpleLocalHash(currentPassword)) {
    return { ok: false, error: "当前密码验证失败" };
  }
  accounts[idx] = {
    ...accounts[idx],
    passwordHash: simpleLocalHash(newPassword),
  };
  writeAccounts(accounts);
  return { ok: true };
}

export function resizeAvatarFileToDataUrl(file: File, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("读取图片文件失败"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("无法解析该图片格式"));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const side = Math.min(iw, ih);
        const sx = (iw - side) / 2;
        const sy = (ih - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.88));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}
