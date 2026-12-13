import type { PaperStock, VinylCardData } from "./card";

export type UserRole = "member" | "collector" | "admin";
export type UserTitleTier = "admin" | "test" | "member";

export function resolveUserTitleTier(input?: {
  role?: UserRole;
  titleTier?: UserTitleTier;
  id?: string;
  userId?: string;
  authorId?: string;
  username?: string;
  authorName?: string;
} | null): UserTitleTier {
  if (!input) return "member";
  if (input.role === "admin" || input.titleTier === "admin") return "admin";
  const uid = input.id ?? input.userId ?? input.authorId ?? "";
  const uname = (input.username ?? "").trim().toLowerCase();
  const aname = (input.authorName ?? "").trim().toLowerCase();
  if (uid === "user-admin-capypola" || uname === "capypola" || aname === "capypola") {
    return "admin";
  }
  if (input.titleTier === "test") return "test";
  if (uid === "user-demo-test" || uname === "test" || aname === "test") {
    return "test";
  }
  return "member";
}

export interface UserPreferences {
  defaultFormat: "lp" | "cd";
  defaultPaperStock: PaperStock;
  autoSyncArchive: boolean;
  publicProfile: boolean;
}

export interface UserProfile {
  id: string;
  username: string;
  nickname: string;
  email: string;
  bio: string;
  avatarUrl: string;
  role: UserRole;
  titleTier?: UserTitleTier;
  createdAt: number;
  lastLoginAt: number;
  preferences: UserPreferences;
}

export interface FavoriteCommunityEntry {
  entryId: string;
  authorId?: string;
  authorName: string;
  authorTitleTier?: UserTitleTier;
  publishedAt: number;
  favoritedAt: number;
  card: VinylCardData;
}

export type CommunitySupplementCategory =
  | "tagline"
  | "editionInfo"
  | "awards"
  | "characteristics";

export interface CommunitySupplementEntry {
  id: string;
  entryId: string;
  category: CommunitySupplementCategory;
  content: string;
  authorId: string;
  authorName: string;
  authorTitleTier?: UserTitleTier;
  createdAt: number;
}

export type SystemNotificationType =
  | "welcome"
  | "upload_pending_notice"
  | "upload_approved"
  | "upload_rejected"
  | "admin_review_request";

export interface SystemNotificationMessage {
  id: string;
  /** Target user ID, or "__admins__" for all administrator accounts */
  recipientUserId: string;
  type: SystemNotificationType;
  subject: string;
  previewText: string;
  body: string;
  senderName: string;
  createdAt: number;
  read: boolean;
  relatedEntryId?: string;
  relatedCardSnapshot?: VinylCardData;
  applicantUserId?: string;
  applicantName?: string;
  duplicateOfEntryId?: string;
  duplicateCatalogNumber?: string;
  reviewNote?: string;
}

export interface AuthSession {
  token: string;
  userId: string;
  loggedInAt: number;
}

export interface PresetAvatarOption {
  id: string;
  label: string;
  url: string;
}

export const PRESET_USER_AVATARS: PresetAvatarOption[] = [
  {
    id: "vinyl-classic",
    label: "黑胶图标",
    url: "https://bu.dusays.com/2025/12/28/695147de20c81.jpg",
  },
  {
    id: "adventure-cover",
    label: "City Pop 复古",
    url: "https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/44/d3/08/44d30816-2412-6531-9d25-6052126c1662/00602557331776.rgb.jpg/600x600bb.jpg",
  },
];
