import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  BookmarkPlus,
  Check,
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
  CARD_FONT_OPTIONS,
  CARD_TEXT_MODULE_LABELS,
  parseLegacyCoverArtCredit,
  PRINT_SIZE_OPTIONS,
  resolveCoverShadowStrength,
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
import { PrintSheetModal } from "./components/PrintSheetModal";
import {
  exportA4SheetToLosslessPng,
  triggerBlobDownload,
} from "./utils/cardExporter";
import { exportCardToEditablePdf } from "./utils/pdfExporter";
import {
  loadLocalStudioCache,
  readSyncLocalStorageCache,
  saveLocalStudioCache,
} from "./utils/localArchiveDb";
import {
  buildLibraryArchiveBlob,
  buildSingleCardArchiveBlob,
  parseImportedArchiveJson,
} from "./utils/cardArchiveFile";
import { CustomCursor } from "./components/CustomCursor";

type StudioTab = "edit" | "cover" | "archive";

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

  return {
    ...c,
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

function formatSheetExportBaseName(cards: VinylCardData[]): string {
  if (cards.length === 0) return "未命名专辑";
  const names = cards.map(formatCardExportBaseName);
  if (cards.length >= 2 && names[0] !== names[1]) {
    return `${names[0]}、${names[1]}`;
  }
  return names[0];
}

function computeAutoDarkMode(): boolean {
  if (typeof window === "undefined") return false;
  const prefersDark =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const hour = new Date().getHours();
  const isNightTime = hour >= 18 || hour < 7;
  return prefersDark || isNightTime;
}

export default function App() {
  const initialSyncCacheRef = useRef(readSyncLocalStorageCache());
  const cacheHydratedRef = useRef(false);
  const userEditedBeforeHydrateRef = useRef(false);
  const archiveFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => computeAutoDarkMode());

  useEffect(() => {
    const syncTheme = () => {
      const dark = computeAutoDarkMode();
      setIsDarkMode(dark);
      document.documentElement.classList.toggle("dark", dark);
    };
    syncTheme();
    const mq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    mq?.addEventListener?.("change", syncTheme);
    const timer = window.setInterval(syncTheme, 30_000);
    return () => {
      mq?.removeEventListener?.("change", syncTheme);
      window.clearInterval(timer);
    };
  }, []);

  const [activeTab, setActiveTab] = useState<StudioTab>("edit");
  const [card, setCardState] = useState<VinylCardData>(() => {
    const c = initialSyncCacheRef.current?.activeCard;
    return c ? normalizeCard(c) : ADVENTURE_PRESET;
  });
  const [savedCards, setSavedCardsState] = useState<VinylCardData[]>(() => {
    const list = initialSyncCacheRef.current?.savedCards;
    if (Array.isArray(list)) {
      return list.map(normalizeCard);
    }
    return [ADVENTURE_PRESET];
  });

  const [exportWidth, setExportWidth] = useState<number>(
    () => initialSyncCacheRef.current?.layout?.exportWidth || 3000
  );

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
  const [isTwoUp, setIsTwoUp] = useState(
    () => initialSyncCacheRef.current?.layout?.isTwoUp ?? false
  );
  const [includePurchaseInfo, setIncludePurchaseInfo] = useState(
    () => initialSyncCacheRef.current?.layout?.includePurchaseInfo ?? true
  );
  const [slotIds, setSlotIds] = useState<[string, string]>(() => {
    const saved = initialSyncCacheRef.current?.layout?.slotIds;
    if (Array.isArray(saved) && saved.length === 2) {
      return [saved[0], saved[1]];
    }
    return [ADVENTURE_PRESET.id, ADVENTURE_PRESET.id];
  });
  const [savedJustNow, setSavedJustNow] = useState(false);
  const [selectedModule, setSelectedModule] = useState<CardTextModuleId | null>(
    null
  );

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

  const setCard: typeof setCardState = (updater) => {
    if (!cacheHydratedRef.current) {
      userEditedBeforeHydrateRef.current = true;
    }
    setCardState(updater);
  };

  const setSavedCards: typeof setSavedCardsState = (updater) => {
    if (!cacheHydratedRef.current) {
      userEditedBeforeHydrateRef.current = true;
    }
    setSavedCardsState(updater);
  };

  // Fixed preview fit scaling (editor preview ALWAYS shows Front + Flipped Back square side-by-side)
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState<number>(0.68);

  // Detail Zoom Modal with Gaussian-blurred background, stepless wheel zoom & drag pan
  const zoomOverlayRef = useRef<HTMLDivElement | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomMode, setZoomMode] = useState<"2d" | "3d">("2d");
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

  const sizeSpec =
    PRINT_SIZE_OPTIONS[card.printSize] ?? PRINT_SIZE_OPTIONS["95x210"];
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
  const totalStageWidthPx = sizeSpec.widthPxPreview * 2 + previewGapPx;
  const totalStageHeightPx = sizeSpec.frontHeightPxPreview + 32;

  const widthCm = (sizeSpec.widthMm / 10).toFixed(1);
  const frontHeightCm = (sizeSpec.frontHeightMm / 10).toFixed(1);
  const backHeightCm = (sizeSpec.backHeightMm / 10).toFixed(1);
  const fullUnfoldedMm = sizeSpec.backHeightMm + sizeSpec.frontHeightMm;
  const fullUnfoldedCm = (fullUnfoldedMm / 10).toFixed(1);
  const fullA4VerticalWhitespaceCm = ((297 - fullUnfoldedMm) / 10).toFixed(1);

  const activeSheetHeightMm = includePurchaseInfo
    ? sizeSpec.backHeightMm + sizeSpec.frontHeightMm
    : sizeSpec.frontHeightMm;

  useEffect(() => {
    const el = previewStageRef.current;
    if (!el) return;

    const updateScale = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(260, rect.width - 48);
      const availH = Math.max(320, rect.height - 56);
      const scaleW = availW / totalStageWidthPx;
      const scaleH = availH / totalStageHeightPx;
      const next = Math.min(1, scaleW, scaleH);
      setPreviewScale(Math.max(0.3, Number(next.toFixed(3))));
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    window.addEventListener("resize", updateScale);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [totalStageWidthPx, totalStageHeightPx]);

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
            setCardState(normalizeCard(cached.activeCard));
          }
          if (cached.layout) {
            setIsTwoUp(Boolean(cached.layout.isTwoUp));
            setIncludePurchaseInfo(cached.layout.includePurchaseInfo ?? true);
            if (Array.isArray(cached.layout.slotIds) && cached.layout.slotIds.length === 2) {
              setSlotIds(cached.layout.slotIds);
            }
            if (cached.layout.exportWidth) {
              setExportWidth(cached.layout.exportWidth);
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
    void saveLocalStudioCache({
      activeCard: card,
      savedCards,
      layout: {
        isTwoUp,
        includePurchaseInfo,
        slotIds,
        exportWidth,
      },
      updatedAt: Date.now(),
    });
  }, [card, savedCards, isTwoUp, includePurchaseInfo, slotIds, exportWidth]);

  const clearNotice = () => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(null);
  };

  const showNotice = (
    type: "info" | "error" | "success",
    message: string,
    coverUrl?: string
  ) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setNotice({ type, message, coverUrl });
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3000);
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

    if (data.source === "image" && data.coverUrl) {
      setCard((prev) => ({
        ...prev,
        coverUrl: data.coverUrl!,
        updatedAt: Date.now(),
      }));
      showNotice("success", "已载入图片链接作为专辑封面");
      return;
    }

    setCard((prev) => ({
      ...prev,
      id: `card-${Date.now()}`,
      genre: data.genre || prev.genre || "Music / Album",
      title: data.title || prev.title,
      coverUrl: data.coverUrl || prev.coverUrl,
      customBarColor: "",
      personnel: data.personnel || data.artist || "",
      originalLabel: data.originalLabel || "",
      originalYear: data.originalYear || "",
      originalRegion: data.originalRegion || "JP",
      reissueLabel: data.reissueLabel || "",
      reissueYear: data.reissueYear || "",
      reissueRegion: data.reissueRegion || "",
      catalogNumber: data.catalogNumber || "",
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
      const exportName = formatCardExportBaseName(target);
      triggerBlobDownload(blob, `${exportName}.sleevenote.json`);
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
      triggerBlobDownload(blob, `SleeveNote-档案库-${dateStr}.sleevenote.json`);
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

      setCard(firstCard);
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

  const cardPoolMap = new Map<string, VinylCardData>();
  cardPoolMap.set(card.id, card);
  savedCards.forEach((c) => {
    if (!cardPoolMap.has(c.id)) cardPoolMap.set(c.id, c);
  });

  const activeSheetCards: VinylCardData[] = (isTwoUp ? slotIds : [slotIds[0]]).map(
    (id) => {
      const base = cardPoolMap.get(id) ?? card;
      return {
        ...base,
        printSize: card.printSize,
        showCropMarks: card.showCropMarks,
        showPurchaseFlap: includePurchaseInfo,
      };
    }
  );

  const handleExportPng = async () => {
    clearNotice();
    try {
      const blob = await exportA4SheetToLosslessPng(activeSheetCards, {
        targetWidthPx: exportWidth,
        includePurchaseInfo,
      });
      const exportName = formatSheetExportBaseName(activeSheetCards);
      triggerBlobDownload(blob, `${exportName}.png`);
      showNotice(
        "success",
        `已导出 A4 无损高清 PNG（与预览完全一致，宽 ${exportWidth}px）`
      );
    } catch (err) {
      showNotice(
        "error",
        err instanceof Error ? err.message : "导出无损 PNG 失败"
      );
    }
  };

  const handleExportPdf = async () => {
    clearNotice();
    try {
      const blob = await exportCardToEditablePdf(activeSheetCards, {
        includePurchaseInfo,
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
      card.id.startsWith("preset-") || card.id === "custom-blank"
        ? `card-${Date.now()}`
        : card.id;
    const toSave: VinylCardData = {
      ...card,
      id: cleanId,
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
      setCard({ ...ADVENTURE_PRESET });
    } else {
      setCard({ ...BLANK_CARD, id: `custom-${Date.now()}` });
    }
    setActiveTab("edit");
  };

  const openPrintAndExportModal = () => {
    setSlotIds((prev) => {
      const validIds = new Set([card.id, ...savedCards.map((c) => c.id)]);
      const firstValid = validIds.has(prev[0]) ? prev[0] : card.id;
      const secondValid = validIds.has(prev[1])
        ? prev[1]
        : savedCards.find((c) => c.id !== firstValid)?.id ?? firstValid;
      if (firstValid !== card.id && secondValid !== card.id) {
        return [card.id, firstValid];
      }
      return [firstValid, secondValid];
    });
    setPrintOpen(true);
  };

  const printTopMarginMm = Math.max(12, (297 - activeSheetHeightMm) / 2);

  return (
    <div className="am-canvas-bg relative min-h-screen text-[#1D1D1F] dark:text-[#F5F5F7] lg:h-screen lg:overflow-hidden">
      <CustomCursor />
      {/* Top-Center 3-Second Auto-Dismiss Floating Toast */}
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

      {/* Dynamic Cover-Tinted Gaussian Blur Backdrop */}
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

      {/* Studio UI (hidden when printing) */}
      <div className="no-print relative z-10 flex min-h-screen flex-col lg:h-full lg:flex-row">
        {/* Hidden Archive Import Input */}
        <input
          ref={archiveFileInputRef}
          type="file"
          accept=".json,.sleevenote.json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              void handleImportArchiveFile(file);
              e.target.value = "";
            }
          }}
        />

        {/* Mobile / Tablet Compact Frosted Top Header */}
        <header className="am-glass-sidebar sticky top-0 z-30 shrink-0 border-b px-4 py-3 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setActiveTab("edit")}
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

          <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto rounded-full bg-black/[0.05] dark:bg-white/[0.08] p-1">
            {(
              [
                { id: "edit", label: "信息录入" },
                { id: "cover", label: "封面上传" },
                { id: "archive", label: `已存卡片 (${savedCards.length})` },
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

        {/* Desktop Apple Music Left Frosted Sidebar */}
        <aside className="am-glass-sidebar hidden w-[216px] shrink-0 flex-col justify-between border-r px-3.5 py-5 lg:flex">
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => setActiveTab("edit")}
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

            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => setActiveTab("edit")}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] transition-colors whitespace-nowrap ${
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
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] transition-colors whitespace-nowrap ${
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
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13.5px] transition-colors whitespace-nowrap ${
                  activeTab === "archive"
                    ? "bg-black/[0.065] font-semibold text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                    : "font-medium text-[#3A3A3C] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Library className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                  <span>已存卡片</span>
                </span>
                <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[11px] font-medium text-[#6E6E73] tabular-nums dark:bg-white/[0.1] dark:text-[#98989D]">
                  {savedCards.length}
                </span>
              </button>
            </nav>
          </div>

          {/* Bottom Sidebar Archive Actions & Contrast Capsule */}
          <div className="space-y-1.5 border-t border-black/[0.07] pt-3.5 dark:border-white/[0.08]">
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

        {/* Main Studio Split Workbench: Frosted Editor Column + Ambient Preview Stage */}
        <main className="flex w-full flex-1 flex-col lg:min-h-0 lg:flex-row lg:overflow-hidden">
          {/* Middle Column: Independently scrollable translucent frosted settings & editing panel */}
          <section className="am-editor-pane no-scrollbar w-full border-b border-black/[0.07] px-6 py-6 dark:border-white/[0.08] lg:h-full lg:w-[500px] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0 xl:w-[540px]">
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
                  setCard(normalizeCard({ ...loaded }));
                  setActiveTab("edit");
                  showNotice("info", `已载入《${loaded.title}》`);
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

          {/* Right Column: Ambient Preview Stage */}
          <section
            onClick={() => setSelectedModule(null)}
            className="relative flex flex-1 flex-col lg:h-full lg:overflow-hidden"
          >
            {/* Subtle album-tinted radial glow so frosted glass visibly refracts */}
            <div
              className="pointer-events-none absolute inset-0 opacity-45 transition-all duration-500"
              style={{
                background: `radial-gradient(42rem 36rem at 50% 48%, ${ambientColor}38, transparent 70%)`,
              }}
            />

            {/* Preview Stage Top Bar: Selected Module Font Selector + Flat Action Buttons */}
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

            {/* Fixed Auto-Fit Side-by-Side Post-Fold Preview Stage */}
            <div
              ref={previewStageRef}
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
                    gap: `${previewGapPx}px`,
                    transform: `scale(${previewScale})`,
                    transformOrigin: "top left",
                  }}
                >
                  {/* Front Face */}
                  <div className="flex shrink-0 flex-col">
                    <div className="mb-2 flex items-center justify-between font-mono text-[12.5px] font-medium text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      <span>卡片正面</span>
                      <span>
                        {widthCm} × {frontHeightCm} cm
                      </span>
                    </div>
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="shadow-[0_20px_48px_rgba(0,0,0,0.14)] ring-1 ring-black/[0.06] dark:shadow-[0_24px_60px_rgba(0,0,0,0.48)] dark:ring-white/[0.08]"
                    >
                      <VinylCard
                        card={card}
                        viewMode="front"
                        selectedModule={selectedModule}
                        onSelectModule={(mod) => setSelectedModule(mod)}
                      />
                    </div>
                  </div>

                  {/* Separated Flipped Back Face (Always visible in editor preview) */}
                  <div className="flex shrink-0 flex-col">
                    <div className="mb-2 flex items-center justify-between font-mono text-[12.5px] font-medium text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      <span>背面折页（对折后效果）</span>
                      <span>
                        {widthCm} × {backHeightCm} cm
                      </span>
                    </div>
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="shadow-[0_20px_48px_rgba(0,0,0,0.14)] ring-1 ring-black/[0.06] dark:shadow-[0_24px_60px_rgba(0,0,0,0.48)] dark:ring-white/[0.08]"
                    >
                      <VinylCard
                        card={card}
                        viewMode="back"
                        selectedModule={selectedModule}
                        onSelectModule={(mod) => setSelectedModule(mod)}
                      />
                    </div>
                    <div className="mt-4 border-t border-black/[0.09] pt-2.5 text-[12px] leading-relaxed text-[#6E6E73] tabular-nums dark:border-white/[0.1] dark:text-[#98989D]">
                      <div>
                        A4 一体打印尺寸：{widthCm} × {fullUnfoldedCm} cm
                      </div>
                      <div className="mt-0.5 opacity-80">
                        A4 纸总高 29.7 cm，上下合计预留 {fullA4VerticalWhitespaceCm} cm 裁切余白
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* Zoom & 3D Physical Folded Model Lightbox */}
      <AnimatePresence>
        {zoomOpen && (
          <motion.div
            ref={zoomOverlayRef}
            key="zoom-lightbox"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className={`no-print fixed inset-0 z-50 flex items-center justify-center overflow-hidden select-none ${
              zoomMode === "3d"
                ? "bg-[#F2F2F7] dark:bg-[#18181A]"
                : isDraggingZoom
                  ? "cursor-grabbing"
                  : "cursor-grab"
            }`}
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
          >
            {/* Full-screen Frosted Glass Blur in 2D mode */}
            {zoomMode === "2d" && (
              <div className="pointer-events-none absolute inset-0 bg-[#F5F5F7]/50 backdrop-blur-2xl dark:bg-[#1C1C1E]/58" />
            )}

            {/* Top-right single × Close Button */}
            <button
              type="button"
              data-zoom-toolbar
              aria-label="关闭放大查看"
              onClick={() => setZoomOpen(false)}
              className="am-glass-btn absolute top-5 right-5 z-40 flex h-9 w-9 items-center justify-center rounded-full text-[#1D1D1F] dark:text-[#F5F5F7]"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Floating Frosted Control Capsule Dock for 2D mode */}
            {zoomMode === "2d" && (
              <div
                data-zoom-toolbar
                className="am-glass-capsule absolute bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2.5 rounded-full px-3 py-2"
              >
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoomMode("2d")}
                    className="am-glass-btn-contrast rounded-full px-3.5 py-1 text-xs font-semibold whitespace-nowrap"
                  >
                    平面高清
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomMode("3d")}
                    className="am-glass-btn rounded-full px-3.5 py-1 text-xs font-medium whitespace-nowrap"
                  >
                    3D 实体
                  </button>
                </div>

                <div className="hidden h-4 w-px bg-black/[0.1] dark:bg-white/[0.12] sm:block" />

                <span className="hidden font-mono text-[11px] text-[#6E6E73] whitespace-nowrap dark:text-[#AEAEB2] sm:inline">
                  滚轮缩放 · 拖拽平移
                </span>
              </div>
            )}

            {zoomMode === "2d" ? (
              <motion.div
                key="zoom-2d-stage"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                className="relative z-10 flex items-center justify-center"
              >
                <div
                  data-zoom-card
                  className="flex shrink-0 items-start gap-8"
                  style={{
                    transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
                    transformOrigin: "center center",
                    transition: isDraggingZoom
                      ? "none"
                      : "transform 90ms cubic-bezier(0.16, 1, 0.3, 1)",
                  }}
                >
                  <div className="shadow-[0_24px_64px_rgba(0,0,0,0.22)] ring-1 ring-black/10 dark:shadow-[0_28px_72px_rgba(0,0,0,0.55)]">
                    <VinylCard card={card} viewMode="front" disableSelectionAndDrag />
                  </div>
                  <div className="shadow-[0_24px_64px_rgba(0,0,0,0.22)] ring-1 ring-black/10 dark:shadow-[0_28px_72px_rgba(0,0,0,0.55)]">
                    <VinylCard card={card} viewMode="back" disableSelectionAndDrag />
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="zoom-3d-stage"
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                className="relative z-10 h-full w-full"
              >
                <VinylCard3DViewer
                  card={card}
                  zoomMode={zoomMode}
                  onZoomModeChange={setZoomMode}
                  onClose={() => setZoomOpen(false)}
                  isDarkMode={isDarkMode}
                />
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unified A4 Layout & Export Modal */}
      <PrintSheetModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        card={card}
        savedCards={savedCards}
        isTwoUp={isTwoUp}
        onIsTwoUpChange={setIsTwoUp}
        slotIds={slotIds}
        onAssignSlotCard={(slotIndex, cardId) =>
          setSlotIds((prev) =>
            slotIndex === 0 ? [cardId, prev[1]] : [prev[0], cardId]
          )
        }
        onSwapSlots={() => setSlotIds((prev) => [prev[1], prev[0]])}
        onDuplicateCurrentToBoth={() => setSlotIds([card.id, card.id])}
        includePurchaseInfo={includePurchaseInfo}
        onIncludePurchaseInfoChange={setIncludePurchaseInfo}
        exportWidth={exportWidth}
        onExportWidthChange={setExportWidth}
        onExportPng={handleExportPng}
        onExportPdf={handleExportPdf}
      />

      {/* Print-Only Exact A4 Sheet Root (210 × 297 mm, unified foldable card(s) with cutting margins) */}
      <div
        className="print-only-root hidden"
        style={{ paddingTop: `${printTopMarginMm}mm` }}
      >

        <div
          className="mx-auto flex w-fit items-start justify-center"
          style={{ gap: isTwoUp ? "14mm" : "0mm" }}
        >
          {activeSheetCards.map((slotCard, idx) => (
            <VinylCard
              key={`print-${idx}-${slotCard.id}`}
              card={slotCard}
              viewMode="unfolded"
              forcePurchaseFlap={includePurchaseInfo}
              printMode
            />
          ))}
        </div>
      </div>
    </div>
  );
}
