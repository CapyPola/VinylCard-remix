import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, Reorder } from "motion/react";
import { ChevronDown, GripVertical, Loader2, Pipette, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import {
  CD_PRINT_SIZE_OPTIONS,
  CD_SPINE_PRESETS,
  cdModuleHasContent,
  DEFAULT_MORE_ALBUMS_RADIUS_PCT,
  formatCoverArtCreditParts,
  LP_SPINE_PRESETS,
  lpModuleHasContent,
  normalizeCdModuleOrder,
  normalizeLpModuleOrder,
  PAPER_STOCK_OPTIONS,
  parseLegacyCoverArtCredit,
  PRINT_SIZE_OPTIONS,
  resolveCdSpineThicknessMm,
  resolveCoverRadiusPct,
  resolveCoverShadowStrength,
  resolveLpSpineThicknessMm,
  resolveMoreAlbumsRadiusPct,
  resolveShowSpineText,
  resolveSpineDisplayMode,
  resolveSpineTextColor,
  CARD_TEXT_MODULE_LABELS,
  type CardTextModuleId,
  type CdPrintSize,
  type PaperStock,
  type PrintSize,
  type SpineDisplayMode,
  type SpineTextColor,
  type VinylCardData,
} from "../types/card";
import { resolveDisplayCoverUrl } from "./VinylCard";
import { getCachedCoverColor, resolveCoverDominantColor } from "../utils/coverColor";
import { AppleGlassSelect } from "./AppleGlassSelect";
import { GlassTextarea } from "./GlassTextarea";
import { MoreAlbumsFluidGrid } from "./MoreAlbumsFluidGrid";
import { FluidSegmentedControl } from "./FluidSegmentedControl";
import { GlassSwitch, GlassSwitchKnobTrack } from "./GlassSwitch";

interface CardEditorPanelProps {
  card: VinylCardData;
  onChange: (updater: (prev: VinylCardData) => VinylCardData) => void;
  onResolveUrl: (url: string) => Promise<void>;
  onResolveTracksOnly?: (url: string) => Promise<number>;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

const CollapsibleSection: React.FC<{
  isOpen: boolean;
  children: React.ReactNode;
}> = ({ isOpen, children }) => (
  <AnimatePresence initial={false}>
    {isOpen && (
      <motion.div
        initial={{ height: 0, opacity: 0 }}
        animate={{
          height: "auto",
          opacity: 1,
          transition: {
            height: { type: "spring", stiffness: 360, damping: 26, mass: 0.78 },
            opacity: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
          },
        }}
        exit={{
          height: 0,
          opacity: 0,
          transition: {
            height: { type: "spring", stiffness: 430, damping: 36, mass: 0.7 },
            opacity: { duration: 0.14, ease: "easeOut" },
          },
        }}
        className="-mx-1 overflow-hidden px-1"
      >
        <motion.div
          initial={{ y: -6 }}
          animate={{
            y: 0,
            transition: { type: "spring", stiffness: 380, damping: 24, mass: 0.72 },
          }}
          exit={{
            y: -4,
            transition: { duration: 0.14, ease: [0.4, 0, 1, 1] },
          }}
          className="pt-0.5 pb-1"
        >
          {children}
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);

export const CardEditorPanel: React.FC<CardEditorPanelProps> = ({
  card,
  onChange,
  onResolveUrl,
  onResolveTracksOnly,
}) => {
  const [linkUrl, setLinkUrl] = useState("");
  const [resolving, setResolving] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [trackLinkUrl, setTrackLinkUrl] = useState("");
  const [resolvingTracks, setResolvingTracks] = useState(false);
  const [trackLinkError, setTrackLinkError] = useState<string | null>(null);
  const [bulkTracksMode, setBulkTracksMode] = useState(false);
  const [resolvingAlbumUrl, setResolvingAlbumUrl] = useState(false);

  // Collapsible section open/closed states
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const toggleColl = (key: string) => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

  // Top bar color & interactive cover eyedropper state
  const displayCoverUrl = resolveDisplayCoverUrl(card.coverUrl);
  const [autoBarColor, setAutoBarColor] = useState<string>(() =>
    displayCoverUrl ? getCachedCoverColor(displayCoverUrl) ?? "#C8C1B4" : "#C8C1B4"
  );
  const [eyedropperOpen, setEyedropperOpen] = useState(false);
  const [hoverSample, setHoverSample] = useState<{
    x: number;
    y: number;
    hex: string;
  } | null>(null);
  const [coverReadyForPick, setCoverReadyForPick] = useState(false);
  const pickerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pickingDragRef = useRef(false);

  useEffect(() => {
    let active = true;
    if (!displayCoverUrl) {
      setAutoBarColor("#C8C1B4");
      setEyedropperOpen(false);
      return;
    }
    const cached = getCachedCoverColor(displayCoverUrl);
    if (cached) setAutoBarColor(cached);
    resolveCoverDominantColor(displayCoverUrl).then((hex) => {
      if (active) setAutoBarColor(hex);
    });
    return () => {
      active = false;
    };
  }, [displayCoverUrl]);

  useEffect(() => {
    if (!eyedropperOpen || !displayCoverUrl) {
      setCoverReadyForPick(false);
      return;
    }
    let active = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!active) return;
      const canvas = pickerCanvasRef.current;
      if (!canvas) return;
      const size = 240;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const minSide = Math.min(iw, ih);
      const sx = (iw - minSide) / 2;
      const sy = (ih - minSide) / 2;
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      setCoverReadyForPick(true);
    };
    img.onerror = () => {
      if (active) setCoverReadyForPick(false);
    };
    img.src = displayCoverUrl;
    return () => {
      active = false;
    };
  }, [eyedropperOpen, displayCoverUrl]);

  const setField = <K extends keyof VinylCardData>(key: K, value: VinylCardData[K]) => {
    onChange((prev) => ({
      ...prev,
      [key]: value,
      updatedAt: Date.now(),
    }));
  };

  const legacyParsed = parseLegacyCoverArtCredit(card.coverArtCredit);
  const illustrationVal =
    card.coverArtIllustration !== undefined
      ? card.coverArtIllustration
      : legacyParsed.matched
        ? legacyParsed.illustration
        : "";
  const photographyVal =
    card.coverArtPhotography !== undefined
      ? card.coverArtPhotography
      : legacyParsed.matched
        ? legacyParsed.photography
        : "";
  const designVal =
    card.coverArtDesign !== undefined
      ? card.coverArtDesign
      : legacyParsed.matched
        ? legacyParsed.design
        : card.coverArtCredit.replace(/^\*/, "").trim();

  const updateCreditPart = (
    part: "illustration" | "photography" | "design",
    val: string
  ) => {
    onChange((prev) => {
      const parsed = parseLegacyCoverArtCredit(prev.coverArtCredit);
      const nextIllustration =
        part === "illustration"
          ? val
          : prev.coverArtIllustration !== undefined
            ? prev.coverArtIllustration
            : parsed.matched
              ? parsed.illustration
              : "";
      const nextPhotography =
        part === "photography"
          ? val
          : prev.coverArtPhotography !== undefined
            ? prev.coverArtPhotography
            : parsed.matched
              ? parsed.photography
              : "";
      const nextDesign =
        part === "design"
          ? val
          : prev.coverArtDesign !== undefined
            ? prev.coverArtDesign
            : parsed.matched
              ? parsed.design
              : prev.coverArtCredit.replace(/^\*/, "").trim();

      return {
        ...prev,
        coverArtIllustration: nextIllustration,
        coverArtPhotography: nextPhotography,
        coverArtDesign: nextDesign,
        coverArtCredit: formatCoverArtCreditParts({
          illustration: nextIllustration,
          photography: nextPhotography,
          design: nextDesign,
        }),
        updatedAt: Date.now(),
      };
    });
  };

  const sampleCanvasAtPointer = (
    e: React.PointerEvent<HTMLCanvasElement>,
    applyColor: boolean
  ) => {
    const canvas = pickerCanvasRef.current;
    if (!canvas || !coverReadyForPick) return;
    const rect = canvas.getBoundingClientRect();
    const relX = Math.max(0, Math.min(rect.width - 1, e.clientX - rect.left));
    const relY = Math.max(0, Math.min(rect.height - 1, e.clientY - rect.top));
    const px = Math.floor((relX / rect.width) * canvas.width);
    const py = Math.floor((relY / rect.height) * canvas.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    try {
      const pixel = ctx.getImageData(px, py, 1, 1).data;
      const hex = rgbToHex(pixel[0], pixel[1], pixel[2]);
      setHoverSample({ x: relX, y: relY, hex });
      if (applyColor) {
        setField("customBarColor", hex);
      }
    } catch {
      // ignore read failure
    }
  };

  const handleParseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = linkUrl.trim();
    if (!trimmed) return;
    setResolving(true);
    setLinkError(null);
    try {
      await onResolveUrl(trimmed);
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : "链接解析失败，请检查链接格式");
    } finally {
      setResolving(false);
    }
  };

  const handleParseTracksSubmit = async () => {
    const trimmed = trackLinkUrl.trim();
    if (!trimmed || !onResolveTracksOnly) return;
    setResolvingTracks(true);
    setTrackLinkError(null);
    try {
      await onResolveTracksOnly(trimmed);
      setTrackLinkUrl("");
    } catch (err) {
      setTrackLinkError(
        err instanceof Error ? err.message : "曲目解析失败，请检查专辑或播放列表链接"
      );
    } finally {
      setResolvingTracks(false);
    }
  };

  const customBarHex = (card.customBarColor ?? "").trim();
  const effectiveBarHex = customBarHex || autoBarColor;
  const shadowStrength = resolveCoverShadowStrength(card.coverShadow);

  const isCd = card.cardFormat === "cd";
  const cdSpineMm = resolveCdSpineThicknessMm(card);
  const lpSpineMm = resolveLpSpineThicknessMm(card);
  const coverRadiusPct = resolveCoverRadiusPct(card);
  const showMainCover = isCd ? card.showCdCover !== false : card.showLpCover !== false;
  const spineDisplayMode = resolveSpineDisplayMode(card);
  const showSpineText = resolveShowSpineText(card);
  const spineTextColor = resolveSpineTextColor(card);

  const activeModules: CardTextModuleId[] = isCd
    ? normalizeCdModuleOrder(card.cdModuleOrder)
    : normalizeLpModuleOrder(card.lpModuleOrder);
  const hiddenActiveModules = isCd
    ? card.cdHiddenModules ?? []
    : card.lpHiddenModules ?? [];

  const checkModuleHasContent = (modId: CardTextModuleId) =>
    isCd ? cdModuleHasContent(card, modId) : lpModuleHasContent(card, modId);

  const toggleModuleVisibility = (modId: CardTextModuleId) => {
    if (!checkModuleHasContent(modId)) return;
    onChange((prev) => {
      const hiddenKey = isCd ? "cdHiddenModules" : "lpHiddenModules";
      const currentHidden = prev[hiddenKey] ?? [];
      const nextHidden = currentHidden.includes(modId)
        ? currentHidden.filter((id) => id !== modId)
        : [...currentHidden, modId];
      return {
        ...prev,
        [hiddenKey]: nextHidden,
        updatedAt: Date.now(),
      };
    });
  };

  const moreAlbumsField: "cdMoreAlbums" | "lpMoreAlbums" = isCd
    ? "cdMoreAlbums"
    : "lpMoreAlbums";
  const moreAlbums = card[moreAlbumsField] ?? [];
  const filledMoreAlbumsCount = moreAlbums.filter((u) => u.trim().length > 0).length;
  const moreAlbumsRadiusPct = resolveMoreAlbumsRadiusPct(card);

  const normalizeMoreAlbumsSlots = (arr: string[]) => {
    const slots = Array.from({ length: 8 }, (_, i) => arr[i] ?? "");
    let lastNonEmpty = -1;
    for (let i = 7; i >= 0; i--) {
      if (slots[i].trim().length > 0) {
        lastNonEmpty = i;
        break;
      }
    }
    return lastNonEmpty === -1 ? [] : slots.slice(0, lastNonEmpty + 1);
  };

  const updateMoreAlbum = (idx: number, val: string) => {
    onChange((prev) => {
      const fieldKey = prev.cardFormat === "cd" ? "cdMoreAlbums" : "lpMoreAlbums";
      const current = prev[fieldKey] ?? [];
      const slots = Array.from({ length: 8 }, (_, i) => current[i] ?? "");
      slots[idx] = val;
      return {
        ...prev,
        [fieldKey]: normalizeMoreAlbumsSlots(slots),
        updatedAt: Date.now(),
      };
    });
  };

  const swapMoreAlbums = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return;
    onChange((prev) => {
      const fieldKey = prev.cardFormat === "cd" ? "cdMoreAlbums" : "lpMoreAlbums";
      const current = prev[fieldKey] ?? [];
      const slots = Array.from({ length: 8 }, (_, i) => current[i] ?? "");
      const tmp = slots[fromIdx];
      slots[fromIdx] = slots[toIdx];
      slots[toIdx] = tmp;
      return {
        ...prev,
        [fieldKey]: normalizeMoreAlbumsSlots(slots),
        updatedAt: Date.now(),
      };
    });
  };

  const removeMoreAlbum = (idx: number) => {
    updateMoreAlbum(idx, "");
  };

  const findNextEmptyMoreAlbumSlot = () =>
    Array.from({ length: 8 }).findIndex((_, i) => !(moreAlbums[i] ?? "").trim());

  const handleResolveAlbumUrlToSlot = async (url: string, slotIdx: number) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      updateMoreAlbum(slotIdx, trimmed);
      return;
    }
    if (/\.(png|jpg|jpeg|webp|avif|gif)(\?.*)?$/i.test(trimmed) || trimmed.startsWith("data:")) {
      updateMoreAlbum(slotIdx, trimmed);
      return;
    }
    setResolvingAlbumUrl(true);
    try {
      const resp = await fetch("/api/resolve-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await resp.json();
      if (resp.ok && data.coverUrl) {
        updateMoreAlbum(slotIdx, data.coverUrl);
      } else {
        updateMoreAlbum(slotIdx, trimmed);
      }
    } catch {
      updateMoreAlbum(slotIdx, trimmed);
    } finally {
      setResolvingAlbumUrl(false);
    }
  };

  const renderSectionHeader = (key: string, title: string, badge?: string) => {
    const isClosed = collapsed[key];
    return (
      <button
        type="button"
        onClick={() => toggleColl(key)}
        className="flex w-full items-center justify-between text-left group cursor-pointer border-t border-black/[0.06] pt-5 pb-1 dark:border-white/[0.08]"
      >
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D] group-hover:text-[#1D1D1F] dark:group-hover:text-white transition-colors">
            {title}
          </h3>
          {badge && (
            <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#6E6E73] dark:bg-white/[0.1] dark:text-[#98989D]">
              {badge}
            </span>
          )}
        </div>
        <motion.span
          animate={{ rotate: isClosed ? -90 : 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 24, mass: 0.68 }}
          className="inline-flex shrink-0 items-center justify-center"
        >
          <ChevronDown className="h-4 w-4 text-[#6E6E73]" />
        </motion.span>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* Streaming / Discogs Link Parser Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
            流媒体 / 唱片链接解析导入
          </h3>
          <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            Apple Music · Spotify · Deezer · Bandcamp · MusicBrainz · Discogs
          </span>
        </div>

        <form onSubmit={handleParseSubmit} className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D]" />
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="粘贴专辑或播放列表链接（Apple Music / Spotify / Deezer 等）"
              className="am-glass-input w-full rounded-xl py-2 pr-8 pl-9 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
            />
            {linkUrl && (
              <button
                type="button"
                aria-label="清空链接"
                onClick={() => setLinkUrl("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-[#86868B] hover:bg-black/5 hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={resolving || !linkUrl.trim()}
            className="am-glass-btn-contrast inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-45 whitespace-nowrap"
          >
            {resolving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{resolving ? "解析中..." : "解析并填入"}</span>
          </button>
        </form>

        {linkError && (
          <div className="rounded-xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/10 px-3 py-2 text-xs text-[#995C00] dark:border-[#FFD60A]/25 dark:bg-[#FFD60A]/10 dark:text-[#FFD60A]">
            {linkError}
          </div>
        )}
      </div>

      {/* 1. Main Visual & Title */}
      {renderSectionHeader("visual", "主视觉与标题")}
      <CollapsibleSection isOpen={!collapsed["visual"]}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                流派 / 风格
              </span>
              <input
                type="text"
                value={card.genre}
                onChange={(e) => setField("genre", e.target.value)}
                placeholder="Jazz / Bop"
                className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                专辑名称
              </span>
              <input
                type="text"
                value={card.title}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="Blowin' the Blues Away"
                className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
              />
            </label>
          </div>
        </div>
      </CollapsibleSection>

      {/* Module Order & Visibility + Main Cover Toggle & Radius (LP & CD) */}
      {renderSectionHeader(
        isCd ? "cdDisplay" : "lpDisplay",
        isCd ? "CD 封面与文字模块排序" : "封面与文字模块排序",
        isCd ? "CD 专用" : undefined
      )}
      <CollapsibleSection isOpen={!collapsed[isCd ? "cdDisplay" : "lpDisplay"]}>
        <div className="space-y-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  是否显示专辑封面
                </div>
                <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  关闭后封面隐藏，下方文字组件将自动上移以容纳更多内容
                </div>
              </div>
              <GlassSwitch
                checked={showMainCover}
                ariaLabel="是否显示专辑封面"
                onChange={(next) =>
                  setField(isCd ? "showCdCover" : "showLpCover", next)
                }
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  封面圆角大小
                </span>
                <span className="font-mono text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                  {coverRadiusPct === 0
                    ? "直角 (0%)"
                    : coverRadiusPct === 50
                      ? "圆形 (50%)"
                      : `${coverRadiusPct}%`}
                </span>
              </div>
              <div className="flex items-center py-0.5">
                <input
                  type="range"
                  aria-label="封面圆角大小"
                  min={0}
                  max={50}
                  step={1}
                  value={coverRadiusPct}
                  onChange={(e) => setField("coverRadius", Number(e.target.value))}
                  style={{ "--range-pct": `${(coverRadiusPct / 50) * 100}%` } as React.CSSProperties}
                  className="w-full cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="pt-1">
            <div className="mb-2 text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              文字模块显示顺序（直接上下拖拽行进行排序）
            </div>
            <Reorder.Group
              axis="y"
              values={activeModules}
              onReorder={(next) =>
                setField(isCd ? "cdModuleOrder" : "lpModuleOrder", next)
              }
              className="space-y-1.5"
            >
              {activeModules.map((modId, idx) => {
                const hasContent = checkModuleHasContent(modId);
                const isVisible = hasContent && !hiddenActiveModules.includes(modId);
                const label = CARD_TEXT_MODULE_LABELS[modId] ?? modId;
                return (
                  <Reorder.Item
                    key={modId}
                    value={modId}
                    dragListener={hasContent}
                    whileHover={hasContent ? { scale: 1.01 } : undefined}
                    whileTap={
                      hasContent
                        ? { scale: 0.985, boxShadow: "0 10px 25px -5px rgba(0,0,0,0.15)" }
                        : undefined
                    }
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    className={`flex items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-white/50 px-3 py-2 text-xs font-medium transition-opacity dark:border-white/[0.08] dark:bg-white/[0.05] ${
                      hasContent
                        ? "cursor-grab active:cursor-grabbing opacity-100"
                        : "cursor-not-allowed opacity-45"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2 text-[#1D1D1F] dark:text-[#F5F5F7]">
                      <GripVertical
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-[#86868B] dark:text-[#98989D]"
                      />
                      <span className="truncate">
                        {idx + 1}. {label}
                      </span>
                    </span>

                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isVisible}
                      aria-label={`是否显示${label}`}
                      disabled={!hasContent}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleModuleVisibility(modId);
                      }}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md py-0.5 text-[11px] font-medium transition-colors ${
                        hasContent
                          ? "cursor-pointer text-[#3A3A3C] hover:text-[#1D1D1F] dark:text-[#D1D1D6] dark:hover:text-white"
                          : "cursor-not-allowed text-[#86868B] dark:text-[#636366]"
                      }`}
                    >
                      <span>{hasContent ? (isVisible ? "显示" : "隐藏") : "未填入"}</span>
                      <span
                        className={`relative block h-4 w-4 shrink-0 rounded-[5px] transition-colors ${
                          isVisible
                            ? "bg-[#1D1D1F] text-white ring-1 ring-inset ring-[#1D1D1F] dark:bg-[#F5F5F7] dark:text-[#1D1D1F] dark:ring-[#F5F5F7]"
                            : "bg-white/60 text-transparent ring-1 ring-inset ring-black/25 dark:bg-white/[0.08] dark:ring-white/25"
                        }`}
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 16 16"
                          fill="none"
                          className="absolute inset-0 block h-full w-full"
                        >
                          <path
                            d="M4.2 8.2L6.8 10.8L11.8 5.2"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    </button>
                  </Reorder.Item>
                );
              })}
            </Reorder.Group>
          </div>
        </div>
      </CollapsibleSection>

      {renderSectionHeader("moreAlbums", "更多专辑（艺术家其他作品）", `已选 ${filledMoreAlbumsCount}/8`)}
      <CollapsibleSection isOpen={!collapsed["moreAlbums"]}>
        <div className="space-y-3">
          <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">
            上传最多 8 张封面图片（可拖拽封面调换顺序，或粘贴链接自动提取封面），将以 2 行 4 列整齐排列展示：
          </div>

          <MoreAlbumsFluidGrid
            albums={moreAlbums}
            mode="editor"
            radiusPct={moreAlbumsRadiusPct}
            onSwap={swapMoreAlbums}
            onUploadFile={updateMoreAlbum}
            onRemove={removeMoreAlbum}
          />

          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              placeholder="粘贴图片链接或 Apple Music / Spotify 专辑链接自动提取封面"
              className="am-glass-input min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs"
              onKeyDown={async (e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const inputEl = e.currentTarget;
                  const val = inputEl.value.trim();
                  const nextIdx = findNextEmptyMoreAlbumSlot();
                  if (!val || nextIdx === -1) return;
                  inputEl.value = "";
                  await handleResolveAlbumUrlToSlot(val, nextIdx);
                }
              }}
            />
            <button
              type="button"
              disabled={resolvingAlbumUrl || filledMoreAlbumsCount >= 8}
              onClick={async (e) => {
                const input = e.currentTarget.previousElementSibling as HTMLInputElement;
                const val = input?.value.trim() ?? "";
                const nextIdx = findNextEmptyMoreAlbumSlot();
                if (val && nextIdx !== -1) {
                  input.value = "";
                  await handleResolveAlbumUrlToSlot(val, nextIdx);
                }
              }}
              className="am-glass-btn shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium disabled:opacity-45"
            >
              {resolvingAlbumUrl ? "解析中..." : "解析添加"}
            </button>
          </div>

          <div className="pt-1">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                封面圆角大小
              </span>
              <span className="font-mono text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                {moreAlbumsRadiusPct === 0
                  ? "直角 (0%)"
                  : moreAlbumsRadiusPct === 50
                    ? "圆形 (50%)"
                    : `${moreAlbumsRadiusPct}%`}
              </span>
            </div>
            <div className="flex items-center gap-3 py-0.5">
              <input
                type="range"
                aria-label="更多专辑图片圆角大小"
                min={0}
                max={50}
                step={1}
                value={moreAlbumsRadiusPct}
                onChange={(e) => setField("moreAlbumsRadius", Number(e.target.value))}
                style={{ "--range-pct": `${(moreAlbumsRadiusPct / 50) * 100}%` } as React.CSSProperties}
                className="w-full cursor-pointer"
              />
              {moreAlbumsRadiusPct !== DEFAULT_MORE_ALBUMS_RADIUS_PCT && (
                <button
                  type="button"
                  onClick={() =>
                    setField("moreAlbumsRadius", DEFAULT_MORE_ALBUMS_RADIUS_PCT)
                  }
                  className="am-glass-btn shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white whitespace-nowrap"
                >
                  默认
                </button>
              )}
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* 2. Personnel & Pressing Info */}
      {renderSectionHeader("personnel", "阵容与版次信息")}
      <CollapsibleSection isOpen={!collapsed["personnel"]}>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              艺人 / 乐手阵容（可用 / 分隔或手动换行）
            </span>
            <GlassTextarea
              rows={2}
              value={card.personnel}
              onChange={(e) => setField("personnel", e.target.value)}
              placeholder="Horace Silver / Blue Mitchell / Junior Cook / Eugene Taylor / Louis Hayes"
              className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
            />
          </label>

          <div className="grid grid-cols-3 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                首版厂牌 (首)
              </span>
              <input
                type="text"
                value={card.originalLabel}
                onChange={(e) => setField("originalLabel", e.target.value)}
                placeholder="Blue Note"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                首版年份
              </span>
              <input
                type="text"
                value={card.originalYear}
                onChange={(e) => setField("originalYear", e.target.value)}
                placeholder="1959"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                发行地区
              </span>
              <input
                type="text"
                value={card.originalRegion ?? ""}
                onChange={(e) => setField("originalRegion", e.target.value)}
                placeholder="JP"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                再版厂牌 (再)
              </span>
              <input
                type="text"
                value={card.reissueLabel}
                onChange={(e) => setField("reissueLabel", e.target.value)}
                placeholder="King Records"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                再版年份
              </span>
              <input
                type="text"
                value={card.reissueYear}
                onChange={(e) => setField("reissueYear", e.target.value)}
                placeholder="1978"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                再版地区
              </span>
              <input
                type="text"
                value={card.reissueRegion}
                onChange={(e) => setField("reissueRegion", e.target.value)}
                placeholder="US"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              唱片编号 (Catalog Number)
            </span>
            <input
              type="text"
              value={card.catalogNumber}
              onChange={(e) => setField("catalogNumber", e.target.value)}
              placeholder="BST 4015"
              className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm font-mono"
            />
          </label>
        </div>
      </CollapsibleSection>

      {/* 3. Purchase Log */}
      {renderSectionHeader("purchase", "购入信息")}
      <CollapsibleSection isOpen={!collapsed["purchase"]}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                购买渠道
              </span>
              <input
                type="text"
                value={card.purchaseChannel}
                onChange={(e) => setField("purchaseChannel", e.target.value)}
                placeholder="Discogs / 实体唱片店"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                购买时间
              </span>
              <input
                type="text"
                value={card.purchaseDate}
                onChange={(e) => setField("purchaseDate", e.target.value)}
                placeholder="2026/03/15"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm tabular-nums"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                购入金额
              </span>
              <input
                type="text"
                value={card.purchasePrice}
                onChange={(e) => setField("purchasePrice", e.target.value)}
                placeholder="¥ 285"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm tabular-nums"
              />
            </label>
          </div>
        </div>
      </CollapsibleSection>

      {/* 4. Tagline & Edition Text */}
      {renderSectionHeader("texts", "导语与版本信息")}
      <CollapsibleSection isOpen={!collapsed["texts"]}>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              加粗导语（一句话定调）
            </span>
            <GlassTextarea
              rows={2}
              value={card.tagline}
              onChange={(e) => setField("tagline", e.target.value)}
              placeholder="华丽流畅的硬波普爵士杰作， Horace Silver 的标志性钢琴律动。"
              className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              版本信息（压片工艺、母带重刻或装帧说明）
            </span>
            <GlassTextarea
              rows={3}
              value={card.editionInfo}
              onChange={(e) => setField("editionInfo", e.target.value)}
              placeholder="1959年首版发行，RVG刻片，深groove，哑光硬纸套装帧。"
              className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
            />
          </label>
        </div>
      </CollapsibleSection>

      {/* 5. Awards & Reviews */}
      {renderSectionHeader("awards", "奖项 / 评价", `${card.awardsAndReviews.length}`)}
      <CollapsibleSection isOpen={!collapsed["awards"]}>
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">
              媒体评分与权威乐评简短引语
            </span>
            <button
              type="button"
              onClick={() =>
                setField("awardsAndReviews", [...card.awardsAndReviews, ""])
              }
              className="am-glass-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium"
            >
              <Plus className="h-3 w-3" />
              <span>添加评语</span>
            </button>
          </div>

          <div className="space-y-2">
            {card.awardsAndReviews.map((item, index) => (
              <div key={index} className="flex items-start gap-2">
                <GlassTextarea
                  rows={1}
                  value={item}
                  onChange={(e) => {
                    const next = [...card.awardsAndReviews];
                    next[index] = e.target.value;
                    setField("awardsAndReviews", next);
                  }}
                  placeholder="例如：AllMusic 五星最高评价 / 企鹅爵士导聆三星"
                  wrapperClassName="min-w-0 flex-1"
                  className="am-glass-input w-full rounded-xl px-3.5 py-2 text-xs"
                />
                <button
                  type="button"
                  aria-label="删除评语"
                  onClick={() =>
                    setField(
                      "awardsAndReviews",
                      card.awardsAndReviews.filter((_, i) => i !== index)
                    )
                  }
                  className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#FF3B30] hover:bg-[#FF3B30]/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* 6. Tracklist */}
      {renderSectionHeader("tracks", "曲目列表", `${card.tracklist.length}`)}
      <CollapsibleSection isOpen={!collapsed["tracks"]}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">
              A/B面或音轨曲目名称（支持一键批量粘贴解析）
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBulkTracksMode((v) => !v)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  bulkTracksMode ? "am-glass-btn-contrast" : "am-glass-btn"
                }`}
              >
                {bulkTracksMode ? "切换单条模式" : "批量粘贴曲目"}
              </button>
              <button
                type="button"
                onClick={() => setField("tracklist", [...card.tracklist, ""])}
                className="am-glass-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium"
              >
                <Plus className="h-3 w-3" />
                <span>添加单曲</span>
              </button>
            </div>
          </div>

          {onResolveTracksOnly && (
            <div className="flex gap-2">
              <input
                type="text"
                value={trackLinkUrl}
                onChange={(e) => setTrackLinkUrl(e.target.value)}
                placeholder="粘贴专辑链接自动提取完整曲目列表"
                className="am-glass-input min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={resolvingTracks || !trackLinkUrl.trim()}
                onClick={() => void handleParseTracksSubmit()}
                className="am-glass-btn shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-45"
              >
                {resolvingTracks ? "提取中..." : "提取曲目"}
              </button>
            </div>
          )}

          {trackLinkError && (
            <div className="rounded-xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/10 px-3 py-2 text-xs text-[#995C00]">
              {trackLinkError}
            </div>
          )}

          {bulkTracksMode ? (
            <label className="block">
              <GlassTextarea
                rows={6}
                value={card.tracklist.join("\n")}
                onChange={(e) =>
                  setField(
                    "tracklist",
                    e.target.value.split("\n").map((s) => s.trim()).filter(Boolean)
                  )
                }
                placeholder={"A1. Blowin' the Blues Away\nA2. The Stinger\nB1. Sister Sadie\nB2. Peace"}
                className="am-glass-input w-full rounded-xl p-3 text-xs font-mono"
              />
              <span className="mt-1 block text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                每行输入一首曲目，支持自动排版换行。
              </span>
            </label>
          ) : (
            <div className="space-y-2">
              {card.tracklist.map((track, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span className="w-6 shrink-0 font-mono text-xs text-[#6E6E73]">
                    #{index + 1}
                  </span>
                  <input
                    type="text"
                    value={track}
                    onChange={(e) => {
                      const next = [...card.tracklist];
                      next[index] = e.target.value;
                      setField("tracklist", next);
                    }}
                    placeholder="A1. 曲目名称 (3:45)"
                    className="am-glass-input min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs font-mono"
                  />
                  <button
                    type="button"
                    aria-label="删除曲目"
                    onClick={() =>
                      setField(
                        "tracklist",
                        card.tracklist.filter((_, i) => i !== index)
                      )
                    }
                    className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#FF3B30] hover:bg-[#FF3B30]/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* 7. Musical Characteristics */}
      {renderSectionHeader("chars", "音乐特性与背景", `${card.musicalCharacteristics.length}`)}
      <CollapsibleSection isOpen={!collapsed["chars"]}>
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">
              专辑创作背景、录音花絮与旋律风格段落
            </span>
            <button
              type="button"
              onClick={() =>
                setField("musicalCharacteristics", [
                  ...card.musicalCharacteristics,
                  "",
                ])
              }
              className="am-glass-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium"
            >
              <Plus className="h-3 w-3" />
              <span>添加段落</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {card.musicalCharacteristics.map((para, index) => (
              <div key={index} className="flex items-start gap-2">
                <GlassTextarea
                  rows={2}
                  value={para}
                  onChange={(e) => {
                    const next = [...card.musicalCharacteristics];
                    next[index] = e.target.value;
                    setField("musicalCharacteristics", next);
                  }}
                  placeholder="在此输入详细的音乐风格特征与历史评价..."
                  wrapperClassName="min-w-0 flex-1"
                  className="am-glass-input w-full rounded-xl px-3.5 py-2 text-xs"
                />
                <button
                  type="button"
                  aria-label="删除段落"
                  onClick={() =>
                    setField(
                      "musicalCharacteristics",
                      card.musicalCharacteristics.filter((_, i) => i !== index)
                    )
                  }
                  className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#FF3B30] hover:bg-[#FF3B30]/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* 8. Cover Credits & Notes */}
      {renderSectionHeader("credits", "封面美学与视觉解析")}
      <CollapsibleSection isOpen={!collapsed["credits"]}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                封面绘画 (Illustration)
              </span>
              <input
                type="text"
                value={illustrationVal}
                onChange={(e) => updateCreditPart("illustration", e.target.value)}
                placeholder="Reid Miles 等"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-xs"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                封面摄影 (Photography)
              </span>
              <input
                type="text"
                value={photographyVal}
                onChange={(e) => updateCreditPart("photography", e.target.value)}
                placeholder="Francis Wolff"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-xs"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                封面设计 (Design)
              </span>
              <input
                type="text"
                value={designVal}
                onChange={(e) => updateCreditPart("design", e.target.value)}
                placeholder="Reid Miles"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-xs"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              封面设计理念 / 艺术故事注释
            </span>
            <GlassTextarea
              rows={2}
              value={card.coverArtNote}
              onChange={(e) => setField("coverArtNote", e.target.value)}
              placeholder="经典的 Blue Note 粗体排版与黑白人像摄影结合..."
              className="am-glass-input w-full rounded-xl px-3.5 py-2 text-xs"
            />
          </label>
        </div>
      </CollapsibleSection>

      {/* 9. Paper, Size & Print Settings */}
      {renderSectionHeader("printSettings", "纸张与尺寸")}
      <CollapsibleSection isOpen={!collapsed["printSettings"]}>
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                顶部色彩条（自定义纯色或取自封面）
              </span>
              <div className="flex items-center gap-2">
                <label className="relative flex cursor-pointer items-center gap-1.5">
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/25"
                    style={{ backgroundColor: effectiveBarHex }}
                  />
                  <span className="font-mono text-[11px] tabular-nums">{effectiveBarHex}</span>
                  <input
                    type="color"
                    value={effectiveBarHex}
                    onChange={(e) => setField("customBarColor", e.target.value.toUpperCase())}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                </label>

                {displayCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setEyedropperOpen((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      eyedropperOpen
                        ? "am-glass-btn-contrast"
                        : "am-glass-btn"
                    }`}
                  >
                    <Pipette className="h-3.5 w-3.5" />
                    <span>{eyedropperOpen ? "收起封面取色" : "封面上取色"}</span>
                  </button>
                )}

                {customBarHex && (
                  <button
                    type="button"
                    onClick={() => setField("customBarColor", "")}
                    className="am-glass-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-[#6E6E73] dark:text-[#98989D] whitespace-nowrap"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>恢复自动</span>
                  </button>
                )}
              </div>
            </div>

            <AnimatePresence initial={false}>
              {eyedropperOpen && displayCoverUrl && (
                <motion.div
                  key="cover-eyedropper-drawer"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="mt-2 pt-1">
                    <div className="mb-2 flex items-center justify-between text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      <span>在下方封面图上点击或拖拽即可实时取色</span>
                      {hoverSample && (
                        <span className="inline-flex items-center gap-1.5 font-mono text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                          <span
                            className="inline-block h-3 w-3 rounded-full border border-black/15 dark:border-white/25"
                            style={{ backgroundColor: hoverSample.hex }}
                          />
                          {hoverSample.hex}
                        </span>
                      )}
                    </div>
                    <div className="relative mx-auto w-[220px] select-none">
                      <canvas
                        ref={pickerCanvasRef}
                        onPointerDown={(e) => {
                          pickingDragRef.current = true;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          sampleCanvasAtPointer(e, true);
                        }}
                        onPointerMove={(e) => {
                          sampleCanvasAtPointer(e, pickingDragRef.current);
                        }}
                        onPointerUp={(e) => {
                          pickingDragRef.current = false;
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                        }}
                        onPointerLeave={() => {
                          if (!pickingDragRef.current) setHoverSample(null);
                        }}
                        className="block h-[220px] w-[220px] cursor-crosshair rounded-xl border border-black/10 bg-[#F2F2F7] shadow-sm dark:border-white/15 dark:bg-[#2C2C2E]"
                      />
                      {hoverSample && (
                        <div
                          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
                          style={{
                            left: `${hoverSample.x}px`,
                            top: `${hoverSample.y}px`,
                            width: "18px",
                            height: "18px",
                            backgroundColor: hoverSample.hex,
                          }}
                        />
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                封面四周阴影（无级调节）
              </span>
              <span className="font-mono text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                {shadowStrength === 0 ? "无阴影 (0%)" : `${shadowStrength}%`}
              </span>
            </div>
            <div className="flex items-center py-1">
              <input
                type="range"
                aria-label="封面四周阴影强度"
                min={0}
                max={100}
                step={1}
                value={shadowStrength}
                onChange={(e) => setField("coverShadow", Number(e.target.value))}
                style={{ "--range-pct": `${shadowStrength}%` } as React.CSSProperties}
                className="w-full cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                卡片纸色
              </span>
              <AppleGlassSelect<PaperStock>
                ariaLabel="卡片纸色"
                menuPlacement="top"
                value={card.paperStock}
                onChange={(val) => setField("paperStock", val)}
                options={(Object.keys(PAPER_STOCK_OPTIONS) as PaperStock[]).map((k) => ({
                  value: k,
                  label: PAPER_STOCK_OPTIONS[k].label,
                  swatchHex: PAPER_STOCK_OPTIONS[k].bgHex,
                }))}
              />
            </div>
            {isCd ? (
              <div>
                <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  CD 物理打印尺寸
                </span>
                <AppleGlassSelect<CdPrintSize>
                  ariaLabel="CD 物理打印尺寸"
                  menuPlacement="top"
                  value={card.cdPrintSize ?? "cd-54x114"}
                  onChange={(val) => setField("cdPrintSize", val)}
                  options={(Object.keys(CD_PRINT_SIZE_OPTIONS) as CdPrintSize[]).map((k) => ({
                    value: k,
                    label: CD_PRINT_SIZE_OPTIONS[k].label,
                  }))}
                />
              </div>
            ) : (
              <div>
                <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  物理打印尺寸（固定高度）
                </span>
                <AppleGlassSelect<PrintSize>
                  ariaLabel="物理打印尺寸"
                  menuPlacement="top"
                  value={card.printSize}
                  onChange={(val) => setField("printSize", val)}
                  options={(Object.keys(PRINT_SIZE_OPTIONS) as PrintSize[]).map((k) => ({
                    value: k,
                    label: PRINT_SIZE_OPTIONS[k].label,
                  }))}
                />
              </div>
            )}
          </div>

          {isCd ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  折痕厚度预设（适配 CD 盒脊宽）
                </span>
                <span className="font-mono text-xs font-semibold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                  {cdSpineMm} mm
                </span>
              </div>
              <FluidSegmentedControl
                ariaLabel="CD 折痕厚度预设"
                shape="rounded"
                layout="equal"
                size="tall"
                value={
                  CD_SPINE_PRESETS.find((p) => Math.abs(cdSpineMm - p.thicknessMm) < 0.1)
                    ? String(
                        CD_SPINE_PRESETS.find((p) => Math.abs(cdSpineMm - p.thicknessMm) < 0.1)!
                          .thicknessMm
                      )
                    : null
                }
                onChange={(val) => setField("cdSpineThickness", Number(val))}
                options={CD_SPINE_PRESETS.map((preset) => ({
                  value: String(preset.thicknessMm),
                  label: (
                    <div className="flex flex-col items-center leading-tight">
                      <span className="font-mono text-xs font-bold tabular-nums">
                        {preset.label}
                      </span>
                      <span className="mt-0.5 text-[9.5px] opacity-75 sm:text-[10px]">
                        {preset.desc}
                      </span>
                    </div>
                  ),
                }))}
              />
              <div className="flex items-center gap-3 pt-1">
                <span className="shrink-0 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  微调折痕厚度
                </span>
                <input
                  type="range"
                  aria-label="CD 折痕厚度微调"
                  min={4}
                  max={28}
                  step={0.5}
                  value={cdSpineMm}
                  onChange={(e) => setField("cdSpineThickness", Number(e.target.value))}
                  style={{ "--range-pct": `${((cdSpineMm - 4) / (28 - 4)) * 100}%` } as React.CSSProperties}
                  className="w-full cursor-pointer"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  翻折处厚度预设（适配多张 LP 外盒，0mm 为标准对折）
                </span>
                <span className="font-mono text-xs font-semibold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                  {lpSpineMm === 0 ? "0 mm（对折）" : `${lpSpineMm} mm`}
                </span>
              </div>
              <FluidSegmentedControl
                ariaLabel="LP 翻折处厚度预设"
                shape="rounded"
                layout="equal"
                size="tall"
                value={
                  LP_SPINE_PRESETS.find((p) => Math.abs(lpSpineMm - p.thicknessMm) < 0.1)
                    ? String(
                        LP_SPINE_PRESETS.find((p) => Math.abs(lpSpineMm - p.thicknessMm) < 0.1)!
                          .thicknessMm
                      )
                    : null
                }
                onChange={(val) => setField("lpSpineThickness", Number(val))}
                options={LP_SPINE_PRESETS.map((preset) => ({
                  value: String(preset.thicknessMm),
                  label: (
                    <div className="flex flex-col items-center leading-tight">
                      <span className="font-mono text-xs font-bold tabular-nums">
                        {preset.label}
                      </span>
                      <span className="mt-0.5 text-[9.5px] opacity-75 sm:text-[10px]">
                        {preset.desc}
                      </span>
                    </div>
                  ),
                }))}
              />
              <div className="flex items-center gap-3 pt-1">
                <span className="shrink-0 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  微调翻折厚度
                </span>
                <input
                  type="range"
                  aria-label="LP 翻折处厚度微调"
                  min={0}
                  max={19}
                  step={0.5}
                  value={lpSpineMm}
                  onChange={(e) => setField("lpSpineThickness", Number(e.target.value))}
                  style={{ "--range-pct": `${(lpSpineMm / 19) * 100}%` } as React.CSSProperties}
                  className="w-full cursor-pointer"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                顶脊显示模式
              </span>
              <FluidSegmentedControl<SpineDisplayMode>
                ariaLabel="顶脊显示模式"
                shape="rounded"
                layout="equal"
                size="md"
                value={spineDisplayMode}
                onChange={(val) => setField("spineDisplayMode", val)}
                options={[
                  { value: "classic", label: "线条" },
                  { value: "solid", label: "实色" },
                ]}
              />
            </div>

            <div className={`transition-opacity ${showSpineText ? "opacity-100" : "opacity-45 pointer-events-none"}`}>
              <span className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                顶脊文字颜色
              </span>
              <FluidSegmentedControl<SpineTextColor>
                ariaLabel="顶脊文字颜色"
                shape="rounded"
                layout="equal"
                size="md"
                disabled={!showSpineText}
                value={spineTextColor}
                onChange={(val) => setField("spineTextColor", val)}
                options={[
                  { value: "ink", label: "黑色" },
                  { value: "white", label: "白色" },
                ]}
              />
            </div>
          </div>

          <div>
            <button
              type="button"
              role="switch"
              aria-checked={showSpineText}
              onClick={() => setField("showSpineText", !showSpineText)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 py-1 text-left text-xs text-[#3A3A3C] dark:text-[#D1D1D6]"
            >
              <span>是否显示顶脊文字（高度过小时自动隐藏，点击顶脊文字可修改字体）</span>
              <GlassSwitchKnobTrack checked={showSpineText} />
            </button>
          </div>

          <div>
            <button
              type="button"
              role="switch"
              aria-checked={card.showCropMarks}
              onClick={() => setField("showCropMarks", !card.showCropMarks)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 py-1 text-left text-xs text-[#3A3A3C] dark:text-[#D1D1D6]"
            >
              <span>打印与预览时显示四角裁切线（方便使用裁纸刀手工修边）</span>
              <GlassSwitchKnobTrack checked={card.showCropMarks} />
            </button>
          </div>
        </div>
      </CollapsibleSection>
    </div>
  );
};
