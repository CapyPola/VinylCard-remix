import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  BookmarkPlus,
  Check,
  Compass,
  Disc3,
  Download,
  FilePlus2,
  FolderPlus,
  HelpCircle,
  Library,
  Menu,
  MessageSquare,
  PenLine,
  Printer,
  Upload,
  X,
  ZoomIn,
} from "lucide-react";
import {
  ADVENTURE_PRESET,
  BLANK_CARD,
  BLANK_CD_CARD,
  CARD_FONT_OPTIONS,
  clampLpSpineThicknessMm,
  getCardTextModuleLabel,
  getEffectiveCardDimensions,
  isCustomTextModuleId,
  MODULE_FONT_SIZE_OPTIONS,
  normalizeCdModuleOrder,
  normalizeLpModuleOrder,
  parseLegacyCoverArtCredit,
  resolveCoverRadiusPct,
  resolveCoverShadowStrength,
  resolveCustomTextModule,
  resolveEffectiveAwards,
  resolveEffectiveCharacteristics,
  resolveEffectiveEditionInfo,
  resolveEffectiveTagline,
  resolveModuleTextAlign,
  resolveMoreAlbumsRadiusPct,
  resolveShowSpineText,
  resolveSpineDisplayMode,
  resolveSpineTextColor,
  sanitizeCustomTextModules,
  stripCardForCommunity,
  supportsModuleTextAlign,
  type CardFontPresetId,
  type CardTextAlign,
  type CardTextModuleId,
  type VinylCardData,
} from "./types/card";
import {
  formatBackArtistDisplay,
  resolveDisplayCoverUrl,
  VinylCard,
} from "./components/VinylCard";
import { AppleGlassSelect } from "./components/AppleGlassSelect";
import { FluidSegmentedControl } from "./components/FluidSegmentedControl";
import {
  getCachedCoverColor,
  resolveCoverDominantColor,
} from "./utils/coverColor";
import { VinylCard3DViewer } from "./components/VinylCard3DViewer";
import { CardEditorPanel } from "./components/CardEditorPanel";
import { SavedArchivePanel } from "./components/SavedArchivePanel";
import { CommunityGalleryPanel } from "./components/CommunityGalleryPanel";
import { FeedbackPanel } from "./components/FeedbackPanel";
import { PrintSheetModal } from "./components/PrintSheetModal";
import {
  exportA4SheetToLosslessPng,
  exportSingleCardBorderlessPng,
  triggerBlobDownload,
} from "./utils/cardExporter";
import { exportCardToEditablePdf } from "./utils/pdfExporter";
import { prepareExportFolder } from "./utils/exportFolderSaver";
import {
  loadLocalStudioCache,
  readSyncLocalStorageCache,
  saveLocalStudioCache,
  type LocalSheetLayoutCache,
  type LocalStudioCache,
} from "./utils/localArchiveDb";
import type {
  SheetCardSlotConfig,
  SheetOrientation,
} from "./utils/sheetLayout";
import {
  buildLibraryArchiveBlob,
  buildSingleCardArchiveBlob,
  parseImportedArchiveJson,
} from "./utils/cardArchiveFile";
import { CustomCursor } from "./components/CustomCursor";
import { ZoomControlDock, type ZoomCameraPreset } from "./components/ZoomControlDock";
import { TutorialModal } from "./components/TutorialModal";
import { ReleaseUpdateModal } from "./components/ReleaseUpdateModal";
import { OnboardingTourOverlay } from "./components/OnboardingTourOverlay";
import { UserAvatarSquare } from "./components/UserAvatarSquare";
import { UserTitleBadge } from "./components/UserTitleBadge";
import { UserCenterPanel } from "./components/UserCenterPanel";
import { AuthModal } from "./components/AuthModal";
import { UploadCardModal } from "./components/UploadCardModal";
import type { CommunityCardEntry } from "./data/communityCards";
import {
  resolveUserTitleTier,
  type CommunitySupplementCategory,
  type CommunitySupplementEntry,
  type FavoriteCommunityEntry,
  type SystemNotificationMessage,
  type UserProfile,
} from "./types/user";
import {
  canUserSeeNotification,
  dedupeNotifications,
  loadUserLibraryStore,
  readSyncUserLibraryStore,
  saveUserLibraryStore,
  type UserLibraryStoreState,
} from "./utils/userLibraryStore";
import {
  addSupplementDb,
  batchUpsertPersonalCardsDb,
  deleteCommunityCardDb,
  deleteNotificationDb,
  deletePersonalCardDb,
  deleteSupplementDb,
  fetchCommunityBootstrap,
  fetchCurrentDbUser,
  fetchMyDbLibrary,
  fetchReleases,
  logoutDbAccount,
  markAllNotificationsReadDb,
  markNotificationReadDb,
  reviewCommunityCardDb,
  submitCommunityCardDb,
  toggleFavoriteDb,
  upsertPersonalCardDb,
  type ReleaseUpdateEntry,
} from "./utils/dbApiClient";
import {
  logoutCurrentUser,
  setPublicAuthorsCache,
} from "./utils/userSession";

const TUTORIAL_SEEN_KEY = "vinylcard_tutorial_seen_v1";
const LAST_SEEN_RELEASE_KEY = "vinylcard_last_seen_release_v1";

type StudioTab = "edit" | "archive" | "community" | "feedback" | "account";

interface ResolvedLinkPayload {
  source?: string;
  title?: string;
  artist?: string;
  genre?: string;
  personnel?: string;
  originalLabel?: string;
  originalYear?: string;
  originalRegion?: string;
  reissueLabel?: string;
  reissueYear?: string;
  reissueRegion?: string;
  catalogNumber?: string;
  format?: string;
  notes?: string;
  coverArtCredit?: string;
  coverUrl?: string;
  tracklist?: string[];
}

function normalizeCard(c: VinylCardData): VinylCardData {
  const parsedCredit = parseLegacyCoverArtCredit(c.coverArtCredit);
  const hasStructuredCredit =
    c.coverArtIllustration !== undefined ||
    c.coverArtPhotography !== undefined ||
    c.coverArtDesign !== undefined;
  const format: "lp" | "cd" = c.cardFormat === "cd" ? "cd" : "lp";

  return {
    ...c,
    cardFormat: format,
    cdPrintSize: c.cdPrintSize ?? "cd-50x124",
    cdFoldMode: "trifold",
    cdSpineThickness: c.cdSpineThickness ?? 10,
    lpSpineThickness: clampLpSpineThicknessMm(c.lpSpineThickness),
    spineDisplayMode: resolveSpineDisplayMode(c),
    showSpineText: resolveShowSpineText(c),
    spineTextColor: resolveSpineTextColor(c),
    customBarColor: c.customBarColor ?? "",
    originalRegion: c.originalRegion ?? "JP",
    purchaseChannel: c.purchaseChannel ?? "",
    purchaseDate: c.purchaseDate ?? "",
    purchasePrice: c.purchasePrice ?? "",
    recordGrade: typeof c.recordGrade === "string" ? c.recordGrade : "",
    showPurchaseFlap: c.showPurchaseFlap ?? true,
    tagline: c.communityFieldSelections
      ? resolveEffectiveTagline(c)
      : c.tagline ?? "",
    editionInfo: c.communityFieldSelections
      ? resolveEffectiveEditionInfo(c)
      : c.editionInfo ?? "",
    awardsAndReviews: c.communityFieldSelections
      ? resolveEffectiveAwards(c)
      : Array.isArray(c.awardsAndReviews)
        ? c.awardsAndReviews
        : [],
    musicalCharacteristics: c.communityFieldSelections
      ? resolveEffectiveCharacteristics(c)
      : Array.isArray(c.musicalCharacteristics)
        ? c.musicalCharacteristics
        : [],
    coverShadow: resolveCoverShadowStrength(c.coverShadow),
    coverArtIllustration: hasStructuredCredit
      ? c.coverArtIllustration ?? ""
      : parsedCredit.matched
        ? parsedCredit.illustration
        : "",
    coverArtPhotography: hasStructuredCredit
      ? c.coverArtPhotography ?? ""
      : parsedCredit.matched
        ? parsedCredit.photography
        : "",
    coverArtDesign: hasStructuredCredit
      ? c.coverArtDesign ?? ""
      : parsedCredit.matched
        ? parsedCredit.design
        : (c.coverArtCredit ?? "").replace(/^\*/, "").trim(),
    tracklist: Array.isArray(c.tracklist) ? c.tracklist : [],
    lpTrackDisplayMode: c.lpTrackDisplayMode === "sequential" ? "sequential" : "by-side",
    lpTrackColumns:
      c.lpTrackColumns === 1 || c.lpTrackColumns === 2
        ? c.lpTrackColumns
        : undefined,
    cdTrackDisplayMode: c.cdTrackDisplayMode === "by-disc" ? "by-disc" : "sequential",
    cdTrackColumns:
      c.cdTrackColumns === 1 || c.cdTrackColumns === 2
        ? c.cdTrackColumns
        : undefined,
    showCdCover: c.showCdCover ?? true,
    showLpCover: c.showLpCover ?? true,
    coverRadius: resolveCoverRadiusPct(c),
    ...((): Partial<VinylCardData> => {
      const customTextModules = sanitizeCustomTextModules(c.customTextModules);
      return {
        customTextModules,
        cdModuleOrder: normalizeCdModuleOrder(c.cdModuleOrder, customTextModules),
        cdHiddenModules: Array.isArray(c.cdHiddenModules) ? c.cdHiddenModules : [],
        cdMoreAlbums: Array.isArray(c.cdMoreAlbums) ? c.cdMoreAlbums : [],
        lpModuleOrder: normalizeLpModuleOrder(c.lpModuleOrder, customTextModules),
        lpHiddenModules: Array.isArray(c.lpHiddenModules) ? c.lpHiddenModules : [],
        lpMoreAlbums: Array.isArray(c.lpMoreAlbums) ? c.lpMoreAlbums : [],
      };
    })(),
    moreAlbumsRadius: resolveMoreAlbumsRadiusPct(c),
    moduleFonts: c.moduleFonts ?? {},
    moduleFontSizes: c.moduleFontSizes ?? {},
    moduleTextAligns: c.moduleTextAligns ?? {},
    communityFieldSelections: undefined,
  };
}

function sanitizeFilenameSegment(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatCardExportBaseName(c: VinylCardData): string {
  const titlePart = sanitizeFilenameSegment((c.title ?? "").trim() || "未命名专辑");
  const rawArtist = formatBackArtistDisplay(c.personnel);
  const artistPart = sanitizeFilenameSegment(rawArtist.replace(/\s*\/\s*/g, ", "));
  return artistPart ? `${titlePart}-${artistPart}` : titlePart;
}

function formatCardArchiveFileName(c: VinylCardData): string {
  const titlePart = sanitizeFilenameSegment((c.title ?? "").trim() || "未命名专辑");
  const rawArtist = formatBackArtistDisplay(c.personnel);
  const artistPart = sanitizeFilenameSegment(rawArtist.replace(/\s*\/\s*/g, ", "));
  const mediaPart = c.cardFormat === "cd" ? "CD" : "LP";
  const segments = [titlePart, artistPart, mediaPart].filter(Boolean);
  return `${segments.join("-")}.vinylcard.json`;
}

function formatSheetExportBaseName(cards: VinylCardData[]): string {
  if (cards.length === 0) return "未命名专辑";
  const uniqueNames = Array.from(new Set(cards.map(formatCardExportBaseName)));
  if (cards.length === 1) return uniqueNames[0];
  if (uniqueNames.length === 1) return `${uniqueNames[0]}×${cards.length}`;
  if (uniqueNames.length === 2 && cards.length === 2) {
    return `${uniqueNames[0]}、${uniqueNames[1]}`;
  }
  return `${uniqueNames.slice(0, 2).join("、")}等${cards.length}张`;
}

function migrateLayoutCacheToSheetItems(
  layoutCache: LocalSheetLayoutCache | undefined,
  fallbackCard: VinylCardData
): SheetCardSlotConfig[] {
  if (layoutCache?.sheetItems && Array.isArray(layoutCache.sheetItems)) {
    return layoutCache.sheetItems.map((item, idx) => ({
      uid: item.uid || `slot-init-${idx}-${item.cardId}`,
      cardId: item.cardId,
      includePurchaseInfo: item.includePurchaseInfo ?? true,
    }));
  }
  if (layoutCache?.slotIds && Array.isArray(layoutCache.slotIds)) {
    const includeBack = layoutCache.includePurchaseInfo ?? true;
    const ids = layoutCache.isTwoUp
      ? layoutCache.slotIds.slice(0, 2)
      : [layoutCache.slotIds[0]];
    return ids.map((id, idx) => ({
      uid: `slot-migrated-${idx}-${id}`,
      cardId: id,
      includePurchaseInfo: includeBack,
    }));
  }
  return [
    {
      uid: `slot-default-${fallbackCard.id}`,
      cardId: fallbackCard.id,
      includePurchaseInfo: fallbackCard.showPurchaseFlap ?? true,
    },
  ];
}

function computeSystemDarkMode(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export default function App() {
  const initialSyncCacheRef = useRef(readSyncLocalStorageCache());
  const cacheHydratedRef = useRef(false);
  const userEditedBeforeHydrateRef = useRef(false);
  const archiveFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => computeSystemDarkMode());

  const [releases, setReleases] = useState<ReleaseUpdateEntry[]>([]);
  const [releasePopupOpen, setReleasePopupOpen] = useState(false);
  const checkedInitialReleaseRef = useRef(false);
  const refreshReleases = useCallback(async () => {
    try {
      const res = await fetchReleases();
      if (Array.isArray(res.releases)) {
        setReleases(res.releases);
      }
    } catch {
      // Keep fallback cleanly when offline
    }
  }, []);

  useEffect(() => {
    void refreshReleases();
  }, [refreshReleases]);

  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const BASE_TITLE = "VinylCard - 唱片档案卡片社区";
    const AWAY_TITLE = "别走 Σ(ﾟДﾟ)‼ 再看看嘛";
    const RETURN_TITLE = "欢迎回来(๑˃ᴗ˂)ﻭ";

    document.title = BASE_TITLE;
    let returnTimer: number | null = null;
    let isAway = false;

    const clearReturnTimer = () => {
      if (returnTimer !== null) {
        window.clearTimeout(returnTimer);
        returnTimer = null;
      }
    };

    const handleLeave = () => {
      clearReturnTimer();
      isAway = true;
      document.title = AWAY_TITLE;
    };

    const handleReturn = () => {
      if (document.hidden) return;
      if (!isAway) {
        if (returnTimer === null) {
          document.title = BASE_TITLE;
        }
        return;
      }
      isAway = false;
      clearReturnTimer();
      document.title = RETURN_TITLE;
      returnTimer = window.setTimeout(() => {
        document.title = BASE_TITLE;
        returnTimer = null;
      }, 3000);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        handleLeave();
      } else {
        handleReturn();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleLeave);
    window.addEventListener("focus", handleReturn);

    return () => {
      clearReturnTimer();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleLeave);
      window.removeEventListener("focus", handleReturn);
    };
  }, []);

  useEffect(() => {
    const mq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    const syncTheme = () => {
      const dark = mq ? mq.matches : false;
      setIsDarkMode(dark);
      document.documentElement.classList.toggle("dark", dark);
    };
    syncTheme();
    mq?.addEventListener?.("change", syncTheme);
    return () => {
      mq?.removeEventListener?.("change", syncTheme);
    };
  }, []);

  const [activeTab, setActiveTab] = useState<StudioTab>("edit");
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authIntent, setAuthIntent] = useState<"account" | "stay" | "upload">("account");
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadPreselectCardId, setUploadPreselectCardId] = useState<string | null>(null);

  const userLibHydratedRef = useRef(false);
  const userLibEditedBeforeHydrateRef = useRef(false);
  const dbSyncedUserLibRef = useRef(false);
  const [userLibrary, setUserLibraryState] = useState<UserLibraryStoreState>(() =>
    readSyncUserLibraryStore()
  );
  const setUserLibrary: typeof setUserLibraryState = (updater) => {
    if (!userLibHydratedRef.current) {
      userLibEditedBeforeHydrateRef.current = true;
    }
    setUserLibraryState(updater);
  };

  const openAuthModalWithIntent = (
    intent: "account" | "stay" | "upload",
    noticeMessage?: string
  ) => {
    setAuthIntent(intent);
    setAuthModalOpen(true);
    if (noticeMessage) {
      showNotice("info", noticeMessage);
    }
  };

  const handleAccountEntryClick = () => {
    if (currentUser) {
      setActiveTab("account");
    } else {
      openAuthModalWithIntent("account");
    }
  };
  const [hasVisitedCommunity, setHasVisitedCommunity] = useState(false);
  const [hasVisitedFeedback, setHasVisitedFeedback] = useState(false);
  const [communityResetSignal, setCommunityResetSignal] = useState(0);
  const [openCommunityEntrySignal, setOpenCommunityEntrySignal] = useState<{
    entryId: string;
    nonce: number;
  } | null>(null);
  useEffect(() => {
    if (activeTab === "community") {
      setHasVisitedCommunity(true);
    } else if (activeTab === "feedback") {
      setHasVisitedFeedback(true);
    }
  }, [activeTab]);
  const [studioFormat, setStudioFormatState] = useState<"lp" | "cd">(
    () => initialSyncCacheRef.current?.activeFormat ?? "lp"
  );
  const [lpCard, setLpCardState] = useState<VinylCardData>(() => {
    const c = initialSyncCacheRef.current?.activeCard;
    return c ? normalizeCard({ ...c, cardFormat: "lp" }) : ADVENTURE_PRESET;
  });
  const [cdCard, setCdCardState] = useState<VinylCardData>(() => {
    const c = initialSyncCacheRef.current?.activeCdCard;
    return c ? normalizeCard({ ...c, cardFormat: "cd" }) : BLANK_CD_CARD;
  });
  const [savedCards, setSavedCardsState] = useState<VinylCardData[]>(() => {
    const list = initialSyncCacheRef.current?.savedCards;
    if (Array.isArray(list)) {
      return list.map(normalizeCard);
    }
    return [ADVENTURE_PRESET];
  });

  const card = studioFormat === "cd" ? cdCard : lpCard;

  const [lpExportWidth, setLpExportWidth] = useState<number>(
    () => initialSyncCacheRef.current?.layout?.exportWidth || 3000
  );
  const [cdExportWidth, setCdExportWidth] = useState<number>(
    () => initialSyncCacheRef.current?.cdLayout?.exportWidth || 3000
  );
  const exportWidth = studioFormat === "cd" ? cdExportWidth : lpExportWidth;
  const setExportWidth = (w: number) => {
    if (studioFormat === "cd") setCdExportWidth(w);
    else setLpExportWidth(w);
  };

  const [notice, setNotice] = useState<{
    type: "info" | "error" | "success";
    message: string;
    coverUrl?: string;
  } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const [printOpen, setPrintOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(TUTORIAL_SEEN_KEY) !== "1";
    } catch {
      return false;
    }
  });
  const [brandMinimizePulse, setBrandMinimizePulse] = useState(false);
  const brandPulseTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (brandPulseTimerRef.current !== null) {
        window.clearTimeout(brandPulseTimerRef.current);
      }
    };
  }, []);
  const markTutorialSeenAndClose = () => {
    try {
      window.localStorage.setItem(TUTORIAL_SEEN_KEY, "1");
    } catch {
      // ignore storage failure
    }
    setTutorialOpen(false);
  };
  const triggerBrandMinimizeHint = () => {
    if (brandPulseTimerRef.current !== null) {
      window.clearTimeout(brandPulseTimerRef.current);
    }
    setBrandMinimizePulse(true);
    brandPulseTimerRef.current = window.setTimeout(() => {
      setBrandMinimizePulse(false);
      brandPulseTimerRef.current = null;
    }, 750);
  };
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);

  // Auto-open release update modal ONCE per newly published version when opening the site
  useEffect(() => {
    if (checkedInitialReleaseRef.current) return;
    if (releases.length === 0) return;
    if (tutorialOpen || tourOpen) return;
    const latest = releases[0];
    if (!latest || !latest.id || latest.id === "rel-default") return;
    checkedInitialReleaseRef.current = true;
    try {
      const lastSeenId = window.localStorage.getItem(LAST_SEEN_RELEASE_KEY);
      if (lastSeenId !== latest.id) {
        window.localStorage.setItem(LAST_SEEN_RELEASE_KEY, latest.id);
        setReleasePopupOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, [releases, tutorialOpen, tourOpen]);
  const [lpSheetItems, setLpSheetItems] = useState<SheetCardSlotConfig[]>(() =>
    migrateLayoutCacheToSheetItems(
      initialSyncCacheRef.current?.layout,
      initialSyncCacheRef.current?.activeCard
        ? normalizeCard({ ...initialSyncCacheRef.current.activeCard, cardFormat: "lp" })
        : ADVENTURE_PRESET
    )
  );
  const [cdSheetItems, setCdSheetItems] = useState<SheetCardSlotConfig[]>(() =>
    migrateLayoutCacheToSheetItems(
      initialSyncCacheRef.current?.cdLayout,
      initialSyncCacheRef.current?.activeCdCard
        ? normalizeCard({ ...initialSyncCacheRef.current.activeCdCard, cardFormat: "cd" })
        : BLANK_CD_CARD
    )
  );
  const sheetItems = studioFormat === "cd" ? cdSheetItems : lpSheetItems;
  const setSheetItems = (
    updater:
      | SheetCardSlotConfig[]
      | ((prev: SheetCardSlotConfig[]) => SheetCardSlotConfig[])
  ) => {
    if (studioFormat === "cd") setCdSheetItems(updater);
    else setLpSheetItems(updater);
  };

  const [lpSheetOrientation, setLpSheetOrientation] = useState<SheetOrientation>(
    () => initialSyncCacheRef.current?.layout?.orientation ?? "portrait"
  );
  const [cdSheetOrientation, setCdSheetOrientation] = useState<SheetOrientation>(
    () => initialSyncCacheRef.current?.cdLayout?.orientation ?? "portrait"
  );
  const sheetOrientation =
    studioFormat === "cd" ? cdSheetOrientation : lpSheetOrientation;
  const setSheetOrientation = (ori: SheetOrientation) => {
    if (studioFormat === "cd") setCdSheetOrientation(ori);
    else setLpSheetOrientation(ori);
  };

  const [lpPngWithA4Border, setLpPngWithA4Border] = useState<boolean>(
    () => initialSyncCacheRef.current?.layout?.pngWithA4Border ?? true
  );
  const [cdPngWithA4Border, setCdPngWithA4Border] = useState<boolean>(
    () => initialSyncCacheRef.current?.cdLayout?.pngWithA4Border ?? true
  );
  const pngWithA4Border =
    studioFormat === "cd" ? cdPngWithA4Border : lpPngWithA4Border;
  const setPngWithA4Border = (withBorder: boolean) => {
    if (studioFormat === "cd") setCdPngWithA4Border(withBorder);
    else setLpPngWithA4Border(withBorder);
  };

  const [savedJustNow, setSavedJustNow] = useState(false);
  const [selectedModule, setSelectedModule] = useState<CardTextModuleId | null>(
    null
  );

  const formatSwitchTimerRef = useRef<number | null>(null);
  const setStudioFormat = (nextFmt: "lp" | "cd") => {
    if (!cacheHydratedRef.current) {
      userEditedBeforeHydrateRef.current = true;
    }
    if (formatSwitchTimerRef.current !== null) {
      window.clearTimeout(formatSwitchTimerRef.current);
    }
    formatSwitchTimerRef.current = window.setTimeout(() => {
      formatSwitchTimerRef.current = null;
      startTransition(() => {
        setStudioFormatState(nextFmt);
        setSelectedModule(null);
      });
    }, 260);
  };

  useEffect(() => {
    return () => {
      if (formatSwitchTimerRef.current !== null) {
        window.clearTimeout(formatSwitchTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (
      selectedModule &&
      isCustomTextModuleId(selectedModule) &&
      !resolveCustomTextModule(card, selectedModule)
    ) {
      setSelectedModule(null);
    }
  }, [card, selectedModule]);

  const handleModuleFontChange = (
    moduleId: CardTextModuleId,
    fontId: CardFontPresetId
  ) => {
    setCard((prev) => ({
      ...prev,
      moduleFonts: {
        ...(prev.moduleFonts ?? {}),
        [moduleId]: fontId,
      },
      updatedAt: Date.now(),
    }));
  };

  const handleModuleFontSizeChange = (
    moduleId: CardTextModuleId,
    sizePct: number
  ) => {
    setCard((prev) => ({
      ...prev,
      moduleFontSizes: {
        ...(prev.moduleFontSizes ?? {}),
        [moduleId]: sizePct,
      },
      updatedAt: Date.now(),
    }));
  };

  const handleModuleTextAlignChange = (
    moduleId: CardTextModuleId,
    align: CardTextAlign
  ) => {
    setCard((prev) => ({
      ...prev,
      moduleTextAligns: {
        ...(prev.moduleTextAligns ?? {}),
        [moduleId]: align,
      },
      updatedAt: Date.now(),
    }));
  };

  const setCard: typeof setLpCardState = (updater) => {
    if (!cacheHydratedRef.current) {
      userEditedBeforeHydrateRef.current = true;
    }
    if (studioFormat === "cd") {
      setCdCardState((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        return { ...next, cardFormat: "cd" };
      });
    } else {
      setLpCardState((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        return { ...next, cardFormat: "lp" };
      });
    }
  };

  const setSavedCards: typeof setSavedCardsState = (updater) => {
    if (!cacheHydratedRef.current) {
      userEditedBeforeHydrateRef.current = true;
    }
    setSavedCardsState(updater);
  };

  // Fixed preview fit scaling
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState<number>(0.68);

  // Detail Zoom Modal
  const zoomOverlayRef = useRef<HTMLDivElement | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomMode, setZoomMode] = useState<"2d" | "3d">("2d");
  const [hasActivated3D, setHasActivated3D] = useState(false);
  const [zoomFoldDegrees, setZoomFoldDegrees] = useState<number>(178);
  const [zoomActivePreset, setZoomActivePreset] = useState<ZoomCameraPreset>("front-angle");
  const [zoomCameraCommand, setZoomCameraCommand] = useState<{
    preset: ZoomCameraPreset;
    seq: number;
  }>({ preset: "front-angle", seq: 0 });
  const [zoomScale, setZoomScale] = useState<number>(0.9);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingZoom, setIsDraggingZoom] = useState(false);
  const zoomScaleRef = useRef<number>(0.9);
  const panOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startMidX: number;
    startMidY: number;
    startDist: number;
    originX: number;
    originY: number;
    originScale: number;
  } | null>(null);
  const zoomDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    startedOnCard: boolean;
    hadPinch: boolean;
  } | null>(null);

  useEffect(() => {
    zoomScaleRef.current = zoomScale;
  }, [zoomScale]);

  useEffect(() => {
    panOffsetRef.current = panOffset;
  }, [panOffset]);

  const dims = getEffectiveCardDimensions(card);
  const displayCoverUrl = resolveDisplayCoverUrl(card.coverUrl);
  const [coverDomColor, setCoverDomColor] = useState<string>(() =>
    displayCoverUrl ? getCachedCoverColor(displayCoverUrl) ?? "#C8C1B4" : "#C8C1B4"
  );

  useEffect(() => {
    let active = true;
    if (!displayCoverUrl) {
      setCoverDomColor("#C8C1B4");
      return;
    }
    const cached = getCachedCoverColor(displayCoverUrl);
    if (cached) {
      setCoverDomColor(cached);
    }
    resolveCoverDominantColor(displayCoverUrl).then((hex) => {
      if (active) setCoverDomColor(hex);
    });
    return () => {
      active = false;
    };
  }, [displayCoverUrl]);

  const ambientColor = (card.customBarColor ?? "").trim() || coverDomColor;
  const previewGapPx = 28;
  const cdDisplayScale = dims.isCd ? 384 / dims.widthPxPreview : 1;
  const displayCardWidthPx = dims.isCd
    ? Math.round(dims.widthPxPreview * cdDisplayScale)
    : dims.widthPxPreview;
  const displayFrontHeightPx = dims.isCd
    ? Math.round(dims.frontHeightPxPreview * cdDisplayScale)
    : dims.frontHeightPxPreview;
  const displayBackHeightPx = dims.isCd
    ? Math.round(dims.backHeightPxPreview * cdDisplayScale)
    : dims.backHeightPxPreview;
  const displaySpineHeightPx = dims.isCd
    ? Math.round(dims.spineHeightPxPreview * cdDisplayScale)
    : dims.spineHeightPxPreview;

  const totalStageWidthPx = displayCardWidthPx * 2 + previewGapPx;
  const rightHeightPx =
    (dims.isTrifold ? displaySpineHeightPx + 34 : 0) + displayBackHeightPx + 84;
  const totalStageHeightPx = Math.max(displayFrontHeightPx, rightHeightPx) + 32;

  const widthCm = (dims.widthMm / 10).toFixed(1);
  const frontHeightCm = (dims.frontHeightMm / 10).toFixed(1);
  const backHeightCm = (dims.backHeightMm / 10).toFixed(1);
  const spineHeightCm = (dims.spineHeightMm / 10).toFixed(2).replace(/\.?0+$/, "");
  const fullUnfoldedMm =
    dims.backHeightMm + (dims.isTrifold ? dims.spineHeightMm : 0) + dims.frontHeightMm;
  const fullUnfoldedCm = (fullUnfoldedMm / 10).toFixed(1);

  useEffect(() => {
    if (
      activeTab === "community" ||
      activeTab === "archive" ||
      activeTab === "account"
    ) {
      return;
    }
    const el = previewStageRef.current;
    if (!el) return;

    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) return;
      const padX = rect.width < 640 ? 24 : 48;
      const availW = Math.max(220, rect.width - padX);
      const availH = Math.max(280, rect.height - 56);
      const scaleW = availW / totalStageWidthPx;
      const scaleH = availH / totalStageHeightPx;
      const next = Math.min(1, scaleW, scaleH);
      setPreviewScale(Math.max(0.28, Number(next.toFixed(3))));
    };

    updateScale();
    const rafId = window.requestAnimationFrame(updateScale);
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    window.addEventListener("resize", updateScale);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [totalStageWidthPx, totalStageHeightPx, activeTab]);

  useEffect(() => {
    if (!zoomOpen) return;
    const clampZoomScale = (value: number) => Math.min(4.0, Math.max(0.22, value));

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setZoomOpen(false);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const pointers = activePointersRef.current;
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size >= 2) {
        const [p1, p2] = Array.from(pointers.values());
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (!pinchRef.current) {
          pinchRef.current = {
            startMidX: midX,
            startMidY: midY,
            startDist: Math.max(12, dist),
            originX: panOffsetRef.current.x,
            originY: panOffsetRef.current.y,
            originScale: zoomScaleRef.current,
          };
          if (zoomDragRef.current) {
            zoomDragRef.current.hadPinch = true;
            zoomDragRef.current.moved = true;
          }
          return;
        }
        const pinch = pinchRef.current;
        const nextScale = clampZoomScale(pinch.originScale * (dist / pinch.startDist));
        const ratio = nextScale / pinch.originScale;
        const centerX = window.innerWidth / 2;
        const centerY = window.innerHeight / 2;
        const nextPan = {
          x: midX - centerX - (pinch.startMidX - centerX - pinch.originX) * ratio,
          y: midY - centerY - (pinch.startMidY - centerY - pinch.originY) * ratio,
        };
        zoomScaleRef.current = nextScale;
        panOffsetRef.current = nextPan;
        setZoomScale(nextScale);
        setPanOffset(nextPan);
        return;
      }

      const st = zoomDragRef.current;
      if (!st || !st.active || st.pointerId !== e.pointerId) return;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      if (!st.moved && Math.hypot(dx, dy) > 4) {
        st.moved = true;
      }
      if (st.moved) {
        const nextPan = { x: st.originX + dx, y: st.originY + dy };
        panOffsetRef.current = nextPan;
        setPanOffset(nextPan);
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      const pointers = activePointersRef.current;
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);

      if (pointers.size === 1) {
        const [[remainId, remainPos]] = Array.from(pointers.entries());
        pinchRef.current = null;
        zoomDragRef.current = {
          active: true,
          pointerId: remainId,
          startX: remainPos.x,
          startY: remainPos.y,
          originX: panOffsetRef.current.x,
          originY: panOffsetRef.current.y,
          moved: true,
          startedOnCard: true,
          hadPinch: true,
        };
        return;
      }

      if (pointers.size === 0) {
        const st = zoomDragRef.current;
        pinchRef.current = null;
        zoomDragRef.current = null;
        setIsDraggingZoom(false);
        if (st && !st.moved && !st.hadPinch && !st.startedOnCard) {
          setZoomOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    const overlayEl = zoomOverlayRef.current;
    const onWheelNative = (e: WheelEvent) => {
      if (zoomMode !== "2d") return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0014);
      setZoomScale((prev) => {
        const next = clampZoomScale(prev * factor);
        zoomScaleRef.current = next;
        return next;
      });
    };
    overlayEl?.addEventListener("wheel", onWheelNative, { passive: false });

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      overlayEl?.removeEventListener("wheel", onWheelNative);
      activePointersRef.current.clear();
      pinchRef.current = null;
      zoomDragRef.current = null;
    };
  }, [zoomOpen, zoomMode]);

  const openZoomModal = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isNarrow = vw < 1024;
    const availW = Math.max(220, vw - (isNarrow ? 24 : 88));
    const availH = Math.max(240, vh - (isNarrow ? 196 : 168));
    const zoomStageW = displayCardWidthPx * 2 + 32;
    const zoomStageH = Math.max(
      displayFrontHeightPx,
      (dims.isTrifold ? displaySpineHeightPx + 20 : 0) + displayBackHeightPx
    );
    const fitScale = Math.min(availW / zoomStageW, availH / zoomStageH, isNarrow ? 0.95 : 0.92);
    const initialScale = Math.max(0.22, Number(fitScale.toFixed(3)));
    zoomScaleRef.current = initialScale;
    panOffsetRef.current = { x: 0, y: 0 };
    activePointersRef.current.clear();
    pinchRef.current = null;
    zoomDragRef.current = null;
    setIsDraggingZoom(false);
    setZoomScale(initialScale);
    setPanOffset({ x: 0, y: 0 });
    setZoomFoldDegrees(178);
    setZoomActivePreset("front-angle");
    setZoomCameraCommand({ preset: "front-angle", seq: 0 });
    setHasActivated3D(zoomMode === "3d");
    setZoomOpen(true);
  };

  useEffect(() => {
    let active = true;
    loadLocalStudioCache()
      .then((cached) => {
        if (!active) return;
        if (cached && !userEditedBeforeHydrateRef.current) {
          if (Array.isArray(cached.savedCards)) {
            setSavedCardsState(cached.savedCards.map(normalizeCard));
          }
          if (cached.activeCard) {
            setLpCardState(normalizeCard({ ...cached.activeCard, cardFormat: "lp" }));
          }
          if (cached.activeCdCard) {
            setCdCardState(normalizeCard({ ...cached.activeCdCard, cardFormat: "cd" }));
          }
          if (cached.activeFormat === "cd" || cached.activeFormat === "lp") {
            setStudioFormatState(cached.activeFormat);
          }
          if (cached.layout) {
            const nextLpCard = cached.activeCard
              ? normalizeCard({ ...cached.activeCard, cardFormat: "lp" })
              : lpCard;
            setLpSheetItems(migrateLayoutCacheToSheetItems(cached.layout, nextLpCard));
            if (
              cached.layout.orientation === "portrait" ||
              cached.layout.orientation === "landscape"
            ) {
              setLpSheetOrientation(cached.layout.orientation);
            }
            if (typeof cached.layout.pngWithA4Border === "boolean") {
              setLpPngWithA4Border(cached.layout.pngWithA4Border);
            }
            if (cached.layout.exportWidth) {
              setLpExportWidth(cached.layout.exportWidth);
            }
          }
          if (cached.cdLayout) {
            const nextCdCard = cached.activeCdCard
              ? normalizeCard({ ...cached.activeCdCard, cardFormat: "cd" })
              : cdCard;
            setCdSheetItems(
              migrateLayoutCacheToSheetItems(cached.cdLayout, nextCdCard)
            );
            if (
              cached.cdLayout.orientation === "portrait" ||
              cached.cdLayout.orientation === "landscape"
            ) {
              setCdSheetOrientation(cached.cdLayout.orientation);
            }
            if (typeof cached.cdLayout.pngWithA4Border === "boolean") {
              setCdPngWithA4Border(cached.cdLayout.pngWithA4Border);
            }
            if (cached.cdLayout.exportWidth) {
              setCdExportWidth(cached.cdLayout.exportWidth);
            }
          }
        }
      })
      .finally(() => {
        if (active) {
          cacheHydratedRef.current = true;
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!cacheHydratedRef.current) return;
    const payload: LocalStudioCache = {
      activeCard: lpCard,
      activeCdCard: cdCard,
      activeFormat: studioFormat,
      savedCards,
      layout: {
        sheetItems: lpSheetItems,
        orientation: lpSheetOrientation,
        pngWithA4Border: lpPngWithA4Border,
        exportWidth: lpExportWidth,
      },
      cdLayout: {
        sheetItems: cdSheetItems,
        orientation: cdSheetOrientation,
        pngWithA4Border: cdPngWithA4Border,
        exportWidth: cdExportWidth,
      },
      updatedAt: Date.now(),
    };
    const timer = window.setTimeout(() => {
      void saveLocalStudioCache(payload);
    }, 450);
    const flush = () => {
      window.clearTimeout(timer);
      void saveLocalStudioCache(payload);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
    };
  }, [
    lpCard,
    cdCard,
    studioFormat,
    savedCards,
    lpSheetItems,
    lpSheetOrientation,
    lpPngWithA4Border,
    lpExportWidth,
    cdSheetItems,
    cdSheetOrientation,
    cdPngWithA4Border,
    cdExportWidth,
  ]);

  useEffect(() => {
    let active = true;
    loadUserLibraryStore()
      .then((cached) => {
        if (!active) return;
        if (
          cached &&
          !userLibEditedBeforeHydrateRef.current &&
          !dbSyncedUserLibRef.current
        ) {
          setUserLibraryState(cached);
        }
      })
      .finally(() => {
        if (active) {
          userLibHydratedRef.current = true;
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const syncCommunityFromDb = useCallback(async () => {
    try {
      const boot = await fetchCommunityBootstrap();
      dbSyncedUserLibRef.current = true;
      userLibEditedBeforeHydrateRef.current = true;
      setPublicAuthorsCache(boot.publicAuthorsById || {});
      setUserLibraryState((prev) => ({
        ...prev,
        communityUploads: Array.isArray(boot.communityUploads)
          ? boot.communityUploads.map((e) => ({
              ...e,
              card: e.card ? normalizeCard(e.card) : e.card,
            }))
          : prev.communityUploads,
        communitySupplementsByEntry:
          boot.supplementsByEntry && typeof boot.supplementsByEntry === "object"
            ? boot.supplementsByEntry
            : prev.communitySupplementsByEntry,
        deletedCommunityIds: Array.isArray(boot.deletedCommunityIds)
          ? boot.deletedCommunityIds
          : prev.deletedCommunityIds,
        updatedAt: Date.now(),
      }));
    } catch {
      // Keep local view gracefully if server is temporarily unreachable
    }
  }, []);

  const syncMyLibraryFromDb = useCallback(async (user: UserProfile) => {
    try {
      const [lib, boot] = await Promise.all([
        fetchMyDbLibrary(),
        fetchCommunityBootstrap(),
      ]);
      setPublicAuthorsCache(boot.publicAuthorsById || {});
      const entryPool = new Map<string, CommunityCardEntry>();
      for (const item of boot.communityUploads || []) {
        entryPool.set(item.id, {
          ...item,
          card: item.card ? normalizeCard(item.card) : item.card,
        });
      }
      const mappedFavorites: FavoriteCommunityEntry[] = [];
      for (const fav of lib.favoriteEntries || []) {
        const entry = entryPool.get(fav.entryId);
        if (!entry) continue;
        mappedFavorites.push({
          entryId: entry.id,
          authorId: entry.authorId,
          authorName: entry.authorName,
          authorTitleTier:
            entry.authorTitleTier ??
            resolveUserTitleTier({
              authorId: entry.authorId,
              authorName: entry.authorName,
            }),
          publishedAt: entry.publishedAt,
          favoritedAt: fav.favoritedAt,
          card: normalizeCard({ ...entry.card }),
        });
      }

      dbSyncedUserLibRef.current = true;
      userLibEditedBeforeHydrateRef.current = true;
      setUserLibraryState((prev) => ({
        ...prev,
        creationsByUser: {
          ...prev.creationsByUser,
          [user.id]: (lib.personalCards || []).map(normalizeCard),
        },
        favoritesByUser: {
          ...prev.favoritesByUser,
          [user.id]: mappedFavorites,
        },
        communityUploads: (boot.communityUploads || []).map((e) => ({
          ...e,
          card: e.card ? normalizeCard(e.card) : e.card,
        })),
        communitySupplementsByEntry: boot.supplementsByEntry || {},
        deletedCommunityIds: boot.deletedCommunityIds || [],
        notifications: Array.isArray(lib.notifications)
          ? dedupeNotifications(lib.notifications, user)
          : [],
        updatedAt: Date.now(),
      }));
    } catch {
      // Ignore transient network errors
    }
  }, []);

  // Hydrate authenticated SQLite user session & public community data on mount
  useEffect(() => {
    let active = true;
    void syncCommunityFromDb();
    fetchCurrentDbUser()
      .then((res) => {
        if (!active) return;
        if (res.user) {
          setCurrentUser(res.user);
          void syncMyLibraryFromDb(res.user);
        } else {
          setCurrentUser(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setCurrentUser(null);
      });
    return () => {
      active = false;
    };
  }, [syncCommunityFromDb, syncMyLibraryFromDb]);

  useEffect(() => {
    if (!userLibHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveUserLibraryStore(userLibrary);
    }, 350);
    const flush = () => {
      window.clearTimeout(timer);
      void saveUserLibraryStore(userLibrary);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
    };
  }, [userLibrary]);

  const clearNotice = () => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
  };

  const showNotice = (
    type: "info" | "error" | "success",
    message: string,
    coverUrl?: string
  ) => {
    clearNotice();
    setNotice({ type, message, coverUrl });
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3200);
  };

  const handleResolveUrl = async (url: string) => {
    clearNotice();
    const resp = await fetch("/api/resolve-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = (await resp.json()) as ResolvedLinkPayload & { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || "链接解析失败");
    }

    setCard((prev) => ({
      ...prev,
      title: data.title || prev.title,
      genre: data.genre || prev.genre,
      coverUrl: data.coverUrl || prev.coverUrl,
      originalLabel: data.originalLabel || prev.originalLabel,
      originalYear: data.originalYear || prev.originalYear,
      originalRegion: data.originalRegion || prev.originalRegion,
      reissueLabel: data.reissueLabel || prev.reissueLabel,
      reissueYear: data.reissueYear || prev.reissueYear,
      reissueRegion: data.reissueRegion || prev.reissueRegion,
      catalogNumber: data.catalogNumber || prev.catalogNumber,
      customBarColor: "",
      personnel: data.personnel || data.artist || "",
      purchaseChannel: "",
      purchaseDate: "",
      purchasePrice: "",
      showPurchaseFlap: prev.showPurchaseFlap,
      tagline: "",
      editionInfo: data.notes
        ? data.notes.slice(0, 240)
        : data.format
          ? `来源平台：${data.format}`
          : "",
      awardsAndReviews: [],
      tracklist: Array.isArray(data.tracklist) ? data.tracklist : [],
      musicalCharacteristics: [],
      coverArtIllustration: "",
      coverArtPhotography: "",
      coverArtDesign: data.coverArtCredit || "",
      coverArtCredit: data.coverArtCredit || "",
      coverArtNote: "",
      updatedAt: Date.now(),
    }));

    const trackNote =
      Array.isArray(data.tracklist) && data.tracklist.length > 0
        ? `（含 ${data.tracklist.length} 首曲目）`
        : "";
    showNotice(
      "success",
      `已解析并导入《${data.title || "专辑"}》基础信息与封面${trackNote}，可继续手动完善卡片文字`
    );
  };

  const handleResolveTracksOnly = async (url: string): Promise<number> => {
    clearNotice();
    const resp = await fetch("/api/resolve-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = (await resp.json()) as ResolvedLinkPayload & { error?: string };
    if (!resp.ok) {
      throw new Error(data.error || "链接解析失败");
    }
    const tracks = Array.isArray(data.tracklist)
      ? data.tracklist.filter((t) => t.trim().length > 0)
      : [];
    if (tracks.length === 0) {
      throw new Error("未在该链接中检测到公开曲目列表，请确认链接包含曲目信息");
    }
    setCard((prev) => ({
      ...prev,
      tracklist: tracks,
      updatedAt: Date.now(),
    }));
    showNotice(
      "success",
      `已从《${data.title || "流媒体链接"}》一键解析并填入 ${tracks.length} 首曲目`
    );
    return tracks.length;
  };

  const handleExportSingleCardArchive = async (target: VinylCardData) => {
    try {
      const exportTarget = await prepareExportFolder("JSON");
      if (exportTarget.mode === "cancelled") {
        showNotice("info", "已取消选择导出目录");
        return;
      }
      const blob = await buildSingleCardArchiveBlob(target);
      const fileName = formatCardArchiveFileName(target);
      if (exportTarget.mode === "folder") {
        await exportTarget.writeFile(blob, fileName);
        showNotice(
          "success",
          `已导出《${target.title || "未命名卡片"}》档案至 ${exportTarget.pathLabel}/${fileName}`
        );
      } else {
        triggerBlobDownload(blob, fileName);
        const envHint =
          exportTarget.reason === "iframe"
            ? "（当前为嵌套预览窗口，浏览器禁止直接建文件夹，请在独立窗口或部署站点打开）"
            : "";
        showNotice(
          "success",
          `已导出《${target.title || "未命名卡片"}》档案文件（含完整文字与封面）${envHint}`
        );
      }
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "导出卡片档案文件失败"
      );
    }
  };

  const handleExportAllCardsArchive = async () => {
    try {
      const exportTarget = await prepareExportFolder("JSON");
      if (exportTarget.mode === "cancelled") {
        showNotice("info", "已取消选择导出目录");
        return;
      }
      const blob = await buildLibraryArchiveBlob(savedCards);
      const dateStr = new Date().toISOString().slice(0, 10);
      const fileName = `VinylCard-档案库-${dateStr}.vinylcard.json`;
      if (exportTarget.mode === "folder") {
        await exportTarget.writeFile(blob, fileName);
        showNotice(
          "success",
          `已导出本机档案库全部 ${savedCards.length} 张卡片至 ${exportTarget.pathLabel}/${fileName}`
        );
      } else {
        triggerBlobDownload(blob, fileName);
        const envHint =
          exportTarget.reason === "iframe"
            ? "（当前为嵌套预览窗口，浏览器禁止直接建文件夹，请在独立窗口或部署站点打开）"
            : "";
        showNotice(
          "success",
          `已导出本机档案库全部 ${savedCards.length} 张卡片（含完整文字与封面）${envHint}`
        );
      }
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "导出全部档案文件失败"
      );
    }
  };

  const handleImportArchiveFile = async (
    file: File,
    target: "local" | "creations" = "local"
  ) => {
    try {
      const text = await file.text();
      const { cards: importedCards } = parseImportedArchiveJson(text);
      const normalized = importedCards.map(normalizeCard);
      const firstCard = normalized[0];

      if (target === "creations" && currentUser) {
        setUserLibrary((prev) => {
          const existing = prev.creationsByUser[currentUser.id] ?? [];
          const nextMap = new Map<string, VinylCardData>();
          normalized.forEach((c) => nextMap.set(c.id, c));
          existing.forEach((c) => {
            if (!nextMap.has(c.id)) nextMap.set(c.id, c);
          });
          return {
            ...prev,
            creationsByUser: {
              ...prev.creationsByUser,
              [currentUser.id]: Array.from(nextMap.values()),
            },
            updatedAt: Date.now(),
          };
        });
        void batchUpsertPersonalCardsDb(normalized).catch((err) => {
          showNotice(
            "error",
            err instanceof Error ? `云端同步失败：${err.message}` : "导入卡片同步到 SQLite 失败"
          );
        });
        showNotice(
          "success",
          normalized.length > 1
            ? `已导入 ${normalized.length} 张卡片到「我的制作」并同步至 SQLite`
            : `已导入《${firstCard.title || "未命名卡片"}》到「我的制作」并同步至 SQLite`
        );
        return;
      }

      setStudioFormatState(firstCard.cardFormat === "cd" ? "cd" : "lp");
      if (firstCard.cardFormat === "cd") {
        setCdCardState(firstCard);
      } else {
        setLpCardState(firstCard);
      }
      setSavedCards((prev) => {
        const nextMap = new Map<string, VinylCardData>();
        normalized.forEach((c) => nextMap.set(c.id, c));
        prev.forEach((c) => {
          if (!nextMap.has(c.id)) nextMap.set(c.id, c);
        });
        return Array.from(nextMap.values());
      });
      setActiveTab("edit");

      showNotice(
        "success",
        normalized.length > 1
          ? `已导入 ${normalized.length} 张档案卡片，并载入《${firstCard.title || "未命名"}》供立即编辑`
          : `已导入《${firstCard.title || "未命名卡片"}》文字与封面信息，可直接继续编辑`
      );
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "导入档案文件失败"
      );
    }
  };

  const otherFormatCard = studioFormat === "cd" ? lpCard : cdCard;
  const cardPoolMap = new Map<string, VinylCardData>();
  cardPoolMap.set(card.id, card);
  if (!cardPoolMap.has(otherFormatCard.id)) {
    cardPoolMap.set(otherFormatCard.id, otherFormatCard);
  }
  savedCards.forEach((c) => {
    if (!cardPoolMap.has(c.id)) cardPoolMap.set(c.id, c);
  });

  const activeSheetCards: VinylCardData[] = sheetItems.map((slot) => {
    const base = cardPoolMap.get(slot.cardId) ?? card;
    return {
      ...base,
      showPurchaseFlap: slot.includePurchaseInfo,
    };
  });

  const handleExportPng = async () => {
    if (activeSheetCards.length === 0) return;
    clearNotice();
    try {
      const exportTarget = await prepareExportFolder("PNG");
      if (exportTarget.mode === "cancelled") {
        showNotice("info", "已取消选择导出目录");
        return;
      }

      if (pngWithA4Border) {
        const blob = await exportA4SheetToLosslessPng(activeSheetCards, {
          targetWidthPx: exportWidth,
          orientation: sheetOrientation,
        });
        const fileName = `${formatSheetExportBaseName(activeSheetCards)}.png`;
        if (exportTarget.mode === "folder") {
          await exportTarget.writeFile(blob, fileName);
          showNotice(
            "success",
            `已导出 A4 无损高清 PNG 至 ${exportTarget.pathLabel}/${fileName}`
          );
        } else {
          triggerBlobDownload(blob, fileName);
          const envHint =
            exportTarget.reason === "iframe"
              ? " · 当前嵌套预览窗口禁止建文件夹，请在独立窗口或部署站点打开"
              : "";
          showNotice(
            "success",
            `已导出 A4 无损高清 PNG（与预览完全一致，短边 ${exportWidth}px${envHint}）`
          );
        }
        return;
      }

      // Export each card at its exact physical dimensions without A4 white margins
      const blobs = await Promise.all(
        activeSheetCards.map((slotCard) =>
          exportSingleCardBorderlessPng(slotCard, {
            targetWidthPx: exportWidth,
            includePurchaseInfo: slotCard.showPurchaseFlap !== false,
          })
        )
      );

      for (let i = 0; i < activeSheetCards.length; i++) {
        const slotCard = activeSheetCards[i];
        const baseName = formatCardExportBaseName(slotCard);
        const mediaTag = slotCard.cardFormat === "cd" ? "CD" : "LP";
        const prefix =
          activeSheetCards.length > 1
            ? `${String(i + 1).padStart(2, "0")}-`
            : "";
        const fileName = `${prefix}${baseName}-${mediaTag}.png`;
        if (exportTarget.mode === "folder") {
          await exportTarget.writeFile(blobs[i], fileName);
        } else {
          triggerBlobDownload(blobs[i], fileName);
          if (i < activeSheetCards.length - 1) {
            await new Promise((r) => setTimeout(r, 180));
          }
        }
      }

      if (exportTarget.mode === "folder") {
        showNotice(
          "success",
          activeSheetCards.length > 1
            ? `已将 ${activeSheetCards.length} 张无白边 PNG 导出至 ${exportTarget.pathLabel}`
            : `已导出无白边高清 PNG 至 ${exportTarget.pathLabel}`
        );
      } else {
        const envHint =
          exportTarget.reason === "iframe"
            ? "（当前嵌套预览窗口禁止建文件夹，请在独立窗口或部署站点打开）"
            : "";
        showNotice(
          "success",
          activeSheetCards.length > 1
            ? `已按卡片实际尺寸独立导出 ${activeSheetCards.length} 张无白边 PNG${envHint}`
            : `已按卡片实际尺寸导出无白边高清 PNG${envHint}`
        );
      }
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "导出无损 PNG 失败"
      );
    }
  };

  const handleExportPdf = async () => {
    if (activeSheetCards.length === 0) return;
    clearNotice();
    try {
      const exportTarget = await prepareExportFolder("PDF");
      if (exportTarget.mode === "cancelled") {
        showNotice("info", "已取消选择导出目录");
        return;
      }
      const blob = await exportCardToEditablePdf(activeSheetCards, {
        orientation: sheetOrientation,
      });
      const fileName = `${formatSheetExportBaseName(activeSheetCards)}.pdf`;
      if (exportTarget.mode === "folder") {
        await exportTarget.writeFile(blob, fileName);
        showNotice(
          "success",
          `已导出 A4 无损超清 PDF 至 ${exportTarget.pathLabel}/${fileName}`
        );
      } else {
        triggerBlobDownload(blob, fileName);
        const envHint =
          exportTarget.reason === "iframe"
            ? "（当前嵌套预览窗口禁止建文件夹，请在独立窗口或部署站点打开）"
            : "";
        showNotice(
          "success",
          `已生成 A4 无损超清 PDF（与预览完全一致）${envHint}`
        );
      }
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "导出可编辑 PDF 失败"
      );
    }
  };

  const currentCreations: VinylCardData[] = currentUser
    ? (userLibrary.creationsByUser[currentUser.id] ?? []).map(normalizeCard)
    : [];
  const currentFavorites: FavoriteCommunityEntry[] = currentUser
    ? userLibrary.favoritesByUser[currentUser.id] ?? []
    : [];
  const favoriteEntryIds = new Set(currentFavorites.map((f) => f.entryId));
  const currentUploads: CommunityCardEntry[] = currentUser
    ? userLibrary.communityUploads.filter((u) => u.authorId === currentUser.id)
    : [];
  const uploadedSourceIds = new Set(
    currentUploads
      .filter((u) => u.reviewStatus !== "rejected")
      .map((u) => u.sourceCardId)
      .filter((id): id is string => Boolean(id))
  );
  const deletedCommunityIdSet = new Set(userLibrary.deletedCommunityIds);
  const approvedUserUploads = userLibrary.communityUploads.filter(
    (u) =>
      (u.reviewStatus ?? "approved") === "approved" &&
      !deletedCommunityIdSet.has(u.id)
  );
  const pendingReviewCount = userLibrary.communityUploads.filter(
    (u) => u.reviewStatus === "pending"
  ).length;
  const mergedCommunityEntries: CommunityCardEntry[] = [...approvedUserUploads];
  const activeCommunitySourceEntry: CommunityCardEntry | null =
    card.communitySourceId
      ? mergedCommunityEntries.find((e) => e.id === card.communitySourceId) ?? null
      : null;
  const activeCommunitySupplements: CommunitySupplementEntry[] =
    activeCommunitySourceEntry
      ? userLibrary.communitySupplementsByEntry[activeCommunitySourceEntry.id] ?? []
      : [];
  const currentUserNotifications: SystemNotificationMessage[] = currentUser
    ? dedupeNotifications(userLibrary.notifications, currentUser).filter((n) =>
        canUserSeeNotification(n, currentUser)
      )
    : [];
  const unreadNotificationCount = currentUserNotifications.filter(
    (n) => !n.read
  ).length;
  const syncableLocalCards = currentUser
    ? savedCards.filter(
        (c) =>
          !c.communitySourceId &&
          !c.id.startsWith("preset-") &&
          !currentCreations.some((cr) => cr.id === c.id)
      )
    : [];

  const handleSaveToArchive = () => {
    const cleanId =
      card.id.startsWith("preset-") ||
      card.id === "custom-blank" ||
      card.id === "custom-cd-blank"
        ? `card-${Date.now()}`
        : card.id;
    const toSave: VinylCardData = {
      ...card,
      id: cleanId,
      cardFormat: studioFormat,
      updatedAt: Date.now(),
    };
    setCard(toSave);
    setSavedCards((prev) => {
      const exists = prev.some((c) => c.id === cleanId);
      if (exists) {
        return prev.map((c) => (c.id === cleanId ? toSave : c));
      }
      return [toSave, ...prev];
    });
    const shouldAutoSync =
      Boolean(currentUser) && currentUser?.preferences.autoSyncArchive !== false;
    if (shouldAutoSync && currentUser) {
      setUserLibrary((prev) => {
        const list = prev.creationsByUser[currentUser.id] ?? [];
        const exists = list.some((c) => c.id === cleanId);
        const nextList = exists
          ? list.map((c) => (c.id === cleanId ? toSave : c))
          : [toSave, ...list];
        return {
          ...prev,
          creationsByUser: {
            ...prev.creationsByUser,
            [currentUser.id]: nextList,
          },
          updatedAt: Date.now(),
        };
      });
      void upsertPersonalCardDb(toSave).catch((err) => {
        showNotice(
          "error",
          err instanceof Error ? `云端同步失败：${err.message}` : "云端同步卡片失败"
        );
      });
    }
    setSavedJustNow(true);
    setTimeout(() => setSavedJustNow(false), 1800);
    showNotice(
      "success",
      shouldAutoSync
        ? `《${toSave.title || "未命名卡片"}》已保存至本地档案与 SQLite 我的制作`
        : `《${toSave.title || "未命名卡片"}》已保存至本地档案库`,
      toSave.coverUrl
    );
  };

  const handleOpenUploadModal = (preselectCardId?: string) => {
    if (!currentUser) {
      setUploadPreselectCardId(preselectCardId ?? null);
      openAuthModalWithIntent("upload", "请先登录后再上传卡片至社区");
      return;
    }
    setUploadPreselectCardId(preselectCardId ?? null);
    setUploadModalOpen(true);
  };

  const handleSyncLocalToCreations = () => {
    if (!currentUser || syncableLocalCards.length === 0) return;
    const toSync = [...syncableLocalCards];
    setUserLibrary((prev) => {
      const existing = prev.creationsByUser[currentUser.id] ?? [];
      const existingIds = new Set(existing.map((c) => c.id));
      const toAdd = toSync.filter((c) => !existingIds.has(c.id));
      return {
        ...prev,
        creationsByUser: {
          ...prev.creationsByUser,
          [currentUser.id]: [...toAdd, ...existing],
        },
        updatedAt: Date.now(),
      };
    });
    void batchUpsertPersonalCardsDb(toSync)
      .then(() => {
        showNotice(
          "success",
          `已将 ${toSync.length} 张本地自制卡片同步到 SQLite「我的制作」`
        );
      })
      .catch((err) => {
        showNotice(
          "error",
          err instanceof Error ? `同步失败：${err.message}` : "同步失败"
        );
      });
  };

  const handleSaveLocalCardToCreations = (targetCard: VinylCardData) => {
    if (!currentUser) {
      openAuthModalWithIntent("stay", "请先登录后再保存至我的制作");
      return;
    }
    const cleanCard = normalizeCard({ ...targetCard, updatedAt: Date.now() });
    setUserLibrary((prev) => {
      const existing = prev.creationsByUser[currentUser.id] ?? [];
      const exists = existing.some((c) => c.id === cleanCard.id);
      const nextList = exists
        ? existing.map((c) => (c.id === cleanCard.id ? cleanCard : c))
        : [cleanCard, ...existing];
      return {
        ...prev,
        creationsByUser: {
          ...prev.creationsByUser,
          [currentUser.id]: nextList,
        },
        updatedAt: Date.now(),
      };
    });
    void upsertPersonalCardDb(cleanCard)
      .then(() => {
        showNotice(
          "success",
          `已将《${targetCard.title || "未命名卡片"}》保存至「我的制作」`,
          targetCard.coverUrl
        );
      })
      .catch((err) => {
        showNotice(
          "error",
          err instanceof Error ? `保存失败：${err.message}` : "保存到数据库失败"
        );
      });
  };

  const handleConfirmUploadCard = (
    sourceCard: VinylCardData,
    _duplicateMatch: CommunityCardEntry | null
  ) => {
    if (!currentUser) return;
    const now = Date.now();
    const normalizedCard = stripCardForCommunity(
      normalizeCard({
        ...sourceCard,
        tagline: resolveEffectiveTagline(sourceCard),
        editionInfo: resolveEffectiveEditionInfo(sourceCard),
        awardsAndReviews: resolveEffectiveAwards(sourceCard),
        musicalCharacteristics: resolveEffectiveCharacteristics(sourceCard),
        communityFieldSelections: undefined,
        communitySourceId: undefined,
        updatedAt: now,
      })
    );
    const albumTitle = normalizedCard.title || "未命名专辑";

    void submitCommunityCardDb(normalizedCard, sourceCard.id)
      .then((res) => {
        if (!res || !res.entry) {
          showNotice(
            "error",
            "社区上传接口返回异常，请确认服务器已更新 server 文件夹并重启 Node 项目"
          );
          return;
        }
        const createdEntry = {
          ...res.entry,
          card: res.entry.card ? normalizeCard(res.entry.card) : normalizedCard,
        };
        const needsReview = (createdEntry.reviewStatus ?? "pending") === "pending";
        const hasDupCatalog = Boolean(createdEntry.duplicateCatalogNumber);
        setUserLibrary((prev) => ({
          ...prev,
          communityUploads: [
            createdEntry,
            ...prev.communityUploads.filter((u) => u.id !== createdEntry.id),
          ],
          notifications: dedupeNotifications(
            [...(res.notifications || []), ...prev.notifications],
            currentUser
          ),
          updatedAt: Date.now(),
        }));
        setUploadModalOpen(false);
        setUploadPreselectCardId(null);
        void syncMyLibraryFromDb(currentUser);
        showNotice(
          needsReview ? "info" : "success",
          needsReview
            ? hasDupCatalog
              ? `《${albumTitle}》编号与社区库重复，已发送至管理员审核，可在「通知信息」或「我的上传」查看`
              : `《${albumTitle}》已发送至管理员审核，审核通过后将在卡片社区上线`
            : `已上传《${albumTitle}》至卡片社区，并已发送上线通知`,
          sourceCard.coverUrl
        );
      })
      .catch((err) => {
        showNotice(
          "error",
          err instanceof Error ? err.message : "上传至卡片社区失败"
        );
      });
  };

  const handleApproveUpload = (entryId: string, note?: string) => {
    if (!currentUser || currentUser.role !== "admin") return;
    const target = userLibrary.communityUploads.find((u) => u.id === entryId);
    const albumTitle = target?.card.title || "未命名专辑";

    void reviewCommunityCardDb(entryId, "approved", note)
      .then(() => {
        void syncMyLibraryFromDb(currentUser);
        showNotice(
          "success",
          `已通过《${albumTitle}》的审核并上线至卡片社区`,
          target?.card.coverUrl
        );
      })
      .catch((err) => {
        showNotice("error", err instanceof Error ? err.message : "审核操作失败");
      });
  };

  const handleAdminDeleteCommunityCard = (entry: CommunityCardEntry) => {
    if (!currentUser || currentUser.role !== "admin") return;
    const albumTitle = entry.card.title || "未命名专辑";
    void deleteCommunityCardDb(entry.id)
      .then(() => {
        setUserLibrary((prev) => ({
          ...prev,
          communityUploads: prev.communityUploads.filter((u) => u.id !== entry.id),
          deletedCommunityIds: prev.deletedCommunityIds.includes(entry.id)
            ? prev.deletedCommunityIds
            : [entry.id, ...prev.deletedCommunityIds],
          updatedAt: Date.now(),
        }));
        showNotice("info", `已从卡片社区删除《${albumTitle}》`);
      })
      .catch((err) => {
        showNotice("error", err instanceof Error ? err.message : "删除失败");
      });
  };

  const handleRejectUpload = (entryId: string, note: string) => {
    if (!currentUser || currentUser.role !== "admin") return;
    const target = userLibrary.communityUploads.find((u) => u.id === entryId);
    const albumTitle = target?.card.title || "未命名专辑";

    void reviewCommunityCardDb(entryId, "rejected", note)
      .then(() => {
        void syncMyLibraryFromDb(currentUser);
        showNotice("info", `已驳回《${albumTitle}》的社区上传申请并发送驳回通知`);
      })
      .catch((err) => {
        showNotice("error", err instanceof Error ? err.message : "驳回操作失败");
      });
  };

  const handleMarkNotificationRead = (id: string) => {
    setUserLibrary((prev) => {
      const target = prev.notifications.find((n) => n.id === id);
      if (!target || target.read) return prev;
      return {
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === id ? { ...n, read: true } : n
        ),
        updatedAt: Date.now(),
      };
    });
    if (currentUser) {
      void markNotificationReadDb(id).catch(() => {});
    }
  };

  const handleMarkAllNotificationsRead = () => {
    if (!currentUser) return;
    setUserLibrary((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        canUserSeeNotification(n, currentUser) ? { ...n, read: true } : n
      ),
      updatedAt: Date.now(),
    }));
    void markAllNotificationsReadDb().catch(() => {});
  };

  const handleDeleteNotification = (id: string) => {
    setUserLibrary((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== id),
      updatedAt: Date.now(),
    }));
    if (currentUser) {
      void deleteNotificationDb(id).catch(() => {});
    }
    showNotice("info", "已删除该通知邮件");
  };

  const handleToggleFavoriteCommunityEntry = (entry: CommunityCardEntry) => {
    if (!currentUser) {
      openAuthModalWithIntent("stay", "请先登录后再收藏社区卡片");
      return;
    }
    void toggleFavoriteDb(entry.id)
      .then((res) => {
        const now = res.favoritedAt || Date.now();
        if (!res.favorited) {
          setUserLibrary((prev) => ({
            ...prev,
            favoritesByUser: {
              ...prev.favoritesByUser,
              [currentUser.id]: (prev.favoritesByUser[currentUser.id] ?? []).filter(
                (f) => f.entryId !== entry.id
              ),
            },
            updatedAt: now,
          }));
          showNotice(
            "info",
            `已从「我的收藏」移除《${entry.card.title || "未命名专辑"}》`
          );
          return;
        }
        const favItem: FavoriteCommunityEntry = {
          entryId: entry.id,
          authorId: entry.authorId,
          authorName: entry.authorName,
          authorTitleTier:
            entry.authorTitleTier ??
            resolveUserTitleTier({
              authorId: entry.authorId,
              authorName: entry.authorName,
            }),
          publishedAt: entry.publishedAt,
          favoritedAt: now,
          card: normalizeCard({ ...entry.card }),
        };
        setUserLibrary((prev) => ({
          ...prev,
          favoritesByUser: {
            ...prev.favoritesByUser,
            [currentUser.id]: [
              favItem,
              ...(prev.favoritesByUser[currentUser.id] ?? []).filter(
                (f) => f.entryId !== entry.id
              ),
            ],
          },
          updatedAt: now,
        }));
        showNotice(
          "success",
          `已收藏《${entry.card.title || "未命名专辑"}》至「我的收藏」`,
          entry.card.coverUrl
        );
      })
      .catch((err) => {
        showNotice("error", err instanceof Error ? err.message : "收藏操作失败");
      });
  };

  const handleAddCommunitySupplement = (
    entry: CommunityCardEntry,
    category: CommunitySupplementCategory,
    content: string
  ) => {
    if (!currentUser) {
      openAuthModalWithIntent("stay", "请先登录后再补充社区词条");
      return;
    }
    const cleanContent = content.trim();
    if (!cleanContent) return;
    void addSupplementDb(entry.id, category, cleanContent)
      .then((res) => {
        setUserLibrary((prev) => ({
          ...prev,
          communitySupplementsByEntry: {
            ...prev.communitySupplementsByEntry,
            [entry.id]: [
              res.supplement,
              ...(prev.communitySupplementsByEntry[entry.id] ?? []),
            ],
          },
          updatedAt: Date.now(),
        }));
        showNotice(
          "success",
          `已为《${entry.card.title || "未命名专辑"}》添加补充词条`,
          entry.card.coverUrl
        );
      })
      .catch((err) => {
        showNotice("error", err instanceof Error ? err.message : "添加补充词条失败");
      });
  };

  const handleDeleteCommunitySupplement = (
    entryId: string,
    supplementId: string
  ) => {
    if (!currentUser) return;
    void deleteSupplementDb(supplementId)
      .then(() => {
        setUserLibrary((prev) => {
          const list = prev.communitySupplementsByEntry[entryId] ?? [];
          const nextList = list.filter((s) => s.id !== supplementId);
          const nextMap = { ...prev.communitySupplementsByEntry };
          if (nextList.length === 0) {
            delete nextMap[entryId];
          } else {
            nextMap[entryId] = nextList;
          }
          return {
            ...prev,
            communitySupplementsByEntry: nextMap,
            updatedAt: Date.now(),
          };
        });
        showNotice("info", "已删除该补充词条");
      })
      .catch((err) => {
        showNotice("error", err instanceof Error ? err.message : "删除词条失败");
      });
  };

  const handleLoadPreset = (preset: "adventure" | "blank") => {
    if (preset === "adventure") {
      setStudioFormat("lp");
      setLpCardState({ ...ADVENTURE_PRESET, cardFormat: "lp" });
    } else if (studioFormat === "cd") {
      setCdCardState({
        ...BLANK_CD_CARD,
        ...(currentUser?.preferences.defaultPaperStock
          ? { paperStock: currentUser.preferences.defaultPaperStock }
          : {}),
        id: `custom-cd-${Date.now()}`,
        cardFormat: "cd",
      });
    } else {
      setLpCardState({
        ...BLANK_CARD,
        ...(currentUser?.preferences.defaultPaperStock
          ? { paperStock: currentUser.preferences.defaultPaperStock }
          : {}),
        id: `custom-${Date.now()}`,
        cardFormat: "lp",
      });
    }
    setActiveTab("edit");
  };

  const openPrintAndExportModal = () => {
    setSheetItems((prev) => {
      const validIds = new Set([
        card.id,
        otherFormatCard.id,
        ...savedCards.map((c) => c.id),
      ]);
      const validPrev = prev.filter((item) => validIds.has(item.cardId));
      if (validPrev.length === 0) {
        return [
          {
            uid: `slot-open-${Date.now()}`,
            cardId: card.id,
            includePurchaseInfo: card.showPurchaseFlap ?? true,
          },
        ];
      }
      return validPrev;
    });
    setPrintOpen(true);
  };

  return (
    <div className="am-canvas-bg relative min-h-screen text-[#1D1D1F] dark:text-[#F5F5F7] lg:h-screen lg:overflow-hidden">
      <CustomCursor />
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed h-0 w-0 overflow-hidden"
      >
        <defs>
          <filter
            id="am-fluid-gooey"
            x="-25%"
            y="-25%"
            width="150%"
            height="150%"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation="3.6" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -11.5"
              result="goo"
            />
          </filter>
        </defs>
      </svg>
      <AnimatePresence>
        {notice && (
          <motion.div
            key="studio-top-toast"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="no-print pointer-events-none fixed top-[calc(1rem+env(safe-area-inset-top))] left-1/2 z-[120] w-max max-w-[min(92vw,480px)] -translate-x-1/2"
          >
            <div className="am-glass-dropdown pointer-events-auto flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
              {notice.coverUrl ? (
                <img
                  src={resolveDisplayCoverUrl(notice.coverUrl)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 shrink-0 rounded-[5px] object-cover ring-1 ring-black/10 dark:ring-white/15"
                />
              ) : (
                notice.type === "success" && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#1D1D1F] dark:text-[#F5F5F7]" />
                )
              )}
              <span className="leading-snug">{notice.message}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {displayCoverUrl && (
          <img
            src={displayCoverUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="h-full w-full scale-125 object-cover opacity-30 blur-[80px] saturate-150 transition-opacity duration-500 dark:opacity-25"
          />
        )}
        <div
          className="absolute inset-0 transition-all duration-500"
          style={{
            background: `radial-gradient(64rem 48rem at 16% 18%, ${ambientColor}4A, transparent 66%), radial-gradient(58rem 44rem at 80% 68%, ${ambientColor}58, transparent 68%), radial-gradient(46rem 36rem at 52% 40%, ${ambientColor}32, transparent 72%)`,
            filter: "blur(56px)",
          }}
        />
      </div>

      <div className="no-print relative z-10 flex min-h-screen flex-col lg:h-full lg:flex-row">
        <input
          ref={archiveFileInputRef}
          type="file"
          accept=".json,.vinylcard.json,.sleevenote.json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              void handleImportArchiveFile(file);
              e.target.value = "";
            }
          }}
        />

        <header className="am-glass-sidebar sticky top-0 z-30 shrink-0 border-b px-4 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-2.5 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              data-brand-anchor="tutorial"
              onClick={() => setTutorialOpen(true)}
              title="查看操作方法教程"
              aria-label="打开 VinylCard 操作方法教程"
              style={{ fontFamily: "var(--font-display)" }}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-1 py-0.5 text-[18px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap shrink-0 border-0 bg-transparent text-left transition-all duration-300 ${
                brandMinimizePulse
                  ? "scale-[1.04] bg-[#007AFF]/12 ring-2 ring-[#007AFF]/50 dark:bg-[#0A84FF]/18 dark:ring-[#0A84FF]/55"
                  : ""
              }`}
            >
              <img
                src="https://bu.dusays.com/2025/12/28/695147de20c81.jpg"
                alt="VinylCard"
                className="h-6 w-6 shrink-0 rounded-md object-cover ring-1 ring-black/10 dark:ring-white/15"
              />
              <span>VinylCard</span>
            </button>
          </div>
        </header>

        <aside className="am-glass-sidebar hidden w-[232px] shrink-0 flex-col justify-between border-r px-3.5 py-5 lg:flex">
          <div className="space-y-6">
            <button
              type="button"
              data-brand-anchor="tutorial"
              onClick={() => setTutorialOpen(true)}
              title="查看操作方法教程"
              aria-label="打开 VinylCard 操作方法教程"
              style={{ fontFamily: "var(--font-display)" }}
              className={`flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1 text-[20px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap border-0 bg-transparent text-left transition-all duration-300 ${
                brandMinimizePulse
                  ? "scale-[1.04] bg-[#007AFF]/12 ring-2 ring-[#007AFF]/50 dark:bg-[#0A84FF]/18 dark:ring-[#0A84FF]/55"
                  : ""
              }`}
            >
              <img
                src="https://bu.dusays.com/2025/12/28/695147de20c81.jpg"
                alt="VinylCard"
                className="h-7 w-7 shrink-0 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/15"
              />
              <span>VinylCard</span>
            </button>

            <nav data-tour="sidebar-nav" className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveTab("edit")}
                className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-[13.5px] transition-colors whitespace-nowrap ${
                  activeTab === "edit"
                    ? "bg-black/[0.065] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                    : "font-medium text-[#3A3A3C] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
                }`}
              >
                <PenLine className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                <span>信息录入</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("archive")}
                className={`flex h-9 w-full items-center justify-between rounded-xl px-3 text-[13.5px] transition-colors whitespace-nowrap ${
                  activeTab === "archive"
                    ? "bg-black/[0.065] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                    : "font-medium text-[#3A3A3C] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Library className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>我的卡片</span>
                </span>
                <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-medium text-[#6E6E73] tabular-nums dark:bg-white/[0.1] dark:text-[#98989D]">
                  {savedCards.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCommunityResetSignal((s) => s + 1);
                  setActiveTab("community");
                }}
                className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-[13.5px] transition-colors whitespace-nowrap ${
                  activeTab === "community"
                    ? "bg-black/[0.065] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                    : "font-medium text-[#3A3A3C] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
                }`}
              >
                <Compass className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                <span>卡片社区</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("feedback")}
                className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-[13.5px] transition-colors whitespace-nowrap ${
                  activeTab === "feedback"
                    ? "bg-black/[0.065] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                    : "font-medium text-[#3A3A3C] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
                }`}
              >
                <MessageSquare className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                <span>意见反馈</span>
              </button>
            </nav>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleAccountEntryClick}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 text-[13.5px] transition-colors whitespace-nowrap ${
                currentUser ? "min-h-[44px] py-1.5" : "h-10"
              } ${
                activeTab === "account" && currentUser
                  ? "bg-black/[0.065] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                  : "font-medium text-[#3A3A3C] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
              }`}
            >
              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                <UserAvatarSquare user={currentUser} size="sm" />
                {currentUser ? (
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left">
                    <UserTitleBadge tier={resolveUserTitleTier(currentUser)} size="xs" />
                    <span className="max-w-full truncate text-[12.5px] font-semibold leading-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {currentUser.nickname || currentUser.username}
                    </span>
                  </span>
                ) : (
                  <span>我的</span>
                )}
              </span>
              {currentUser && unreadNotificationCount > 0 ? (
                <span className="inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[#FF3B30] px-1.5 text-[10.5px] font-bold leading-none text-white tabular-nums dark:bg-[#FF453A]">
                  {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
                </span>
              ) : currentUser?.role === "admin" && pendingReviewCount > 0 ? (
                <span className="shrink-0 rounded-full bg-[#FF9500]/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-[#C96B00] tabular-nums dark:bg-[#FF9F0A]/20 dark:text-[#FF9F0A]">
                  待审 {pendingReviewCount}
                </span>
              ) : !currentUser ? (
                <span className="min-w-0 truncate text-[11px] font-normal text-[#6E6E73] dark:text-[#98989D]">
                  未登录
                </span>
              ) : null}
            </button>

            <div
              data-tour="archive-actions"
              className="space-y-1.5 border-t border-black/[0.07] pt-3.5 dark:border-white/[0.08]"
            >
              <button
                type="button"
                title="导入由本工具导出的卡片档案文件进行编辑"
                onClick={() => archiveFileInputRef.current?.click()}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.045] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                <span>导入档案文件</span>
              </button>
              <button
                type="button"
                title="将当前卡片的文字信息与封面导出为可重新编辑的档案文件"
                onClick={() => void handleExportSingleCardArchive(card)}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.045] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                <span>导出当前档案</span>
              </button>
              <button
                type="button"
                onClick={() => handleLoadPreset("blank")}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.045] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7] whitespace-nowrap"
              >
                <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                <span>新建空白卡片</span>
              </button>
              <button
                type="button"
                onClick={handleSaveToArchive}
                className="am-glass-btn-contrast mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-[13px] font-semibold whitespace-nowrap"
              >
                {savedJustNow ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <BookmarkPlus className="h-3.5 w-3.5" />
                )}
                <span>{savedJustNow ? "已保存至档案库" : "保存至档案库"}</span>
              </button>
              <button
                type="button"
                onClick={openPrintAndExportModal}
                className="am-glass-btn mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-[13px] font-semibold whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#AEAEB2]" />
                <span>排版 / 导出</span>
              </button>
            </div>
          </div>
        </aside>

        <main className="relative flex w-full flex-1 flex-col pb-[calc(64px+env(safe-area-inset-bottom))] lg:min-h-0 lg:flex-row lg:overflow-hidden lg:pb-0">
          {hasVisitedCommunity && (
            <motion.div
              aria-hidden={activeTab !== "community"}
              initial={{ opacity: 0, y: 12 }}
              animate={
                activeTab === "community"
                  ? { opacity: 1, y: 0 }
                  : { opacity: 0, y: 10 }
              }
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className={
                activeTab === "community"
                  ? "flex flex-1 flex-col overflow-hidden lg:h-full"
                  : "hidden"
              }
            >
              <CommunityGalleryPanel
                isActive={activeTab === "community"}
                resetViewSignal={communityResetSignal}
                openEntrySignal={openCommunityEntrySignal}
                currentUser={currentUser}
                entries={mergedCommunityEntries}
                supplementsByEntry={userLibrary.communitySupplementsByEntry}
                favoriteEntryIds={favoriteEntryIds}
                onUseCard={(selected, targetFormat, sourceEntry) => {
                  const nextFmt: "lp" | "cd" =
                    targetFormat ?? (selected.cardFormat === "cd" ? "cd" : "lp");
                  const convertedMoreAlbums =
                    nextFmt === "lp"
                      ? selected.lpMoreAlbums && selected.lpMoreAlbums.length > 0
                        ? selected.lpMoreAlbums
                        : selected.cdMoreAlbums
                      : selected.cdMoreAlbums && selected.cdMoreAlbums.length > 0
                        ? selected.cdMoreAlbums
                        : selected.lpMoreAlbums;
                  const cloned = normalizeCard({
                    ...selected,
                    id: `card-${Date.now()}`,
                    communitySourceId:
                      sourceEntry?.id ?? selected.communitySourceId,
                    communityFieldSelections: undefined,
                    cardFormat: nextFmt,
                    ...(nextFmt === "lp"
                      ? { lpMoreAlbums: convertedMoreAlbums }
                      : { cdMoreAlbums: convertedMoreAlbums }),
                    updatedAt: Date.now(),
                  });
                  setStudioFormatState(nextFmt);
                  setSelectedModule(null);
                  if (nextFmt === "cd") {
                    setCdCardState(cloned);
                  } else {
                    setLpCardState(cloned);
                  }
                  setActiveTab("edit");
                  showNotice(
                    "success",
                    `已以 ${nextFmt.toUpperCase()} 模式载入《${cloned.title || "未命名专辑"}》供继续编辑`,
                    cloned.coverUrl
                  );
                }}
                onToggleFavorite={handleToggleFavoriteCommunityEntry}
                onAddSupplement={handleAddCommunitySupplement}
                onDeleteSupplement={handleDeleteCommunitySupplement}
                onAdminDeleteEntry={
                  currentUser?.role === "admin"
                    ? handleAdminDeleteCommunityCard
                    : undefined
                }
                onRequireAuth={(msg) =>
                  openAuthModalWithIntent("stay", msg || "请先登录后再继续操作")
                }
              />
            </motion.div>
          )}
          {hasVisitedFeedback && (
            <motion.div
              aria-hidden={activeTab !== "feedback"}
              initial={{ opacity: 0, y: 12 }}
              animate={
                activeTab === "feedback"
                  ? { opacity: 1, y: 0 }
                  : { opacity: 0, y: 10 }
              }
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className={
                activeTab === "feedback"
                  ? "flex flex-1 flex-col overflow-hidden lg:h-full"
                  : "hidden"
              }
            >
              <FeedbackPanel
                isActive={activeTab === "feedback"}
                currentUser={currentUser}
              />
            </motion.div>
          )}
          {activeTab === "archive" && (
            <motion.div
              key="tab-archive"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-1 flex-col overflow-hidden lg:h-full"
            >
              <SavedArchivePanel
                currentUser={currentUser}
                savedCards={savedCards}
                userCreations={currentCreations}
                userUploads={currentUploads}
                userFavorites={currentFavorites}
                activeCardId={card.id}
                syncableLocalCount={syncableLocalCards.length}
                onRequireAuth={() => openAuthModalWithIntent("stay")}
                onOpenUploadModal={handleOpenUploadModal}
                onSyncLocalToCreations={handleSyncLocalToCreations}
                onSaveLocalCardToCreations={handleSaveLocalCardToCreations}
                onLoadCard={(loaded) => {
                  const norm = normalizeCard({ ...loaded });
                  const nextFmt: "lp" | "cd" = norm.cardFormat === "cd" ? "cd" : "lp";
                  setStudioFormat(nextFmt);
                  if (nextFmt === "cd") {
                    setCdCardState(norm);
                  } else {
                    setLpCardState(norm);
                  }
                  setActiveTab("edit");
                  showNotice("info", `已载入《${norm.title}》`);
                }}
                onDeleteLocalCard={(id) =>
                  setSavedCards((prev) => prev.filter((c) => c.id !== id))
                }
                onDeleteCreation={(id) => {
                  if (!currentUser) return;
                  setUserLibrary((prev) => ({
                    ...prev,
                    creationsByUser: {
                      ...prev.creationsByUser,
                      [currentUser.id]: (
                        prev.creationsByUser[currentUser.id] ?? []
                      ).filter((c) => c.id !== id),
                    },
                    updatedAt: Date.now(),
                  }));
                  void deletePersonalCardDb(id).catch(() => {});
                  showNotice("info", "已从「我的制作」移除该卡片");
                }}
                onRemoveUpload={(entryId) => {
                  if (!currentUser) return;
                  void deleteCommunityCardDb(entryId)
                    .then(() => {
                      setUserLibrary((prev) => ({
                        ...prev,
                        communityUploads: prev.communityUploads.filter(
                          (u) => !(u.id === entryId && u.authorId === currentUser.id)
                        ),
                        updatedAt: Date.now(),
                      }));
                      showNotice("info", "已从卡片社区撤回该上传卡片");
                    })
                    .catch((err) => {
                      showNotice("error", err instanceof Error ? err.message : "撤回失败");
                    });
                }}
                onRemoveFavorite={(entryId) => {
                  if (!currentUser) return;
                  void toggleFavoriteDb(entryId)
                    .then(() => {
                      setUserLibrary((prev) => ({
                        ...prev,
                        favoritesByUser: {
                          ...prev.favoritesByUser,
                          [currentUser.id]: (
                            prev.favoritesByUser[currentUser.id] ?? []
                          ).filter((f) => f.entryId !== entryId),
                        },
                        updatedAt: Date.now(),
                      }));
                      showNotice("info", "已取消收藏");
                    })
                    .catch(() => {});
                }}
                onBatchDeleteLocalCards={(ids) => {
                  const idSet = new Set(ids);
                  setSavedCards((prev) => prev.filter((c) => !idSet.has(c.id)));
                  showNotice("info", `已批量删除 ${ids.length} 张本地卡片`);
                }}
                onBatchDeleteCreations={(ids) => {
                  if (!currentUser) return;
                  const idSet = new Set(ids);
                  setUserLibrary((prev) => ({
                    ...prev,
                    creationsByUser: {
                      ...prev.creationsByUser,
                      [currentUser.id]: (
                        prev.creationsByUser[currentUser.id] ?? []
                      ).filter((c) => !idSet.has(c.id)),
                    },
                    updatedAt: Date.now(),
                  }));
                  void Promise.allSettled(ids.map((id) => deletePersonalCardDb(id)));
                  showNotice("info", `已批量删除 ${ids.length} 张制作卡片`);
                }}
                onBatchRemoveUploads={(entryIds) => {
                  if (!currentUser) return;
                  void Promise.allSettled(entryIds.map((entryId) => deleteCommunityCardDb(entryId)))
                    .then((results) => {
                      const deletedIds = new Set(
                        entryIds.filter((_, idx) => results[idx]?.status === "fulfilled")
                      );
                      const failedCount = entryIds.length - deletedIds.size;
                      if (deletedIds.size > 0) {
                        setUserLibrary((prev) => ({
                          ...prev,
                          communityUploads: prev.communityUploads.filter(
                            (u) => !(deletedIds.has(u.id) && u.authorId === currentUser.id)
                          ),
                          updatedAt: Date.now(),
                        }));
                      }
                      if (failedCount > 0) {
                        showNotice(
                          "error",
                          `已删除 ${deletedIds.size} 张上传卡片，${failedCount} 张删除失败`
                        );
                      } else {
                        showNotice(
                          "info",
                          `已批量删除 ${deletedIds.size} 张上传卡片（社区对应卡片已同步移除）`
                        );
                      }
                    });
                }}
                onBatchRemoveFavorites={(entryIds) => {
                  if (!currentUser) return;
                  const idSet = new Set(entryIds);
                  setUserLibrary((prev) => ({
                    ...prev,
                    favoritesByUser: {
                      ...prev.favoritesByUser,
                      [currentUser.id]: (
                        prev.favoritesByUser[currentUser.id] ?? []
                      ).filter((f) => !idSet.has(f.entryId)),
                    },
                    updatedAt: Date.now(),
                  }));
                  void Promise.allSettled(entryIds.map((entryId) => toggleFavoriteDb(entryId)));
                  showNotice("info", `已批量取消收藏 ${entryIds.length} 张卡片`);
                }}
                onGoCommunity={() => setActiveTab("community")}
                onLoadPreset={handleLoadPreset}
                onExportSingleCard={(target) => void handleExportSingleCardArchive(target)}
                onExportLibrary={() => void handleExportAllCardsArchive()}
                onImportArchiveFile={(file, target) =>
                  void handleImportArchiveFile(file, target)
                }
              />
            </motion.div>
          )}
          {activeTab === "account" && currentUser && (
            <motion.div
              key="tab-account"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="flex min-w-0 flex-1 flex-col overflow-hidden lg:h-full"
            >
              <UserCenterPanel
                user={currentUser}
                savedCards={savedCards}
                reviewEntries={userLibrary.communityUploads}
                communityLibrary={mergedCommunityEntries}
                notifications={currentUserNotifications}
                onMarkNotificationRead={handleMarkNotificationRead}
                onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
                onDeleteNotification={handleDeleteNotification}
                onExportSingleCard={(target) => void handleExportSingleCardArchive(target)}
                onApproveUpload={handleApproveUpload}
                onRejectUpload={handleRejectUpload}
                onUserChange={(nextUser) => {
                  setCurrentUser(nextUser);
                  if (nextUser) {
                    void syncCommunityFromDb();
                  }
                }}
                onLogout={() => {
                  void logoutDbAccount().catch(() => {});
                  logoutCurrentUser();
                  setCurrentUser(null);
                  setUserLibrary((prev) => ({
                    ...prev,
                    notifications: [],
                    updatedAt: Date.now(),
                  }));
                  void syncCommunityFromDb();
                  setActiveTab("edit");
                  showNotice("info", "已退出当前账号");
                }}
                onOpenArchive={() => setActiveTab("archive")}
                onLoadCard={(loaded) => {
                  const norm = normalizeCard({ ...loaded });
                  const nextFmt: "lp" | "cd" = norm.cardFormat === "cd" ? "cd" : "lp";
                  setStudioFormat(nextFmt);
                  if (nextFmt === "cd") {
                    setCdCardState(norm);
                  } else {
                    setLpCardState(norm);
                  }
                  setActiveTab("edit");
                  showNotice("info", `已载入《${norm.title}》`);
                }}
                onExportLibrary={() => void handleExportAllCardsArchive()}
                onShowNotice={(type, message) => showNotice(type, message)}
                onReleaseUpdated={() => void refreshReleases()}
              />
            </motion.div>
          )}
          {activeTab === "edit" && (
            <motion.div
              key="tab-edit"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="flex w-full flex-1 flex-col lg:h-full lg:min-h-0 lg:flex-row lg:overflow-hidden"
            >
              <section
                data-tour="editor-pane"
                className="am-editor-pane no-scrollbar w-full border-b border-black/[0.07] px-4 py-4 sm:px-6 sm:py-6 dark:border-white/[0.08] lg:h-full lg:w-[500px] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 xl:w-[540px]"
              >
                <CardEditorPanel
                  card={card}
                  studioFormat={studioFormat}
                  onFormatChange={(nextFmt) => setStudioFormat(nextFmt)}
                  onChange={setCard}
                  onResolveUrl={handleResolveUrl}
                  onResolveTracksOnly={handleResolveTracksOnly}
                  communitySourceEntry={activeCommunitySourceEntry}
                  communitySupplements={activeCommunitySupplements}
                  currentUser={currentUser}
                  onOpenCommunityDetail={(entryId) => {
                    setHasVisitedCommunity(true);
                    setOpenCommunityEntrySignal({
                      entryId,
                      nonce: Date.now(),
                    });
                    setActiveTab("community");
                  }}
                />
                <div
                  data-tour="archive-actions-mobile"
                  className="mt-5 space-y-2.5 lg:hidden"
                >
                  <button
                    type="button"
                    onClick={handleSaveToArchive}
                    className="am-glass-btn-contrast flex h-10 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold"
                  >
                    {savedJustNow ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <BookmarkPlus className="h-4 w-4" />
                    )}
                    <span>{savedJustNow ? "已保存至档案库" : "保存至档案库"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={openPrintAndExportModal}
                    className="am-glass-btn flex h-10 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold"
                  >
                    <Printer className="h-4 w-4 text-[#6E6E73] dark:text-[#AEAEB2]" />
                    <span>排版 / 导出</span>
                  </button>
                </div>
              </section>

          <section
            onClick={() => setSelectedModule(null)}
            className="relative flex flex-1 flex-col lg:h-full lg:overflow-hidden"
          >
            <div
              className="pointer-events-none absolute inset-0 opacity-45 transition-all duration-500"
              style={{
                background: `radial-gradient(42rem 36rem at 50% 48%, ${ambientColor}38, transparent 70%)`,
              }}
            />

            <div className="relative z-10 shrink-0 px-4 pt-4 sm:px-6">
              <div className="flex min-h-8 flex-col gap-2 sm:min-h-[58px] sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                <div
                  className="min-w-0 flex-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <AnimatePresence initial={false}>
                    {selectedModule && (
                      <motion.div
                        key="module-font-toolbar"
                        initial={{ opacity: 0, height: 0, y: -4 }}
                        animate={{ opacity: 1, height: "auto", y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -4 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="flex w-full min-w-0 flex-col items-start gap-1.5 pb-0.5 sm:pb-0">
                          <span className="h-5 text-xs leading-5 font-medium text-[#3A3A3C] whitespace-nowrap dark:text-[#D1D1D6]">
                            已选「{getCardTextModuleLabel(card, selectedModule)}」
                          </span>
                          <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
                            <AppleGlassSelect<CardFontPresetId>
                              ariaLabel="修改选中模块字体"
                              size="sm"
                              value={card.moduleFonts?.[selectedModule] ?? "default"}
                              options={CARD_FONT_OPTIONS.map((f) => ({
                                value: f.value,
                                label: f.label,
                                group: f.group,
                                fontFamily: f.fontFamily,
                              }))}
                              onChange={(val) =>
                                handleModuleFontChange(selectedModule, val)
                              }
                              className="min-w-0 flex-1 sm:w-[204px] sm:flex-none"
                            />
                            <AppleGlassSelect<string>
                              ariaLabel="修改选中模块字号"
                              size="sm"
                              value={String(
                                MODULE_FONT_SIZE_OPTIONS.reduce((best, opt) => {
                                  const target = Math.max(
                                    100,
                                    card.moduleFontSizes?.[selectedModule] ?? 100
                                  );
                                  return Math.abs(opt.value - target) <
                                    Math.abs(best.value - target)
                                    ? opt
                                    : best;
                                }).value
                              )}
                              options={MODULE_FONT_SIZE_OPTIONS.map((opt) => ({
                                value: String(opt.value),
                                label: opt.label,
                              }))}
                              onChange={(val) =>
                                handleModuleFontSizeChange(selectedModule, Number(val))
                              }
                              className="w-[112px] shrink-0 sm:w-[116px]"
                            />
                            {supportsModuleTextAlign(selectedModule) && (() => {
                              const currentAlign = resolveModuleTextAlign(
                                card,
                                selectedModule
                              );
                              const alignOptions = (
                                [
                                  {
                                    value: "left" as CardTextAlign,
                                    label: null,
                                    icon: <AlignLeft className="h-3.5 w-3.5" />,
                                    title: "靠左对齐",
                                    ariaLabel: "靠左对齐",
                                  },
                                  {
                                    value: "center" as CardTextAlign,
                                    label: null,
                                    icon: <AlignCenter className="h-3.5 w-3.5" />,
                                    title: "居中对齐",
                                    ariaLabel: "居中对齐",
                                  },
                                  {
                                    value: "right" as CardTextAlign,
                                    label: null,
                                    icon: <AlignRight className="h-3.5 w-3.5" />,
                                    title: "靠右对齐",
                                    ariaLabel: "靠右对齐",
                                  },
                                  {
                                    value: "justify" as CardTextAlign,
                                    label: null,
                                    icon: <AlignJustify className="h-3.5 w-3.5" />,
                                    title: "两端对齐",
                                    ariaLabel: "两端对齐",
                                  },
                                ] as const
                              ).filter(
                                (opt) =>
                                  !(selectedModule === "spine" && opt.value === "justify")
                              );
                              return (
                                <FluidSegmentedControl<CardTextAlign>
                                  ariaLabel="文字对齐方式"
                                  shape="rounded"
                                  layout="auto"
                                  size="sm"
                                  value={currentAlign}
                                  onChange={(val) =>
                                    handleModuleTextAlignChange(selectedModule, val)
                                  }
                                  options={alignOptions}
                                  className="shrink-0"
                                />
                              );
                            })()}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div
                  data-tour="preview-actions"
                  className="flex w-full items-center gap-2 sm:mt-[26px] sm:h-8 sm:w-auto sm:shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={openZoomModal}
                    className="am-glass-btn inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap sm:w-auto sm:px-3.5 sm:shrink-0"
                  >
                    <ZoomIn className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#AEAEB2]" />
                    <span>放大查看</span>
                  </button>
                </div>
              </div>
            </div>

            <div
              ref={previewStageRef}
              data-tour="preview-stage"
              className="relative z-10 flex min-h-[300px] flex-1 items-center justify-center overflow-hidden px-3 py-5 sm:px-6"
            >
              <div
                className="relative shrink-0"
                style={{
                  width: `${totalStageWidthPx * previewScale}px`,
                  height: `${totalStageHeightPx * previewScale}px`,
                }}
              >
                <div
                  className="flex items-start"
                  style={{
                    width: `${totalStageWidthPx}px`,
                    height: `${totalStageHeightPx}px`,
                    gap: "28px",
                    transform: `scale(${previewScale})`,
                    transformOrigin: "top left",
                  }}
                >
                  <div
                    className="flex shrink-0 flex-col"
                    style={{ width: `${displayCardWidthPx}px` }}
                  >
                    <div className="mb-2 flex items-center justify-between font-mono text-[12.5px] font-medium text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      <span>{dims.isCd ? "CD 卡片正面" : "卡片正面"}</span>
                      <span>
                        {widthCm} × {frontHeightCm} cm
                      </span>
                    </div>
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="w-fit overflow-hidden shadow-[0_20px_48px_rgba(0,0,0,0.14)] ring-1 ring-black/[0.06] dark:shadow-[0_24px_60px_rgba(0,0,0,0.48)] dark:ring-white/[0.08]"
                      style={
                        dims.isCd
                          ? {
                              width: `${displayCardWidthPx}px`,
                              height: `${displayFrontHeightPx}px`,
                            }
                          : undefined
                      }
                    >
                      <div
                        style={
                          dims.isCd
                            ? {
                                width: `${dims.widthPxPreview}px`,
                                height: `${dims.frontHeightPxPreview}px`,
                                transform: `scale(${cdDisplayScale})`,
                                transformOrigin: "top left",
                              }
                            : undefined
                        }
                      >
                        <VinylCard
                          card={card}
                          onChange={setCard}
                          viewMode="front"
                          selectedModule={selectedModule}
                          onSelectModule={setSelectedModule}
                        />
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex shrink-0 flex-col"
                    style={{ width: `${displayCardWidthPx}px` }}
                  >
                    {dims.isTrifold && (
                      <div className="mb-4 flex shrink-0 flex-col">
                        <div className="mb-2 flex items-center justify-between font-mono text-[12.5px] font-medium text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                          <span>顶脊折痕（3 段折叠）</span>
                          <span>
                            {widthCm} × {spineHeightCm} cm
                          </span>
                        </div>
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="w-fit overflow-hidden shadow-[0_14px_32px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.06] dark:shadow-[0_18px_40px_rgba(0,0,0,0.42)] dark:ring-white/[0.08]"
                          style={{
                            width: `${displayCardWidthPx}px`,
                            height: `${displaySpineHeightPx}px`,
                          }}
                        >
                          <div
                            style={
                              dims.isCd
                                ? {
                                    width: `${dims.widthPxPreview}px`,
                                    height: `${dims.spineHeightPxPreview}px`,
                                    transform: `scale(${cdDisplayScale})`,
                                    transformOrigin: "top left",
                                  }
                                : undefined
                            }
                          >
                            <VinylCard
                              card={card}
                              viewMode="spine"
                              selectedModule={selectedModule}
                              onSelectModule={setSelectedModule}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="mb-2 flex items-center justify-between font-mono text-[12.5px] font-medium text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      <span>
                        {dims.isTrifold
                          ? "背面折页（3 段折后效果）"
                          : "背面折页（对折后效果）"}
                      </span>
                      <span>
                        {widthCm} × {backHeightCm} cm
                      </span>
                    </div>
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="w-fit overflow-hidden shadow-[0_20px_48px_rgba(0,0,0,0.14)] ring-1 ring-black/[0.06] dark:shadow-[0_24px_60px_rgba(0,0,0,0.48)] dark:ring-white/[0.08]"
                      style={
                        dims.isCd
                          ? {
                              width: `${displayCardWidthPx}px`,
                              height: `${displayBackHeightPx}px`,
                            }
                          : undefined
                      }
                    >
                      <div
                        style={
                          dims.isCd
                            ? {
                                width: `${dims.widthPxPreview}px`,
                                height: `${dims.backHeightPxPreview}px`,
                                transform: `scale(${cdDisplayScale})`,
                                transformOrigin: "top left",
                              }
                            : undefined
                        }
                      >
                        <VinylCard
                          card={card}
                          viewMode="back"
                          selectedModule={selectedModule}
                          onSelectModule={setSelectedModule}
                        />
                      </div>
                    </div>
                    <div className="mt-4 border-t border-black/[0.09] pt-2.5 text-[12px] leading-relaxed text-[#6E6E73] tabular-nums dark:border-white/[0.1] dark:text-[#98989D]">
                      <div>
                        A4 一体打印尺寸：{widthCm} × {fullUnfoldedCm} cm
                        {dims.isTrifold ? `（含 ${dims.spineHeightMm} mm 顶脊）` : ""}
                      </div>
                      <div className="mt-0.5 opacity-80">
                        A4 纸总高 29.7 cm，上下合计预留{" "}
                        {((297 - fullUnfoldedMm) / 10).toFixed(1)} cm 裁切余白
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
            </motion.div>
          )}
        </main>
      </div>

      <AnimatePresence>
        {zoomOpen && (
          <motion.div
            key="zoom-modal"
            ref={zoomOverlayRef}
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 1, transition: { duration: 0.26 } }}
            role="dialog"
            aria-modal="true"
            aria-label="卡片细节放大与 3D 实体预览"
            onDragStart={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (zoomMode !== "2d") return;
              if (e.pointerType === "mouse" && e.button !== 0) return;
              const target = e.target as HTMLElement;
              if (target.closest("[data-zoom-toolbar]")) return;
              const pointers = activePointersRef.current;
              pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

              if (pointers.size === 1) {
                pinchRef.current = null;
                zoomDragRef.current = {
                  active: true,
                  pointerId: e.pointerId,
                  startX: e.clientX,
                  startY: e.clientY,
                  originX: panOffsetRef.current.x,
                  originY: panOffsetRef.current.y,
                  moved: false,
                  startedOnCard: Boolean(target.closest("[data-zoom-card]")),
                  hadPinch: false,
                };
              } else if (pointers.size >= 2) {
                const [p1, p2] = Array.from(pointers.values());
                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;
                const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
                pinchRef.current = {
                  startMidX: midX,
                  startMidY: midY,
                  startDist: Math.max(12, dist),
                  originX: panOffsetRef.current.x,
                  originY: panOffsetRef.current.y,
                  originScale: zoomScaleRef.current,
                };
                if (zoomDragRef.current) {
                  zoomDragRef.current.hadPinch = true;
                  zoomDragRef.current.moved = true;
                }
              }
              setIsDraggingZoom(true);
            }}
            className={`no-print fixed inset-0 z-50 flex touch-none items-center justify-center overflow-hidden select-none ${
              zoomMode === "3d"
                ? "cursor-default"
                : isDraggingZoom
                  ? "cursor-grabbing"
                  : "cursor-grab"
            }`}
          >
            {/* Dedicated frosted glass backdrop animating blur & tint directly (no parent opacity group) */}
            <motion.div
              aria-hidden="true"
              initial={
                {
                  "--zoom-blur": "0px",
                  "--zoom-sat": "100%",
                  backgroundColor: isDarkMode
                    ? "rgba(28, 28, 30, 0)"
                    : "rgba(245, 245, 247, 0)",
                } as Record<string, string>
              }
              animate={
                {
                  "--zoom-blur": "28px",
                  "--zoom-sat": "165%",
                  backgroundColor: isDarkMode
                    ? "rgba(28, 28, 30, 0.58)"
                    : "rgba(245, 245, 247, 0.5)",
                } as Record<string, string>
              }
              exit={
                {
                  "--zoom-blur": "0px",
                  "--zoom-sat": "100%",
                  backgroundColor: isDarkMode
                    ? "rgba(28, 28, 30, 0)"
                    : "rgba(245, 245, 247, 0)",
                } as Record<string, string>
              }
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              style={{
                backdropFilter: "blur(var(--zoom-blur)) saturate(var(--zoom-sat))",
                WebkitBackdropFilter: "blur(var(--zoom-blur)) saturate(var(--zoom-sat))",
                willChange: "backdrop-filter, background-color",
              }}
              className="pointer-events-none absolute inset-0"
            />

            <motion.button
              type="button"
              data-zoom-toolbar="true"
              aria-label="关闭放大查看"
              onClick={() => setZoomOpen(false)}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="am-glass-btn absolute top-[calc(1.25rem+env(safe-area-inset-top))] right-4 z-40 flex h-9 w-9 items-center justify-center rounded-full text-[#1D1D1F] sm:right-5 dark:text-[#F5F5F7]"
            >
              <X className="h-4 w-4" />
            </motion.button>

            {/* Persistent 2D Stage (stays mounted while modal is open for zero-lag switching) */}
            <motion.div
              aria-hidden={zoomMode !== "2d"}
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              style={{ willChange: "opacity, transform" }}
              className="relative z-10 flex items-center justify-center"
            >
              <div
                className={`flex items-center justify-center transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  zoomMode === "2d"
                    ? "visible scale-100 opacity-100"
                    : "pointer-events-none invisible scale-[0.95] opacity-0"
                }`}
              >
                <div
                  data-zoom-card="true"
                  className="flex shrink-0 items-start gap-8"
                  style={{
                    transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
                    transformOrigin: "center center",
                    transition: isDraggingZoom
                      ? "none"
                      : "transform 90ms cubic-bezier(0.16, 1, 0.3, 1)",
                  }}
                >
                  <div
                    className="pointer-events-none w-fit overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.22)] ring-1 ring-black/10 dark:shadow-[0_28px_72px_rgba(0,0,0,0.55)]"
                    style={
                      dims.isCd
                        ? {
                            width: `${displayCardWidthPx}px`,
                            height: `${displayFrontHeightPx}px`,
                          }
                        : undefined
                    }
                  >
                    <div
                      style={
                        dims.isCd
                          ? {
                              width: `${dims.widthPxPreview}px`,
                              height: `${dims.frontHeightPxPreview}px`,
                              transform: `scale(${cdDisplayScale})`,
                              transformOrigin: "top left",
                            }
                          : undefined
                      }
                    >
                      <VinylCard card={card} viewMode="front" disableSelectionAndDrag />
                    </div>
                  </div>
                  <div className="pointer-events-none flex flex-col gap-5">
                    {dims.isTrifold && (
                      <div
                        className="w-fit overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.2)] ring-1 ring-black/10 dark:shadow-[0_24px_60px_rgba(0,0,0,0.52)]"
                        style={{
                          width: `${displayCardWidthPx}px`,
                          height: `${displaySpineHeightPx}px`,
                        }}
                      >
                        <div
                          style={
                            dims.isCd
                              ? {
                                  width: `${dims.widthPxPreview}px`,
                                  height: `${dims.spineHeightPxPreview}px`,
                                  transform: `scale(${cdDisplayScale})`,
                                  transformOrigin: "top left",
                                }
                              : undefined
                          }
                        >
                          <VinylCard card={card} viewMode="spine" disableSelectionAndDrag />
                        </div>
                      </div>
                    )}
                    <div
                      className="w-fit overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.22)] ring-1 ring-black/10 dark:shadow-[0_28px_72px_rgba(0,0,0,0.55)]"
                      style={
                        dims.isCd
                          ? {
                              width: `${displayCardWidthPx}px`,
                              height: `${displayBackHeightPx}px`,
                            }
                          : undefined
                      }
                    >
                      <div
                        style={
                          dims.isCd
                            ? {
                                width: `${dims.widthPxPreview}px`,
                                height: `${dims.backHeightPxPreview}px`,
                                transform: `scale(${cdDisplayScale})`,
                                transformOrigin: "top left",
                              }
                            : undefined
                        }
                      >
                        <VinylCard card={card} viewMode="back" disableSelectionAndDrag />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Persistent 3D Stage (lazily initialized on first 3D visit, kept mounted to avoid WebGL rebuild) */}
            {(hasActivated3D || zoomMode === "3d") && (
              <motion.div
                aria-hidden={zoomMode !== "3d"}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute inset-0 z-10 h-full w-full"
              >
                <div
                  className={`h-full w-full transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    zoomMode === "3d"
                      ? "pointer-events-auto visible scale-100 opacity-100"
                      : "pointer-events-none invisible scale-[0.98] opacity-0"
                  }`}
                >
                  <VinylCard3DViewer
                    card={card}
                    foldDegrees={zoomFoldDegrees}
                    cameraCommand={zoomCameraCommand}
                    isDarkMode={isDarkMode}
                    isActive={zoomMode === "3d"}
                  />
                </div>
              </motion.div>
            )}

            <motion.div
              initial={{ y: 120 }}
              animate={{ y: 0 }}
              exit={{ y: 120 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              transformTemplate={({ y }, generated) =>
                y === 0 || y === "0px" || y === undefined ? "none" : generated
              }
              className="pointer-events-none absolute inset-0 z-30"
            >
              <ZoomControlDock
                zoomMode={zoomMode}
                onZoomModeChange={(nextMode) => {
                  if (nextMode === "3d") setHasActivated3D(true);
                  setZoomMode(nextMode);
                }}
                activePreset={zoomActivePreset}
                onSelectPreset={(preset) => {
                  setZoomActivePreset(preset);
                  setZoomCameraCommand((prev) => ({ preset, seq: prev.seq + 1 }));
                }}
                foldDegrees={zoomFoldDegrees}
                onFoldDegreesChange={setZoomFoldDegrees}
                onToggleFoldReset={() => {
                  setZoomFoldDegrees((prev) => (prev > 90 ? 0 : 178));
                  setZoomActivePreset("front-angle");
                  setZoomCameraCommand((prev) => ({ preset: "front-angle", seq: prev.seq + 1 }));
                }}
                isTrifold={dims.isTrifold}
                isDarkMode={isDarkMode}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <PrintSheetModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        card={card}
        otherFormatCard={otherFormatCard}
        savedCards={savedCards}
        sheetItems={sheetItems}
        onSheetItemsChange={setSheetItems}
        orientation={sheetOrientation}
        onOrientationChange={setSheetOrientation}
        pngWithA4Border={pngWithA4Border}
        onPngWithA4BorderChange={setPngWithA4Border}
        onShowNotice={(type, message) => showNotice(type, message)}
        exportWidth={exportWidth}
        onExportWidthChange={setExportWidth}
        onExportPng={handleExportPng}
        onExportPdf={handleExportPdf}
      />

      <TutorialModal
        open={tutorialOpen}
        onClose={markTutorialSeenAndClose}
        onMinimizeHint={triggerBrandMinimizeHint}
        latestRelease={releases[0] ?? null}
        releases={releases}
        onStartTour={() => {
          setActiveTab("edit");
          setTourStep(0);
          setTourOpen(true);
        }}
      />

      <ReleaseUpdateModal
        open={releasePopupOpen}
        onClose={() => setReleasePopupOpen(false)}
        releases={releases}
        initialReleaseId={releases[0]?.id ?? ""}
        zIndexBase={110}
      />

      <OnboardingTourOverlay
        open={tourOpen}
        stepIndex={tourStep}
        onStepChange={setTourStep}
        onClose={() => setTourOpen(false)}
        onEnsureTab={(tab) => setActiveTab(tab)}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(user, noticeMessage) => {
          setCurrentUser(user);
          setAuthModalOpen(false);
          void syncMyLibraryFromDb(user);
          if (authIntent === "account") {
            setActiveTab("account");
          } else if (authIntent === "upload") {
            setUploadModalOpen(true);
          }
          showNotice("success", noticeMessage);
        }}
      />

      {currentUser && (
        <UploadCardModal
          open={uploadModalOpen}
          user={currentUser}
          creations={currentCreations}
          communityEntries={mergedCommunityEntries}
          uploadedSourceIds={uploadedSourceIds}
          initialSelectedCardId={uploadPreselectCardId}
          localSyncableCount={syncableLocalCards.length}
          onSyncLocalToCreations={handleSyncLocalToCreations}
          onCreateBlank={() => handleLoadPreset("blank")}
          onClose={() => {
            setUploadModalOpen(false);
            setUploadPreselectCardId(null);
          }}
          onConfirmUpload={handleConfirmUploadCard}
        />
      )}
      {/* Mobile Bottom Icon Navigation Bar (< lg) */}
      <nav
        aria-label="移动端底部导航"
        data-tour="sidebar-nav-mobile"
        className="am-glass-sidebar no-print fixed inset-x-0 bottom-0 z-40 border-t px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              setActiveTab("edit");
            }}
            className={`relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              activeTab === "edit"
                ? "bg-black/[0.07] font-semibold text-[#1D1D1F] dark:bg-white/[0.14] dark:text-[#F5F5F7]"
                : "text-[#6E6E73] active:bg-black/[0.04] dark:text-[#98989D] dark:active:bg-white/[0.06]"
            }`}
          >
            <PenLine className="h-[19px] w-[19px] shrink-0" />
            <span className="text-[10px] leading-none">录入</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              setActiveTab("archive");
            }}
            className={`relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              activeTab === "archive"
                ? "bg-black/[0.07] font-semibold text-[#1D1D1F] dark:bg-white/[0.14] dark:text-[#F5F5F7]"
                : "text-[#6E6E73] active:bg-black/[0.04] dark:text-[#98989D] dark:active:bg-white/[0.06]"
            }`}
          >
            <span className="relative flex items-center justify-center">
              <Library className="h-[19px] w-[19px] shrink-0" />
              {savedCards.length > 0 && (
                <span className="absolute -top-1.5 -right-2.5 inline-flex h-[14px] min-w-[14px] items-center justify-center rounded-full bg-black/[0.09] px-1 text-[9px] font-semibold leading-none text-[#3A3A3C] tabular-nums dark:bg-white/[0.18] dark:text-[#F5F5F7]">
                  {savedCards.length > 99 ? "99+" : savedCards.length}
                </span>
              )}
            </span>
            <span className="text-[10px] leading-none">卡片</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              setCommunityResetSignal((s) => s + 1);
              setActiveTab("community");
            }}
            className={`relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              activeTab === "community"
                ? "bg-black/[0.07] font-semibold text-[#1D1D1F] dark:bg-white/[0.14] dark:text-[#F5F5F7]"
                : "text-[#6E6E73] active:bg-black/[0.04] dark:text-[#98989D] dark:active:bg-white/[0.06]"
            }`}
          >
            <Compass className="h-[19px] w-[19px] shrink-0" />
            <span className="text-[10px] leading-none">社区</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              handleAccountEntryClick();
            }}
            className={`relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              activeTab === "account" && currentUser
                ? "bg-black/[0.07] font-semibold text-[#1D1D1F] dark:bg-white/[0.14] dark:text-[#F5F5F7]"
                : "text-[#6E6E73] active:bg-black/[0.04] dark:text-[#98989D] dark:active:bg-white/[0.06]"
            }`}
          >
            <span className="relative flex items-center justify-center">
              <UserAvatarSquare
                user={currentUser}
                size="sm"
                className="h-[20px] w-[20px] rounded-[6px]"
              />
              {currentUser && unreadNotificationCount > 0 ? (
                <span className="absolute -top-1.5 -right-2.5 inline-flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[#FF3B30] px-1 text-[9px] font-bold leading-none text-white tabular-nums dark:bg-[#FF453A]">
                  {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
                </span>
              ) : currentUser?.role === "admin" && pendingReviewCount > 0 ? (
                <span className="absolute -top-1 -right-2 inline-flex h-[14px] min-w-[14px] items-center justify-center rounded-full bg-[#FF9500] px-1 text-[9px] font-bold leading-none text-white tabular-nums">
                  {pendingReviewCount > 99 ? "99+" : pendingReviewCount}
                </span>
              ) : null}
            </span>
            <span className="text-[10px] leading-none">我的</span>
          </button>

          <button
            type="button"
            aria-expanded={mobileMoreOpen}
            aria-label="更多菜单"
            onClick={() => setMobileMoreOpen(true)}
            className={`relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              mobileMoreOpen || activeTab === "feedback"
                ? "bg-black/[0.07] font-semibold text-[#1D1D1F] dark:bg-white/[0.14] dark:text-[#F5F5F7]"
                : "text-[#6E6E73] active:bg-black/[0.04] dark:text-[#98989D] dark:active:bg-white/[0.06]"
            }`}
          >
            <Menu className="h-[19px] w-[19px] shrink-0" />
            <span className="text-[10px] leading-none">更多</span>
          </button>
        </div>
      </nav>

      {/* Mobile Slide-Out "More" Sidebar Drawer (< lg) */}
      <AnimatePresence>
        {mobileMoreOpen && (
          <div className="no-print fixed inset-0 z-[70] lg:hidden">
            <motion.div
              key="mobile-more-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              onClick={() => setMobileMoreOpen(false)}
              className="absolute inset-0 bg-black/30 backdrop-blur-[2px]"
            />

            <motion.aside
              key="mobile-more-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="更多功能"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 390, damping: 36, mass: 0.78 }}
              className="am-glass-sidebar absolute inset-y-0 right-0 flex w-[min(280px,82vw)] flex-col justify-between border-l px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
            >
              <div className="no-scrollbar min-h-0 flex-1 space-y-5 overflow-y-auto pb-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <img
                      src="https://bu.dusays.com/2025/12/28/695147de20c81.jpg"
                      alt="VinylCard"
                      className="h-6 w-6 shrink-0 rounded-md object-cover ring-1 ring-black/10 dark:ring-white/15"
                    />
                    <span
                      style={{ fontFamily: "var(--font-display)" }}
                      className="text-[17px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
                    >
                      更多功能
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="关闭更多菜单"
                    onClick={() => setMobileMoreOpen(false)}
                    className="am-glass-btn flex h-8 w-8 items-center justify-center rounded-full"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-[#86868B] uppercase dark:text-[#8E8E93]">
                    页面导航
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      setActiveTab("feedback");
                    }}
                    className={`flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm transition-colors ${
                      activeTab === "feedback"
                        ? "bg-black/[0.065] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                        : "font-medium text-[#3A3A3C] hover:bg-black/[0.04] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06]"
                    }`}
                  >
                    <MessageSquare className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                    <span>意见反馈</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      setTutorialOpen(true);
                    }}
                    className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.04] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06]"
                  >
                    <HelpCircle className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                    <span>操作教程</span>
                  </button>
                </div>

                <div className="space-y-1 border-t border-black/[0.07] pt-4 dark:border-white/[0.08]">
                  <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-[#86868B] uppercase dark:text-[#8E8E93]">
                    卡片与档案
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      handleOpenUploadModal();
                    }}
                    className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.04] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06]"
                  >
                    <Upload className="h-4 w-4 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                    <span>上传卡片</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      handleLoadPreset("adventure");
                    }}
                    className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.04] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06]"
                  >
                    <Disc3 className="h-4 w-4 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                    <span>载入示例卡片</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      handleLoadPreset("blank");
                    }}
                    className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.04] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06]"
                  >
                    <FilePlus2 className="h-4 w-4 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                    <span>新建空白卡片</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      archiveFileInputRef.current?.click();
                    }}
                    className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.04] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06]"
                  >
                    <FolderPlus className="h-4 w-4 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                    <span>导入档案文件</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      void handleExportSingleCardArchive(card);
                    }}
                    className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.04] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06]"
                  >
                    <Download className="h-4 w-4 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                    <span>导出当前档案</span>
                  </button>
                  <button
                    type="button"
                    disabled={savedCards.length === 0}
                    onClick={() => {
                      setMobileMoreOpen(false);
                      void handleExportAllCardsArchive();
                    }}
                    className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.04] disabled:opacity-45 dark:text-[#D1D1D6] dark:hover:bg-white/[0.06]"
                  >
                    <Download className="h-4 w-4 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                    <span>导出全部档案</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-black/[0.07] pt-4 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    handleSaveToArchive();
                  }}
                  className="am-glass-btn-contrast flex h-10 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold"
                >
                  {savedJustNow ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <BookmarkPlus className="h-4 w-4" />
                  )}
                  <span>{savedJustNow ? "已保存至档案库" : "保存至档案库"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    openPrintAndExportModal();
                  }}
                  className="am-glass-btn flex h-10 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold"
                >
                  <Printer className="h-4 w-4 text-[#6E6E73] dark:text-[#AEAEB2]" />
                  <span>排版 / 导出</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
