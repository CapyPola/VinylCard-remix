import type { VinylCardData } from "../types/card";
import type { UserTitleTier } from "../types/user";

/**
 * 社区卡片审核状态：approved=已通过上线，pending=重复编号待管理员审核，rejected=被驳回
 */
export type UploadReviewStatus = "approved" | "pending" | "rejected";

/**
 * 社区卡片数据结构（对接后端 SQLite 接口返回结构）
 */
export interface CommunityCardEntry {
  id: string;
  authorId?: string;
  authorName: string;
  authorTitleTier?: UserTitleTier;
  sourceCardId?: string;
  publishedAt: number;
  reviewStatus?: UploadReviewStatus;
  reviewedAt?: number;
  reviewedBy?: string;
  reviewNote?: string;
  duplicateOfEntryId?: string;
  duplicateCatalogNumber?: string;
  card: VinylCardData;
}

export function normalizeCatalogNumber(raw: string | undefined): string {
  return (raw ?? "").trim().replace(/[\s\-_]+/g, "").toUpperCase();
}

export const COMMUNITY_SAMPLE_CARDS: CommunityCardEntry[] = [];
