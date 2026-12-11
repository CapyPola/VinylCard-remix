import { startTransition, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  BookmarkPlus,
  Check,
  Compass,
  Disc,
  Disc3,
  Download,
  FilePlus2,
  Image as ImageIcon,
  Library,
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
  CARD_TEXT_MODULE_LABELS,
  clampLpSpineThicknessMm,
  getEffectiveCardDimensions,
  normalizeCdModuleOrder,
  normalizeLpModuleOrder,
  parseLegacyCoverArtCredit,
  resolveCoverRadiusPct,
  resolveCoverShadowStrength,
  resolveMoreAlbumsRadiusPct,
  resolveShowSpineText,
  resolveSpineDisplayMode,
  resolveSpineTextColor,
  type CardFontPresetId,
  type CardTextModuleId,
  type VinylCardData,
} from "./types/card";
import {
  formatBackArtistDisplay,
  resolveDisplayCoverUrl,
  VinylCard,
} from "./components/VinylCard";
import { AppleGlassSelect } from "./components/AppleGlassSelect";
import {
  getCachedCoverColor,
  resolveCoverDominantColor,
} from "./utils/coverColor";
import { VinylCard3DViewer } from "./components/VinylCard3DViewer";
import { CoverUploadPanel } from "./components/CoverUploadPanel";
import { CardEditorPanel } from "./components/CardEditorPanel";
import { SavedArchivePanel } from "./components/SavedArchivePanel";
import { CommunityGalleryPanel } from "./components/CommunityGalleryPanel";
import { PrintSheetModal } from "./components/PrintSheetModal";
import {
  exportA4SheetToLosslessPng,
  exportSingleCardBorderlessPng,
  triggerBlobDownload,
} from "./utils/cardExporter";
import { exportCardToEditablePdf } from "./utils/pdfExporter";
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
import { FluidSegmentedControl } from "./components/FluidSegmentedControl";
import { ZoomControlDock, type ZoomCameraPreset } from "./components/ZoomControlDock";
import { TutorialModal } from "./components/TutorialModal";
import { OnboardingTourOverlay } from "./components/OnboardingTourOverlay";

type StudioTab = "edit" | "cover" | "archive" | "community";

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
    showPurchaseFlap: c.showPurchaseFlap ?? true,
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
    showCdCover: c.showCdCover ?? true,
    showLpCover: c.showLpCover ?? true,
    coverRadius: resolveCoverRadiusPct(c),
    cdModuleOrder: normalizeCdModuleOrder(c.cdModuleOrder),
    cdHiddenModules: Array.isArray(c.cdHiddenModules) ? c.cdHiddenModules : [],
    cdMoreAlbums: Array.isArray(c.cdMoreAlbums) ? c.cdMoreAlbums : [],
    lpModuleOrder: normalizeLpModuleOrder(c.lpModuleOrder),
    lpHiddenModules: Array.isArray(c.lpHiddenModules) ? c.lpHiddenModules : [],
    lpMoreAlbums: Array.isArray(c.lpMoreAlbums) ? c.lpMoreAlbums : [],
    moreAlbumsRadius: resolveMoreAlbumsRadiusPct(c),
    moduleFonts: c.moduleFonts ?? {},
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
  const [hasVisitedCommunity, setHasVisitedCommunity] = useState(false);
  useEffect(() => {
    if (activeTab === "community") {
      setHasVisitedCommunity(true);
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
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);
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
  const zoomDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    startedOnCard: boolean;
  } | null>(null);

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
    if (activeTab === "community") return;
    const el = previewStageRef.current;
    if (!el) return;

    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) return;
      const availW = Math.max(260, rect.width - 48);
      const availH = Math.max(320, rect.height - 56);
      const scaleW = availW / totalStageWidthPx;
      const scaleH = availH / totalStageHeightPx;
      const next = Math.min(1, scaleW, scaleH);
      setPreviewScale(Math.max(0.3, Number(next.toFixed(3))));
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setZoomOpen(false);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const st = zoomDragRef.current;
      if (!st || !st.active) return;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      if (!st.moved && Math.hypot(dx, dy) > 4) {
        st.moved = true;
      }
      if (st.moved) {
        setPanOffset({ x: st.originX + dx, y: st.originY + dy });
      }
    };
    const onPointerUp = () => {
      const st = zoomDragRef.current;
      if (!st) return;
      zoomDragRef.current = null;
      setIsDraggingZoom(false);
      if (!st.moved && !st.startedOnCard) {
        setZoomOpen(false);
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
      setZoomScale((prev) => Math.min(4.0, Math.max(0.35, prev * factor)));
    };
    overlayEl?.addEventListener("wheel", onWheelNative, { passive: false });

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      overlayEl?.removeEventListener("wheel", onWheelNative);
    };
  }, [zoomOpen, zoomMode]);

  const openZoomModal = () => {
    setZoomScale(0.85);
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
      const blob = await buildSingleCardArchiveBlob(target);
      const fileName = formatCardArchiveFileName(target);
      triggerBlobDownload(blob, fileName);
      showNotice(
        "success",
        `已导出《${target.title || "未命名卡片"}》档案文件（含完整文字与封面），可随时重新导入编辑`
      );
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "导出卡片档案文件失败"
      );
    }
  };

  const handleExportAllCardsArchive = async () => {
    try {
      const blob = await buildLibraryArchiveBlob(savedCards);
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(blob, `VinylCard-档案库-${dateStr}.vinylcard.json`);
      showNotice(
        "success",
        `已导出本机档案库全部 ${savedCards.length} 张卡片（含完整文字与封面）`
      );
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "导出全部档案文件失败"
      );
    }
  };

  const handleImportArchiveFile = async (file: File) => {
    try {
      const text = await file.text();
      const { cards: importedCards } = parseImportedArchiveJson(text);
      const normalized = importedCards.map(normalizeCard);
      const firstCard = normalized[0];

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
      if (pngWithA4Border) {
        const blob = await exportA4SheetToLosslessPng(activeSheetCards, {
          targetWidthPx: exportWidth,
          orientation: sheetOrientation,
        });
        const exportName = formatSheetExportBaseName(activeSheetCards);
        triggerBlobDownload(blob, `${exportName}.png`);
        showNotice(
          "success",
          `已导出 A4 无损高清 PNG（与预览完全一致，短边 ${exportWidth}px）`
        );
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
        triggerBlobDownload(blobs[i], `${prefix}${baseName}-${mediaTag}.png`);
        if (i < activeSheetCards.length - 1) {
          await new Promise((r) => setTimeout(r, 180));
        }
      }

      showNotice(
        "success",
        activeSheetCards.length > 1
          ? `已按卡片实际尺寸独立导出 ${activeSheetCards.length} 张无白边 PNG`
          : "已按卡片实际尺寸导出无白边高清 PNG"
      );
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
      const blob = await exportCardToEditablePdf(activeSheetCards, {
        orientation: sheetOrientation,
      });
      const exportName = formatSheetExportBaseName(activeSheetCards);
      triggerBlobDownload(blob, `${exportName}.pdf`);
      showNotice(
        "success",
        "已生成 A4 无损超清 PDF（与预览完全一致）"
      );
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "导出可编辑 PDF 失败"
      );
    }
  };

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
    setSavedJustNow(true);
    setTimeout(() => setSavedJustNow(false), 1800);
    showNotice(
      "success",
      `《${toSave.title || "未命名卡片"}》已保存至本地档案库`,
      toSave.coverUrl
    );
  };

  const handleLoadPreset = (preset: "adventure" | "blank") => {
    if (preset === "adventure") {
      setStudioFormat("lp");
      setLpCardState({ ...ADVENTURE_PRESET, cardFormat: "lp" });
    } else if (studioFormat === "cd") {
      setCdCardState({
        ...BLANK_CD_CARD,
        id: `custom-cd-${Date.now()}`,
        cardFormat: "cd",
      });
    } else {
      setLpCardState({
        ...BLANK_CARD,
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
            className="no-print pointer-events-none fixed top-4 left-1/2 z-[120] w-max max-w-[min(92vw,480px)] -translate-x-1/2"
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

        <header className="am-glass-sidebar sticky top-0 z-30 shrink-0 border-b px-4 py-3 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setTutorialOpen(true)}
              title="查看操作方法教程"
              aria-label="打开 VinylCard 操作方法教程"
              style={{ fontFamily: "var(--font-display)" }}
              className="inline-flex cursor-pointer items-center gap-2 text-[19px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap shrink-0 border-0 bg-transparent p-0 text-left"
            >
              <img
                src="https://bu.dusays.com/2025/12/28/695147de20c81.jpg"
                alt="VinylCard"
                className="h-6 w-6 shrink-0 rounded-md object-cover ring-1 ring-black/10 dark:ring-white/15"
              />
              <span>VinylCard</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => archiveFileInputRef.current?.click()}
                className="am-glass-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap"
              >
                <Upload className="h-3 w-3" />
                <span>导入</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportSingleCardArchive(card)}
                className="am-glass-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap"
              >
                <Download className="h-3 w-3" />
                <span>导出</span>
              </button>
              <button
                type="button"
                onClick={handleSaveToArchive}
                className="am-glass-btn-contrast inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap"
              >
                {savedJustNow ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <BookmarkPlus className="h-3 w-3" />
                )}
                <span>{savedJustNow ? "已保存" : "保存"}</span>
              </button>
            </div>
          </div>

          <div
            data-tour="format-switch"
            aria-disabled={activeTab === "community"}
            className={`mt-2.5 transition-all duration-200 ${
              activeTab === "community"
                ? "pointer-events-none select-none opacity-45 grayscale"
                : "opacity-100"
            }`}
          >
            <FluidSegmentedControl
              ariaLabel="卡片制式切换"
              shape="pill"
              layout="equal"
              size="sm"
              disabled={activeTab === "community"}
              value={studioFormat}
              onChange={(nextFmt) => setStudioFormat(nextFmt)}
              options={[
                {
                  value: "lp",
                  label: "黑胶 LP",
                  icon: <Disc3 className="h-3.5 w-3.5 shrink-0" />,
                },
                {
                  value: "cd",
                  label: "CD 卡片",
                  icon: <Disc className="h-3.5 w-3.5 shrink-0" />,
                },
              ]}
            />
          </div>

          <div
            data-tour="sidebar-nav"
            className="no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto rounded-full bg-black/[0.05] dark:bg-white/[0.08] p-1"
          >
            {(
              [
                { id: "edit", label: "信息录入" },
                { id: "cover", label: "封面上传" },
                { id: "archive", label: `我的卡片 (${savedCards.length})` },
                { id: "community", label: "卡片社区" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === t.id
                    ? "border border-black/25 bg-white/70 text-[#1D1D1F] dark:border-white/30 dark:bg-white/[0.14] dark:text-[#F5F5F7]"
                    : "border border-transparent text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </header>

        <aside className="am-glass-sidebar hidden w-[216px] shrink-0 flex-col justify-between border-r px-3.5 py-5 lg:flex">
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => setTutorialOpen(true)}
              title="查看操作方法教程"
              aria-label="打开 VinylCard 操作方法教程"
              style={{ fontFamily: "var(--font-display)" }}
              className="flex cursor-pointer items-center gap-2 px-2.5 text-[20px] font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap border-0 bg-transparent p-0 text-left"
            >
              <img
                src="https://bu.dusays.com/2025/12/28/695147de20c81.jpg"
                alt="VinylCard"
                className="h-7 w-7 shrink-0 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/15"
              />
              <span>VinylCard</span>
            </button>

            <div
              data-tour="format-switch"
              aria-disabled={activeTab === "community"}
              className={`transition-all duration-200 ${
                activeTab === "community"
                  ? "pointer-events-none select-none opacity-45 grayscale"
                  : "opacity-100"
              }`}
            >
              <FluidSegmentedControl
                ariaLabel="卡片制式切换"
                shape="rounded"
                layout="equal"
                size="md"
                disabled={activeTab === "community"}
                value={studioFormat}
                onChange={(nextFmt) => setStudioFormat(nextFmt)}
                options={[
                  {
                    value: "lp",
                    label: "LP",
                    icon: <Disc3 className="h-3.5 w-3.5 shrink-0" />,
                  },
                  {
                    value: "cd",
                    label: "CD",
                    icon: <Disc className="h-3.5 w-3.5 shrink-0" />,
                  },
                ]}
              />
            </div>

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
                onClick={() => setActiveTab("cover")}
                className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-[13.5px] transition-colors whitespace-nowrap ${
                  activeTab === "cover"
                    ? "bg-black/[0.065] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                    : "font-medium text-[#3A3A3C] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
                }`}
              >
                <ImageIcon className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                <span>封面上传</span>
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
                onClick={() => setActiveTab("community")}
                className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-[13.5px] transition-colors whitespace-nowrap ${
                  activeTab === "community"
                    ? "bg-black/[0.065] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                    : "font-medium text-[#3A3A3C] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
                }`}
              >
                <Compass className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                <span>卡片社区</span>
              </button>
            </nav>
          </div>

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
              className="am-glass-btn-contrast mt-2 flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-semibold whitespace-nowrap"
            >
              {savedJustNow ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <BookmarkPlus className="h-3.5 w-3.5" />
              )}
              <span>{savedJustNow ? "已保存至档案库" : "保存至档案库"}</span>
            </button>
          </div>
        </aside>

        <main className="flex w-full flex-1 flex-col lg:min-h-0 lg:flex-row lg:overflow-hidden">
          {hasVisitedCommunity && (
            <div
              aria-hidden={activeTab !== "community"}
              className={
                activeTab === "community"
                  ? "flex flex-1 flex-col overflow-hidden lg:h-full"
                  : "hidden"
              }
            >
              <CommunityGalleryPanel
                isActive={activeTab === "community"}
                savedCards={savedCards}
                onUseCard={(selected, targetFormat) => {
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
                onSaveCard={(selected, communityEntryId) => {
                  const copyId = `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                  const cloned = normalizeCard({
                    ...selected,
                    id: copyId,
                    communitySourceId: communityEntryId,
                    updatedAt: Date.now(),
                  });
                  setSavedCards((prev) => [cloned, ...prev]);
                  showNotice(
                    "success",
                    `已将《${cloned.title || "未命名专辑"}》保存至我的卡片`,
                    cloned.coverUrl
                  );
                }}
              />
            </div>
          )}
          {activeTab !== "community" && (
            <>
              <section
                data-tour="editor-pane"
                className="am-editor-pane no-scrollbar w-full border-b border-black/[0.07] px-6 py-6 dark:border-white/[0.08] lg:h-full lg:w-[500px] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 xl:w-[540px]"
              >
                {activeTab === "edit" && (
                  <CardEditorPanel
                    card={card}
                    onChange={setCard}
                    onResolveUrl={handleResolveUrl}
                    onResolveTracksOnly={handleResolveTracksOnly}
                  />
                )}

            {activeTab === "cover" && (
              <CoverUploadPanel
                currentCoverUrl={card.coverUrl}
                onSelectCover={(url) =>
                  setCard((prev) => ({
                    ...prev,
                    coverUrl: url,
                    updatedAt: Date.now(),
                  }))
                }
              />
            )}

            {activeTab === "archive" && (
              <SavedArchivePanel
                savedCards={savedCards}
                activeCardId={card.id}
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
                onDeleteCard={(id) =>
                  setSavedCards((prev) => prev.filter((c) => c.id !== id))
                }
                onLoadPreset={handleLoadPreset}
                onExportSingleCard={(target) => void handleExportSingleCardArchive(target)}
                onExportLibrary={() => void handleExportAllCardsArchive()}
                onImportArchiveFile={(file) => void handleImportArchiveFile(file)}
              />
            )}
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

            <div className="relative z-10 flex shrink-0 items-center justify-between gap-3 px-6 pt-4">
              <div
                className="flex min-w-0 items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                {selectedModule && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-[#3A3A3C] whitespace-nowrap dark:text-[#D1D1D6]">
                      已选「{CARD_TEXT_MODULE_LABELS[selectedModule]}」
                    </span>
                    <AppleGlassSelect<CardFontPresetId>
                      ariaLabel="修改选中模块字体"
                      size="sm"
                      value={card.moduleFonts?.[selectedModule] ?? "default"}
                      options={CARD_FONT_OPTIONS.map((f) => ({
                        value: f.value,
                        label: f.label,
                        description: f.description,
                        fontFamily: f.fontFamily,
                      }))}
                      onChange={(val) =>
                        handleModuleFontChange(selectedModule, val)
                      }
                      className="w-[228px]"
                    />
                    <button
                      type="button"
                      aria-label="取消选中模块"
                      onClick={() => setSelectedModule(null)}
                      className="am-glass-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div
                data-tour="preview-actions"
                className="flex shrink-0 items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={openZoomModal}
                  className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <ZoomIn className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#AEAEB2]" />
                  <span>放大查看</span>
                </button>

                <button
                  type="button"
                  onClick={openPrintAndExportModal}
                  className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>排版 / 导出</span>
                </button>
              </div>
            </div>

            <div
              ref={previewStageRef}
              data-tour="preview-stage"
              className="relative z-10 flex flex-1 items-center justify-center overflow-hidden px-6 py-5"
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
            </>
          )}
        </main>
      </div>

      <AnimatePresence>
        {zoomOpen && (
          <motion.div
            key="zoom-modal"
            ref={zoomOverlayRef}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label="卡片细节放大与 3D 实体预览"
            onDragStart={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (zoomMode !== "2d" || e.button !== 0) return;
              const target = e.target as HTMLElement;
              if (target.closest("[data-zoom-toolbar]")) return;
              zoomDragRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                originX: panOffset.x,
                originY: panOffset.y,
                moved: false,
                startedOnCard: Boolean(target.closest("[data-zoom-card]")),
              };
              setIsDraggingZoom(true);
            }}
            className={`no-print fixed inset-0 z-50 flex items-center justify-center overflow-hidden select-none ${
              zoomMode === "3d"
                ? "cursor-default"
                : isDraggingZoom
                  ? "cursor-grabbing"
                  : "cursor-grab"
            }`}
          >
            {/* Shared frosted glass backdrop across both 2D and 3D zoom modes */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[#F5F5F7]/50 backdrop-blur-2xl dark:bg-[#1C1C1E]/58"
            />

            <button
              type="button"
              data-zoom-toolbar="true"
              aria-label="关闭放大查看"
              onClick={() => setZoomOpen(false)}
              className="am-glass-btn absolute top-5 right-5 z-40 flex h-9 w-9 items-center justify-center rounded-full text-[#1D1D1F] dark:text-[#F5F5F7]"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Persistent 2D Stage (stays mounted while modal is open for zero-lag switching) */}
            <div
              aria-hidden={zoomMode !== "2d"}
              className={`relative z-10 flex items-center justify-center transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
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

            {/* Persistent 3D Stage (lazily initialized on first 3D visit, kept mounted to avoid WebGL rebuild) */}
            {(hasActivated3D || zoomMode === "3d") && (
              <div
                aria-hidden={zoomMode !== "3d"}
                className={`absolute inset-0 z-10 h-full w-full transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  zoomMode === "3d"
                    ? "visible scale-100 opacity-100"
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
            )}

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
        onClose={() => setTutorialOpen(false)}
        onStartTour={() => {
          setActiveTab("edit");
          setTourStep(0);
          setTourOpen(true);
        }}
      />

      <OnboardingTourOverlay
        open={tourOpen}
        stepIndex={tourStep}
        onStepChange={setTourStep}
        onClose={() => setTourOpen(false)}
        onEnsureTab={(tab) => setActiveTab(tab)}
      />
    </div>
  );
}
