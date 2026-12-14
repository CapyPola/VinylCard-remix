import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as Select from "@radix-ui/react-select";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Disc,
  Disc3,
  Download,
  LayoutGrid,
  List,
  MessageSquarePlus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  getEffectiveCardDimensions,
  resolveCoverArtCreditDisplay,
  type VinylCardData,
} from "../types/card";
import {
  resolveUserTitleTier,
  type CommunitySupplementCategory,
  type CommunitySupplementEntry,
  type UserProfile,
  type UserTitleTier,
} from "../types/user";
import {
  findPublicUserProfile,
  resolveAuthorUserProfile,
} from "../utils/userSession";
import { UserAvatarSquare } from "./UserAvatarSquare";
import { UserTitleBadge } from "./UserTitleBadge";
import {
  COMMUNITY_SAMPLE_CARDS,
  type CommunityCardEntry,
} from "../data/communityCards";
import {
  formatShortDate,
  formatUploadDateTime,
} from "../utils/userLibraryStore";
import {
  AppleGlassSelect,
  FluidMenuList,
  type AppleGlassSelectOption,
} from "./AppleGlassSelect";
import { FluidSegmentedControl } from "./FluidSegmentedControl";
import { GlassTextarea } from "./GlassTextarea";
import {
  DEFAULT_COVER_PLACEHOLDER_URL,
  formatBackArtistDisplay,
  handleCoverImageError,
  resolveDisplayCoverUrl,
  VinylCard,
} from "./VinylCard";

type CommunityViewMode = "grid" | "list";
type CommunityFormatFilter = "all" | "lp" | "cd";
type CommunityColumnCount = 3 | 4 | 5 | 6;
type SupplementFilterTab = "all" | CommunitySupplementCategory;

const SUPPLEMENT_CATEGORY_META: Record<
  CommunitySupplementCategory,
  { label: string; placeholder: string }
> = {
  tagline: {
    label: "导语摘要",
    placeholder: "补充一句精炼导语，概括这张唱片的听感定位或历史地位...",
  },
  editionInfo: {
    label: "版本说明",
    placeholder: "补充首版/再版压片厂牌、刻片编号、母带重刻或装帧细节...",
  },
  awards: {
    label: "奖项 / 评价",
    placeholder: "补充榜单排名、媒体评分或权威乐评引语...",
  },
  characteristics: {
    label: "音乐特性",
    placeholder: "补充创作背景、乐手编排、录音花絮或曲风特色段落...",
  },
};

interface CommunityGalleryPanelProps {
  isActive?: boolean;
  resetViewSignal?: number;
  openEntrySignal?: { entryId: string; nonce: number } | null;
  currentUser: UserProfile | null;
  entries?: CommunityCardEntry[];
  supplementsByEntry?: Record<string, CommunitySupplementEntry[]>;
  favoriteEntryIds: Set<string>;
  onUseCard: (
    card: VinylCardData,
    targetFormat?: "lp" | "cd",
    sourceEntry?: CommunityCardEntry
  ) => void;
  onToggleFavorite: (entry: CommunityCardEntry) => void;
  onAddSupplement?: (
    entry: CommunityCardEntry,
    category: CommunitySupplementCategory,
    content: string
  ) => void;
  onDeleteSupplement?: (entryId: string, supplementId: string) => void;
  onAdminDeleteEntry?: (entry: CommunityCardEntry) => void;
  onRequireAuth: (message?: string) => void;
}

interface ViewingAuthorTarget {
  userId?: string;
  authorName: string;
  authorTitleTier?: UserTitleTier;
}

function formatDateLabel(ts: number): string {
  if (!ts) return "—";
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const REGION_DISPLAY_NAMES: Record<string, string> = {
  JP: "日本 (JP)",
  US: "美国 (US)",
  UK: "英国 (UK)",
  DE: "德国 (DE)",
  FR: "法国 (FR)",
  CN: "中国 (CN)",
  TW: "中国台湾 (TW)",
  HK: "中国香港 (HK)",
  KR: "韩国 (KR)",
  EU: "欧洲 (EU)",
};

function formatRegionLabel(code: string): string {
  const upper = code.trim().toUpperCase();
  return REGION_DISPLAY_NAMES[upper] ?? upper;
}

function isSubsequence(needle: string, haystack: string): boolean {
  if (!needle) return true;
  let ni = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
    if (haystack[hi] === needle[ni]) ni++;
  }
  return ni === needle.length;
}

function scoreCommunityMatch(entry: CommunityCardEntry, rawQuery: string): number {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed) return 1;

  const { card } = entry;
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 1;

  const primaryFields = [
    card.title ?? "",
    card.genre ?? "",
    formatBackArtistDisplay(card.personnel),
    card.personnel ?? "",
  ].map((s) => s.toLowerCase());

  const secondaryFields = [
    card.originalLabel ?? "",
    card.reissueLabel ?? "",
    card.originalRegion ?? "",
    card.originalYear ?? "",
    card.catalogNumber ?? "",
    card.tagline ?? "",
    card.cardFormat === "cd" ? "cd" : "lp",
    entry.authorName ?? "",
  ].map((s) => s.toLowerCase());

  const compactAll = [...primaryFields, ...secondaryFields]
    .join(" ")
    .replace(/\s+/g, "");

  let totalScore = 0;
  for (const token of tokens) {
    let tokenScore = 0;
    for (const pf of primaryFields) {
      if (pf.includes(token)) {
        tokenScore = Math.max(tokenScore, pf.startsWith(token) ? 40 : 30);
      }
    }
    if (tokenScore === 0) {
      for (const sf of secondaryFields) {
        if (sf.includes(token)) {
          tokenScore = Math.max(tokenScore, 18);
        }
      }
    }
    if (tokenScore === 0) {
      const compactToken = token.replace(/\s+/g, "");
      if (compactToken.length >= 2 && isSubsequence(compactToken, compactAll)) {
        tokenScore = 8;
      }
    }
    if (tokenScore === 0) return 0;
    totalScore += tokenScore;
  }
  return totalScore;
}

const GRID_COLUMNS_CLASS: Record<CommunityColumnCount, string> = {
  3: "grid-cols-2 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
  6: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6",
};

const COMMUNITY_PAGE_SIZE_OPTIONS: Array<AppleGlassSelectOption<number>> = [
  { value: 10, label: "10 张 / 页" },
  { value: 15, label: "15 张 / 页" },
  { value: 20, label: "20 张 / 页" },
  { value: 30, label: "30 张 / 页" },
  { value: 50, label: "50 张 / 页" },
];

function deriveThumbnailCoverUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) {
    return null;
  }
  if (/mzstatic\.com/i.test(trimmed) && /\d+x\d+(?:bb|sr|bf)?/i.test(trimmed)) {
    const thumbRaw = trimmed.replace(/\d+x\d+(?:bb|sr|bf)?/i, "80x80bb");
    return resolveDisplayCoverUrl(thumbRaw);
  }
  if (/i\.scdn\.co\/image\/ab67616d0000b273/i.test(trimmed)) {
    const thumbRaw = trimmed.replace("ab67616d0000b273", "ab67616d00004851");
    return resolveDisplayCoverUrl(thumbRaw);
  }
  return null;
}

function buildPaginationItems(
  currentPage: number,
  totalPages: number
): Array<number | "ellipsis-left" | "ellipsis-right"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const items: Array<number | "ellipsis-left" | "ellipsis-right"> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);
  if (left > 2) items.push("ellipsis-left");
  for (let p = left; p <= right; p++) {
    items.push(p);
  }
  if (right < totalPages - 1) items.push("ellipsis-right");
  items.push(totalPages);
  return items;
}

interface ProgressiveCoverImageProps {
  rawUrl: string;
  src: string;
  alt: string;
  className?: string;
  onError?: () => void;
}

const loadedCoverSrcSet = new Set<string>();

const ProgressiveCoverImage: React.FC<ProgressiveCoverImageProps> = ({
  rawUrl,
  src,
  alt,
  className = "",
  onError,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [inView, setInView] = useState(() => Boolean(src && loadedCoverSrcSet.has(src)));
  const [loaded, setLoaded] = useState(() => Boolean(src && loadedCoverSrcSet.has(src)));

  const thumbSrc = useMemo(() => deriveThumbnailCoverUrl(rawUrl), [rawUrl]);

  useEffect(() => {
    const alreadyLoaded = Boolean(src && loadedCoverSrcSet.has(src));
    setLoaded(alreadyLoaded);
    if (alreadyLoaded) {
      setInView(true);
    }
  }, [src]);

  useEffect(() => {
    if (inView) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  useEffect(() => {
    if (!inView) return;
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      if (src) loadedCoverSrcSet.add(src);
      setLoaded(true);
    }
  }, [inView, src]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-[#E5E0D6] dark:bg-[#262629]"
    >
      {/* Blurred placeholder shimmer / low-res thumbnail layer while loading */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          loaded ? "opacity-0" : "opacity-100"
        }`}
      >
        {inView && thumbSrc ? (
          <img
            src={thumbSrc}
            alt=""
            referrerPolicy="no-referrer"
            className="block h-full w-full scale-110 object-cover blur-[18px] brightness-95"
          />
        ) : (
          <div className="h-full w-full animate-pulse bg-gradient-to-br from-black/[0.04] via-black/[0.08] to-black/[0.04] dark:from-white/[0.04] dark:via-white/[0.09] dark:to-white/[0.04]" />
        )}
      </div>

      {/* Main lazy-loaded image transitioning progressively from Gaussian blur to sharp */}
      {inView && (
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            if (src) loadedCoverSrcSet.add(src);
            setLoaded(true);
          }}
          onError={onError}
          className={`block h-full w-full object-cover transition-[filter,transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            loaded
              ? "scale-100 opacity-100 blur-0"
              : "scale-[1.08] opacity-80 blur-[20px]"
          } ${className}`}
        />
      )}
    </div>
  );
};

export const CommunityGalleryPanel: React.FC<CommunityGalleryPanelProps> = ({
  isActive = true,
  resetViewSignal = 0,
  openEntrySignal = null,
  currentUser,
  entries = COMMUNITY_SAMPLE_CARDS,
  supplementsByEntry = {},
  favoriteEntryIds,
  onUseCard,
  onToggleFavorite,
  onAddSupplement,
  onDeleteSupplement,
  onAdminDeleteEntry,
  onRequireAuth,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number>(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [genreFilter, setGenreFilter] = useState<string>("all");
  const [regionFilter, setRegionFilter] = useState<string>("all");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [formatFilter, setFormatFilter] = useState<CommunityFormatFilter>("all");
  const [viewMode, setViewMode] = useState<CommunityViewMode>("grid");
  const [columnsPerRow, setColumnsPerRow] = useState<CommunityColumnCount>(5);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [detailEntryId, setDetailEntryId] = useState<string | null>(null);
  const [detailReturnAuthor, setDetailReturnAuthor] =
    useState<ViewingAuthorTarget | null>(null);
  const [previewSide, setPreviewSide] = useState<"front" | "back">("front");
  const [useMenuOpen, setUseMenuOpen] = useState(false);
  const [brokenCoverIds, setBrokenCoverIds] = useState<Record<string, boolean>>({});
  const [deleteConfirmEntry, setDeleteConfirmEntry] =
    useState<CommunityCardEntry | null>(null);
  const [viewingAuthor, setViewingAuthor] =
    useState<ViewingAuthorTarget | null>(null);
  const [authorFormatFilter, setAuthorFormatFilter] =
    useState<CommunityFormatFilter>("all");
  const [supplementFilter, setSupplementFilter] =
    useState<SupplementFilterTab>("all");
  const [supplementCategory, setSupplementCategory] =
    useState<CommunitySupplementCategory>("tagline");
  const [supplementDraft, setSupplementDraft] = useState("");

  const isAdmin = currentUser?.role === "admin" && Boolean(onAdminDeleteEntry);

  useEffect(() => {
    if (resetViewSignal > 0) {
      setViewingAuthor(null);
      setDetailEntryId(null);
      setDetailReturnAuthor(null);
      setAuthorFormatFilter("all");
      setUseMenuOpen(false);
    }
  }, [resetViewSignal]);

  useEffect(() => {
    if (!openEntrySignal?.entryId) return;
    setViewingAuthor(null);
    setDetailReturnAuthor(null);
    setPreviewSide("front");
    setUseMenuOpen(false);
    setSupplementFilter("all");
    setSupplementDraft("");
    setDetailEntryId(openEntrySignal.entryId);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [openEntrySignal]);

  useEffect(() => {
    if (!deleteConfirmEntry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDeleteConfirmEntry(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteConfirmEntry]);

  const mergedEntries = entries;
  const detailEntry = useMemo(
    () =>
      detailEntryId
        ? mergedEntries.find((e) => e.id === detailEntryId) ?? null
        : null,
    [detailEntryId, mergedEntries]
  );

  const genreOptions = useMemo(() => {
    const set = new Set<string>();
    mergedEntries.forEach((e) => {
      const g = e.card.genre?.trim();
      if (g) set.add(g);
    });
    return [
      { value: "all", label: "全部风格" },
      ...Array.from(set)
        .sort((a, b) => a.localeCompare(b))
        .map((g) => ({ value: g, label: g })),
    ];
  }, [mergedEntries]);

  const regionOptions = useMemo(() => {
    const set = new Set<string>();
    mergedEntries.forEach((e) => {
      const r = e.card.originalRegion?.trim().toUpperCase();
      if (r) set.add(r);
    });
    return [
      { value: "all", label: "全部地区" },
      ...Array.from(set)
        .sort((a, b) => a.localeCompare(b))
        .map((r) => ({ value: r, label: formatRegionLabel(r) })),
    ];
  }, [mergedEntries]);

  const yearOptions = useMemo(() => {
    const set = new Set<string>();
    mergedEntries.forEach((e) => {
      const y = e.card.originalYear?.trim();
      if (y) set.add(y);
    });
    return [
      { value: "all", label: "全部年份" },
      ...Array.from(set)
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
        .map((y) => ({ value: y, label: y })),
    ];
  }, [mergedEntries]);

  const filteredEntries = useMemo(() => {
    const scored: Array<{ entry: CommunityCardEntry; score: number }> = [];
    for (const entry of mergedEntries) {
      const { card } = entry;
      const fmt: "lp" | "cd" = card.cardFormat === "cd" ? "cd" : "lp";
      if (formatFilter !== "all" && fmt !== formatFilter) continue;
      if (genreFilter !== "all" && card.genre.trim() !== genreFilter) continue;
      if (
        regionFilter !== "all" &&
        (card.originalRegion ?? "").trim().toUpperCase() !== regionFilter
      ) {
        continue;
      }
      if (yearFilter !== "all" && card.originalYear.trim() !== yearFilter) continue;

      const score = scoreCommunityMatch(entry, searchQuery);
      if (score <= 0) continue;
      scored.push({ entry, score });
    }

    scored.sort((a, b) => {
      if (searchQuery.trim() && b.score !== a.score) {
        return b.score - a.score;
      }
      return b.entry.publishedAt - a.entry.publishedAt;
    });

    return scored.map((s) => s.entry);
  }, [mergedEntries, formatFilter, genreFilter, regionFilter, yearFilter, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, genreFilter, regionFilter, yearFilter, formatFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedEntries = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredEntries.slice(start, start + pageSize);
  }, [filteredEntries, safeCurrentPage, pageSize]);

  const paginationItems = useMemo(
    () => buildPaginationItems(safeCurrentPage, totalPages),
    [safeCurrentPage, totalPages]
  );

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    genreFilter !== "all" ||
    regionFilter !== "all" ||
    yearFilter !== "all" ||
    formatFilter !== "all";

  const resetAllFilters = () => {
    setSearchQuery("");
    setGenreFilter("all");
    setRegionFilter("all");
    setYearFilter("all");
    setFormatFilter("all");
    setCurrentPage(1);
  };

  const handleFavoriteClick = (entry: CommunityCardEntry) => {
    if (!currentUser) {
      onRequireAuth("请先登录后再收藏社区卡片");
      return;
    }
    onToggleFavorite(entry);
  };

  const openEntryDetail = (
    entry: CommunityCardEntry,
    fromAuthor: ViewingAuthorTarget | null = null
  ) => {
    setPreviewSide("front");
    setUseMenuOpen(false);
    setSupplementFilter("all");
    setSupplementDraft("");
    setDetailReturnAuthor(fromAuthor);
    if (fromAuthor) {
      setViewingAuthor(null);
    }
    setDetailEntryId(entry.id);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openAuthorProfile = (entry: CommunityCardEntry) => {
    setUseMenuOpen(false);
    setDetailEntryId(null);
    setDetailReturnAuthor(null);
    setAuthorFormatFilter("all");
    setViewingAuthor({
      userId: entry.authorId,
      authorName: entry.authorName,
      authorTitleTier: entry.authorTitleTier,
    });
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const resolvedAuthorView = useMemo(() => {
    if (!viewingAuthor) return null;
    const cleanTargetName = viewingAuthor.authorName.trim().toLowerCase();
    const isCurrentUserTarget = Boolean(
      currentUser &&
        ((viewingAuthor.userId && currentUser.id === viewingAuthor.userId) ||
          (!viewingAuthor.userId &&
            (currentUser.username.toLowerCase() === cleanTargetName ||
              currentUser.nickname.toLowerCase() === cleanTargetName)))
    );
    const accountProfile = isCurrentUserTarget
      ? currentUser
      : findPublicUserProfile({
          userId: viewingAuthor.userId,
          authorName: viewingAuthor.authorName,
        });

    const avatarProfile = resolveAuthorUserProfile({
      userId: accountProfile?.id ?? viewingAuthor.userId,
      authorName: accountProfile?.nickname || viewingAuthor.authorName,
      titleTier: accountProfile?.titleTier ?? viewingAuthor.authorTitleTier,
      currentUser,
    });

    const titleTier = resolveUserTitleTier({
      role: avatarProfile.role,
      titleTier: avatarProfile.titleTier ?? viewingAuthor.authorTitleTier,
      id: avatarProfile.id,
      username: avatarProfile.username,
      authorName: viewingAuthor.authorName,
    });

    const displayName =
      accountProfile?.nickname ||
      accountProfile?.username ||
      viewingAuthor.authorName;

    const allAuthorCards = mergedEntries
      .filter((entry) => {
        if (accountProfile?.id && entry.authorId === accountProfile.id) {
          return true;
        }
        if (viewingAuthor.userId && entry.authorId === viewingAuthor.userId) {
          return true;
        }
        const entryAuthorLower = entry.authorName.trim().toLowerCase();
        if (entryAuthorLower === cleanTargetName) return true;
        if (
          accountProfile &&
          (entryAuthorLower === accountProfile.username.toLowerCase() ||
            entryAuthorLower === accountProfile.nickname.toLowerCase())
        ) {
          return true;
        }
        return false;
      })
      .sort((a, b) => b.publishedAt - a.publishedAt);

    const lpCount = allAuthorCards.filter(
      (e) => (e.card.cardFormat ?? "lp") === "lp"
    ).length;
    const cdCount = allAuthorCards.filter(
      (e) => e.card.cardFormat === "cd"
    ).length;

    const filteredAuthorCards = allAuthorCards.filter((e) => {
      if (authorFormatFilter === "all") return true;
      return (e.card.cardFormat ?? "lp") === authorFormatFilter;
    });

    return {
      accountProfile,
      avatarProfile,
      displayName,
      titleTier,
      allAuthorCards,
      filteredAuthorCards,
      lpCount,
      cdCount,
    };
  }, [viewingAuthor, currentUser, mergedEntries, authorFormatFilter]);

  const hasLeftGalleryRef = useRef(false);
  if (detailEntry || resolvedAuthorView) {
    hasLeftGalleryRef.current = true;
  }

  useLayoutEffect(() => {
    if (isActive && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = savedScrollTopRef.current;
    }
  }, [isActive]);

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden lg:h-full">
      {/* Pane backdrop placed as non-wrapping sibling layer so child 60px Gaussian blurs never suffer nested backdrop-filter clipping */}
      <div
        aria-hidden="true"
        className="am-editor-pane pointer-events-none absolute inset-0 z-0"
      />
      {detailEntry ? (() => {
        const previewDims = getEffectiveCardDimensions(detailEntry.card);
        const maxStageWidthPx =
          typeof window !== "undefined" && window.innerWidth < 1024
            ? Math.max(240, window.innerWidth - 40)
            : 400;
        const stageScale = Math.min(
          maxStageWidthPx / previewDims.widthPxPreview,
          490 / previewDims.frontHeightPxPreview,
          1.35
        );
        const cardW = previewDims.widthPxPreview;
        const cardH =
          previewSide === "back"
            ? previewDims.backHeightPxPreview
            : previewDims.frontHeightPxPreview;
        const isEntryFavorited =
          Boolean(currentUser) && favoriteEntryIds.has(detailEntry.id);
        const artistDisplay =
          formatBackArtistDisplay(detailEntry.card.personnel) || "未知艺人";
        const titleDisplay = detailEntry.card.title.trim() || "未命名专辑";
        const creditDisplay = resolveCoverArtCreditDisplay(detailEntry.card);
        const entrySupplements = supplementsByEntry[detailEntry.id] ?? [];
        const filteredSupplements =
          supplementFilter === "all"
            ? entrySupplements
            : entrySupplements.filter((s) => s.category === supplementFilter);

        const supplementCounts: Record<CommunitySupplementCategory, number> = {
          tagline: 0,
          editionInfo: 0,
          awards: 0,
          characteristics: 0,
        };
        entrySupplements.forEach((s) => {
          supplementCounts[s.category] =
            (supplementCounts[s.category] ?? 0) + 1;
        });

        const uploaderAvatarUser = resolveAuthorUserProfile({
          userId: detailEntry.authorId,
          authorName: detailEntry.authorName,
          titleTier: detailEntry.authorTitleTier,
          currentUser,
        });
        const uploaderTitleTier = resolveUserTitleTier({
          role: uploaderAvatarUser.role,
          titleTier: uploaderAvatarUser.titleTier ?? detailEntry.authorTitleTier,
          id: uploaderAvatarUser.id,
          username: uploaderAvatarUser.username,
          authorName: detailEntry.authorName,
        });

        const handleSubmitSupplement = (e: React.FormEvent) => {
          e.preventDefault();
          if (!currentUser) {
            onRequireAuth("请先登录后再补充社区词条");
            return;
          }
          const trimmed = supplementDraft.trim();
          if (!trimmed || !onAddSupplement) return;
          onAddSupplement(detailEntry, supplementCategory, trimmed);
          setSupplementDraft("");
        };

        return (
          <motion.div
            key={`community-detail-${detailEntry.id}`}
            initial={{ opacity: 0, y: 16, scale: 0.992 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex flex-1 flex-col overflow-y-auto px-4 pt-4 pb-16 sm:px-6 sm:pt-6 lg:h-full lg:overflow-hidden lg:px-9 lg:pt-7 lg:pb-0"
          >
            <div className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col lg:min-h-0">
              {/* Detail Page Fixed Top Navigation & Actions */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-black/[0.07] pb-4 dark:border-white/[0.08]">
                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (detailReturnAuthor) {
                        setViewingAuthor(detailReturnAuthor);
                        setDetailReturnAuthor(null);
                      }
                      setDetailEntryId(null);
                    }}
                    className="am-glass-btn inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>
                      {detailReturnAuthor ? "返回创作者主页" : "返回卡片社区"}
                    </span>
                  </button>

                  <div className="flex min-w-0 items-center gap-1.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                    <button
                      type="button"
                      onClick={() => {
                        setDetailEntryId(null);
                        setDetailReturnAuthor(null);
                        setViewingAuthor(null);
                      }}
                      className="transition-colors hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]"
                    >
                      卡片社区
                    </button>
                    {detailReturnAuthor && (
                      <>
                        <span aria-hidden="true">/</span>
                        <button
                          type="button"
                          onClick={() => {
                            setViewingAuthor(detailReturnAuthor);
                            setDetailReturnAuthor(null);
                            setDetailEntryId(null);
                          }}
                          className="max-w-[140px] truncate transition-colors hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]"
                        >
                          {detailReturnAuthor.authorName}
                        </button>
                      </>
                    )}
                    <span aria-hidden="true">/</span>
                    <span className="truncate font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {titleDisplay}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmEntry(detailEntry)}
                      className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>删除社区卡片</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleFavoriteClick(detailEntry)}
                    className={`am-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap ${
                      isEntryFavorited
                        ? "ring-1 ring-[#007AFF]/45 dark:ring-[#0A84FF]/50"
                        : ""
                    }`}
                  >
                    {isEntryFavorited ? (
                      <BookmarkCheck className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isEntryFavorited ? "已收藏至我的收藏" : "收藏至我的收藏"}
                    </span>
                  </button>

                  <Select.Root
                    value=""
                    open={useMenuOpen}
                    onOpenChange={setUseMenuOpen}
                    onValueChange={(nextFmt) => {
                      if (nextFmt !== "lp" && nextFmt !== "cd") return;
                      setUseMenuOpen(false);
                      onUseCard(detailEntry.card, nextFmt, detailEntry);
                    }}
                  >
                    <Select.Trigger
                      type="button"
                      aria-label="选择制式并载入使用此卡片"
                      className="group am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap outline-none"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>载入并使用此卡片</span>
                      <ChevronDown className="ml-0.5 h-3.5 w-3.5 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[state=open]:rotate-180" />
                    </Select.Trigger>

                    <AnimatePresence>
                      {useMenuOpen && (
                        <Select.Portal forceMount>
                          <Select.Content
                            forceMount
                            position="popper"
                            side="bottom"
                            sideOffset={8}
                            align="end"
                            collisionPadding={8}
                            style={{ zIndex: 9990 }}
                            className="outline-none"
                          >
                            <motion.div
                              initial={{ opacity: 0, scale: 0.94, y: -4 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{
                                opacity: 0,
                                scale: 0.95,
                                y: -4,
                                transition: {
                                  duration: 0.14,
                                  ease: [0.32, 0.72, 0, 1],
                                },
                              }}
                              transition={{
                                opacity: {
                                  duration: 0.16,
                                  ease: [0.16, 1, 0.3, 1],
                                },
                                scale: {
                                  type: "spring",
                                  stiffness: 460,
                                  damping: 32,
                                  mass: 0.6,
                                },
                                y: {
                                  type: "spring",
                                  stiffness: 460,
                                  damping: 32,
                                  mass: 0.6,
                                },
                              }}
                              style={{
                                transformOrigin: "top right",
                                minWidth: "204px",
                                backdropFilter: "blur(60px) saturate(220%)",
                                WebkitBackdropFilter: "blur(60px) saturate(220%)",
                              }}
                              className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] rounded-2xl p-2 outline-none"
                            >
                              <Select.Viewport>
                                <FluidMenuList open={useMenuOpen} itemCount={2}>
                                  {(registerItem) => (
                                    <>
                                      <Select.Item
                                        value="lp"
                                        {...registerItem(0)}
                                        className="relative z-10 flex w-full cursor-pointer select-none items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left outline-none transition-colors"
                                      >
                                        <Disc3 className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                                        <span className="text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                          <Select.ItemText>
                                            以LP模式载入此卡片
                                          </Select.ItemText>
                                        </span>
                                      </Select.Item>

                                      <Select.Item
                                        value="cd"
                                        {...registerItem(1)}
                                        className="relative z-10 flex w-full cursor-pointer select-none items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left outline-none transition-colors"
                                      >
                                        <Disc className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                                        <span className="text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                          <Select.ItemText>
                                            以CD模式载入此卡片
                                          </Select.ItemText>
                                        </span>
                                      </Select.Item>
                                    </>
                                  )}
                                </FluidMenuList>
                              </Select.Viewport>
                            </motion.div>
                          </Select.Content>
                        </Select.Portal>
                      )}
                    </AnimatePresence>
                  </Select.Root>
                </div>
              </div>

              {/* Main Larger Two-Column Community Detail Stage: Left stays fixed, Right scrolls independently */}
              <div className="grid grid-cols-1 gap-6 pt-5 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(360px,460px)_minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[500px_minmax(0,1fr)]">
                {/* Left Column: Enlarged Stationary Card Preview */}
                <div className="am-glass-card am-mobile-flat no-scrollbar flex flex-col items-center rounded-3xl p-4 max-lg:p-0 sm:p-5 lg:mb-6 lg:max-h-full lg:self-start lg:overflow-y-auto">
                  <div className="mb-3 flex w-full items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      实体卡片实景预览
                    </span>
                    <FluidSegmentedControl<"front" | "back">
                      ariaLabel="切换卡片正背面预览"
                      size="sm"
                      shape="rounded"
                      layout="auto"
                      value={previewSide}
                      onChange={setPreviewSide}
                      options={[
                        { value: "front", label: "卡片正面" },
                        { value: "back", label: "卡片背面" },
                      ]}
                    />
                  </div>

                  <div className="am-mobile-flat flex min-h-[300px] w-full items-center justify-center rounded-2xl bg-black/[0.035] p-4 max-lg:p-0 sm:min-h-[380px] dark:bg-white/[0.04]">
                    <div
                      className="relative shrink-0 overflow-hidden shadow-[0_12px_32px_rgba(0,0,0,0.16)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.52)]"
                      style={{
                        width: `${cardW * stageScale}px`,
                        height: `${cardH * stageScale}px`,
                      }}
                    >
                      <div
                        style={{
                          width: `${cardW}px`,
                          height: `${cardH}px`,
                          transform: `scale(${stageScale})`,
                          transformOrigin: "top left",
                        }}
                      >
                        <VinylCard
                          card={detailEntry.card}
                          viewMode={previewSide}
                          disableSelectionAndDrag
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex w-full items-center justify-between text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                    <span>
                      物理尺寸：{previewDims.widthMm} × {previewDims.frontHeightMm} mm
                    </span>
                    <span>
                      {detailEntry.card.cardFormat === "cd" ? "CD 卡片" : "黑胶 LP"}
                    </span>
                  </div>
                </div>

                {/* Right Column: Complete Metadata + Community Supplementary Entries (Scrollable) */}
                <div className="no-scrollbar min-w-0 space-y-5 pb-16 lg:h-full lg:overflow-y-auto lg:pr-1 lg:pb-20">
                  {/* Album Header & Uploader Attribution */}
                  <div className="am-glass-card am-mobile-flat am-mobile-flat-divider rounded-3xl p-5 max-lg:px-0 max-lg:pt-5 max-lg:pb-0 sm:p-6">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-black/[0.06] px-2 py-0.5 font-mono text-[11px] font-bold text-[#1D1D1F] uppercase dark:bg-white/[0.1] dark:text-[#F5F5F7]">
                        {detailEntry.card.cardFormat === "cd" ? "CD" : "LP"}
                      </span>
                      {detailEntry.card.genre && (
                        <span className="rounded-md bg-black/[0.04] px-2 py-0.5 text-[11px] font-medium text-[#3A3A3C] dark:bg-white/[0.07] dark:text-[#D1D1D6]">
                          {detailEntry.card.genre}
                        </span>
                      )}
                      {detailEntry.card.catalogNumber && (
                        <span className="rounded-md bg-black/[0.04] px-2 py-0.5 font-mono text-[11px] text-[#6E6E73] dark:bg-white/[0.07] dark:text-[#98989D]">
                          {detailEntry.card.catalogNumber}
                        </span>
                      )}
                    </div>

                    <h1
                      style={{ fontFamily: "var(--font-display)" }}
                      className="mt-2.5 text-2xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
                    >
                      {titleDisplay}
                    </h1>
                    <div className="mt-1 text-sm font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                      {artistDisplay}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-black/[0.06] pt-3.5 text-xs text-[#6E6E73] tabular-nums dark:border-white/[0.08] dark:text-[#98989D]">
                      <span>由</span>
                      <button
                        type="button"
                        title={`查看 ${detailEntry.authorName} 的个人主页`}
                        onClick={() => openAuthorProfile(detailEntry)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-black/[0.04] px-2 py-1 font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:bg-white/[0.07] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
                      >
                        <UserAvatarSquare
                          user={uploaderAvatarUser}
                          size="sm"
                          className="h-4 w-4 rounded-[4px]"
                        />
                        <span className="underline decoration-black/25 underline-offset-2 dark:decoration-white/30">
                          {detailEntry.authorName}
                        </span>
                        <UserTitleBadge tier={uploaderTitleTier} size="xs" />
                      </button>
                      <span>上传</span>
                      <span aria-hidden="true">·</span>
                      <span>发布于 {formatUploadDateTime(detailEntry.publishedAt)}</span>
                      {entrySupplements.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#007AFF] dark:text-[#0A84FF]">
                            已有 {entrySupplements.length} 条社区补充词条
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Full Card Metadata Archive */}
                  <div className="am-glass-card am-mobile-flat am-mobile-flat-divider space-y-5 rounded-3xl p-5 max-lg:px-0 max-lg:pt-5 max-lg:pb-0 sm:p-6">
                    <div className="am-mobile-flat grid grid-cols-1 gap-3 rounded-2xl bg-black/[0.03] p-4 text-xs leading-relaxed text-[#3A3A3C] tabular-nums max-lg:p-0 sm:grid-cols-2 dark:bg-white/[0.04] dark:text-[#D1D1D6]">
                      <div>
                        <span className="text-[#6E6E73] dark:text-[#98989D]">
                          首版发行：
                        </span>
                        {detailEntry.card.originalLabel || "—"}{" "}
                        {detailEntry.card.originalYear || ""}{" "}
                        {detailEntry.card.originalRegion
                          ? `(${detailEntry.card.originalRegion})`
                          : ""}
                      </div>
                      {(detailEntry.card.reissueLabel ||
                        detailEntry.card.reissueYear ||
                        detailEntry.card.reissueRegion) && (
                        <div>
                          <span className="text-[#6E6E73] dark:text-[#98989D]">
                            再版发行：
                          </span>
                          {detailEntry.card.reissueLabel || "—"}{" "}
                          {detailEntry.card.reissueYear || ""}{" "}
                          {detailEntry.card.reissueRegion
                            ? `(${detailEntry.card.reissueRegion})`
                            : ""}
                        </div>
                      )}
                      {detailEntry.card.catalogNumber && (
                        <div className="font-mono">
                          <span className="font-sans text-[#6E6E73] dark:text-[#98989D]">
                            编目编号：
                          </span>
                          {detailEntry.card.catalogNumber}
                        </div>
                      )}
                      <div>
                        <span className="text-[#6E6E73] dark:text-[#98989D]">
                          艺人 / 阵容：
                        </span>
                        {detailEntry.card.personnel || "—"}
                      </div>
                    </div>

                    {detailEntry.card.tagline && (
                      <div>
                        <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                          导语摘要
                        </div>
                        <p className="text-xs leading-relaxed whitespace-pre-line text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {detailEntry.card.tagline}
                        </p>
                      </div>
                    )}

                    {detailEntry.card.editionInfo && (
                      <div>
                        <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                          版本说明
                        </div>
                        <p className="text-xs leading-relaxed whitespace-pre-line text-[#3A3A3C] dark:text-[#D1D1D6]">
                          {detailEntry.card.editionInfo}
                        </p>
                      </div>
                    )}

                    {detailEntry.card.awardsAndReviews.some((a) => a.trim()) && (
                      <div>
                        <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                          奖项 / 评价
                        </div>
                        <ul className="space-y-1 text-xs leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                          {detailEntry.card.awardsAndReviews
                            .filter((a) => a.trim())
                            .map((item, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="font-bold text-[#6E6E73] dark:text-[#98989D]">
                                  ·
                                </span>
                                <span>{item}</span>
                              </li>
                            ))}
                        </ul>
                      </div>
                    )}

                    {detailEntry.card.musicalCharacteristics.some((p) =>
                      p.trim()
                    ) && (
                      <div>
                        <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                          音乐特性与背景
                        </div>
                        <div className="space-y-2 text-xs leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                          {detailEntry.card.musicalCharacteristics
                            .filter((p) => p.trim())
                            .map((para, idx) => (
                              <p key={idx} className="whitespace-pre-line">
                                {para}
                              </p>
                            ))}
                        </div>
                      </div>
                    )}

                    {detailEntry.card.tracklist.length > 0 && (
                      <div>
                        <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                          完整曲目列表（{detailEntry.card.tracklist.length} 首）
                        </div>
                        <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-[#3A3A3C] tabular-nums sm:grid-cols-2 dark:text-[#D1D1D6]">
                          {detailEntry.card.tracklist.map((t, i) => (
                            <div key={i} className="truncate">
                              {t}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {(creditDisplay || detailEntry.card.coverArtNote) && (
                      <div>
                        <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                          封面美学与视觉解析
                        </div>
                        {creditDisplay && (
                          <p className="text-xs text-[#3A3A3C] dark:text-[#D1D1D6]">
                            {creditDisplay}
                          </p>
                        )}
                        {detailEntry.card.coverArtNote && (
                          <p className="mt-1 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                            {detailEntry.card.coverArtNote}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Community Supplementary Entries Section */}
                  <div className="am-glass-card am-mobile-flat am-mobile-flat-divider space-y-4 rounded-3xl p-5 max-lg:px-0 max-lg:pt-5 max-lg:pb-0 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <MessageSquarePlus className="mt-0.5 h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                        <div>
                          <h2 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                            补充词条（{entrySupplements.length}）
                          </h2>
                          <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                            补充摘要、版本说明、奖项/评价或音乐特性；载入卡片编辑时可自由勾选与自定义内容混用
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Add Supplement Composer (blends seamlessly into parent glass card without nested frame or solid/gray fill) */}
                    <form
                      onSubmit={handleSubmitSupplement}
                      className="space-y-3 pt-1"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                        <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          我要补充词条
                        </span>
                        <div className="no-scrollbar max-w-full overflow-x-auto pb-0.5">
                          <div className="inline-flex min-w-max items-center">
                            <FluidSegmentedControl<CommunitySupplementCategory>
                              ariaLabel="选择补充词条分类"
                              size="xs"
                              shape="rounded"
                              layout="auto"
                              value={supplementCategory}
                              onChange={setSupplementCategory}
                              options={[
                                { value: "tagline", label: "导语摘要" },
                                { value: "editionInfo", label: "版本说明" },
                                { value: "awards", label: "奖项/评价" },
                                { value: "characteristics", label: "音乐特性" },
                              ]}
                            />
                          </div>
                        </div>
                      </div>

                      <GlassTextarea
                        rows={3}
                        value={supplementDraft}
                        onChange={(e) => setSupplementDraft(e.target.value)}
                        placeholder={
                          SUPPLEMENT_CATEGORY_META[supplementCategory].placeholder
                        }
                        className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-xs placeholder:text-[#86868B] dark:placeholder:text-[#8E8E93]"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                          {currentUser
                            ? `将以「${currentUser.nickname || currentUser.username}」身份署名发布`
                            : "登录后即可发布补充词条，与其他藏家共享唱片资料"}
                        </span>

                        {currentUser ? (
                          <button
                            type="submit"
                            disabled={!supplementDraft.trim()}
                            className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>提交补充词条</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onRequireAuth("请先登录后再补充社区词条")
                            }
                            className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>登录后补充词条</span>
                          </button>
                        )}
                      </div>
                    </form>

                    {/* Category Filter for Existing Supplements */}
                    <div className="sm:hidden">
                      <AppleGlassSelect<SupplementFilterTab>
                        ariaLabel="筛选补充词条分类"
                        size="sm"
                        value={supplementFilter}
                        onChange={setSupplementFilter}
                        options={[
                          {
                            value: "all",
                            label: `全部 (${entrySupplements.length})`,
                          },
                          {
                            value: "tagline",
                            label: `导语摘要 (${supplementCounts.tagline})`,
                          },
                          {
                            value: "editionInfo",
                            label: `版本说明 (${supplementCounts.editionInfo})`,
                          },
                          {
                            value: "awards",
                            label: `奖项/评价 (${supplementCounts.awards})`,
                          },
                          {
                            value: "characteristics",
                            label: `音乐特性 (${supplementCounts.characteristics})`,
                          },
                        ]}
                        className="w-full"
                      />
                    </div>
                    <div className="no-scrollbar hidden max-w-full overflow-x-auto pb-0.5 sm:block">
                      <div className="inline-flex min-w-max items-center">
                        <FluidSegmentedControl<SupplementFilterTab>
                          ariaLabel="筛选补充词条分类"
                          size="xs"
                          shape="rounded"
                          layout="auto"
                          value={supplementFilter}
                          onChange={setSupplementFilter}
                          options={[
                            {
                              value: "all",
                              label: `全部 (${entrySupplements.length})`,
                            },
                            {
                              value: "tagline",
                              label: `导语摘要 (${supplementCounts.tagline})`,
                            },
                            {
                              value: "editionInfo",
                              label: `版本说明 (${supplementCounts.editionInfo})`,
                            },
                            {
                              value: "awards",
                              label: `奖项/评价 (${supplementCounts.awards})`,
                            },
                            {
                              value: "characteristics",
                              label: `音乐特性 (${supplementCounts.characteristics})`,
                            },
                          ]}
                        />
                      </div>
                    </div>

                    {/* Existing Supplements List */}
                    {filteredSupplements.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-black/15 py-8 text-center text-xs text-[#6E6E73] dark:border-white/15 dark:text-[#98989D]">
                        {entrySupplements.length === 0
                          ? "暂无用户补充词条，欢迎补充关于这张唱片的首版细节、乐评或听感。"
                          : "当前分类下暂无补充词条。"}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredSupplements.map((supp) => {
                          const suppAvatarUser = resolveAuthorUserProfile({
                            userId: supp.authorId,
                            authorName: supp.authorName,
                            titleTier: supp.authorTitleTier,
                            currentUser,
                          });
                          const suppTier = resolveUserTitleTier({
                            role: suppAvatarUser.role,
                            titleTier: suppAvatarUser.titleTier ?? supp.authorTitleTier,
                            id: suppAvatarUser.id,
                            username: suppAvatarUser.username,
                            authorName: supp.authorName,
                          });
                          const canDeleteSupp = Boolean(
                            currentUser &&
                              (isAdmin || currentUser.id === supp.authorId)
                          );

                          return (
                            <div
                              key={supp.id}
                              className="am-mobile-flat rounded-2xl border border-black/[0.07] bg-white/45 p-3.5 max-lg:px-0 max-lg:py-3 max-lg:border-b max-lg:border-black/[0.07] max-lg:dark:border-white/[0.09] dark:border-white/[0.08] dark:bg-white/[0.04]"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-wrap items-center gap-2">
                                  <span className="rounded-md bg-[#007AFF]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#007AFF] dark:bg-[#0A84FF]/18 dark:text-[#0A84FF]">
                                    {
                                      SUPPLEMENT_CATEGORY_META[supp.category]
                                        .label
                                    }
                                  </span>
                                  <UserAvatarSquare
                                    user={suppAvatarUser}
                                    size="sm"
                                    className="h-4 w-4 rounded-[4px]"
                                  />
                                  <span className="truncate text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                    {supp.authorName}
                                  </span>
                                  <UserTitleBadge tier={suppTier} size="xs" />
                                  <span className="text-[11px] text-[#86868B] tabular-nums dark:text-[#636366]">
                                    {formatUploadDateTime(supp.createdAt)}
                                  </span>
                                </div>

                                {canDeleteSupp && onDeleteSupplement && (
                                  <button
                                    type="button"
                                    aria-label="删除补充词条"
                                    onClick={() =>
                                      onDeleteSupplement(detailEntry.id, supp.id)
                                    }
                                    className="am-glass-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-red-600 hover:bg-red-500/10 dark:text-red-400"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>删除</span>
                                  </button>
                                )}
                              </div>
                              <p className="mt-2 text-xs leading-relaxed whitespace-pre-line break-words text-[#3A3A3C] dark:text-[#D1D1D6]">
                                {supp.content}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        );
      })() : (
      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          if (isActive) {
            savedScrollTopRef.current = e.currentTarget.scrollTop;
          }
        }}
        className="no-scrollbar relative z-10 flex-1 overflow-y-auto px-4 pt-5 pb-20 sm:px-6 sm:pt-6 lg:px-9 lg:pt-7 lg:pb-20"
      >
        <div className="mx-auto w-full max-w-[1360px] space-y-5">
        {resolvedAuthorView ? (
          <motion.div
            key={`community-author-${resolvedAuthorView.avatarProfile.id || resolvedAuthorView.displayName}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-6"
          >
            {/* Top Back Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.07] pb-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setViewingAuthor(null);
                    setAuthorFormatFilter("all");
                  }}
                  className="am-glass-btn inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>返回卡片社区</span>
                </button>
                <span className="truncate text-xs text-[#6E6E73] dark:text-[#98989D]">
                  卡片社区 / 创作者主页
                </span>
              </div>
            </div>

            {/* Author Public Basic Info Card */}
            <div className="am-glass-card rounded-3xl p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-4">
                  <UserAvatarSquare
                    user={resolvedAuthorView.avatarProfile}
                    size="xl"
                  />

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1
                        style={{ fontFamily: "var(--font-display)" }}
                        className="truncate text-xl font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
                      >
                        {resolvedAuthorView.displayName}
                      </h1>
                      <UserTitleBadge
                        tier={resolvedAuthorView.titleTier}
                        size="sm"
                      />
                      {resolvedAuthorView.accountProfile?.username && (
                        <span className="font-mono text-xs text-[#6E6E73] dark:text-[#98989D]">
                          @{resolvedAuthorView.accountProfile.username}
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      {resolvedAuthorView.accountProfile?.createdAt ? (
                        <>
                          <span>
                            加入于{" "}
                            {formatDateLabel(
                              resolvedAuthorView.accountProfile.createdAt
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      ) : null}
                      {resolvedAuthorView.accountProfile?.lastLoginAt ? (
                        <>
                          <span>
                            最近活跃{" "}
                            {formatDateLabel(
                              resolvedAuthorView.accountProfile.lastLoginAt
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      ) : null}
                      <span>
                        社区公开作品 {resolvedAuthorView.allAuthorCards.length} 张
                      </span>
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                      {resolvedAuthorView.accountProfile?.bio?.trim()
                        ? resolvedAuthorView.accountProfile.bio
                        : "这位唱片档案创作者暂未填写个人简介。"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-5 border-t border-black/[0.06] pt-4 text-left tabular-nums sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6 dark:border-white/[0.08]">
                  <div>
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      社区上传
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {resolvedAuthorView.allAuthorCards.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      黑胶 LP
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {resolvedAuthorView.lpCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      CD 卡片
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {resolvedAuthorView.cdCount}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Author Uploaded Cards List */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {resolvedAuthorView.displayName} 上传的社区卡片
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                    点击任意卡片可预览完整档案并载入编辑器
                  </p>
                </div>

                <FluidSegmentedControl<CommunityFormatFilter>
                  ariaLabel="按介质筛选该用户上传的卡片"
                  size="sm"
                  shape="rounded"
                  layout="auto"
                  value={authorFormatFilter}
                  onChange={setAuthorFormatFilter}
                  options={[
                    {
                      value: "all",
                      label: `全部 (${resolvedAuthorView.allAuthorCards.length})`,
                    },
                    {
                      value: "lp",
                      label: `LP (${resolvedAuthorView.lpCount})`,
                    },
                    {
                      value: "cd",
                      label: `CD (${resolvedAuthorView.cdCount})`,
                    },
                  ]}
                />
              </div>

              {resolvedAuthorView.filteredAuthorCards.length === 0 ? (
                <div className="am-glass-card flex flex-col items-center justify-center rounded-2xl border-dashed border-black/15 py-14 text-center dark:border-white/15">
                  <Disc3 className="mb-2.5 h-7 w-7 text-[#86868B] opacity-70 dark:text-[#636366]" />
                  <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    当前筛选下暂无上传的社区卡片
                  </div>
                </div>
              ) : (
                <div className={`grid gap-5 ${GRID_COLUMNS_CLASS[columnsPerRow]}`}>
                  {resolvedAuthorView.filteredAuthorCards.map((entry) => {
                    const { card } = entry;
                    const isCd = card.cardFormat === "cd";
                    const coverSrc = resolveDisplayCoverUrl(card.coverUrl);
                    const coverFailed = brokenCoverIds[entry.id];
                    const artistDisplay =
                      formatBackArtistDisplay(card.personnel) || "未知艺人";
                    const titleDisplay = card.title.trim() || "未命名专辑";
                    const isFavorited =
                      Boolean(currentUser) && favoriteEntryIds.has(entry.id);

                    return (
                      <div
                        key={entry.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openEntryDetail(entry, viewingAuthor)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openEntryDetail(entry, viewingAuthor);
                          }
                        }}
                        className="group relative aspect-square w-full cursor-pointer overflow-hidden rounded-2xl border border-black/[0.08] bg-[#E8E4DC] text-left shadow-[0_10px_28px_rgba(0,0,0,0.08)] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D1D1F] dark:border-white/[0.1] dark:bg-[#2C2C2E] dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] dark:focus-visible:outline-white"
                      >
                        {coverSrc && !coverFailed ? (
                          <div className="h-full w-full transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.035]">
                            <ProgressiveCoverImage
                              rawUrl={card.coverUrl}
                              src={coverSrc}
                              alt={`${titleDisplay} - ${artistDisplay}`}
                              onError={() =>
                                setBrokenCoverIds((prev) => ({
                                  ...prev,
                                  [entry.id]: true,
                                }))
                              }
                            />
                          </div>
                        ) : (
                          <img
                            src={DEFAULT_COVER_PLACEHOLDER_URL}
                            alt={`${titleDisplay} - ${artistDisplay}`}
                            onError={handleCoverImageError}
                            className="h-full w-full object-cover"
                          />
                        )}

                        <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={isFavorited ? "取消收藏此卡片" : "收藏此卡片"}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleFavoriteClick(entry);
                            }}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap ${
                              isFavorited
                                ? "bg-white/92 text-[#1D1D1F] opacity-100 ring-1 ring-black/15 shadow-sm"
                                : "bg-black/58 text-white opacity-0 ring-1 ring-white/20 hover:bg-black/78 group-hover:opacity-100 group-focus-within:opacity-100"
                            }`}
                          >
                            {isFavorited ? (
                              <BookmarkCheck className="h-3.5 w-3.5 text-[#007AFF]" />
                            ) : (
                              <Bookmark className="h-3.5 w-3.5" />
                            )}
                            <span>{isFavorited ? "已收藏" : "收藏"}</span>
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              aria-label={`管理员删除 ${titleDisplay}`}
                              title="删除社区卡片"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteConfirmEntry(entry);
                              }}
                              className="inline-flex items-center gap-1 rounded-full bg-red-600/88 px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 ring-1 ring-white/20 backdrop-blur-md transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-red-600 group-hover:opacity-100 group-focus-within:opacity-100 whitespace-nowrap"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>删除</span>
                            </button>
                          )}
                        </div>

                        <span className="pointer-events-none absolute top-2.5 right-2.5 z-10 rounded-md bg-black/55 px-2 py-0.5 font-mono text-[10.5px] font-bold tracking-wider text-white uppercase backdrop-blur-md ring-1 ring-white/15">
                          {isCd ? "CD" : "LP"}
                        </span>

                        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/75 via-black/45 to-transparent px-3 pt-4 pb-2 transition-opacity duration-200 group-hover:opacity-0">
                          <div className="truncate text-[12.5px] leading-snug font-semibold text-white">
                            {titleDisplay} - {artistDisplay}
                          </div>
                        </div>

                        <div
                          style={{
                            backdropFilter: "blur(28px) saturate(200%)",
                            WebkitBackdropFilter: "blur(28px) saturate(200%)",
                          }}
                          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 translate-y-1.5 border-t border-white/22 bg-[#161618]/66 px-3 py-2.5 opacity-0 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-y-0 group-hover:opacity-100"
                        >
                          <div className="text-[12px] leading-snug font-semibold whitespace-normal break-words text-white">
                            {titleDisplay} - {artistDisplay}
                          </div>
                          <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[10.5px] text-white/80 tabular-nums">
                            <span className="truncate">
                              {[
                                card.originalLabel,
                                card.originalYear,
                                formatShortDate(entry.publishedAt),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        ) : (
        <motion.div
          key="community-gallery"
          initial={hasLeftGalleryRef.current ? { opacity: 0, y: 10 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-5"
        >
        {/* Page Title & Future DB Attribution */}
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1
              style={{ fontFamily: "var(--font-display)" }}
              className="text-2xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
            >
              卡片社区
            </h1>
            <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
              浏览社区分享的完整唱片档案卡，点击即可预览或载入编辑（当前为框架示例，数据库功能正在开发中，敬请期待。）
            </p>
          </div>
          <div className="text-xs font-medium text-[#6E6E73] tabular-nums dark:text-[#98989D]">
            显示 {filteredEntries.length} / {mergedEntries.length} 张卡片
          </div>
        </div>

        {/* Top Search Bar */}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D]" />
          <input
            type="text"
            aria-label="模糊搜索社区卡片"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="模糊搜索流派、唱片名称、歌手、厂牌、年份或编目编号..."
            className="am-glass-input w-full rounded-2xl py-2.5 pr-10 pl-10.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="清空搜索关键词"
              onClick={() => setSearchQuery("")}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-[#86868B] transition-colors hover:bg-black/5 hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter Bar + Top-Right Layout & View Mode Controls */}
        <div className="flex flex-col gap-2.5 border-b border-black/[0.07] pb-3.5 sm:gap-3 sm:pb-4 dark:border-white/[0.08] xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:items-center">
              <AppleGlassSelect<string>
                ariaLabel="按风格筛选"
                size="sm"
                value={genreFilter}
                onChange={setGenreFilter}
                options={genreOptions}
                className="w-full min-w-0 sm:w-[152px]"
              />

              <AppleGlassSelect<string>
                ariaLabel="按发行地区筛选"
                size="sm"
                value={regionFilter}
                onChange={setRegionFilter}
                options={regionOptions}
                className="w-full min-w-0 sm:w-[132px]"
              />

              <AppleGlassSelect<string>
                ariaLabel="按发行年份筛选"
                size="sm"
                value={yearFilter}
                onChange={setYearFilter}
                options={yearOptions}
                className="w-full min-w-0 sm:w-[116px]"
              />
            </div>

            <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start">
              <div className="flex min-w-0 items-center gap-2">
                <FluidSegmentedControl<CommunityFormatFilter>
                  ariaLabel="按发行介质筛选"
                  size="sm"
                  shape="rounded"
                  layout="auto"
                  value={formatFilter}
                  onChange={setFormatFilter}
                  options={[
                    { value: "all", label: "全部", title: "全部介质" },
                    { value: "lp", label: "LP" },
                    { value: "cd", label: "CD" },
                  ]}
                />

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="am-glass-btn inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>重置</span>
                  </button>
                )}
              </div>

              <div className="shrink-0 sm:hidden">
                <FluidSegmentedControl<CommunityViewMode>
                  ariaLabel="切换社区显示模式"
                  size="sm"
                  shape="rounded"
                  layout="auto"
                  value={viewMode}
                  onChange={setViewMode}
                  options={[
                    {
                      value: "grid",
                      label: null,
                      title: "方形专辑",
                      ariaLabel: "方形专辑",
                      icon: <LayoutGrid className="h-3.5 w-3.5 shrink-0" />,
                    },
                    {
                      value: "list",
                      label: null,
                      title: "专辑条目",
                      ariaLabel: "专辑条目",
                      icon: <List className="h-3.5 w-3.5 shrink-0" />,
                    },
                  ]}
                />
              </div>
            </div>
          </div>

          <div className="hidden flex-wrap items-center justify-end gap-2 shrink-0 sm:flex">
            <div
              className={`flex items-center gap-1.5 transition-opacity ${
                viewMode === "list"
                  ? "pointer-events-none opacity-45"
                  : "opacity-100"
              }`}
            >
              <span className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D] whitespace-nowrap">
                每行
              </span>
              <FluidSegmentedControl<string>
                ariaLabel="调节每行显示数量"
                size="sm"
                shape="rounded"
                layout="auto"
                disabled={viewMode === "list"}
                value={String(columnsPerRow)}
                onChange={(val) =>
                  setColumnsPerRow(Number(val) as CommunityColumnCount)
                }
                options={[
                  { value: "3", label: "3" },
                  { value: "4", label: "4" },
                  { value: "5", label: "5" },
                  { value: "6", label: "6" },
                ]}
              />
            </div>

            <FluidSegmentedControl<CommunityViewMode>
              ariaLabel="切换社区显示模式"
              size="sm"
              shape="rounded"
              layout="auto"
              value={viewMode}
              onChange={setViewMode}
              options={[
                {
                  value: "grid",
                  label: null,
                  title: "方形专辑",
                  ariaLabel: "方形专辑",
                  icon: <LayoutGrid className="h-3.5 w-3.5 shrink-0" />,
                },
                {
                  value: "list",
                  label: null,
                  title: "专辑条目",
                  ariaLabel: "专辑条目",
                  icon: <List className="h-3.5 w-3.5 shrink-0" />,
                },
              ]}
            />
          </div>
        </div>

        {/* Main Body: Square Cover Grid or Album Entry List */}
        {filteredEntries.length === 0 ? (
          <div className="am-glass-card flex flex-col items-center justify-center rounded-2xl border-dashed border-black/15 py-16 text-center dark:border-white/15">
            <Disc3 className="mb-3 h-8 w-8 text-[#86868B] opacity-70 dark:text-[#636366]" />
            <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              未找到匹配的社区卡片
            </div>
            <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
              尝试更改搜索关键词或重置筛选条件查看全部卡片
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="am-glass-btn mt-4 inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>重置全部筛选</span>
              </button>
            )}
          </div>
        ) : viewMode === "grid" ? (
          <div className={`grid gap-5 ${GRID_COLUMNS_CLASS[columnsPerRow]}`}>
            {paginatedEntries.map((entry) => {
              const { card } = entry;
              const isCd = card.cardFormat === "cd";
              const coverSrc = resolveDisplayCoverUrl(card.coverUrl);
              const coverFailed = brokenCoverIds[entry.id];
              const artistDisplay =
                formatBackArtistDisplay(card.personnel) || "未知艺人";
              const titleDisplay = card.title.trim() || "未命名专辑";
              const isFavorited =
                Boolean(currentUser) && favoriteEntryIds.has(entry.id);

              return (
                <div
                  key={entry.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openEntryDetail(entry)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openEntryDetail(entry);
                    }
                  }}
                  className="group relative aspect-square w-full cursor-pointer overflow-hidden rounded-2xl border border-black/[0.08] bg-[#E8E4DC] text-left shadow-[0_10px_28px_rgba(0,0,0,0.08)] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D1D1F] dark:border-white/[0.1] dark:bg-[#2C2C2E] dark:shadow-[0_14px_34px_rgba(0,0,0,0.42)] dark:focus-visible:outline-white"
                >
                  {coverSrc && !coverFailed ? (
                    <div className="h-full w-full transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.035]">
                      <ProgressiveCoverImage
                        rawUrl={card.coverUrl}
                        src={coverSrc}
                        alt={`${titleDisplay} - ${artistDisplay}`}
                        onError={() =>
                          setBrokenCoverIds((prev) => ({
                            ...prev,
                            [entry.id]: true,
                          }))
                        }
                      />
                    </div>
                  ) : (
                    <img
                      src={DEFAULT_COVER_PLACEHOLDER_URL}
                      alt={`${titleDisplay} - ${artistDisplay}`}
                      onError={handleCoverImageError}
                      className="h-full w-full object-cover"
                    />
                  )}

                  {/* Top-Left Hover Favorite & Admin Delete Buttons */}
                  <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={isFavorited ? "取消收藏此卡片" : "收藏此卡片"}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleFavoriteClick(entry);
                      }}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap ${
                        isFavorited
                          ? "bg-white/92 text-[#1D1D1F] opacity-100 ring-1 ring-black/15 shadow-sm"
                          : "bg-black/58 text-white opacity-0 ring-1 ring-white/20 hover:bg-black/78 group-hover:opacity-100 group-focus-within:opacity-100"
                      }`}
                    >
                      {isFavorited ? (
                        <BookmarkCheck className="h-3.5 w-3.5 text-[#007AFF]" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5" />
                      )}
                      <span>{isFavorited ? "已收藏" : "收藏"}</span>
                    </button>

                    {isAdmin && (
                      <button
                        type="button"
                        aria-label={`管理员删除 ${titleDisplay}`}
                        title="删除社区卡片"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteConfirmEntry(entry);
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-red-600/88 px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 ring-1 ring-white/20 backdrop-blur-md transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-red-600 group-hover:opacity-100 group-focus-within:opacity-100 whitespace-nowrap"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>删除</span>
                      </button>
                    )}
                  </div>

                  {/* Top-Right Media Format */}
                  <span className="pointer-events-none absolute top-2.5 right-2.5 z-10 rounded-md bg-black/55 px-2 py-0.5 font-mono text-[10.5px] font-bold tracking-wider text-white uppercase backdrop-blur-md ring-1 ring-white/15">
                    {isCd ? "CD" : "LP"}
                  </span>

                  {/* Bottom Strip Scrim at rest */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/75 via-black/45 to-transparent px-3 pt-4 pb-2 transition-opacity duration-200 group-hover:opacity-0">
                    <div className="truncate text-[12.5px] leading-snug font-semibold text-white">
                      {titleDisplay} - {artistDisplay}
                    </div>
                  </div>

                  {/* Hover Frosted-Glass Bar showing complete Title - Artist & attribution */}
                  <div
                    style={{
                      backdropFilter: "blur(28px) saturate(200%)",
                      WebkitBackdropFilter: "blur(28px) saturate(200%)",
                    }}
                    className="pointer-events-none absolute inset-x-0 bottom-0 z-20 translate-y-1.5 border-t border-white/22 bg-[#161618]/66 px-3 py-2.5 opacity-0 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-y-0 group-hover:opacity-100"
                  >
                    <div className="text-[12px] leading-snug font-semibold whitespace-normal break-words text-white">
                      {titleDisplay} - {artistDisplay}
                    </div>
                    <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[10.5px] text-white/80 tabular-nums">
                      <span className="truncate">{entry.authorName}</span>
                      <UserTitleBadge
                        tier={resolveUserTitleTier({
                          titleTier: entry.authorTitleTier,
                          authorId: entry.authorId,
                          authorName: entry.authorName,
                        })}
                        size="xs"
                        surface="dark"
                      />
                      <span className="shrink-0 text-white/65">
                        · {formatShortDate(entry.publishedAt)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-black/[0.06] border-t border-b border-black/[0.06] dark:divide-white/[0.08] dark:border-white/[0.08]">
            {paginatedEntries.map((entry) => {
              const { card } = entry;
              const isCd = card.cardFormat === "cd";
              const coverSrc = resolveDisplayCoverUrl(card.coverUrl);
              const coverFailed = brokenCoverIds[entry.id];
              const artistDisplay =
                formatBackArtistDisplay(card.personnel) || "未知艺人";
              const titleDisplay = card.title.trim() || "未命名专辑";
              const isFavorited =
                Boolean(currentUser) && favoriteEntryIds.has(entry.id);

              const metaParts = [
                isCd ? "CD" : "LP",
                card.originalYear?.trim(),
                card.genre?.trim(),
                card.originalRegion?.trim().toUpperCase(),
                card.originalLabel?.trim(),
                card.catalogNumber?.trim(),
              ].filter(Boolean);

              return (
                <div
                  key={entry.id}
                  onClick={() => openEntryDetail(entry)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openEntryDetail(entry);
                    }
                  }}
                  className="group flex cursor-pointer flex-col gap-2.5 px-1.5 py-3 transition-colors hover:bg-black/[0.03] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1D1D1F] sm:flex-row sm:items-center sm:gap-4 sm:px-2 sm:py-3.5 dark:hover:bg-white/[0.04] dark:focus-visible:outline-white"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                    {/* Small Square Cover on Far Left */}
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[#ECE8DF] shadow-2xs sm:h-14 sm:w-14 dark:border-white/12 dark:bg-[#2C2C2E]">
                      {coverSrc && !coverFailed ? (
                        <ProgressiveCoverImage
                          rawUrl={card.coverUrl}
                          src={coverSrc}
                          alt={titleDisplay}
                          onError={() =>
                            setBrokenCoverIds((prev) => ({
                              ...prev,
                              [entry.id]: true,
                            }))
                          }
                        />
                      ) : (
                        <img
                          src={DEFAULT_COVER_PLACEHOLDER_URL}
                          alt={titleDisplay}
                          onError={handleCoverImageError}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>

                    {/* Title, Artist, Year & Card Info */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="truncate text-[14.5px] font-semibold text-[#1D1D1F] sm:text-[15px] dark:text-[#F5F5F7]">
                          {titleDisplay}
                        </span>
                        <span className="truncate text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                          {artistDisplay}
                        </span>
                      </div>
                      <div className="mt-1 hidden flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#6E6E73] tabular-nums sm:flex dark:text-[#98989D]">
                        <span>{metaParts.join(" · ")}</span>
                        {entry.authorName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>上传者 {entry.authorName}</span>
                            <UserTitleBadge
                              tier={resolveUserTitleTier({
                                titleTier: entry.authorTitleTier,
                                authorId: entry.authorId,
                                authorName: entry.authorName,
                              })}
                              size="xs"
                            />
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{formatUploadDateTime(entry.publishedAt)}</span>
                        {(supplementsByEntry[entry.id]?.length ?? 0) > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-[#007AFF] dark:text-[#0A84FF]">
                              补充词条 {supplementsByEntry[entry.id]?.length}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Mobile Metadata Below Cover (2 clean single lines, no wrapping/overflow) */}
                  <div className="min-w-0 space-y-1 text-xs text-[#6E6E73] tabular-nums sm:hidden dark:text-[#98989D]">
                    {metaParts.length > 0 && (
                      <div className="truncate">{metaParts.join(" · ")}</div>
                    )}
                    <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden">
                      {entry.authorName && (
                        <>
                          <span className="min-w-0 truncate">
                            上传者 {entry.authorName}
                          </span>
                          <span className="shrink-0">
                            <UserTitleBadge
                              tier={resolveUserTitleTier({
                                titleTier: entry.authorTitleTier,
                                authorId: entry.authorId,
                                authorName: entry.authorName,
                              })}
                              size="xs"
                            />
                          </span>
                          <span aria-hidden="true" className="shrink-0">
                            ·
                          </span>
                        </>
                      )}
                      <span className="shrink-0 whitespace-nowrap">
                        {formatUploadDateTime(entry.publishedAt)}
                      </span>
                      {(supplementsByEntry[entry.id]?.length ?? 0) > 0 && (
                        <>
                          <span aria-hidden="true" className="shrink-0">
                            ·
                          </span>
                          <span className="shrink-0 whitespace-nowrap font-medium text-[#007AFF] dark:text-[#0A84FF]">
                            词条 {supplementsByEntry[entry.id]?.length}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div
                    className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {isAdmin && (
                      <button
                        type="button"
                        title="管理员删除社区卡片"
                        onClick={() => setDeleteConfirmEntry(entry)}
                        className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>删除</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleFavoriteClick(entry)}
                      className={`am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-opacity ${
                        isFavorited
                          ? "opacity-100 ring-1 ring-[#007AFF]/40 dark:ring-[#0A84FF]/45"
                          : "opacity-90 group-hover:opacity-100"
                      }`}
                    >
                      {isFavorited ? (
                        <BookmarkCheck className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5" />
                      )}
                      <span>{isFavorited ? "已收藏" : "收藏"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUseCard(entry.card, undefined, entry)}
                      className="am-glass-btn-contrast inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>使用卡片</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </motion.div>
        )}
        </div>
      </div>
      )}

      {/* Fixed Compact Centered Bottom Pagination Menu Bar matching AppleGlassSelect */}
      {!detailEntry && !resolvedAuthorView && filteredEntries.length > 0 && (
        <div className="pointer-events-none relative shrink-0 lg:absolute lg:inset-x-0 lg:bottom-0 lg:z-20">
          <div className="flex items-center justify-center px-6 pt-2 pb-3.5 lg:px-9 lg:pb-4">
            <div
              style={{
                backdropFilter: "blur(60px) saturate(220%)",
                WebkitBackdropFilter: "blur(60px) saturate(220%)",
              }}
              className="am-glass-dropdown pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-2xl px-4 py-2 backdrop-blur-[60px] backdrop-saturate-[220%]"
            >
              <span className="text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                第 {safeCurrentPage}/{totalPages} 页 · 共 {filteredEntries.length} 张
              </span>

              {/* Compact Centered Pagination Component */}
              <nav
                aria-label="卡片社区翻页"
                className="flex items-center gap-1"
              >
                <button
                  type="button"
                  aria-label="上一页"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => handlePageChange(safeCurrentPage - 1)}
                  className="am-glass-btn inline-flex h-7 items-center gap-0.5 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3 w-3" />
                  <span>上一页</span>
                </button>

                <div className="flex items-center gap-1 px-0.5">
                  {paginationItems.map((item) => {
                    if (item === "ellipsis-left" || item === "ellipsis-right") {
                      return (
                        <span
                          key={item}
                          className="px-1 text-[11px] text-[#86868B] dark:text-[#636366]"
                        >
                          …
                        </span>
                      );
                    }
                    const isCurrent = item === safeCurrentPage;
                    return (
                      <button
                        key={item}
                        type="button"
                        aria-label={`第 ${item} 页`}
                        aria-current={isCurrent ? "page" : undefined}
                        onClick={() => handlePageChange(item)}
                        className={`inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-[11px] font-medium tabular-nums transition-colors ${
                          isCurrent
                            ? "am-glass-btn-contrast font-semibold"
                            : "am-glass-btn"
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  aria-label="下一页"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => handlePageChange(safeCurrentPage + 1)}
                  className="am-glass-btn inline-flex h-7 items-center gap-0.5 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>下一页</span>
                  <ChevronRight className="h-3 w-3" />
                </button>
              </nav>

              {/* Compact Page Size Selector on the Right of Pagination */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#6E6E73] whitespace-nowrap dark:text-[#98989D]">
                  每页
                </span>
                <AppleGlassSelect<number>
                  ariaLabel="选择每页显示数量"
                  size="xs"
                  menuPlacement="top"
                  triggerVariant="transparent"
                  value={pageSize}
                  onChange={setPageSize}
                  options={COMMUNITY_PAGE_SIZE_OPTIONS}
                  className="w-[104px]"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin Community Card Delete Confirmation Modal */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {deleteConfirmEntry && (
              <React.Fragment key="community-admin-delete-portal">
                <motion.div
                  key="community-admin-delete-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => setDeleteConfirmEntry(null)}
                  className="fixed inset-0 z-[95] bg-black/24 dark:bg-black/55"
                />
                <div className="pointer-events-none fixed inset-0 z-[96] flex items-center justify-center p-4 sm:p-6">
                  <motion.div
                    key="community-admin-delete-dialog"
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 8 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    onClick={(e) => e.stopPropagation()}
                    role="alertdialog"
                    aria-modal="true"
                    aria-label={`确认删除社区卡片 ${deleteConfirmEntry.card.title || "未命名专辑"}`}
                    style={{
                      backdropFilter: "blur(60px) saturate(220%)",
                      WebkitBackdropFilter: "blur(60px) saturate(220%)",
                    }}
                    className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto w-full max-w-[440px] overflow-hidden rounded-3xl p-6"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/12 text-red-600 dark:bg-red-500/20 dark:text-red-400">
                        <AlertTriangle className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          确认删除社区卡片《{deleteConfirmEntry.card.title || "未命名专辑"}》？
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                          删除不符合规范或重复的卡片后，该卡片将立即从「卡片社区」中移除且无法恢复。
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmEntry(null)}
                        className="am-glass-btn rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = deleteConfirmEntry;
                          setDeleteConfirmEntry(null);
                          if (detailEntryId === target.id) {
                            setDetailEntryId(null);
                          }
                          onAdminDeleteEntry?.(target);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>确认删除</span>
                      </button>
                    </div>
                  </motion.div>
                </div>
              </React.Fragment>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
