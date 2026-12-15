import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Disc3,
  Download,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  FolderSync,
  LayoutGrid,
  List,
  Lock,
  LogIn,
  Pencil,
  Search,
  Square,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import type {
  CommunityCardEntry,
  UploadReviewStatus,
} from "../data/communityCards";
import { type VinylCardData } from "../types/card";
import {
  resolveUserTitleTier,
  type FavoriteCommunityEntry,
  type UserProfile,
  type UserTitleTier,
} from "../types/user";
import { formatUploadDateTime } from "../utils/userLibraryStore";
import {
  AppleGlassSelect,
  type AppleGlassSelectOption,
} from "./AppleGlassSelect";
import { FluidSegmentedControl } from "./FluidSegmentedControl";
import { UserTitleBadge } from "./UserTitleBadge";
import {
  DEFAULT_COVER_PLACEHOLDER_URL,
  formatBackArtistDisplay,
  handleCoverImageError,
  resolveDisplayCoverUrl,
} from "./VinylCard";

export type MyCardsSection = "local" | "creations" | "uploads" | "favorites";
type ArchiveViewMode = "grid" | "list";
type ArchiveColumnCount = 3 | 4 | 5 | 6;
type UploadStatusFilter = "all" | UploadReviewStatus;

const GRID_COLUMNS_CLASS: Record<ArchiveColumnCount, string> = {
  3: "grid-cols-2 sm:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
  6: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6",
};

const ARCHIVE_PAGE_SIZE_OPTIONS: Array<AppleGlassSelectOption<number>> = [
  { value: 10, label: "10 张 / 页" },
  { value: 15, label: "15 张 / 页" },
  { value: 20, label: "20 张 / 页" },
  { value: 30, label: "30 张 / 页" },
  { value: 50, label: "50 张 / 页" },
];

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

interface UnifiedDisplayItem {
  key: string;
  card: VinylCardData;
  authorId?: string;
  authorName?: string;
  authorTitleTier?: UserTitleTier;
  timestampLabel?: string;
  isCurrent?: boolean;
  entryId?: string;
  reviewStatus?: UploadReviewStatus;
  reviewNote?: string;
  duplicateCatalogNumber?: string;
}

interface DeleteConfirmState {
  section: MyCardsSection;
  items: UnifiedDisplayItem[];
}

interface SwipeableListRowProps {
  rowKey: string;
  isOpen: boolean;
  disabled: boolean;
  deleteLabel: string;
  onOpenChange: (open: boolean) => void;
  onRequestDelete: () => void;
  children: React.ReactNode;
}

const SWIPE_OPEN_WIDTH = 88;

const SwipeableArchiveRow: React.FC<SwipeableListRowProps> = ({
  isOpen,
  disabled,
  deleteLabel,
  onOpenChange,
  onRequestDelete,
  children,
}) => {
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const suppressClickRef = useRef(false);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startOffset: number;
    axis: "pending" | "horizontal" | "vertical";
  } | null>(null);

  useEffect(() => {
    if (disabled) {
      setDragOffset(null);
      dragStateRef.current = null;
    }
  }, [disabled]);

  const currentTranslate =
    dragOffset !== null ? dragOffset : isOpen ? -SWIPE_OPEN_WIDTH : 0;

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st || e.pointerId !== st.pointerId) return;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;

      if (st.axis === "pending") {
        if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
          st.axis = "vertical";
          dragStateRef.current = null;
          setDragOffset(null);
          return;
        }
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.1) {
          st.axis = "horizontal";
          suppressClickRef.current = true;
        } else {
          return;
        }
      }

      if (st.axis === "horizontal") {
        let next = st.startOffset + dx;
        if (next > 0) next = next * 0.2;
        if (next < -SWIPE_OPEN_WIDTH) {
          next = -SWIPE_OPEN_WIDTH - Math.min(20, (-SWIPE_OPEN_WIDTH - next) * 0.3);
        }
        setDragOffset(next);
      }
    };

    const handlePointerEnd = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st || e.pointerId !== st.pointerId) return;
      dragStateRef.current = null;
      if (st.axis === "horizontal") {
        const dx = e.clientX - st.startX;
        const rawOffset = st.startOffset + dx;
        const shouldOpen = rawOffset <= -36;
        onOpenChange(shouldOpen);
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);
      } else {
        suppressClickRef.current = false;
      }
      setDragOffset(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
    };
  }, [onOpenChange]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a, input, select, textarea")) {
      return;
    }
    suppressClickRef.current = false;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffset: isOpen ? -SWIPE_OPEN_WIDTH : 0,
      axis: "pending",
    };
  };

  const revealOpacity = Math.min(
    1,
    Math.max(0, -currentTranslate / SWIPE_OPEN_WIDTH)
  );

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* Revealed Right Delete Action */}
      {!disabled && (
        <div
          aria-hidden={!isOpen && dragOffset === null}
          style={{
            width: `${SWIPE_OPEN_WIDTH}px`,
            opacity: revealOpacity,
          }}
          className="absolute inset-y-0 right-0 flex items-center justify-center pl-2"
        >
          <button
            type="button"
            tabIndex={isOpen ? 0 : -1}
            onClick={(e) => {
              e.stopPropagation();
              onRequestDelete();
            }}
            className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-2xl bg-red-600 text-[11px] font-semibold text-white transition-colors hover:bg-red-700 active:scale-[0.98] dark:bg-red-500 dark:hover:bg-red-600"
          >
            <Trash2 className="h-4 w-4" />
            <span>{deleteLabel}</span>
          </button>
        </div>
      )}

      {/* Draggable Foreground Row */}
      <div
        onPointerDown={handlePointerDown}
        onClickCapture={(e) => {
          if (suppressClickRef.current) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
        onClick={() => {
          if (isOpen && !suppressClickRef.current) {
            onOpenChange(false);
          }
        }}
        style={{
          transform: `translate3d(${currentTranslate}px, 0, 0)`,
          transition:
            dragOffset !== null
              ? "none"
              : "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: "pan-y",
        }}
        className="relative z-10 select-none"
      >
        {children}
      </div>
    </div>
  );
};

interface SavedArchivePanelProps {
  currentUser: UserProfile | null;
  savedCards: VinylCardData[];
  userCreations: VinylCardData[];
  userUploads: CommunityCardEntry[];
  userFavorites: FavoriteCommunityEntry[];
  activeCardId: string;
  syncableLocalCount: number;
  onRequireAuth: () => void;
  onOpenUploadModal: (preselectCardId?: string) => void;
  onSyncLocalToCreations: () => void;
  onSaveLocalCardToCreations: (card: VinylCardData) => void;
  onLoadCard: (card: VinylCardData) => void;
  onDeleteLocalCard: (id: string) => void;
  onDeleteCreation: (id: string) => void;
  onRemoveUpload: (entryId: string) => void;
  onRemoveFavorite: (entryId: string) => void;
  onBatchDeleteLocalCards?: (ids: string[]) => void;
  onBatchDeleteCreations?: (ids: string[]) => void;
  onBatchRemoveUploads?: (entryIds: string[]) => void;
  onBatchRemoveFavorites?: (entryIds: string[]) => void;
  onGoCommunity: () => void;
  onLoadPreset: (preset: "adventure" | "blank") => void;
  onExportSingleCard: (card: VinylCardData) => void;
  onExportLibrary: () => void;
  onImportArchiveFile: (file: File, target?: "local" | "creations") => void;
}

export const SavedArchivePanel: React.FC<SavedArchivePanelProps> = ({
  currentUser,
  savedCards,
  userCreations,
  userUploads,
  userFavorites,
  activeCardId,
  syncableLocalCount,
  onRequireAuth,
  onOpenUploadModal,
  onSyncLocalToCreations,
  onSaveLocalCardToCreations,
  onLoadCard,
  onDeleteLocalCard,
  onDeleteCreation,
  onRemoveUpload,
  onRemoveFavorite,
  onBatchDeleteLocalCards,
  onBatchDeleteCreations,
  onBatchRemoveUploads,
  onBatchRemoveFavorites,
  onGoCommunity,
  onLoadPreset,
  onExportSingleCard,
  onExportLibrary,
  onImportArchiveFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [activeSection, setActiveSection] = useState<MyCardsSection>("local");
  const [filterCategory, setFilterCategory] = useState<"all" | "lp" | "cd">("all");
  const [uploadStatusFilter, setUploadStatusFilter] =
    useState<UploadStatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<ArchiveViewMode>("grid");
  const [columnsPerRow, setColumnsPerRow] = useState<ArchiveColumnCount>(5);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);

  // List swipe-to-delete state
  const [openSwipeKey, setOpenSwipeKey] = useState<string | null>(null);

  // Batch selection state
  const [batchMode, setBatchMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  // Delete confirmation modal state
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState | null>(
    null
  );

  const isGuestLockedSection = !currentUser && activeSection !== "local";

  const creationIdSet = useMemo(
    () => new Set(userCreations.map((c) => c.id)),
    [userCreations]
  );

  const uploadStatusCounts = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let rejected = 0;
    userUploads.forEach((entry) => {
      const status = entry.reviewStatus ?? "approved";
      if (status === "pending") pending++;
      else if (status === "rejected") rejected++;
      else approved++;
    });
    return { approved, pending, rejected };
  }, [userUploads]);

  const activeItems: UnifiedDisplayItem[] = useMemo(() => {
    if (activeSection === "local") {
      return savedCards.map((c) => ({
        key: c.id,
        card: c,
        isCurrent: c.id === activeCardId,
      }));
    }
    if (!currentUser) return [];
    if (activeSection === "creations") {
      return userCreations.map((c) => ({
        key: c.id,
        card: c,
        isCurrent: c.id === activeCardId,
      }));
    }
    if (activeSection === "uploads") {
      return userUploads
        .filter((entry) => {
          if (uploadStatusFilter === "all") return true;
          return (entry.reviewStatus ?? "approved") === uploadStatusFilter;
        })
        .map((entry) => ({
          key: entry.id,
          card: {
            ...entry.card,
            communitySourceId:
              entry.card.communitySourceId ||
              ((entry.reviewStatus ?? "approved") === "approved"
                ? entry.id
                : undefined),
          },
          authorId: entry.authorId,
          authorName: entry.authorName,
          authorTitleTier:
            entry.authorTitleTier ?? resolveUserTitleTier(currentUser),
          timestampLabel: `上传于 ${formatUploadDateTime(entry.publishedAt)}`,
          entryId: entry.id,
          reviewStatus: entry.reviewStatus ?? "approved",
          reviewNote: entry.reviewNote,
          duplicateCatalogNumber: entry.duplicateCatalogNumber,
        }));
    }
    return userFavorites.map((fav) => ({
      key: fav.entryId,
      card: {
        ...fav.card,
        communitySourceId: fav.card.communitySourceId || fav.entryId,
      },
      authorId: fav.authorId,
      authorName: fav.authorName,
      authorTitleTier: fav.authorTitleTier,
      timestampLabel: `收藏于 ${formatUploadDateTime(fav.favoritedAt)}`,
      entryId: fav.entryId,
    }));
  }, [
    activeSection,
    savedCards,
    activeCardId,
    currentUser,
    userCreations,
    userUploads,
    uploadStatusFilter,
    userFavorites,
  ]);

  const cdCount = useMemo(
    () => activeItems.filter((item) => item.card.cardFormat === "cd").length,
    [activeItems]
  );
  const lpCount = useMemo(
    () =>
      activeItems.filter((item) => (item.card.cardFormat ?? "lp") === "lp")
        .length,
    [activeItems]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeItems.filter((item) => {
      const c = item.card;
      const fmt = c.cardFormat ?? "lp";
      if (filterCategory === "lp" && fmt !== "lp") return false;
      if (filterCategory === "cd" && fmt !== "cd") return false;
      if (!q) return true;
      const haystack = [
        c.title,
        formatBackArtistDisplay(c.personnel),
        c.genre,
        c.originalLabel,
        c.reissueLabel,
        c.originalYear,
        c.catalogNumber,
        item.authorName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [activeItems, filterCategory, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
    setOpenSwipeKey(null);
  }, [activeSection, searchQuery, filterCategory, uploadStatusFilter, pageSize]);

  useEffect(() => {
    setBatchMode(false);
    setSelectedKeys([]);
    setOpenSwipeKey(null);
  }, [activeSection]);

  useEffect(() => {
    setOpenSwipeKey(null);
  }, [viewMode, currentPage]);

  useEffect(() => {
    if (filteredItems.length === 0 && batchMode) {
      setBatchMode(false);
      setSelectedKeys([]);
    }
  }, [filteredItems.length, batchMode]);

  useEffect(() => {
    const validKeys = new Set(activeItems.map((i) => i.key));
    setSelectedKeys((prev) => prev.filter((k) => validKeys.has(k)));
  }, [activeItems]);

  useEffect(() => {
    if (!deleteConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDeleteConfirm(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteConfirm]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedItems = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, safeCurrentPage, pageSize]);

  const paginationItems = useMemo(
    () => buildPaginationItems(safeCurrentPage, totalPages),
    [safeCurrentPage, totalPages]
  );

  const selectedKeySet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const allPageSelected =
    paginatedItems.length > 0 &&
    paginatedItems.every((item) => selectedKeySet.has(item.key));

  const toggleSelectKey = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleToggleSelectAllPage = () => {
    const pageKeys = paginatedItems.map((i) => i.key);
    if (allPageSelected) {
      const pageKeySet = new Set(pageKeys);
      setSelectedKeys((prev) => prev.filter((k) => !pageKeySet.has(k)));
    } else {
      setSelectedKeys((prev) => Array.from(new Set([...prev, ...pageKeys])));
    }
  };

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSectionChange = (next: MyCardsSection) => {
    setActiveSection(next);
    setSearchQuery("");
    setFilterCategory("all");
    setUploadStatusFilter("all");
  };

  const requestSingleDelete = (item: UnifiedDisplayItem) => {
    setOpenSwipeKey(null);
    setDeleteConfirm({
      section: activeSection,
      items: [item],
    });
  };

  const requestBatchDelete = () => {
    const targets = activeItems.filter((item) => selectedKeySet.has(item.key));
    if (targets.length === 0) return;
    setDeleteConfirm({
      section: activeSection,
      items: targets,
    });
  };

  const executeConfirmedDelete = () => {
    if (!deleteConfirm) return;
    const { section, items } = deleteConfirm;
    const keys = items.map((i) => i.key);
    const entryIds = items
      .map((i) => i.entryId)
      .filter((id): id is string => Boolean(id));

    if (section === "local") {
      if (items.length > 1 && onBatchDeleteLocalCards) {
        onBatchDeleteLocalCards(keys);
      } else {
        keys.forEach((id) => onDeleteLocalCard(id));
      }
    } else if (section === "creations") {
      if (items.length > 1 && onBatchDeleteCreations) {
        onBatchDeleteCreations(keys);
      } else {
        keys.forEach((id) => onDeleteCreation(id));
      }
    } else if (section === "uploads") {
      if (entryIds.length > 1 && onBatchRemoveUploads) {
        onBatchRemoveUploads(entryIds);
      } else {
        entryIds.forEach((id) => onRemoveUpload(id));
      }
    } else if (section === "favorites") {
      if (entryIds.length > 1 && onBatchRemoveFavorites) {
        onBatchRemoveFavorites(entryIds);
      } else {
        entryIds.forEach((id) => onRemoveFavorite(id));
      }
    }

    setDeleteConfirm(null);
    setOpenSwipeKey(null);
    if (batchMode) {
      setSelectedKeys([]);
      setBatchMode(false);
    }
  };

  const sectionSubtitle = (() => {
    if (activeSection === "local") {
      return `浏览器缓存的本地卡片 · 共 ${savedCards.length} 张（LP ${lpCount} · CD ${cdCount}）`;
    }
    if (!currentUser) {
      return "登录后可同步个人制作、社区上传与收藏卡片";
    }
    if (activeSection === "creations") {
      return `当前账号「${currentUser.nickname || currentUser.username}」制作的卡片文件 · 共 ${userCreations.length} 张`;
    }
    if (activeSection === "uploads") {
      return `已提交至卡片社区的上传记录 · 已通过 ${uploadStatusCounts.approved} · 审核中 ${uploadStatusCounts.pending} · 被驳回 ${uploadStatusCounts.rejected}`;
    }
    return `从卡片社区收藏的卡片 · 共 ${userFavorites.length} 张（不占用本地档案空间）`;
  })();

  const guestPromptText = (() => {
    if (activeSection === "creations") {
      return "请先登录账号，即可查看并管理你的「我的制作」卡片文件";
    }
    if (activeSection === "uploads") {
      return "请先登录账号，即可查看你上传至卡片社区的作品记录";
    }
    return "请先登录账号，即可查看你在卡片社区收藏的唱片卡片";
  })();

  const sectionOptions: Array<{ value: MyCardsSection; label: string }> = [
    { value: "local", label: `本地档案 (${savedCards.length})` },
    {
      value: "creations",
      label: currentUser ? `我的制作 (${userCreations.length})` : "我的制作",
    },
    {
      value: "uploads",
      label: currentUser ? `我的上传 (${userUploads.length})` : "我的上传",
    },
    {
      value: "favorites",
      label: currentUser ? `我的收藏 (${userFavorites.length})` : "我的收藏",
    },
  ];

  const compactGridButtons = columnsPerRow >= 5;
  const listDeleteLabel = activeSection === "favorites" ? "取消收藏" : "删除";

  const renderReviewStatusLine = (item: UnifiedDisplayItem) => {
    if (activeSection !== "uploads" || !item.reviewStatus) return null;
    if (item.reviewStatus === "approved") {
      return (
        <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">已通过审核 · 已在社区上线</span>
        </div>
      );
    }
    if (item.reviewStatus === "pending") {
      return (
        <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            审核中{item.duplicateCatalogNumber ? ` · 编号 ${item.duplicateCatalogNumber} 核验中` : " · 等待管理员审核上线"}
          </span>
        </div>
      );
    }
    return (
      <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-400">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">
          被驳回{item.reviewNote ? ` · ${item.reviewNote}` : ""}
        </span>
      </div>
    );
  };

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden lg:h-full">
      {/* Sibling pane backdrop to keep child glass surfaces crisp */}
      <div
        aria-hidden="true"
        className="am-editor-pane pointer-events-none absolute inset-0 z-0"
      />
      <div
        ref={scrollContainerRef}
        className="no-scrollbar relative z-10 flex-1 overflow-y-auto px-4 pt-5 pb-24 sm:px-6 sm:pt-6 lg:px-9 lg:pt-7 lg:pb-24"
      >
        <div className="mx-auto w-full max-w-[1360px] space-y-4 sm:space-y-5">
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1
                style={{ fontFamily: "var(--font-display)" }}
                className="text-2xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                我的卡片
              </h1>
              <p className="mt-1 text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                {sectionSubtitle}
              </p>
            </div>

            <div className="hidden flex-wrap items-center gap-2 shrink-0 lg:flex">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.vinylcard.json,.sleevenote.json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onImportArchiveFile(
                      file,
                      activeSection === "creations" ? "creations" : "local"
                    );
                    e.target.value = "";
                  }
                }}
              />

              {!isGuestLockedSection && (
                <button
                  type="button"
                  onClick={() => onOpenUploadModal()}
                  className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>上传卡片</span>
                </button>
              )}

              {activeSection === "local" && (
                <>
                  <button
                    type="button"
                    onClick={() => onLoadPreset("adventure")}
                    className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap"
                  >
                    <Disc3 className="h-3.5 w-3.5" />
                    <span>载入示例卡片</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadPreset("blank")}
                    className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>新建空白卡片</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>导入档案文件</span>
                  </button>
                  <button
                    type="button"
                    disabled={savedCards.length === 0}
                    onClick={onExportLibrary}
                    className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium disabled:opacity-45 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>导出全部档案</span>
                  </button>
                </>
              )}

              {activeSection === "creations" && currentUser && (
                <>
                  {syncableLocalCount > 0 && (
                    <button
                      type="button"
                      onClick={onSyncLocalToCreations}
                      className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap"
                    >
                      <FolderSync className="h-3.5 w-3.5" />
                      <span>同步本地制作 ({syncableLocalCount})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onLoadPreset("blank")}
                    className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>新建空白卡片</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium whitespace-nowrap"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>导入制作文件</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Mobile Search Bar (Top Position, Swapped with Category Controls) */}
          {!isGuestLockedSection && (
            <div className="relative w-full sm:hidden">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D]" />
              <input
                type="text"
                aria-label="搜索卡片"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索专辑名、艺人、流派、厂牌或编目编号..."
                className="am-glass-input w-full rounded-xl py-2 pr-8 pl-9 text-xs placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setSearchQuery("")}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-[#86868B] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* 4-Category Navigation (Dropdown on Mobile, Segmented Control on Desktop) */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
            <div className="sm:hidden">
              <AppleGlassSelect<MyCardsSection>
                ariaLabel="我的卡片分类导航"
                size="sm"
                value={activeSection}
                onChange={handleSectionChange}
                options={sectionOptions}
                className="w-full"
              />
            </div>

            <div className="no-scrollbar hidden max-w-full overflow-x-auto pb-0.5 sm:block">
              <div className="inline-flex min-w-max items-center">
                <FluidSegmentedControl<MyCardsSection>
                  ariaLabel="我的卡片分类导航"
                  size="md"
                  shape="rounded"
                  layout="auto"
                  value={activeSection}
                  onChange={handleSectionChange}
                  options={sectionOptions}
                />
              </div>
            </div>

            {activeSection === "uploads" && currentUser && (
              <div className="no-scrollbar max-w-full overflow-x-auto pb-0.5">
                <div className="inline-flex min-w-max items-center">
                  <FluidSegmentedControl<UploadStatusFilter>
                    ariaLabel="按审核状态筛选我的上传"
                    size="sm"
                    shape="rounded"
                    layout="auto"
                    value={uploadStatusFilter}
                    onChange={setUploadStatusFilter}
                    options={[
                      { value: "all", label: `全部 (${userUploads.length})` },
                      {
                        value: "approved",
                        label: `已通过审核 (${uploadStatusCounts.approved})`,
                      },
                      {
                        value: "pending",
                        label: `审核中 (${uploadStatusCounts.pending})`,
                      },
                      {
                        value: "rejected",
                        label: `被驳回 (${uploadStatusCounts.rejected})`,
                      },
                    ]}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Guest Lock Gate for User-Only Sections */}
          {isGuestLockedSection ? (
            <div className="am-glass-empty flex flex-col items-center justify-center rounded-3xl px-6 py-20 text-center">
              <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-black/[0.05] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#98989D]">
                <Lock className="h-5 w-5" />
              </div>
              <p className="max-w-md text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                {guestPromptText}
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="am-glass-btn-contrast mt-5 inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>前往登录</span>
              </button>
            </div>
          ) : (
            <>
              {/* Search & Filter Bar matching CommunityGalleryPanel + Batch Mode Toggle */}
              <div className="flex flex-col gap-2.5 border-b border-black/[0.07] pb-3.5 sm:gap-3 sm:pb-4 xl:flex-row xl:items-center xl:justify-between dark:border-white/[0.08]">
                <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                  <div className="relative hidden w-full sm:block sm:min-w-[220px] sm:flex-1 sm:max-w-md">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D]" />
                    <input
                      type="text"
                      aria-label="搜索卡片"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="搜索专辑名、艺人、流派、厂牌或编目编号..."
                      className="am-glass-input w-full rounded-xl py-2 pr-8 pl-9 text-xs placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        aria-label="清空搜索"
                        onClick={() => setSearchQuery("")}
                        className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-[#86868B] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 sm:justify-start">
                    <div className="no-scrollbar min-w-0 overflow-x-auto">
                      <FluidSegmentedControl<"all" | "cd" | "lp">
                        ariaLabel="按制式筛选"
                        size="sm"
                        shape="rounded"
                        layout="auto"
                        value={filterCategory}
                        onChange={setFilterCategory}
                        options={[
                          { value: "all", label: `全部 (${activeItems.length})` },
                          { value: "cd", label: `CD (${cdCount})` },
                          { value: "lp", label: `LP (${lpCount})` },
                        ]}
                      />
                    </div>

                    <div className="shrink-0 sm:hidden">
                      <FluidSegmentedControl<ArchiveViewMode>
                        ariaLabel="切换视图"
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

                {/* Columns per row + Grid/List View Toggle + Batch Action Button */}
                <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 sm:justify-end">
                  <span className="text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                    显示 {filteredItems.length} 张
                  </span>

                  {filteredItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setBatchMode((prev) => {
                          if (prev) setSelectedKeys([]);
                          return !prev;
                        });
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        batchMode
                          ? "am-glass-btn-contrast font-semibold"
                          : "am-glass-btn"
                      }`}
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      <span>{batchMode ? "退出批量" : "批量操作"}</span>
                    </button>
                  )}

                  <div
                    className={`hidden items-center gap-1.5 transition-opacity sm:flex ${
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
                        setColumnsPerRow(Number(val) as ArchiveColumnCount)
                      }
                      options={[
                        { value: "3", label: "3" },
                        { value: "4", label: "4" },
                        { value: "5", label: "5" },
                        { value: "6", label: "6" },
                      ]}
                    />
                  </div>

                  <div className="hidden sm:block">
                    <FluidSegmentedControl<ArchiveViewMode>
                      ariaLabel="切换视图"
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

              {/* Batch Operation Bar */}
              <AnimatePresence>
                {batchMode && filteredItems.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="am-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                        已选 {selectedKeys.length} 项
                      </span>
                      <button
                        type="button"
                        onClick={handleToggleSelectAllPage}
                        className="am-glass-btn rounded-full px-3 py-1 text-[11px] font-medium"
                      >
                        {allPageSelected ? "取消全选本页" : "全选本页"}
                      </button>
                      {selectedKeys.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedKeys([])}
                          className="am-glass-btn rounded-full px-3 py-1 text-[11px] font-medium"
                        >
                          清空选择
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={selectedKeys.length === 0}
                        onClick={requestBatchDelete}
                        className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-red-500 dark:hover:bg-red-600 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>
                          {activeSection === "favorites"
                            ? `批量取消收藏 (${selectedKeys.length})`
                            : `批量删除 (${selectedKeys.length})`}
                        </span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Cards Grid / List / Empty State */}
              {filteredItems.length === 0 ? (
                <div className="am-glass-empty flex flex-col items-center justify-center rounded-3xl px-6 py-16 text-center">
                  <div className="mb-3.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-black/[0.05] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#98989D]">
                    <Disc3 className="h-5 w-5" />
                  </div>
                  <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {activeItems.length === 0
                      ? activeSection === "local"
                        ? "本地档案缓存中暂无卡片"
                        : activeSection === "creations"
                          ? "「我的制作」中暂无卡片文件"
                          : activeSection === "uploads"
                            ? uploadStatusFilter === "all"
                              ? "你尚未上传任何卡片至社区"
                              : uploadStatusFilter === "approved"
                                ? "暂无已通过审核的上传卡片"
                                : uploadStatusFilter === "pending"
                                  ? "当前没有审核中的卡片"
                                  : "当前没有被驳回的卡片"
                            : "「我的收藏」中暂无卡片"
                      : "当前筛选条件下没有匹配的卡片"}
                  </div>
                  <p className="mt-1 max-w-md text-xs text-[#6E6E73] dark:text-[#98989D]">
                    {activeItems.length === 0
                      ? activeSection === "local"
                        ? "你可以新建空白卡片、载入示例，或从本地导入 .vinylcard.json 档案文件"
                        : activeSection === "creations"
                          ? "在编辑区点击保存卡片、导入制作文件或同步本地制作后，卡片会保存于此"
                          : activeSection === "uploads"
                            ? uploadStatusFilter === "all"
                              ? "点击右上角「上传卡片」，即可从「我的制作」选择作品发布至卡片社区"
                              : "可切换上方审核状态分类查看其他上传记录"
                            : "前往「卡片社区」，鼠标悬停任意卡片并点击「收藏」即可保存至此处"
                      : "请尝试调整搜索关键词或制式筛选"}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {activeItems.length === 0 && activeSection === "local" && (
                      <button
                        type="button"
                        onClick={() => onLoadPreset("blank")}
                        className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
                      >
                        <FilePlus2 className="h-3.5 w-3.5" />
                        <span>新建空白卡片</span>
                      </button>
                    )}
                    {activeItems.length === 0 && activeSection === "creations" && (
                      <>
                        {syncableLocalCount > 0 && (
                          <button
                            type="button"
                            onClick={onSyncLocalToCreations}
                            className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium"
                          >
                            <FolderSync className="h-3.5 w-3.5" />
                            <span>同步本地制作 ({syncableLocalCount})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onLoadPreset("blank")}
                          className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
                        >
                          <FilePlus2 className="h-3.5 w-3.5" />
                          <span>新建空白卡片</span>
                        </button>
                      </>
                    )}
                    {activeItems.length === 0 &&
                      activeSection === "uploads" &&
                      uploadStatusFilter === "all" && (
                        <button
                          type="button"
                          onClick={() => onOpenUploadModal()}
                          className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>选择制作并上传</span>
                        </button>
                      )}
                    {activeItems.length === 0 && activeSection === "favorites" && (
                      <button
                        type="button"
                        onClick={onGoCommunity}
                        className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
                      >
                        <Compass className="h-3.5 w-3.5" />
                        <span>浏览卡片社区</span>
                      </button>
                    )}
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setFilterCategory("all");
                        }}
                        className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium"
                      >
                        <span>重置筛选</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : viewMode === "grid" ? (
                <div className={`grid gap-4 ${GRID_COLUMNS_CLASS[columnsPerRow]}`}>
                  {paginatedItems.map((item) => {
                    const c = item.card;
                    const isCurrent = Boolean(item.isCurrent);
                    const isSelected = selectedKeySet.has(item.key);
                    const isCd = c.cardFormat === "cd";
                    const artist = formatBackArtistDisplay(c.personnel);
                    const metaParts = [
                      isCd ? "CD" : "LP",
                      c.originalYear,
                      c.originalLabel,
                      c.catalogNumber,
                    ].filter(Boolean);
                    const coverSrc = c.coverUrl
                      ? resolveDisplayCoverUrl(c.coverUrl)
                      : "";
                    const alreadyInCreations = creationIdSet.has(c.id);

                    return (
                      <div
                        key={item.key}
                        onClick={
                          batchMode ? () => toggleSelectKey(item.key) : undefined
                        }
                        className={`am-glass-card group flex flex-col overflow-hidden rounded-2xl p-3 transition-transform duration-200 ${
                          batchMode ? "cursor-pointer" : "hover:-translate-y-0.5"
                        } ${
                          isSelected
                            ? "ring-2 ring-[#007AFF] dark:ring-[#0A84FF]"
                            : isCurrent
                              ? "ring-2 ring-[#1D1D1F]/70 dark:ring-white/75"
                              : ""
                        }`}
                      >
                        <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-black/[0.08] bg-[#EAE6DC] dark:border-white/[0.1] dark:bg-[#2C2C2E]">
                          <img
                            src={coverSrc || DEFAULT_COVER_PLACEHOLDER_URL}
                            alt={c.title || "默认唱片封面"}
                            referrerPolicy="no-referrer"
                            onError={handleCoverImageError}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          <span className="pointer-events-none absolute top-2 right-2 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-white uppercase backdrop-blur-xs">
                            {isCd ? "CD" : "LP"}
                          </span>
                          {batchMode ? (
                            <span
                              className={`absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-lg border transition-colors ${
                                isSelected
                                  ? "border-[#007AFF] bg-[#007AFF] text-white"
                                  : "border-white/60 bg-black/45 text-white/90"
                              }`}
                            >
                              {isSelected ? (
                                <Check className="h-3.5 w-3.5" />
                              ) : (
                                <Square className="h-3.5 w-3.5" />
                              )}
                            </span>
                          ) : (
                            isCurrent && (
                              <span className="pointer-events-none absolute top-2 left-2 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                                当前编辑中
                              </span>
                            )
                          )}
                        </div>

                        <div className="mt-3 min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {c.title || "未命名专辑"}
                          </div>
                          <div className="mt-0.5 truncate text-xs text-[#3A3A3C] dark:text-[#D1D1D6]">
                            {artist || c.genre || "未知艺人"}
                          </div>
                          <div className="mt-1 truncate text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                            {metaParts.join(" · ") || "无元数据"}
                          </div>
                          {(item.authorName || item.timestampLabel) && (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                              {item.authorName && (
                                <>
                                  <span className="truncate max-w-full">
                                    {item.authorName}
                                  </span>
                                  <UserTitleBadge
                                    tier={resolveUserTitleTier({
                                      titleTier: item.authorTitleTier,
                                      authorId: item.authorId,
                                      authorName: item.authorName,
                                    })}
                                    size="xs"
                                  />
                                </>
                              )}
                              {item.timestampLabel && (
                                <span className="truncate">
                                  {item.authorName ? `· ${item.timestampLabel}` : item.timestampLabel}
                                </span>
                              )}
                            </div>
                          )}
                          {renderReviewStatusLine(item)}
                        </div>

                        <div
                          onClick={(e) => {
                            if (batchMode) e.stopPropagation();
                          }}
                          className="mt-3 flex items-center justify-center gap-2 border-t border-black/[0.06] pt-2.5 sm:justify-between sm:gap-1 dark:border-white/[0.08]"
                        >
                          <button
                            type="button"
                            title="编辑卡片"
                            aria-label={`编辑 ${c.title || "卡片"}`}
                            onClick={() => onLoadCard(c)}
                            className={`am-glass-btn-contrast inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full p-0 leading-none font-semibold whitespace-nowrap sm:w-auto sm:min-w-0 sm:flex-1 sm:gap-1 ${
                              compactGridButtons
                                ? "sm:h-7 sm:px-2 sm:py-1.5 sm:text-[11px]"
                                : "sm:h-8 sm:px-3 sm:py-1.5 sm:text-xs"
                            }`}
                          >
                            <Pencil className="h-3.5 w-3.5 shrink-0" />
                            <span className="hidden truncate sm:inline">
                              {compactGridButtons ? "编辑" : "载入编辑"}
                            </span>
                          </button>

                          {activeSection === "local" &&
                            currentUser &&
                            !alreadyInCreations &&
                            !c.communitySourceId && (
                              <button
                                type="button"
                                title="同步保存至「我的制作」"
                                aria-label={`保存 ${c.title || "卡片"} 至我的制作`}
                                onClick={() => onSaveLocalCardToCreations(c)}
                                className={`am-glass-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full p-0 leading-none ${
                                  compactGridButtons ? "sm:h-7 sm:w-7" : "sm:h-8 sm:w-8"
                                }`}
                              >
                                <FolderSync className="h-3.5 w-3.5 shrink-0" />
                              </button>
                            )}

                          {activeSection === "creations" && (
                            <button
                              type="button"
                              title="上传此卡片至卡片社区"
                              aria-label={`上传 ${c.title || "卡片"} 至卡片社区`}
                              onClick={() => onOpenUploadModal(c.id)}
                              className={`am-glass-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full p-0 leading-none ${
                                compactGridButtons ? "sm:h-7 sm:w-7" : "sm:h-8 sm:w-8"
                              }`}
                            >
                              <Upload className="h-3.5 w-3.5 shrink-0" />
                            </button>
                          )}

                          <button
                            type="button"
                            title="导出文字与封面档案文件"
                            aria-label={`导出 ${c.title || "卡片"}`}
                            onClick={() => onExportSingleCard(c)}
                            className={`am-glass-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full p-0 leading-none ${
                              compactGridButtons ? "sm:h-7 sm:w-7" : "sm:h-8 sm:w-8"
                            }`}
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                          </button>

                          {activeSection === "favorites" && item.entryId ? (
                            <button
                              type="button"
                              title="取消收藏"
                              aria-label="取消收藏"
                              onClick={() => requestSingleDelete(item)}
                              className={`am-glass-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full p-0 leading-none text-[#007AFF] hover:text-red-600 dark:text-[#0A84FF] dark:hover:text-red-400 ${
                                compactGridButtons ? "sm:h-7 sm:w-7" : "sm:h-8 sm:w-8"
                              }`}
                            >
                              <BookmarkCheck className="h-3.5 w-3.5 shrink-0" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              title={
                                activeSection === "uploads"
                                  ? "删除上传卡片"
                                  : "删除卡片"
                              }
                              aria-label="删除卡片"
                              onClick={() => requestSingleDelete(item)}
                              className={`am-glass-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full p-0 leading-none text-[#6E6E73] hover:text-red-600 dark:text-[#98989D] dark:hover:text-red-400 ${
                                compactGridButtons ? "sm:h-7 sm:w-7" : "sm:h-8 sm:w-8"
                              }`}
                            >
                              <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {paginatedItems.map((item) => {
                    const c = item.card;
                    const isCurrent = Boolean(item.isCurrent);
                    const isSelected = selectedKeySet.has(item.key);
                    const isCd = c.cardFormat === "cd";
                    const artist = formatBackArtistDisplay(c.personnel);
                    const metaLine = [
                      isCd ? "CD" : "LP",
                      artist,
                      c.genre,
                      c.originalLabel,
                      c.originalYear,
                      c.catalogNumber,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    const coverSrc = c.coverUrl
                      ? resolveDisplayCoverUrl(c.coverUrl)
                      : "";

                    return (
                      <SwipeableArchiveRow
                        key={item.key}
                        rowKey={item.key}
                        isOpen={openSwipeKey === item.key}
                        disabled={batchMode}
                        deleteLabel={listDeleteLabel}
                        onOpenChange={(open) =>
                          setOpenSwipeKey(open ? item.key : null)
                        }
                        onRequestDelete={() => requestSingleDelete(item)}
                      >
                        <div
                          onClick={
                            batchMode ? () => toggleSelectKey(item.key) : undefined
                          }
                          className={`flex flex-col gap-2.5 rounded-2xl px-3 py-3 transition-colors sm:flex-row sm:items-center sm:gap-4 sm:px-3.5 ${
                            batchMode ? "cursor-pointer" : ""
                          } ${
                            isSelected
                              ? "bg-[#007AFF]/10 ring-1 ring-[#007AFF]/50 dark:bg-[#0A84FF]/15 dark:ring-[#0A84FF]/50"
                              : isCurrent
                                ? "bg-black/[0.055] dark:bg-white/[0.085]"
                                : "bg-black/[0.02] hover:bg-black/[0.045] dark:bg-white/[0.025] dark:hover:bg-white/[0.055]"
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                            {batchMode && (
                              <span
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                  isSelected
                                    ? "border-[#007AFF] bg-[#007AFF] text-white"
                                    : "border-black/25 bg-white/60 text-transparent dark:border-white/30 dark:bg-white/10"
                                }`}
                              >
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            )}

                            <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[#F2F2F7] sm:h-14 sm:w-14 dark:border-white/12 dark:bg-[#2C2C2E]">
                              <img
                                src={coverSrc || DEFAULT_COVER_PLACEHOLDER_URL}
                                alt={c.title || "默认唱片封面"}
                                referrerPolicy="no-referrer"
                                onError={handleCoverImageError}
                                className="h-full w-full object-cover"
                              />
                              <span className="absolute right-1 bottom-1 rounded-[4px] bg-black/60 px-1 py-0.5 font-mono text-[8px] font-bold text-white uppercase backdrop-blur-xs">
                                {isCd ? "CD" : "LP"}
                              </span>
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="truncate text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {c.title || "未命名专辑"}
                                </span>
                                {isCurrent && (
                                  <span className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                                    · 当前编辑中
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 hidden flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#6E6E73] tabular-nums sm:flex dark:text-[#98989D]">
                                <span>{metaLine || "无元数据"}</span>
                                {item.authorName && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{item.authorName}</span>
                                    <UserTitleBadge
                                      tier={resolveUserTitleTier({
                                        titleTier: item.authorTitleTier,
                                        authorId: item.authorId,
                                        authorName: item.authorName,
                                      })}
                                      size="xs"
                                    />
                                  </>
                                )}
                                {item.timestampLabel && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{item.timestampLabel}</span>
                                  </>
                                )}
                              </div>
                              <div className="hidden sm:block">
                                {renderReviewStatusLine(item)}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1 sm:hidden">
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                              <span>{metaLine || "无元数据"}</span>
                              {item.authorName && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.authorName}</span>
                                  <UserTitleBadge
                                    tier={resolveUserTitleTier({
                                      titleTier: item.authorTitleTier,
                                      authorId: item.authorId,
                                      authorName: item.authorName,
                                    })}
                                    size="xs"
                                  />
                                </>
                              )}
                              {item.timestampLabel && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.timestampLabel}</span>
                                </>
                              )}
                            </div>
                            {renderReviewStatusLine(item)}
                          </div>

                          <div
                            onClick={(e) => {
                              if (batchMode) e.stopPropagation();
                            }}
                            className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => onLoadCard(c)}
                              className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap"
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              <span>编辑</span>
                            </button>

                            {activeSection === "creations" && (
                              <button
                                type="button"
                                onClick={() => onOpenUploadModal(c.id)}
                                className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                              >
                                <Upload className="h-3.5 w-3.5" />
                                <span>上传</span>
                              </button>
                            )}

                            <button
                              type="button"
                              title="导出文字与封面档案文件"
                              onClick={() => onExportSingleCard(c)}
                              className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>导出</span>
                            </button>
                          </div>
                        </div>
                      </SwipeableArchiveRow>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Fixed Compact Centered Bottom Pagination Menu Bar matching CommunityGalleryPanel */}
      {!isGuestLockedSection && filteredItems.length > 0 && (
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
                第 {safeCurrentPage}/{totalPages} 页 · 共 {filteredItems.length} 张
              </span>

              <nav aria-label="我的卡片翻页" className="flex items-center gap-1">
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
                  options={ARCHIVE_PAGE_SIZE_OPTIONS}
                  className="w-[104px]"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete / Batch Delete Confirmation Modal */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {deleteConfirm && (() => {
              const count = deleteConfirm.items.length;
              const isBatch = count > 1;
              const firstTitle =
                deleteConfirm.items[0]?.card.title || "未命名专辑";
              const isUploads = deleteConfirm.section === "uploads";
              const isFavorites = deleteConfirm.section === "favorites";

              const heading = isFavorites
                ? isBatch
                  ? `确认取消收藏选中的 ${count} 张卡片？`
                  : `确认取消收藏《${firstTitle}》？`
                : isUploads
                  ? isBatch
                    ? `确认删除选中的 ${count} 张上传卡片？`
                    : `确认删除上传卡片《${firstTitle}》？`
                  : isBatch
                    ? `确认删除选中的 ${count} 张卡片？`
                    : `确认删除《${firstTitle}》？`;

              return (
                <React.Fragment key="archive-delete-confirm-portal">
                  <motion.div
                    key="archive-delete-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => setDeleteConfirm(null)}
                    className="fixed inset-0 z-[95] bg-black/24 dark:bg-black/55"
                  />
                  <div className="pointer-events-none fixed inset-0 z-[96] flex items-center justify-center p-4 sm:p-6">
                    <motion.div
                      key="archive-delete-dialog"
                      initial={{ opacity: 0, scale: 0.96, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: 8 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      onClick={(e) => e.stopPropagation()}
                      role="alertdialog"
                      aria-modal="true"
                      aria-label={heading}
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
                            {heading}
                          </h3>
                          {isUploads ? (
                            <p className="mt-2 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs leading-relaxed font-medium text-red-700 dark:text-red-300">
                              在此删除后，卡片社区中的该卡片也会被同步删除且无法恢复。
                            </p>
                          ) : isFavorites ? (
                            <p className="mt-1.5 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                              取消收藏后将从「我的收藏」列表移除，不会影响卡片社区原作品。
                            </p>
                          ) : deleteConfirm.section === "creations" ? (
                            <p className="mt-1.5 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                              删除后将从「我的制作」中永久移除且无法恢复。
                            </p>
                          ) : (
                            <p className="mt-1.5 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                              删除后将从浏览器本地缓存档案中移除且无法恢复。
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-5 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setDeleteConfirm(null)}
                          className="am-glass-btn rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={executeConfirmedDelete}
                          className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 whitespace-nowrap"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{isFavorites ? "确认取消收藏" : "确认删除"}</span>
                        </button>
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
