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
  if (
    !local ||
    !domain ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..") ||
    domain.includes("..")
  ) {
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

const DEFAULT_PREFERENCES: UserPreferences = {
  defaultFormat: "lp",
  defaultPaperStock: "crisp-white",
  autoSyncArchive: true,
  publicProfile: true,
};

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

const LEGACY_ACCOUNTS_STORAGE_KEY = "vinylcard_auth_accounts_v1";
const LEGACY_SESSION_STORAGE_KEY = "vinylcard_auth_session_v1";

export function logoutCurrentUser(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_ACCOUNTS_STORAGE_KEY);
  } catch {
    // ignore
  }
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
