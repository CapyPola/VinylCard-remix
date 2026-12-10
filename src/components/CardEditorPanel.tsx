import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link2, Loader2, Pipette, Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import {
  formatCoverArtCreditParts,
  PAPER_STOCK_OPTIONS,
  parseLegacyCoverArtCredit,
  PRINT_SIZE_OPTIONS,
  resolveCoverShadowStrength,
  type PaperStock,
  type PrintSize,
  type VinylCardData,
} from "../types/card";
import { resolveDisplayCoverUrl } from "./VinylCard";
import { getCachedCoverColor, resolveCoverDominantColor } from "../utils/coverColor";
import { AppleGlassSelect } from "./AppleGlassSelect";
import { GlassTextarea } from "./GlassTextarea";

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

  // Resolve split cover credit values (supports legacy cards transparently)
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

  return (
    <div className="space-y-6">
      {/* Streaming / Discogs Link Parser Bar (Borderless, matches other sections) */}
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

      {/* 1. Header & Title */}
      <div className="space-y-3 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
          主视觉与标题
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              顶部流派 / 风格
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
              专辑标题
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

      {/* 2. Personnel & Pressing Info */}
      <div className="space-y-3 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
          阵容与版次信息
        </h3>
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
              placeholder="Blue Note"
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
              placeholder="2022"
              className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm tabular-nums"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              发行地区
            </span>
            <input
              type="text"
              value={card.reissueRegion}
              onChange={(e) => setField("reissueRegion", e.target.value)}
              placeholder="JP"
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
            placeholder="ST-84017"
            className="am-glass-input w-full rounded-xl px-3.5 py-1.5 font-mono text-sm"
          />
        </label>

        {card.cardFormat === "cd" && (
          <div className="mt-4 space-y-2 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
            <span className="block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              CD 盒厚度与 3 段式折叠脊宽预设
            </span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { thickness: 5, label: "5mm 纤薄卡盒", desc: "Slim / 窄脊" },
                { thickness: 10, label: "10mm 标准珠宝盒", desc: "Standard / 经典" },
                { thickness: 12, label: "12mm 厚装装帧", desc: "DigiPak / 宽脊" },
              ].map((opt) => (
                <button
                  key={opt.thickness}
                  type="button"
                  onClick={() => setField("cdSpineThickness", opt.thickness)}
                  className={`am-glass-btn rounded-xl px-2.5 py-2 text-left transition-all ${
                    (card.cdSpineThickness ?? 10) === opt.thickness
                      ? "ring-2 ring-black dark:ring-white bg-black/[0.04] dark:bg-white/[0.08]"
                      : ""
                  }`}
                >
                  <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {opt.label}
                  </div>
                  <div className="text-[10px] text-[#6E6E73] dark:text-[#98989D]">
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2.5. Fold-Over Purchase Info */}
      <div className="space-y-3 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <div>
          <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
            购入信息（顶部背面正方形折页）
          </h3>
          <p className="mt-1.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            背面尺寸固定与卡片等宽，右侧预览区实时展示对折后效果；可在「排版 / 导出」中开关打印输出是否附带背面
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              购买渠道
            </span>
            <input
              type="text"
              value={card.purchaseChannel ?? ""}
              onChange={(e) => setField("purchaseChannel", e.target.value)}
              placeholder="Discogs / 唱片店"
              className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm"
            />
          </label>

          {/* Segmented Date Input */}
          <div>
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              购买时间
            </span>
            {(() => {
              const rawParts = (card.purchaseDate ?? "")
                .split(/[-/.\s]+/)
                .slice(0, 3);
              const yearVal = (rawParts[0] ?? "").replace(/\D/g, "").slice(0, 4);
              const monthVal = (rawParts[1] ?? "").replace(/\D/g, "").slice(0, 2);
              const dayVal = (rawParts[2] ?? "").replace(/\D/g, "").slice(0, 2);

              const updateDateSegments = (y: string, m: string, d: string) => {
                if (!y && !m && !d) {
                  setField("purchaseDate", "");
                  return;
                }
                setField("purchaseDate", `${y}-${m}-${d}`);
              };

              const getTodayParts = () => {
                const now = new Date();
                return {
                  curY: String(now.getFullYear()),
                  curM: String(now.getMonth() + 1).padStart(2, "0"),
                  curD: String(now.getDate()).padStart(2, "0"),
                };
              };

              return (
                <div className="am-glass-input flex items-center rounded-xl px-2 py-1.5 text-sm tabular-nums">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="购买年份"
                    title="按回车自动补全当前年份并跳入月份"
                    maxLength={4}
                    value={yearVal}
                    onChange={(e) => {
                      const nextY = e.target.value.replace(/\D/g, "").slice(0, 4);
                      updateDateSegments(nextY, monthVal, dayVal);
                      if (nextY.length === 4) {
                        const nextEl = e.currentTarget.parentElement?.querySelector<HTMLInputElement>(
                          '[data-date-seg="month"]'
                        );
                        nextEl?.focus();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const { curY } = getTodayParts();
                        const filledY = !yearVal
                          ? curY
                          : yearVal.length === 2
                            ? `20${yearVal}`
                            : yearVal;
                        updateDateSegments(filledY, monthVal, dayVal);
                        const nextEl = e.currentTarget.parentElement?.querySelector<HTMLInputElement>(
                          '[data-date-seg="month"]'
                        );
                        nextEl?.focus();
                        nextEl?.select();
                      }
                    }}
                    placeholder="YYYY"
                    className="w-[42px] bg-transparent text-center text-sm text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:outline-none dark:text-[#F5F5F7] dark:placeholder:text-[#636366]"
                  />
                  <span className="px-0.5 text-xs font-medium text-[#AEAEB2] select-none dark:text-[#636366]">
                    /
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    data-date-seg="month"
                    aria-label="购买月份"
                    title="按回车自动补全当前月份并跳入日期"
                    maxLength={2}
                    value={monthVal}
                    onChange={(e) => {
                      const nextM = e.target.value.replace(/\D/g, "").slice(0, 2);
                      updateDateSegments(yearVal, nextM, dayVal);
                      if (nextM.length === 2) {
                        const nextEl = e.currentTarget.parentElement?.querySelector<HTMLInputElement>(
                          '[data-date-seg="day"]'
                        );
                        nextEl?.focus();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const { curY, curM } = getTodayParts();
                        const filledY = yearVal || curY;
                        const filledM = !monthVal
                          ? curM
                          : monthVal.padStart(2, "0");
                        updateDateSegments(filledY, filledM, dayVal);
                        const nextEl = e.currentTarget.parentElement?.querySelector<HTMLInputElement>(
                          '[data-date-seg="day"]'
                        );
                        nextEl?.focus();
                        nextEl?.select();
                        return;
                      }
                      if (e.key === "Backspace" && !monthVal) {
                        const prevEl = e.currentTarget.parentElement?.querySelector<HTMLInputElement>(
                          '[aria-label="购买年份"]'
                        );
                        prevEl?.focus();
                      }
                    }}
                    placeholder="MM"
                    className="w-[26px] bg-transparent text-center text-sm text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:outline-none dark:text-[#F5F5F7] dark:placeholder:text-[#636366]"
                  />
                  <span className="px-0.5 text-xs font-medium text-[#AEAEB2] select-none dark:text-[#636366]">
                    /
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    data-date-seg="day"
                    aria-label="购买日期"
                    title="按回车自动补全当前日期并跳入购入金额"
                    maxLength={2}
                    value={dayVal}
                    onChange={(e) => {
                      const nextD = e.target.value.replace(/\D/g, "").slice(0, 2);
                      updateDateSegments(yearVal, monthVal, nextD);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const { curY, curM, curD } = getTodayParts();
                        const filledY = yearVal || curY;
                        const filledM = monthVal ? monthVal.padStart(2, "0") : curM;
                        const filledD = dayVal ? dayVal.padStart(2, "0") : curD;
                        updateDateSegments(filledY, filledM, filledD);
                        const priceEl = e.currentTarget
                          .closest(".grid")
                          ?.querySelector<HTMLInputElement>("[data-purchase-price-input]");
                        priceEl?.focus();
                        priceEl?.select();
                        return;
                      }
                      if (e.key === "Backspace" && !dayVal) {
                        const prevEl = e.currentTarget.parentElement?.querySelector<HTMLInputElement>(
                          '[data-date-seg="month"]'
                        );
                        prevEl?.focus();
                      }
                    }}
                    placeholder="DD"
                    className="w-[26px] bg-transparent text-center text-sm text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:outline-none dark:text-[#F5F5F7] dark:placeholder:text-[#636366]"
                  />
                </div>
              );
            })()}
          </div>

          {/* Purchase Price Input */}
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              购入金额
            </span>
            <div className="am-glass-input flex items-center overflow-hidden rounded-xl">
              <span className="border-r border-black/[0.06] bg-black/[0.03] px-2.5 py-1.5 text-sm font-semibold text-[#3A3A3C] select-none dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-[#D1D1D6]">
                ¥
              </span>
              <input
                type="text"
                inputMode="decimal"
                data-purchase-price-input
                value={(card.purchasePrice ?? "").replace(/^[¥￥\s]+/, "")}
                onChange={(e) => {
                  const raw = e.target.value.replace(/^[¥￥\s]+/, "");
                  setField("purchasePrice", raw ? `¥${raw}` : "");
                }}
                placeholder="285"
                className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm text-[#1D1D1F] tabular-nums focus:outline-none dark:text-[#F5F5F7]"
              />
            </div>
          </label>
        </div>
      </div>

      {/* 3. Tagline & Edition Info */}
      <div className="space-y-3 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
          导语与版本信息
        </h3>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
            加粗导语（一句话定调）
          </span>
          <GlassTextarea
            rows={1}
            value={card.tagline}
            onChange={(e) => setField("tagline", e.target.value)}
            className="am-glass-input w-full rounded-xl px-3.5 py-2 pr-5 text-sm leading-relaxed"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
            版本信息
          </span>
          <GlassTextarea
            rows={2}
            value={card.editionInfo}
            onChange={(e) => setField("editionInfo", e.target.value)}
            className="am-glass-input w-full rounded-xl px-3.5 py-2 pr-5 text-sm leading-relaxed"
          />
        </label>
      </div>

      {/* 4. Awards & Reviews */}
      <div className="space-y-2.5 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
            奖项 / 评价
          </h3>
          <button
            type="button"
            onClick={() =>
              setField("awardsAndReviews", [...card.awardsAndReviews, ""])
            }
            className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>添加条目</span>
          </button>
        </div>
        <div className="space-y-2">
          {card.awardsAndReviews.map((item, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <GlassTextarea
                rows={1}
                value={item}
                onChange={(e) => {
                  const next = [...card.awardsAndReviews];
                  next[idx] = e.target.value;
                  setField("awardsAndReviews", next);
                }}
                placeholder="例如：AllMusic: 5星（评语）"
                wrapperClassName="flex-1"
                className="am-glass-input w-full rounded-xl px-3.5 py-1.5 pr-5 text-sm leading-relaxed"
              />
              <button
                type="button"
                aria-label="删除评价"
                onClick={() => {
                  const next = card.awardsAndReviews.filter((_, i) => i !== idx);
                  setField("awardsAndReviews", next);
                }}
                className="am-glass-btn mt-0.5 rounded-xl p-2 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 4.5. Tracklist */}
      <div className="space-y-2.5 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
            曲目列表
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBulkTracksMode((v) => !v)}
              className="am-glass-btn rounded-full px-3 py-1 text-xs font-medium"
            >
              {bulkTracksMode ? "逐条编辑" : "批量粘贴"}
            </button>
            {!bulkTracksMode && (
              <button
                type="button"
                onClick={() => {
                  const nextNum = (card.tracklist ?? []).length + 1;
                  setField("tracklist", [...(card.tracklist ?? []), `${nextNum}. `]);
                }}
                className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>添加曲目</span>
              </button>
            )}
          </div>
        </div>

        {/* Dedicated one-click playlist / album URL to tracklist parser (Borderless, matches other sections) */}
        {onResolveTracksOnly && (
          <div className="space-y-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D]" />
                <input
                  type="text"
                  value={trackLinkUrl}
                  onChange={(e) => setTrackLinkUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleParseTracksSubmit();
                    }
                  }}
                  placeholder="粘贴专辑或播放列表链接，一键解析填充曲目列表..."
                  className="am-glass-input w-full rounded-xl py-1.5 pr-3 pl-8 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                />
              </div>
              <button
                type="button"
                disabled={resolvingTracks || !trackLinkUrl.trim()}
                onClick={() => void handleParseTracksSubmit()}
                className="am-glass-btn-contrast inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium disabled:opacity-45 whitespace-nowrap"
              >
                {resolvingTracks && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>{resolvingTracks ? "解析曲目中..." : "一键解析曲目"}</span>
              </button>
            </div>
            {trackLinkError && (
              <div className="rounded-xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/10 px-2.5 py-1.5 text-[11px] text-[#995C00] dark:border-[#FFD60A]/25 dark:bg-[#FFD60A]/10 dark:text-[#FFD60A]">
                {trackLinkError}
              </div>
            )}
          </div>
        )}

        {bulkTracksMode ? (
          <label className="block">
            <span className="mb-1.5 block text-[11px] text-[#6E6E73] dark:text-[#98989D]">
              每行输入一首曲目（如 A1. Sister Sadie 或 1. Blowin' the Blues Away）
            </span>
            <GlassTextarea
              rows={4}
              value={(card.tracklist ?? []).join("\n")}
              onChange={(e) =>
                setField("tracklist", e.target.value.split(/\r?\n/))
              }
              placeholder={"1. Blowin' the Blues Away\n2. The St. Vitus Dance\n3. Break City"}
              className="am-glass-input w-full rounded-xl px-3.5 py-2 pr-5 font-mono text-xs leading-relaxed"
            />
          </label>
        ) : (
          <div className="space-y-2">
            {(card.tracklist ?? []).length === 0 && (
              <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">
                暂无曲目，可点击「添加曲目」、「批量粘贴」或通过上方流媒体链接自动导入。
              </div>
            )}
            {(card.tracklist ?? []).map((track, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  value={track}
                  onChange={(e) => {
                    const next = [...(card.tracklist ?? [])];
                    next[idx] = e.target.value;
                    setField("tracklist", next);
                  }}
                  placeholder={`例如：${idx + 1}. Track Name`}
                  className="am-glass-input flex-1 rounded-xl px-3.5 py-1.5 text-sm tabular-nums"
                />
                <button
                  type="button"
                  aria-label="删除曲目"
                  onClick={() => {
                    const next = (card.tracklist ?? []).filter((_, i) => i !== idx);
                    setField("tracklist", next);
                  }}
                  className="am-glass-btn rounded-xl px-2.5 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Musical Characteristics */}
      <div className="space-y-2.5 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
            音乐特性与创作背景
          </h3>
          <button
            type="button"
            onClick={() =>
              setField("musicalCharacteristics", [...card.musicalCharacteristics, ""])
            }
            className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新增段落</span>
          </button>
        </div>
        <div className="space-y-2.5">
          {card.musicalCharacteristics.map((para, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <GlassTextarea
                rows={2}
                value={para}
                onChange={(e) => {
                  const next = [...card.musicalCharacteristics];
                  next[idx] = e.target.value;
                  setField("musicalCharacteristics", next);
                }}
                wrapperClassName="flex-1"
                className="am-glass-input w-full rounded-xl px-3.5 py-2 pr-5 text-sm leading-relaxed"
              />
              <button
                type="button"
                aria-label="删除段落"
                onClick={() => {
                  const next = card.musicalCharacteristics.filter((_, i) => i !== idx);
                  setField("musicalCharacteristics", next);
                }}
                className="am-glass-btn mt-0.5 rounded-xl p-2 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 6. Cover Art Credits (Separated) & Note */}
      <div className="space-y-3 border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
          封面艺术注释
        </h3>
        <div>
          <span className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
            封面绘画 / 摄影 / 设计署名（自动以空格分隔合并）
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-[11px] text-[#6E6E73] dark:text-[#98989D]">封面绘画</span>
              <input
                type="text"
                value={illustrationVal}
                onChange={(e) => updateCreditPart("illustration", e.target.value)}
                placeholder="Paula Donohue"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-[#6E6E73] dark:text-[#98989D]">封面摄影</span>
              <input
                type="text"
                value={photographyVal}
                onChange={(e) => updateCreditPart("photography", e.target.value)}
                placeholder="Francis Wolff"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-[#6E6E73] dark:text-[#98989D]">封面设计</span>
              <input
                type="text"
                value={designVal}
                onChange={(e) => updateCreditPart("design", e.target.value)}
                placeholder="Reid Miles"
                className="am-glass-input w-full rounded-xl px-3 py-1.5 text-sm"
              />
            </label>
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
            封面视觉故事说明
          </span>
          <GlassTextarea
            rows={2}
            value={card.coverArtNote}
            onChange={(e) => setField("coverArtNote", e.target.value)}
            className="am-glass-input w-full rounded-xl px-3.5 py-2 pr-5 text-sm leading-relaxed"
          />
        </label>
      </div>

      {/* 7. Appearance Settings & Print Options (borderless & transparent container) */}
      <div className="space-y-4 border-t border-black/[0.06] pt-5 pb-4 dark:border-white/[0.08]">
        <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
          外观设置与印刷规格
        </h3>

        {/* Top Color Bar Custom Color & Cover Eyedropper */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                顶部色条颜色
              </span>
              <span className="mt-1 block text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                {customBarHex ? `自定义取色 (${customBarHex})` : `自动提取封面主色 (${autoBarColor})`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="am-glass-btn inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium">
                <input
                  type="color"
                  aria-label="自定义顶部色条颜色"
                  value={effectiveBarHex}
                  onChange={(e) => setField("customBarColor", e.target.value.toUpperCase())}
                  className="sr-only"
                />
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/25"
                  style={{ backgroundColor: effectiveBarHex }}
                />
                <span className="font-mono text-[11px] tabular-nums">{effectiveBarHex}</span>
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
                  <div className="mt-3 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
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

          {/* Stepless Cover Shadow Slider (borderless & transparent background) */}
          <div className="border-t border-black/[0.06] pt-3.5 dark:border-white/[0.08]">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                封面四周阴影（无级调节）
              </span>
              <span className="font-mono text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                {shadowStrength === 0 ? "无阴影 (0%)" : `${shadowStrength}%`}
              </span>
            </div>
            <div className="flex items-center gap-3 py-1">
              <input
                type="range"
                aria-label="封面四周阴影强度"
                min={0}
                max={100}
                step={1}
                value={shadowStrength}
                onChange={(e) => setField("coverShadow", Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer accent-[#1D1D1F] dark:accent-[#F5F5F7]"
              />
              {shadowStrength > 0 && (
                <button
                  type="button"
                  onClick={() => setField("coverShadow", 0)}
                  className="am-glass-btn shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white whitespace-nowrap"
                >
                  归零
                </button>
              )}
            </div>
          </div>

          {/* Frosted Glass Custom Dropdown Selects */}
          <div className="grid grid-cols-1 gap-3 border-t border-black/[0.06] pt-3.5 sm:grid-cols-2 dark:border-white/[0.08]">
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
          </div>

          <div className="border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
            <button
              type="button"
              role="switch"
              aria-checked={card.showCropMarks}
              onClick={() => setField("showCropMarks", !card.showCropMarks)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 py-1 text-left text-xs text-[#3A3A3C] dark:text-[#D1D1D6]"
            >
              <span>打印与预览时显示四角裁切线（方便使用裁纸刀手工修边）</span>
              <span
                className={`relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-200 ${
                  card.showCropMarks
                    ? "bg-[#1D1D1F] dark:bg-[#F5F5F7]"
                    : "bg-black/[0.16] dark:bg-white/[0.2]"
                }`}
              >
                <span
                  className={`inline-block h-[18px] w-[18px] transform rounded-full shadow-sm transition-transform duration-200 ${
                    card.showCropMarks
                      ? "translate-x-[18px] bg-white dark:bg-[#1D1D1F]"
                      : "translate-x-0 bg-white dark:bg-[#E5E5EA]"
                  }`}
                />
              </span>
            </button>
          </div>
      </div>
    </div>
  );
};
