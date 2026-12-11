import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as Select from "@radix-ui/react-select";
import { AnimatePresence, motion } from "motion/react";
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Disc,
  Disc3,
  Download,
  LayoutGrid,
  List,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import {
  getEffectiveCardDimensions,
  type VinylCardData,
} from "../types/card";
import {
  COMMUNITY_SAMPLE_CARDS,
  type CommunityCardEntry,
} from "../data/communityCards";
import {
  AppleGlassSelect,
  FluidMenuList,
  type AppleGlassSelectOption,
} from "./AppleGlassSelect";
import { FluidSegmentedControl } from "./FluidSegmentedControl";
import {
  formatBackArtistDisplay,
  resolveDisplayCoverUrl,
  VinylCard,
} from "./VinylCard";

type CommunityViewMode = "grid" | "list";
type CommunityFormatFilter = "all" | "lp" | "cd";
type CommunityColumnCount = 3 | 4 | 5 | 6;

interface CommunityGalleryPanelProps {
  isActive?: boolean;
  entries?: CommunityCardEntry[];
  savedCards?: VinylCardData[];
  onUseCard: (card: VinylCardData, targetFormat?: "lp" | "cd") => void;
  onSaveCard: (card: VinylCardData, communityEntryId?: string) => void;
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
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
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
  entries = COMMUNITY_SAMPLE_CARDS,
  savedCards = [],
  onUseCard,
  onSaveCard,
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
  const [previewEntry, setPreviewEntry] = useState<CommunityCardEntry | null>(null);
  const [previewSide, setPreviewSide] = useState<"front" | "back">("front");
  const [useMenuOpen, setUseMenuOpen] = useState(false);
  const [brokenCoverIds, setBrokenCoverIds] = useState<Record<string, boolean>>({});

  const savedEntryIdSet = useMemo(() => {
    const ids = new Set<string>();
    savedCards.forEach((c) => {
      if (c.communitySourceId) {
        ids.add(c.communitySourceId);
      }
    });
    return ids;
  }, [savedCards]);

  const mergedEntries = entries;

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

  const handleSaveCopy = (entry: CommunityCardEntry) => {
    if (savedEntryIdSet.has(entry.id)) return;
    onSaveCard(entry.card, entry.id);
  };

  const openEntryPreview = (entry: CommunityCardEntry) => {
    setPreviewSide("front");
    setUseMenuOpen(false);
    setPreviewEntry(entry);
  };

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
      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          if (isActive) {
            savedScrollTopRef.current = e.currentTarget.scrollTop;
          }
        }}
        className="no-scrollbar relative z-10 flex-1 overflow-y-auto px-6 pt-6 pb-20 lg:px-9 lg:pt-7 lg:pb-20"
      >
        <div className="mx-auto w-full max-w-[1360px] space-y-5">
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
        <div className="flex flex-col gap-3 border-b border-black/[0.07] pb-4 dark:border-white/[0.08] xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <AppleGlassSelect<string>
              ariaLabel="按风格筛选"
              size="sm"
              value={genreFilter}
              onChange={setGenreFilter}
              options={genreOptions}
              className="w-[152px]"
            />

            <AppleGlassSelect<string>
              ariaLabel="按发行地区筛选"
              size="sm"
              value={regionFilter}
              onChange={setRegionFilter}
              options={regionOptions}
              className="w-[132px]"
            />

            <AppleGlassSelect<string>
              ariaLabel="按发行年份筛选"
              size="sm"
              value={yearFilter}
              onChange={setYearFilter}
              options={yearOptions}
              className="w-[116px]"
            />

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

          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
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

              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => openEntryPreview(entry)}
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
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#EAE6DC] to-[#D6CFC2] p-4 text-center text-[#4F4A41] dark:from-[#2C2C30] dark:to-[#1F1F23] dark:text-[#D1D1D6]">
                      <Disc3 className="mb-2 h-8 w-8 opacity-65" />
                      <div className="line-clamp-1 text-xs font-semibold">
                        {titleDisplay}
                      </div>
                    </div>
                  )}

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

                  {/* Hover Frosted-Glass Bar showing complete Title - Artist */}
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
                  </div>
                </button>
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
              const isSaved = savedEntryIdSet.has(entry.id);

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
                  onClick={() => openEntryPreview(entry)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openEntryPreview(entry);
                    }
                  }}
                  className="group flex cursor-pointer items-center gap-4 px-2 py-3.5 transition-colors hover:bg-black/[0.03] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1D1D1F] dark:hover:bg-white/[0.04] dark:focus-visible:outline-white"
                >
                  {/* Small Square Cover on Far Left */}
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[#ECE8DF] shadow-2xs dark:border-white/12 dark:bg-[#2C2C2E]">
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
                      <div className="flex h-full w-full items-center justify-center text-[#86868B] dark:text-[#636366]">
                        <Disc3 className="h-5 w-5" />
                      </div>
                    )}
                  </div>

                  {/* Title, Artist, Year & Card Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="truncate text-[15px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {titleDisplay}
                      </span>
                      <span className="truncate text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                        {artistDisplay}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      {metaParts.join(" · ")}
                      {entry.authorName ? ` · 上传者 ${entry.authorName}` : ""}
                    </div>
                  </div>

                  {/* Row Actions */}
                  <div
                    className="flex shrink-0 items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={isSaved}
                      onClick={() => handleSaveCopy(entry)}
                      className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap disabled:cursor-default disabled:opacity-85"
                    >
                      {isSaved ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <BookmarkPlus className="h-3.5 w-3.5" />
                      )}
                      <span>{isSaved ? "已保存" : "保存"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUseCard(entry.card)}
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
        </div>
      </div>

      {/* Fixed Compact Centered Bottom Pagination Menu Bar matching AppleGlassSelect */}
      {filteredEntries.length > 0 && (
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

      {/* Community Card Full Detail Modal (portaled to document.body outside .am-editor-pane so 60px backdrop-filter blurs cleanly like AppleGlassSelect) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {previewEntry && (() => {
              const previewDims = getEffectiveCardDimensions(previewEntry.card);
              const stageScale = Math.min(
                300 / previewDims.widthPxPreview,
                420 / previewDims.frontHeightPxPreview,
                1.4
              );
              const cardW = previewDims.widthPxPreview;
              const cardH =
                previewSide === "back"
                  ? previewDims.backHeightPxPreview
                  : previewDims.frontHeightPxPreview;

              return (
                <React.Fragment key="community-card-modal-portal">
                  {/* Backdrop Scrim as sibling so modal stays free of parent backdrop-filter / opacity stacking groups */}
                  <motion.div
                    key="community-card-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => setPreviewEntry(null)}
                    className="fixed inset-0 z-[90] bg-black/18 dark:bg-black/42"
                  />
                  <div className="pointer-events-none fixed inset-0 z-[91] flex items-center justify-center p-4 sm:p-6">
                    <motion.div
                      key="community-card-dialog"
                      initial={{ opacity: 0, scale: 0.96, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: 8 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      onClick={(e) => e.stopPropagation()}
                      role="dialog"
                      aria-modal="true"
                      aria-label={`预览社区卡片 ${previewEntry.card.title}`}
                      style={{
                        backdropFilter: "blur(60px) saturate(220%)",
                        WebkitBackdropFilter: "blur(60px) saturate(220%)",
                      }}
                      className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto flex h-[min(88vh,680px)] w-full max-w-[920px] flex-col overflow-hidden rounded-3xl"
                    >
              {/* Modal Header */}
              <div className="flex shrink-0 items-center justify-between gap-4 border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.1]">
                <div className="min-w-0">
                  <div className="truncate text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {previewEntry.card.title || "未命名专辑"}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                    {formatBackArtistDisplay(previewEntry.card.personnel)} ·{" "}
                    {previewEntry.card.cardFormat === "cd" ? "CD" : "LP"} ·{" "}
                    {previewEntry.card.originalYear || "—"} ·{" "}
                    {previewEntry.card.genre || "—"} · 上传者{" "}
                    {previewEntry.authorName}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="关闭卡片预览"
                  onClick={() => setPreviewEntry(null)}
                  className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Modal Body: Rendered Card Preview + Metadata */}
              <div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-6 md:flex-row md:overflow-hidden">
                <div className="flex h-[510px] shrink-0 flex-col rounded-2xl bg-black/[0.04] p-4 dark:bg-white/[0.05] md:h-full md:w-[390px]">
                  <div className="flex shrink-0 items-center justify-center pb-3">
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
                  <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-visible py-2">
                    <div
                      className="relative shrink-0 overflow-hidden shadow-[0_6px_16px_rgba(0,0,0,0.13)] dark:shadow-[0_8px_20px_rgba(0,0,0,0.42)]"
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
                          card={previewEntry.card}
                          viewMode={previewSide}
                          disableSelectionAndDrag
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between gap-5 md:overflow-y-auto no-scrollbar">
                  <div className="space-y-4 text-xs leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                    <div>
                      <div className="mb-1 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                        版次与档案信息
                      </div>
                      <div className="space-y-1 tabular-nums">
                        <div>
                          介质制式：
                          {previewEntry.card.cardFormat === "cd"
                            ? "CD 实体卡片"
                            : "黑胶 LP 实体卡片"}
                        </div>
                        <div>
                          首版发行：{previewEntry.card.originalLabel || "—"}{" "}
                          {previewEntry.card.originalYear || ""}{" "}
                          {previewEntry.card.originalRegion
                            ? `(${previewEntry.card.originalRegion})`
                            : ""}
                        </div>
                        {previewEntry.card.catalogNumber && (
                          <div className="font-mono">
                            编目编号：{previewEntry.card.catalogNumber}
                          </div>
                        )}
                      </div>
                    </div>

                    {previewEntry.card.tagline && (
                      <div>
                        <div className="mb-1 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                          导语摘要
                        </div>
                        <p>{previewEntry.card.tagline}</p>
                      </div>
                    )}

                    {previewEntry.card.editionInfo && (
                      <div>
                        <div className="mb-1 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                          版本说明
                        </div>
                        <p>{previewEntry.card.editionInfo}</p>
                      </div>
                    )}

                    {previewEntry.card.tracklist.length > 0 && (
                      <div>
                        <div className="mb-1 text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                          曲目列表（{previewEntry.card.tracklist.length} 首）
                        </div>
                        <div className="grid grid-cols-1 gap-0.5 tabular-nums sm:grid-cols-2">
                          {previewEntry.card.tracklist.slice(0, 8).map((t, i) => (
                            <div key={i} className="truncate">
                              {t}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-black/[0.07] pt-4 dark:border-white/[0.08]">
                    {(() => {
                      const isEntrySaved = savedEntryIdSet.has(previewEntry.id);
                      return (
                        <>
                          <button
                            type="button"
                            disabled={isEntrySaved}
                            onClick={() => handleSaveCopy(previewEntry)}
                            className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap disabled:cursor-default disabled:opacity-85"
                          >
                            {isEntrySaved ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <BookmarkPlus className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {isEntrySaved ? "已保存至我的卡片" : "保存至我的卡片"}
                            </span>
                          </button>

                          <Select.Root
                            value=""
                            open={useMenuOpen}
                            onOpenChange={setUseMenuOpen}
                            onValueChange={(nextFmt) => {
                              if (nextFmt !== "lp" && nextFmt !== "cd") return;
                              const target = previewEntry.card;
                              setUseMenuOpen(false);
                              setPreviewEntry(null);
                              onUseCard(target, nextFmt);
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
                                    side="top"
                                    sideOffset={8}
                                    align="end"
                                    collisionPadding={8}
                                    style={{ zIndex: 9990 }}
                                    className="outline-none"
                                  >
                                    <motion.div
                                      initial={{ opacity: 0, scale: 0.94, y: 6 }}
                                      animate={{ opacity: 1, scale: 1, y: 0 }}
                                      exit={{
                                        opacity: 0,
                                        scale: 0.95,
                                        y: 4,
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
                                        transformOrigin: "bottom right",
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
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>
                    </motion.div>
                  </div>
                </React.Fragment>
              );
            })()}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
