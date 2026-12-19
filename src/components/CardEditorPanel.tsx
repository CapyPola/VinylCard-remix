import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Disc, Disc3, Loader2, Pipette, Plus, RotateCcw, Search, Sparkles, Trash2, X } from "lucide-react";
import {
  A4_MAX_HEIGHT_MM,
  BLANK_CARD,
  BLANK_CD_CARD,
  CD_CUSTOM_SIZE_BOUNDS,
  CD_PRINT_SIZE_OPTIONS,
  CD_RECORD_GRADE_OPTIONS,
  CD_SPINE_PRESETS,
  cdModuleHasContent,
  clampCustomCardDimensions,
  DEFAULT_MORE_ALBUMS_RADIUS_PCT,
  formatCoverArtCreditParts,
  getCardTextModuleLabel,
  getEffectiveCardDimensions,
  isCdStandaloneDiscHeader,
  isCustomTextModuleId,
  LP_CUSTOM_SIZE_BOUNDS,
  LP_RECORD_GRADE_OPTIONS,
  LP_SPINE_PRESETS,
  lpModuleHasContent,
  MAX_CARD_TOTAL_HEIGHT_MM,
  normalizeCdModuleOrder,
  normalizeLpModuleOrder,
  PAPER_STOCK_OPTIONS,
  parseCdDiscEditorBuckets,
  parseLegacyCoverArtCredit,
  PRINT_SIZE_OPTIONS,
  resolveCdSpineThicknessMm,
  resolveCdTrackColumns,
  resolveCdTrackDisplayMode,
  resolveCoverRadiusPct,
  resolveCoverShadowStrength,
  resolveEffectiveAwards,
  resolveEffectiveCharacteristics,
  resolveLpSpineThicknessMm,
  resolveLpTrackColumns,
  resolveLpTrackDisplayMode,
  resolveMoreAlbumsRadiusPct,
  resolveShowSpineText,
  resolveSpineDisplayMode,
  resolveSpineTextColor,
  serializeCdDiscEditorBuckets,
  type CardTextModuleId,
  type CdPrintSize,
  type CdTrackDisplayMode,
  type CustomTextModule,
  type CustomTextModuleId,
  type LpTrackDisplayMode,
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
import { FluidModuleOrderList } from "./FluidModuleOrderList";
import { GlassSwitchKnobTrack } from "./GlassSwitch";
import { CommunityFieldSelector } from "./CommunityFieldSelector";
import { CoverUploadPanel } from "./CoverUploadPanel";
import { PurchaseDateField } from "./PurchaseDateField";
import type { CommunityCardEntry } from "../data/communityCards";
import type { CommunitySupplementEntry, UserProfile } from "../types/user";

interface CardEditorPanelProps {
  card: VinylCardData;
  studioFormat: "lp" | "cd";
  onFormatChange: (nextFormat: "lp" | "cd") => void;
  onChange: (updater: (prev: VinylCardData) => VinylCardData) => void;
  onResolveUrl: (url: string) => Promise<void>;
  onResolveTracksOnly?: (url: string) => Promise<number>;
  communitySourceEntry?: CommunityCardEntry | null;
  communitySupplements?: CommunitySupplementEntry[];
  currentUser?: UserProfile | null;
  onOpenCommunityDetail?: (entryId: string) => void;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

const CollapsibleSection: React.FC<{
  isOpen: boolean;
  children: React.ReactNode;
}> = ({ isOpen, children }) => {
  const [settledOpen, setSettledOpen] = useState(isOpen);

  useEffect(() => {
    if (!isOpen) {
      setSettledOpen(false);
    }
  }, [isOpen]);

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{
            height: "auto",
            opacity: 1,
            transition: {
              height: { type: "spring", stiffness: 360, damping: 28, mass: 0.78 },
              opacity: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
            },
          }}
          exit={{
            height: 0,
            opacity: 0,
            transition: {
              height: { type: "spring", stiffness: 380, damping: 34, mass: 0.78 },
              opacity: { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
            },
          }}
          onAnimationStart={() => {
            if (!isOpen) setSettledOpen(false);
          }}
          onAnimationComplete={() => {
            if (isOpen) setSettledOpen(true);
          }}
          className={`-mx-2 px-2 ${settledOpen ? "overflow-visible" : "overflow-hidden"}`}
        >
          <div className="pt-0.5 pb-5">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const formatMmDisplay = (val: number): string =>
  Number.isInteger(val) ? String(val) : val.toFixed(1);

const MmNumberInput: React.FC<{
  value: number;
  min: number;
  max: number;
  ariaLabel: string;
  onCommit: (val: number) => void;
}> = ({ value, min, max, ariaLabel, onCommit }) => {
  const [text, setText] = useState(() => formatMmDisplay(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(formatMmDisplay(value));
    }
  }, [value, focused]);

  const commitValue = () => {
    const parsed = Number.parseFloat(text);
    if (!Number.isFinite(parsed)) {
      setText(formatMmDisplay(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(parsed * 2) / 2));
    onCommit(clamped);
    setText(formatMmDisplay(clamped));
  };

  return (
    <div className="inline-flex items-center gap-1">
      <input
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={text}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setFocused(false);
          commitValue();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setText(formatMmDisplay(value));
            setFocused(false);
            e.currentTarget.blur();
          }
        }}
        className="am-glass-input h-9 w-16 rounded-xl px-2 text-right font-mono text-xs font-semibold tabular-nums"
      />
      <span className="font-mono text-[11px] text-[#6E6E73] dark:text-[#98989D]">
        mm
      </span>
    </div>
  );
};

export const CardEditorPanel: React.FC<CardEditorPanelProps> = ({
  card,
  studioFormat,
  onFormatChange,
  onChange,
  onResolveUrl,
  onResolveTracksOnly,
  communitySourceEntry = null,
  communitySupplements = [],
  currentUser = null,
  onOpenCommunityDetail,
}) => {
  const [linkUrl, setLinkUrl] = useState("");
  const [resolving, setResolving] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [trackLinkUrl, setTrackLinkUrl] = useState("");
  const [resolvingTracks, setResolvingTracks] = useState(false);
  const [trackLinkError, setTrackLinkError] = useState<string | null>(null);
  const [bulkTracksMode, setBulkTracksMode] = useState(false);
  const [moreAlbumUrl, setMoreAlbumUrl] = useState("");
  const [resolvingAlbumUrl, setResolvingAlbumUrl] = useState(false);
  const [aiFilling, setAiFilling] = useState(false);
  const [aiUseVision, setAiUseVision] = useState(true);
  const [aiOverwrite, setAiOverwrite] = useState(false);
  const [activeAiModel, setActiveAiModel] = useState<string>("");
  const [aiNotice, setAiNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { capabilities?: { aiModel?: string } } | null) => {
        if (active && d?.capabilities?.aiModel) {
          setActiveAiModel(d.capabilities.aiModel);
        }
      })
      .catch(() => {
        // ignore health check error
      });
    return () => {
      active = false;
    };
  }, []);

  // Collapsible section open/closed states
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    moreAlbums: true,
  });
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
    let triedProxy = false;
    const loadForPicker = (targetUrl: string) => {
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
        if (!active) return;
        if (!triedProxy && /^https?:\/\//i.test(targetUrl)) {
          triedProxy = true;
          loadForPicker(`/api/image-proxy?url=${encodeURIComponent(targetUrl)}`);
          return;
        }
        setCoverReadyForPick(false);
      };
      img.src = targetUrl;
    };
    loadForPicker(displayCoverUrl);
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

  const handleAiAutofill = async () => {
    if (!card.title.trim()) {
      setAiNotice({
        type: "error",
        text: "请先在「专辑基本信息」中填写专辑名称，再使用 AI 一键填写。",
      });
      return;
    }

    setAiFilling(true);
    setAiNotice(null);

    try {
      const stripStarter = (val: string, a: string, b: string) => {
        const trimmed = val.trim();
        return trimmed === a.trim() || trimmed === b.trim() ? "" : trimmed;
      };

      // Resolve cover URL for multimodal AI models only when 结合封面识图 is enabled
      let coverUrlForAi = "";
      if (aiUseVision && displayCoverUrl) {
        if (/^https:\/\//i.test(displayCoverUrl) || /^data:image\//i.test(displayCoverUrl)) {
          coverUrlForAi = displayCoverUrl;
        } else if (displayCoverUrl.startsWith("/")) {
          try {
            coverUrlForAi = await new Promise<string>((resolve) => {
              const img = new Image();
              img.crossOrigin = "anonymous";
              img.onload = () => {
                try {
                  const maxSide = 384;
                  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
                  const w = Math.max(1, Math.round(img.width * scale));
                  const h = Math.max(1, Math.round(img.height * scale));
                  const cvs = document.createElement("canvas");
                  cvs.width = w;
                  cvs.height = h;
                  const ctx = cvs.getContext("2d");
                  if (!ctx) {
                    resolve("");
                    return;
                  }
                  ctx.drawImage(img, 0, 0, w, h);
                  resolve(cvs.toDataURL("image/jpeg", 0.82));
                } catch {
                  resolve("");
                }
              };
              img.onerror = () => resolve("");
              img.src = displayCoverUrl;
            });
          } catch {
            coverUrlForAi = "";
          }
        }
      }

      const resp = await fetch("/api/ai-autofill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: stripStarter(card.title, BLANK_CARD.title, BLANK_CD_CARD.title) || card.title.trim(),
          genre: stripStarter(card.genre, BLANK_CARD.genre, BLANK_CD_CARD.genre),
          personnel: stripStarter(card.personnel, BLANK_CARD.personnel, BLANK_CD_CARD.personnel),
          originalLabel: stripStarter(
            card.originalLabel,
            BLANK_CARD.originalLabel,
            BLANK_CD_CARD.originalLabel
          ),
          originalYear: card.originalYear,
          originalRegion: card.originalRegion,
          reissueLabel: card.reissueLabel,
          reissueYear: card.reissueYear,
          reissueRegion: card.reissueRegion,
          catalogNumber: stripStarter(
            card.catalogNumber,
            BLANK_CARD.catalogNumber,
            BLANK_CD_CARD.catalogNumber
          ),
          cardFormat: studioFormat,
          cdTrackDisplayMode: resolveCdTrackDisplayMode(card),
          coverIllustration: stripStarter(
            illustrationVal,
            BLANK_CARD.coverArtIllustration ?? "",
            ""
          ),
          coverPhotography: stripStarter(
            photographyVal,
            BLANK_CARD.coverArtPhotography ?? "摄影师",
            ""
          ),
          coverDesign: stripStarter(
            designVal,
            BLANK_CARD.coverArtDesign ?? "设计师",
            ""
          ),
          useVision: aiUseVision,
          coverUrl: aiUseVision ? coverUrlForAi : "",
        }),
      });

      const data = (await resp.json()) as {
        error?: string;
        model?: string;
        matchedSources?: string[];
        tracklistVerified?: boolean;
        tracklistSource?: string;
        tagline?: string;
        editionInfo?: string;
        awardsAndReviews?: string[];
        tracklist?: string[];
        musicalCharacteristics?: string[];
        coverIllustration?: string;
        coverPhotography?: string;
        coverDesign?: string;
        coverArtNote?: string;
      };

      if (!resp.ok) {
        throw new Error(data.error || "AI 填写失败，请稍后重试");
      }
      if (data.model) {
        setActiveAiModel(data.model);
      }

      const isBlankOrStarterText = (val: string, a: string, b: string) => {
        const trimmed = val.trim();
        return !trimmed || trimmed === a.trim() || trimmed === b.trim();
      };
      const isBlankOrStarterArr = (arr: string[], a: string[], b: string[]) => {
        const cleaned = arr.map((s) => s.trim()).filter(Boolean);
        if (cleaned.length === 0) return true;
        const norm = (list: string[]) => list.map((s) => s.trim()).filter(Boolean).join("\n");
        const cur = cleaned.join("\n");
        return cur === norm(a) || cur === norm(b);
      };

      const canFillTagline =
        aiOverwrite ||
        isBlankOrStarterText(card.tagline, BLANK_CARD.tagline, BLANK_CD_CARD.tagline);
      const canFillEditionInfo =
        aiOverwrite ||
        isBlankOrStarterText(
          card.editionInfo,
          BLANK_CARD.editionInfo,
          BLANK_CD_CARD.editionInfo
        );
      const canFillAwards =
        aiOverwrite ||
        isBlankOrStarterArr(
          card.awardsAndReviews,
          BLANK_CARD.awardsAndReviews,
          BLANK_CD_CARD.awardsAndReviews
        );
      const canFillTracks =
        aiOverwrite ||
        isBlankOrStarterArr(card.tracklist, BLANK_CARD.tracklist, BLANK_CD_CARD.tracklist);
      const canFillChars =
        aiOverwrite ||
        isBlankOrStarterArr(
          card.musicalCharacteristics,
          BLANK_CARD.musicalCharacteristics,
          BLANK_CD_CARD.musicalCharacteristics
        );
      const canFillCoverIllust =
        aiOverwrite ||
        isBlankOrStarterText(illustrationVal, BLANK_CARD.coverArtIllustration ?? "", "");
      const canFillCoverPhoto =
        aiOverwrite ||
        isBlankOrStarterText(photographyVal, BLANK_CARD.coverArtPhotography ?? "摄影师", "");
      const canFillCoverDesign =
        aiOverwrite ||
        isBlankOrStarterText(designVal, BLANK_CARD.coverArtDesign ?? "设计师", "");
      const canFillCoverNote =
        aiOverwrite ||
        isBlankOrStarterText(
          card.coverArtNote,
          BLANK_CARD.coverArtNote,
          BLANK_CD_CARD.coverArtNote
        );

      const hasAnyFillableTarget =
        canFillTagline ||
        canFillEditionInfo ||
        canFillAwards ||
        canFillTracks ||
        canFillChars ||
        canFillCoverIllust ||
        canFillCoverPhoto ||
        canFillCoverDesign ||
        canFillCoverNote;

      const fillTagline = Boolean(data.tagline && canFillTagline);
      const fillEditionInfo = Boolean(data.editionInfo && canFillEditionInfo);
      const fillAwards = Boolean(
        Array.isArray(data.awardsAndReviews) && data.awardsAndReviews.length > 0 && canFillAwards
      );
      const fillTracks = Boolean(
        Array.isArray(data.tracklist) && data.tracklist.length > 0 && canFillTracks
      );
      const fillChars = Boolean(
        Array.isArray(data.musicalCharacteristics) &&
          data.musicalCharacteristics.length > 0 &&
          canFillChars
      );
      const fillCoverIllust = Boolean(data.coverIllustration && canFillCoverIllust);
      const fillCoverPhoto = Boolean(data.coverPhotography && canFillCoverPhoto);
      const fillCoverDesign = Boolean(data.coverDesign && canFillCoverDesign);
      const fillCoverNote = Boolean(data.coverArtNote && canFillCoverNote);

      const updatedCount = [
        fillTagline,
        fillEditionInfo,
        fillAwards,
        fillTracks,
        fillChars,
        fillCoverIllust || fillCoverPhoto || fillCoverDesign,
        fillCoverNote,
      ].filter(Boolean).length;

      if (updatedCount > 0) {
        onChange((prev) => {
          const parsedPrev = parseLegacyCoverArtCredit(prev.coverArtCredit);
          const curIllust =
            prev.coverArtIllustration !== undefined
              ? prev.coverArtIllustration
              : parsedPrev.matched
                ? parsedPrev.illustration
                : "";
          const curPhoto =
            prev.coverArtPhotography !== undefined
              ? prev.coverArtPhotography
              : parsedPrev.matched
                ? parsedPrev.photography
                : "";
          const curDesign =
            prev.coverArtDesign !== undefined
              ? prev.coverArtDesign
              : parsedPrev.matched
                ? parsedPrev.design
                : prev.coverArtCredit.replace(/^\*/, "").trim();

          const nextIllust =
            fillCoverIllust && data.coverIllustration ? data.coverIllustration : curIllust;
          const nextPhoto =
            fillCoverPhoto && data.coverPhotography ? data.coverPhotography : curPhoto;
          const nextDesign =
            fillCoverDesign && data.coverDesign ? data.coverDesign : curDesign;
          const hasCreditChange = fillCoverIllust || fillCoverPhoto || fillCoverDesign;

          return {
            ...prev,
            ...(fillTagline && data.tagline ? { tagline: data.tagline } : {}),
            ...(fillEditionInfo && data.editionInfo ? { editionInfo: data.editionInfo } : {}),
            ...(fillAwards && data.awardsAndReviews
              ? { awardsAndReviews: data.awardsAndReviews }
              : {}),
            ...(fillTracks && data.tracklist ? { tracklist: data.tracklist } : {}),
            ...(fillChars && data.musicalCharacteristics
              ? { musicalCharacteristics: data.musicalCharacteristics }
              : {}),
            ...(hasCreditChange
              ? {
                  coverArtIllustration: nextIllust,
                  coverArtPhotography: nextPhoto,
                  coverArtDesign: nextDesign,
                  coverArtCredit: formatCoverArtCreditParts({
                    illustration: nextIllust,
                    photography: nextPhoto,
                    design: nextDesign,
                  }),
                }
              : {}),
            ...(fillCoverNote && data.coverArtNote ? { coverArtNote: data.coverArtNote } : {}),
            updatedAt: Date.now(),
          };
        });
      }

      const sources = Array.isArray(data.matchedSources) ? data.matchedSources.filter(Boolean) : [];
      if (updatedCount > 0) {
        if (sources.length > 0) {
          const trackNote =
            fillTracks && data.tracklistVerified
              ? `（曲目已由 ${data.tracklistSource || sources[0]} 核验）`
              : "";
          setAiNotice({
            type: "success",
            text: `已核验 ${sources.join(" / ")} 资料并填入 ${updatedCount} 项内容${trackNote}，可在下方继续修改。`,
          });
        } else {
          setAiNotice({
            type: "success",
            text: `未在公开曲库检索到该唱片，已保守生成 ${updatedCount} 项内容（未确证的曲目与奖项已留空），建议核对或粘贴唱片链接导入曲目。`,
          });
        }
      } else if (!hasAnyFillableTarget) {
        setAiNotice({
          type: "error",
          text: "目标区域均已有自定义内容；如需重新生成并替换，请勾选“覆盖已填内容”后再次点击。",
        });
      } else {
        setAiNotice({
          type: "error",
          text: "未检索到确切资料，为避免编造已跳过不确定内容；请补充更准确的艺人/专辑名，或使用顶部链接解析导入。",
        });
      }
    } catch (err) {
      setAiNotice({
        type: "error",
        text: err instanceof Error ? err.message : "AI 填写请求失败，请检查网络或服务端配置",
      });
    } finally {
      setAiFilling(false);
    }
  };

  const customBarHex = (card.customBarColor ?? "").trim();
  const effectiveBarHex = customBarHex || autoBarColor;
  const shadowStrength = resolveCoverShadowStrength(card.coverShadow);

  const isCd = card.cardFormat === "cd";
  const cdSpineMm = resolveCdSpineThicknessMm(card);
  const lpSpineMm = resolveLpSpineThicknessMm(card);
  const effectiveDims = getEffectiveCardDimensions(card);
  const isCustomSize = isCd
    ? (card.cdPrintSize ?? "cd-50x124") === "custom"
    : card.printSize === "custom";
  const customBounds = isCd ? CD_CUSTOM_SIZE_BOUNDS : LP_CUSTOM_SIZE_BOUNDS;
  const activeSpineMm = isCd ? cdSpineMm : lpSpineMm;
  const maxAllowedCustomWidth = Math.min(
    customBounds.maxWidthMm,
    Math.max(
      customBounds.minWidthMm,
      MAX_CARD_TOTAL_HEIGHT_MM - activeSpineMm - customBounds.minFrontHeightMm
    )
  );
  const maxAllowedCustomFront = Math.max(
    customBounds.minFrontHeightMm,
    MAX_CARD_TOTAL_HEIGHT_MM - activeSpineMm - effectiveDims.widthMm
  );
  const totalCardHeightMm =
    effectiveDims.frontHeightMm + activeSpineMm + effectiveDims.backHeightMm;
  const a4MarginRemainingMm = Math.max(0, A4_MAX_HEIGHT_MM - totalCardHeightMm);

  const handleCdPrintSizeChange = (nextSize: CdPrintSize) => {
    onChange((prev) => {
      if (nextSize === "custom") {
        const curDims = getEffectiveCardDimensions(prev);
        const clamped = clampCustomCardDimensions(
          true,
          prev.customCdWidthMm ?? curDims.widthMm,
          prev.customCdFrontHeightMm ?? curDims.frontHeightMm,
          resolveCdSpineThicknessMm(prev)
        );
        return {
          ...prev,
          cdPrintSize: "custom",
          customCdWidthMm: clamped.widthMm,
          customCdFrontHeightMm: clamped.frontHeightMm,
          updatedAt: Date.now(),
        };
      }
      return {
        ...prev,
        cdPrintSize: nextSize,
        updatedAt: Date.now(),
      };
    });
  };

  const handlePrintSizeChange = (nextSize: PrintSize) => {
    onChange((prev) => {
      if (nextSize === "custom") {
        const curDims = getEffectiveCardDimensions(prev);
        const clamped = clampCustomCardDimensions(
          false,
          prev.customLpWidthMm ?? curDims.widthMm,
          prev.customLpFrontHeightMm ?? curDims.frontHeightMm,
          resolveLpSpineThicknessMm(prev)
        );
        return {
          ...prev,
          printSize: "custom",
          customLpWidthMm: clamped.widthMm,
          customLpFrontHeightMm: clamped.frontHeightMm,
          updatedAt: Date.now(),
        };
      }
      return {
        ...prev,
        printSize: nextSize,
        updatedAt: Date.now(),
      };
    });
  };

  const updateCustomCardSize = (nextWidthMm: number, nextFrontHeightMm: number) => {
    onChange((prev) => {
      const prevIsCd = prev.cardFormat === "cd";
      const spine = prevIsCd
        ? resolveCdSpineThicknessMm(prev)
        : resolveLpSpineThicknessMm(prev);
      const clamped = clampCustomCardDimensions(
        prevIsCd,
        nextWidthMm,
        nextFrontHeightMm,
        spine
      );
      if (prevIsCd) {
        return {
          ...prev,
          cdPrintSize: "custom",
          customCdWidthMm: clamped.widthMm,
          customCdFrontHeightMm: clamped.frontHeightMm,
          updatedAt: Date.now(),
        };
      }
      return {
        ...prev,
        printSize: "custom",
        customLpWidthMm: clamped.widthMm,
        customLpFrontHeightMm: clamped.frontHeightMm,
        updatedAt: Date.now(),
      };
    });
  };

  const updateCdSpineThickness = (nextSpineMm: number) => {
    onChange((prev) => {
      const clampedSpine = Math.max(4, Math.min(28, Math.round(nextSpineMm * 2) / 2));
      if ((prev.cdPrintSize ?? "cd-50x124") === "custom") {
        const clampedCustom = clampCustomCardDimensions(
          true,
          prev.customCdWidthMm,
          prev.customCdFrontHeightMm,
          clampedSpine
        );
        return {
          ...prev,
          cdSpineThickness: clampedSpine,
          customCdWidthMm: clampedCustom.widthMm,
          customCdFrontHeightMm: clampedCustom.frontHeightMm,
          updatedAt: Date.now(),
        };
      }
      return {
        ...prev,
        cdSpineThickness: clampedSpine,
        updatedAt: Date.now(),
      };
    });
  };

  const updateLpSpineThickness = (nextSpineMm: number) => {
    onChange((prev) => {
      const clampedSpine = Math.max(0, Math.min(19, Math.round(nextSpineMm * 2) / 2));
      if (prev.printSize === "custom") {
        const clampedCustom = clampCustomCardDimensions(
          false,
          prev.customLpWidthMm,
          prev.customLpFrontHeightMm,
          clampedSpine
        );
        return {
          ...prev,
          lpSpineThickness: clampedSpine,
          customLpWidthMm: clampedCustom.widthMm,
          customLpFrontHeightMm: clampedCustom.frontHeightMm,
          updatedAt: Date.now(),
        };
      }
      return {
        ...prev,
        lpSpineThickness: clampedSpine,
        updatedAt: Date.now(),
      };
    });
  };

  const coverRadiusPct = resolveCoverRadiusPct(card);
  const showMainCover = isCd ? card.showCdCover !== false : card.showLpCover !== false;
  const spineDisplayMode = resolveSpineDisplayMode(card);
  const showSpineText = resolveShowSpineText(card);
  const spineTextColor = resolveSpineTextColor(card);

  const activeModules: CardTextModuleId[] = isCd
    ? normalizeCdModuleOrder(card.cdModuleOrder, card.customTextModules)
    : normalizeLpModuleOrder(card.lpModuleOrder, card.customTextModules);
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

  const customTextModules = card.customTextModules ?? [];

  const addCustomTextModule = () => {
    const newId: CustomTextModuleId = `custom:${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    onChange((prev) => {
      const nextCustom: CustomTextModule[] = [
        ...(prev.customTextModules ?? []),
        { id: newId, title: "", content: "" },
      ];
      return {
        ...prev,
        customTextModules: nextCustom,
        lpModuleOrder: normalizeLpModuleOrder(prev.lpModuleOrder, nextCustom),
        cdModuleOrder: normalizeCdModuleOrder(prev.cdModuleOrder, nextCustom),
        updatedAt: Date.now(),
      };
    });
  };

  const updateCustomTextModule = (
    targetId: CustomTextModuleId,
    patch: Partial<Pick<CustomTextModule, "title" | "content">>
  ) => {
    onChange((prev) => ({
      ...prev,
      customTextModules: (prev.customTextModules ?? []).map((m) =>
        m.id === targetId ? { ...m, ...patch } : m
      ),
      updatedAt: Date.now(),
    }));
  };

  const removeCustomTextModule = (targetId: CustomTextModuleId) => {
    onChange((prev) => {
      const nextCustom = (prev.customTextModules ?? []).filter(
        (m) => m.id !== targetId
      );
      const omitKey = <T,>(
        map?: Partial<Record<CardTextModuleId, T>>
      ): Partial<Record<CardTextModuleId, T>> | undefined => {
        if (!map) return map;
        const copy = { ...map };
        delete copy[targetId];
        return copy;
      };
      return {
        ...prev,
        customTextModules: nextCustom,
        lpModuleOrder: normalizeLpModuleOrder(
          (prev.lpModuleOrder ?? []).filter((id) => id !== targetId),
          nextCustom
        ),
        cdModuleOrder: normalizeCdModuleOrder(
          (prev.cdModuleOrder ?? []).filter((id) => id !== targetId),
          nextCustom
        ),
        lpHiddenModules: (prev.lpHiddenModules ?? []).filter((id) => id !== targetId),
        cdHiddenModules: (prev.cdHiddenModules ?? []).filter((id) => id !== targetId),
        moduleFonts: omitKey(prev.moduleFonts),
        moduleFontSizes: omitKey(prev.moduleFontSizes),
        moduleTextAligns: omitKey(prev.moduleTextAligns),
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
        className="flex w-full items-center justify-between text-left group cursor-pointer pt-4 pb-3"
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
    <div className="flex flex-col">
      {/* Streaming / Discogs Link Parser Bar */}
      <div className="space-y-2.5 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h3 className="text-xs font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
            流媒体 / 唱片链接解析导入
          </h3>
          <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            Apple Music · Spotify · Deezer · Bandcamp · MusicBrainz · Discogs
          </span>
        </div>

        <form onSubmit={handleParseSubmit} className="am-glass-input-group w-full">
          <div className="relative flex min-w-0 flex-1 items-center">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D]" />
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="粘贴专辑或播放列表链接（Apple Music / Spotify / Deezer 等）"
              className="h-full w-full min-w-0 border-0 bg-transparent pr-8 pl-8.5 text-xs text-[#1D1D1F] outline-none placeholder:text-[#86868B] dark:text-[#F5F5F7] dark:placeholder:text-[#636366]"
            />
            {linkUrl && (
              <button
                type="button"
                aria-label="清空链接"
                onClick={() => setLinkUrl("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-0.5 text-[#86868B] hover:bg-black/5 hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={resolving || !linkUrl.trim()}
            className="am-glass-input-group-btn shrink-0 gap-1.5 px-3.5 text-xs font-semibold disabled:opacity-45 whitespace-nowrap"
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

        <div data-tour="format-switch" className="w-full pt-1">
          <FluidSegmentedControl
            ariaLabel="卡片制式切换"
            shape="rounded"
            layout="equal"
            size="md"
            value={studioFormat}
            onChange={(nextFmt) => onFormatChange(nextFmt)}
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
      </div>

      {/* 1. Album Basic Info */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader("visual", "专辑基本信息")}
        <CollapsibleSection isOpen={!collapsed["visual"]}>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              流派 / 风格
            </span>
            <input
              type="text"
              value={card.genre}
              onChange={(e) => setField("genre", e.target.value)}
              placeholder="Jazz / Bop"
              className="am-glass-input h-9 w-full rounded-xl px-3.5 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              专辑名称
            </span>
            <GlassTextarea
              rows={1}
              value={card.title}
              onChange={(e) => setField("title", e.target.value)}
              placeholder="Blowin' the Blues Away（回车可换行）"
              className="am-glass-input w-full rounded-xl px-3.5 py-[7px] pr-6 text-sm leading-5"
            />
          </label>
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
        </div>
        </CollapsibleSection>
      </div>

      {/* Standalone Album Cover Settings Module (Visibility + Upload + Corner Radius) */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader(
          isCd ? "cdCover" : "lpCover",
          isCd ? "CD 专辑封面" : "LP 专辑封面",
          isCd ? "CD 专用" : "LP 专用"
        )}
        <CollapsibleSection isOpen={!collapsed[isCd ? "cdCover" : "lpCover"]}>
        <div className="space-y-3.5">
          <div>
            <button
              type="button"
              role="switch"
              aria-checked={showMainCover}
              onClick={() =>
                setField(isCd ? "showCdCover" : "showLpCover", !showMainCover)
              }
              className="flex w-full cursor-pointer items-center justify-between gap-3 py-1 text-left text-xs text-[#3A3A3C] dark:text-[#D1D1D6]"
            >
              <span>是否显示专辑封面（关闭后封面隐藏，下方文字组件将自动上移以容纳更多内容）</span>
              <GlassSwitchKnobTrack checked={showMainCover} />
            </button>
          </div>

          <div>
            <CoverUploadPanel
              compact
              currentCoverUrl={card.coverUrl}
              onSelectCover={(url) => setField("coverUrl", url)}
            />
          </div>

          <div className="border-t border-black/[0.06] pt-3.5 dark:border-white/[0.08]">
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
        </CollapsibleSection>
      </div>

      {/* Text Module Order & Visibility (LP & CD) */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader(
          isCd ? "cdDisplay" : "lpDisplay",
          isCd ? "CD 文字模块排序" : "LP 文字模块排序",
          isCd ? "CD 专用" : "LP 专用"
        )}
        <CollapsibleSection isOpen={!collapsed[isCd ? "cdDisplay" : "lpDisplay"]}>
        <div>
          <div className="mb-2 text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
            文字模块显示顺序（直接上下拖拽行进行排序）
          </div>
          <FluidModuleOrderList
            items={activeModules
              .filter(
                (modId) =>
                  !isCustomTextModuleId(modId) || checkModuleHasContent(modId)
              )
              .map((modId) => {
                const hasContent = checkModuleHasContent(modId);
                return {
                  id: modId,
                  label: getCardTextModuleLabel(card, modId),
                  hasContent,
                  isVisible: hasContent && !hiddenActiveModules.includes(modId),
                };
              })}
            onReorder={(next) => {
              const hiddenEmptyCustom = activeModules.filter(
                (modId) =>
                  isCustomTextModuleId(modId) && !checkModuleHasContent(modId)
              );
              setField(isCd ? "cdModuleOrder" : "lpModuleOrder", [
                ...next,
                ...hiddenEmptyCustom,
              ]);
            }}
            onToggleVisibility={toggleModuleVisibility}
          />
        </div>
        </CollapsibleSection>
      </div>

      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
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

          <div className="pt-1">
            <div className="am-glass-input-group w-full">
              <input
                type="text"
                value={moreAlbumUrl}
                onChange={(e) => setMoreAlbumUrl(e.target.value)}
                placeholder="粘贴图片链接或 Apple Music / Spotify 专辑链接自动提取封面"
                className="h-full min-w-0 flex-1 border-0 bg-transparent px-3 text-xs text-[#1D1D1F] outline-none placeholder:text-[#86868B] dark:text-[#F5F5F7] dark:placeholder:text-[#636366]"
                onKeyDown={async (e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const val = moreAlbumUrl.trim();
                    const nextIdx = findNextEmptyMoreAlbumSlot();
                    if (!val || nextIdx === -1) return;
                    setMoreAlbumUrl("");
                    await handleResolveAlbumUrlToSlot(val, nextIdx);
                  }
                }}
              />
              <button
                type="button"
                disabled={resolvingAlbumUrl || filledMoreAlbumsCount >= 8 || !moreAlbumUrl.trim()}
                onClick={async () => {
                  const val = moreAlbumUrl.trim();
                  const nextIdx = findNextEmptyMoreAlbumSlot();
                  if (val && nextIdx !== -1) {
                    setMoreAlbumUrl("");
                    await handleResolveAlbumUrlToSlot(val, nextIdx);
                  }
                }}
                className="am-glass-input-group-btn shrink-0 px-3.5 text-xs font-semibold disabled:opacity-45 whitespace-nowrap"
              >
                {resolvingAlbumUrl ? "解析中..." : "解析添加"}
              </button>
            </div>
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
                  className="am-glass-btn inline-flex h-9 shrink-0 items-center justify-center rounded-full px-3 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white whitespace-nowrap"
                >
                  默认
                </button>
              )}
            </div>
          </div>
        </div>
        </CollapsibleSection>
      </div>

      {/* 2. Pressing Info */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader("personnel", "版本信息")}
        <CollapsibleSection isOpen={!collapsed["personnel"]}>
        <div className="space-y-3">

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
                className="am-glass-input h-9 w-full rounded-xl px-3 text-sm"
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
                className="am-glass-input h-9 w-full rounded-xl px-3 text-sm tabular-nums"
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
                className="am-glass-input h-9 w-full rounded-xl px-3 text-sm"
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
                className="am-glass-input h-9 w-full rounded-xl px-3 text-sm"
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
                className="am-glass-input h-9 w-full rounded-xl px-3 text-sm tabular-nums"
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
                className="am-glass-input h-9 w-full rounded-xl px-3 text-sm"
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
              className="am-glass-input h-9 w-full rounded-xl px-3.5 text-sm font-mono"
            />
          </label>
        </div>
        </CollapsibleSection>
      </div>

      {/* AI 一键填写（位于「导语与版本信息」上方，支持 DeepSeek 及第三方 OpenAI 兼容模型） */}
      <div className="border-t border-black/[0.06] py-3.5 dark:border-white/[0.08]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#1D1D1F] dark:text-[#F5F5F7]" />
              <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                AI 智能填写文案
              </span>
              <span className="rounded-md bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-[#6E6E73] dark:bg-white/[0.1] dark:text-[#98989D]">
                {activeAiModel || "AI"}
              </span>
            </div>
            <button
              type="button"
              disabled={aiFilling}
              onClick={() => void handleAiAutofill()}
              className="am-glass-btn-contrast inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium disabled:opacity-50 whitespace-nowrap"
            >
              {aiFilling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{aiFilling ? "AI 生成中..." : "AI 一键填写"}</span>
            </button>
          </div>

          <p className="text-[11px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
            依据上方专辑与版次信息自动补全下方“导语与版本信息”、“奖项/评价”、“曲目列表”、“音乐特性与背景”、“封面美学与视觉解析”模块，填入后可自由修改。 - AI生成内容仅供参考，请核对后使用。
          </p>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#3A3A3C] select-none dark:text-[#D1D1D6]">
              <input
                type="checkbox"
                checked={aiUseVision}
                onChange={(e) => setAiUseVision(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#1D1D1F] dark:accent-white"
              />
              <span>结合封面识图</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#3A3A3C] select-none dark:text-[#D1D1D6]">
              <input
                type="checkbox"
                checked={aiOverwrite}
                onChange={(e) => setAiOverwrite(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#1D1D1F] dark:accent-white"
              />
              <span>覆盖已填内容（默认仅补全空白或示例文本）</span>
            </label>
          </div>

          {aiNotice && (
            <div
              className={`rounded-xl px-3 py-2 text-[11px] leading-relaxed ${
                aiNotice.type === "success"
                  ? "border border-[#34C759]/30 bg-[#34C759]/10 text-[#1E7E34] dark:text-[#6EE7B7]"
                  : "border border-[#FF9F0A]/30 bg-[#FF9F0A]/10 text-[#995C00] dark:border-[#FFD60A]/25 dark:bg-[#FFD60A]/10 dark:text-[#FFD60A]"
              }`}
            >
              {aiNotice.text}
            </div>
          )}
        </div>
      </div>

      {/* 4. Tagline & Edition Text */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader("texts", "导语与版本信息")}
        <CollapsibleSection isOpen={!collapsed["texts"]}>
        <div className="space-y-4">
          <div className="space-y-2">
            {communitySourceEntry && (
              <CommunityFieldSelector
                sourceEntry={communitySourceEntry}
                category="tagline"
                categoryLabel="导语摘要"
                supplements={communitySupplements}
                currentText={card.tagline}
                onChangeText={(nextText) => setField("tagline", nextText)}
                currentUser={currentUser}
                onOpenCommunityDetail={onOpenCommunityDetail}
              />
            )}
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                {communitySourceEntry
                  ? "一语定调（勾选上方社区词条自动填入，可直接编辑与调整顺序）"
                  : "一语定调"}
              </span>
              <GlassTextarea
                rows={2}
                value={card.tagline}
                onChange={(e) => setField("tagline", e.target.value)}
                placeholder="华丽流畅的硬波普爵士杰作，Horace Silver 的标志性钢琴律动。"
                className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
              />
            </label>
          </div>

          <div className="space-y-2">
            {communitySourceEntry && (
              <CommunityFieldSelector
                sourceEntry={communitySourceEntry}
                category="editionInfo"
                categoryLabel="版本说明"
                supplements={communitySupplements}
                currentText={card.editionInfo}
                onChangeText={(nextText) => setField("editionInfo", nextText)}
                currentUser={currentUser}
                onOpenCommunityDetail={onOpenCommunityDetail}
              />
            )}
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                {communitySourceEntry
                  ? "版本信息（勾选上方社区词条自动填入，可直接编辑与调整段落顺序）"
                  : "版本信息（压片工艺、母带重刻或装帧说明）"}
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
        </div>
        </CollapsibleSection>
      </div>

      {/* 5. Awards & Reviews */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader(
          "awards",
          "奖项 / 评价",
          `${resolveEffectiveAwards(card).length}`
        )}
        <CollapsibleSection isOpen={!collapsed["awards"]}>
        <div className="space-y-2.5">
          {communitySourceEntry && (
            <CommunityFieldSelector
              sourceEntry={communitySourceEntry}
              category="awards"
              categoryLabel="奖项 / 评价"
              supplements={communitySupplements}
              currentText={card.awardsAndReviews.join("\n")}
              onChangeText={(nextText) =>
                setField("awardsAndReviews", nextText ? nextText.split("\n") : [])
              }
              currentUser={currentUser}
              onOpenCommunityDetail={onOpenCommunityDetail}
            />
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              媒体评分与权威乐评简短引语
            </span>
            <GlassTextarea
              rows={3}
              value={card.awardsAndReviews.join("\n")}
              onChange={(e) => setField("awardsAndReviews", e.target.value.split("\n"))}
              placeholder={"AllMusic 五星最高评价\n企鹅爵士导聆三星（按回车换行自动新增下一条）"}
              className="am-glass-input w-full rounded-xl px-3.5 py-2 text-xs leading-relaxed"
            />
          </label>
        </div>
        </CollapsibleSection>
      </div>

      {/* 6. Tracklist */}
      {(() => {
        const isCdByDiscBulkMode =
          isCd && resolveCdTrackDisplayMode(card) === "by-disc" && bulkTracksMode;
        const cdDiscBuckets = isCdByDiscBulkMode
          ? parseCdDiscEditorBuckets(card.tracklist)
          : [];
        const visibleTrackCount = card.tracklist.filter(
          (t) => t.trim().length > 0 && !isCdStandaloneDiscHeader(t)
        ).length;

        return (
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader("tracks", "曲目列表", `${visibleTrackCount}`)}
        <CollapsibleSection isOpen={!collapsed["tracks"]}>
        <div className="space-y-3">
          {!isCd ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <span className="mb-1 block text-[11px] font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  LP 曲目排列方式
                </span>
                <FluidSegmentedControl<LpTrackDisplayMode>
                  ariaLabel="LP 曲目排列方式"
                  shape="rounded"
                  layout="equal"
                  size="md"
                  value={resolveLpTrackDisplayMode(card)}
                  onChange={(val) => setField("lpTrackDisplayMode", val)}
                  options={[
                    { value: "sequential", label: "按专辑顺序" },
                    { value: "by-side", label: "按 ABCD 面分列" },
                  ]}
                />
              </div>
              <div>
                <span className="mb-1 block text-[11px] font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  LP 每行显示数（长歌名自动换行）
                </span>
                <FluidSegmentedControl<"1" | "2">
                  ariaLabel="LP 曲目每行显示数"
                  shape="rounded"
                  layout="equal"
                  size="md"
                  value={String(resolveLpTrackColumns(card, card.tracklist.length)) as "1" | "2"}
                  onChange={(val) => setField("lpTrackColumns", val === "1" ? 1 : 2)}
                  options={[
                    { value: "1", label: "单行一首" },
                    { value: "2", label: "一行两首" },
                  ]}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <span className="mb-1 block text-[11px] font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  CD 曲目排列方式
                </span>
                <FluidSegmentedControl<CdTrackDisplayMode>
                  ariaLabel="CD 曲目排列方式"
                  shape="rounded"
                  layout="equal"
                  size="md"
                  value={resolveCdTrackDisplayMode(card)}
                  onChange={(val) => setField("cdTrackDisplayMode", val)}
                  options={[
                    { value: "sequential", label: "按专辑顺序" },
                    { value: "by-disc", label: "按 Disc 分碟" },
                  ]}
                />
              </div>
              <div>
                <span className="mb-1 block text-[11px] font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  CD 每行显示数（长歌名自动换行）
                </span>
                <FluidSegmentedControl<"1" | "2">
                  ariaLabel="CD 曲目每行显示数"
                  shape="rounded"
                  layout="equal"
                  size="md"
                  value={String(resolveCdTrackColumns(card)) as "1" | "2"}
                  onChange={(val) => setField("cdTrackColumns", val === "1" ? 1 : 2)}
                  options={[
                    { value: "1", label: "单行一首" },
                    { value: "2", label: "一行两首" },
                  ]}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">
              {isCd
                ? "音轨曲目名称（支持按 Disc 分碟与一键批量粘贴）"
                : "A/B面或音轨曲目名称（支持一键批量粘贴解析）"}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (bulkTracksMode) {
                    const cleaned = card.tracklist.map((s) => s.trim()).filter(Boolean);
                    if (cleaned.length !== card.tracklist.length) {
                      setField("tracklist", cleaned);
                    }
                  }
                  setBulkTracksMode((v) => !v);
                }}
                className={`inline-flex h-9 items-center rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  bulkTracksMode ? "am-glass-btn-contrast" : "am-glass-btn"
                }`}
              >
                {bulkTracksMode ? "切换单条模式" : "批量粘贴曲目"}
              </button>
              {isCdByDiscBulkMode ? (
                <button
                  type="button"
                  onClick={() => {
                    const nextBuckets = [
                      ...cdDiscBuckets,
                      { discNumber: cdDiscBuckets.length + 1, lines: [""] },
                    ];
                    setField("tracklist", serializeCdDiscEditorBuckets(nextBuckets));
                  }}
                  className="am-glass-btn inline-flex h-9 items-center gap-1 rounded-full px-3 text-xs font-medium whitespace-nowrap"
                >
                  <Plus className="h-3 w-3" />
                  <span>添加碟片</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setField("tracklist", [...card.tracklist, ""])}
                  className="am-glass-btn inline-flex h-9 items-center gap-1 rounded-full px-3 text-xs font-medium whitespace-nowrap"
                >
                  <Plus className="h-3 w-3" />
                  <span>添加单曲</span>
                </button>
              )}
            </div>
          </div>

          {onResolveTracksOnly && (
            <div className="am-glass-input-group w-full">
              <input
                type="text"
                value={trackLinkUrl}
                onChange={(e) => setTrackLinkUrl(e.target.value)}
                placeholder="粘贴专辑链接自动提取完整曲目列表"
                className="h-full min-w-0 flex-1 border-0 bg-transparent px-3 text-xs text-[#1D1D1F] outline-none placeholder:text-[#86868B] dark:text-[#F5F5F7] dark:placeholder:text-[#636366]"
              />
              <button
                type="button"
                disabled={resolvingTracks || !trackLinkUrl.trim()}
                onClick={() => void handleParseTracksSubmit()}
                className="am-glass-input-group-btn shrink-0 gap-1.5 px-3.5 text-xs font-semibold disabled:opacity-45 whitespace-nowrap"
              >
                {resolvingTracks && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{resolvingTracks ? "提取中..." : "提取曲目"}</span>
              </button>
            </div>
          )}

          {trackLinkError && (
            <div className="rounded-xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/10 px-3 py-2 text-xs text-[#995C00]">
              {trackLinkError}
            </div>
          )}

          {bulkTracksMode ? (
            isCdByDiscBulkMode ? (
              <div className="space-y-3">
                {cdDiscBuckets.map((disc, discIdx) => (
                  <div key={`cd-disc-${disc.discNumber}`} className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#3A3A3C] dark:text-[#D1D1D6]">
                        Disc {disc.discNumber}
                      </span>
                      {cdDiscBuckets.length > 1 && (
                        <button
                          type="button"
                          aria-label={`删除 Disc ${disc.discNumber}`}
                          onClick={() => {
                            const nextBuckets = cdDiscBuckets.filter(
                              (_, i) => i !== discIdx
                            );
                            setField(
                              "tracklist",
                              serializeCdDiscEditorBuckets(nextBuckets)
                            );
                          }}
                          className="am-glass-btn inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#6E6E73] transition-colors hover:text-[#FF3B30] dark:text-[#98989D] dark:hover:text-[#FF453A]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <GlassTextarea
                      rows={1}
                      value={disc.lines.join("\n")}
                      onChange={(e) => {
                        const nextBuckets = cdDiscBuckets.map((b, i) =>
                          i === discIdx
                            ? { ...b, lines: e.target.value.split("\n") }
                            : b
                        );
                        setField(
                          "tracklist",
                          serializeCdDiscEditorBuckets(nextBuckets)
                        );
                      }}
                      placeholder={`输入 Disc ${disc.discNumber} 曲目（每行一首，按回车换行）`}
                      className="am-glass-input w-full rounded-xl px-3 py-2 text-xs font-mono leading-relaxed"
                    />
                  </div>
                ))}
                <span className="block text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  每行输入一首曲目，按回车换行，点击上方“添加碟片”可继续新增 Disc 文本框。
                </span>
              </div>
            ) : (
              <label className="block">
                <GlassTextarea
                  rows={6}
                  value={card.tracklist.join("\n")}
                  onChange={(e) => setField("tracklist", e.target.value.split("\n"))}
                  placeholder={
                    isCd
                      ? "1. Track One\n2. Track Two\n3. Track Three\n4. Track Four"
                      : "A1. Blowin' the Blues Away\nA2. The Stinger\nB1. Sister Sadie\nB2. Peace"
                  }
                  className="am-glass-input w-full rounded-xl p-3 text-xs font-mono"
                />
                <span className="mt-1 block text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  每行输入一首曲目，按回车换行，支持自动排版换行。
                </span>
              </label>
            )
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
                    className="am-glass-input h-9 min-w-0 flex-1 rounded-xl px-3 text-xs font-mono"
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
                    className="am-glass-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#FF3B30] hover:bg-[#FF3B30]/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        </CollapsibleSection>
      </div>
        );
      })()}

      {/* 7. Musical Characteristics */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader(
          "chars",
          "音乐特性与背景",
          `${resolveEffectiveCharacteristics(card).length}`
        )}
        <CollapsibleSection isOpen={!collapsed["chars"]}>
        <div className="space-y-2.5">
          {communitySourceEntry && (
            <CommunityFieldSelector
              sourceEntry={communitySourceEntry}
              category="characteristics"
              categoryLabel="音乐特性"
              supplements={communitySupplements}
              currentText={card.musicalCharacteristics.join("\n")}
              onChangeText={(nextText) =>
                setField(
                  "musicalCharacteristics",
                  nextText ? nextText.split("\n") : []
                )
              }
              currentUser={currentUser}
              onOpenCommunityDetail={onOpenCommunityDetail}
            />
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              专辑创作背景、录音花絮与旋律风格段落（回车换行自动识别为一个段落，支持自由编辑排序）
            </span>
            <GlassTextarea
              rows={4}
              value={card.musicalCharacteristics.join("\n")}
              onChange={(e) =>
                setField("musicalCharacteristics", e.target.value.split("\n"))
              }
              placeholder={"在此输入详细的音乐风格特征与历史评价...\n按回车换行即可自动分出下一个独立段落"}
              className="am-glass-input w-full rounded-xl px-3.5 py-2 text-xs leading-relaxed"
            />
          </label>
        </div>
        </CollapsibleSection>
      </div>

      {/* 8. Cover Credits & Notes */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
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
                className="am-glass-input h-9 w-full rounded-xl px-3 text-xs"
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
                className="am-glass-input h-9 w-full rounded-xl px-3 text-xs"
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
                className="am-glass-input h-9 w-full rounded-xl px-3 text-xs"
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
      </div>

      {/* 8.5 Custom Text Modules (Private: local & personal cloud only, never uploaded to community) */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader(
          "customModules",
          "自定义文本模块",
          customTextModules.length > 0
            ? `已添加 ${customTextModules.length} 个`
            : "不上传社区"
        )}
        <CollapsibleSection isOpen={!collapsed["customModules"]}>
          <div className="space-y-3">
            {customTextModules.length > 0 && (
              <div className="space-y-3.5">
                {customTextModules.map((mod, idx) => {
                  const displayTitle = mod.title.trim() || `自定义模块 ${idx + 1}`;
                  return (
                    <div
                      key={mod.id}
                      className={
                        idx > 0
                          ? "space-y-2.5 border-t border-black/[0.06] pt-3.5 dark:border-white/[0.08]"
                          : "space-y-2.5"
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                          模块标题（#{idx + 1}）
                        </span>
                        <button
                          type="button"
                          onClick={() => removeCustomTextModule(mod.id)}
                          aria-label={`删除 ${displayTitle}`}
                          title="删除此自定义模块"
                          className="am-glass-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#FF3B30] hover:bg-[#FF3B30]/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={mod.title}
                        onChange={(e) =>
                          updateCustomTextModule(mod.id, { title: e.target.value })
                        }
                        placeholder="例如：私藏听感笔记 / 购买回忆 / 专辑背景补充"
                        className="am-glass-input h-9 w-full rounded-xl px-3 text-xs"
                      />

                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                          模块内容
                        </span>
                        <GlassTextarea
                          rows={3}
                          value={mod.content}
                          onChange={(e) =>
                            updateCustomTextModule(mod.id, { content: e.target.value })
                          }
                          placeholder="输入想要展示在卡片正文中的自定义文字，支持多行分段..."
                          className="am-glass-input w-full rounded-xl px-3.5 py-2 text-xs"
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={addCustomTextModule}
              className="am-glass-btn inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>添加自定义文本模块</span>
            </button>

            <p className="text-[11px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
              可添加多个自定义模块，填写标题与内容后会自动加入卡片并显示在「文字模块排序」中。此类模块仅保存在本地及您的个人「我的制作」数据中，不会上传至社区。
            </p>
          </div>
        </CollapsibleSection>
      </div>

      {/* 8.8 Purchase Log & Condition */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader("purchase", "购入信息与唱片成色")}
        <CollapsibleSection isOpen={!collapsed["purchase"]}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                购买渠道
              </span>
              <input
                type="text"
                value={card.purchaseChannel}
                onChange={(e) => setField("purchaseChannel", e.target.value)}
                placeholder="Discogs / 实体唱片店"
                className="am-glass-input h-9 w-full rounded-xl px-3 text-sm"
              />
            </label>
            <PurchaseDateField
              value={card.purchaseDate}
              onChange={(next) => setField("purchaseDate", next)}
            />
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                购入金额
              </span>
              <input
                type="text"
                value={card.purchasePrice}
                onChange={(e) => setField("purchasePrice", e.target.value)}
                placeholder="¥ 285"
                className="am-glass-input h-9 w-full rounded-xl px-3 text-sm tabular-nums"
              />
            </label>
            <div>
              <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                唱片成色（显示于背面）
              </span>
              <AppleGlassSelect<string>
                ariaLabel="选择唱片成色评级"
                value={(card.recordGrade ?? "").trim() || "__none__"}
                onChange={(val) =>
                  setField("recordGrade", val === "__none__" ? "" : val)
                }
                options={[
                  {
                    value: "__none__",
                    label: "不显示（未评级）",
                  },
                  ...(isCd ? CD_RECORD_GRADE_OPTIONS : LP_RECORD_GRADE_OPTIONS),
                ]}
              />
            </div>
          </div>
        </div>
        </CollapsibleSection>
      </div>

      {/* 9. Paper, Size & Print Settings */}
      <div className="border-t border-black/[0.06] dark:border-white/[0.08]">
        {renderSectionHeader("printSettings", "纸张与尺寸")}
        <CollapsibleSection isOpen={!collapsed["printSettings"]}>
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                顶部色彩条
              </span>
              <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
                <label className="am-glass-btn relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-[11px] font-medium whitespace-nowrap">
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/25"
                    style={{ backgroundColor: effectiveBarHex }}
                  />
                  <span className="font-mono text-[11px] tabular-nums">{effectiveBarHex}</span>
                  <input
                    type="color"
                    value={effectiveBarHex}
                    onChange={(e) => setField("customBarColor", e.target.value.toUpperCase())}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>

                {displayCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setEyedropperOpen((v) => !v)}
                    className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      eyedropperOpen
                        ? "am-glass-btn-contrast"
                        : "am-glass-btn"
                    }`}
                  >
                    <Pipette className="h-3.5 w-3.5 shrink-0" />
                    <span>封面上取色</span>
                  </button>
                )}

                {customBarHex && (
                  <button
                    type="button"
                    onClick={() => setField("customBarColor", "")}
                    title="恢复自动"
                    aria-label="恢复自动"
                    className="am-glass-btn inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#6E6E73] transition-colors hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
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
                      <span>在下方封面图上点击或拖拽松手即可取色</span>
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
                          if (pickingDragRef.current) {
                            sampleCanvasAtPointer(e, true);
                          }
                          pickingDragRef.current = false;
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                          setHoverSample(null);
                          setEyedropperOpen(false);
                        }}
                        onPointerCancel={(e) => {
                          pickingDragRef.current = false;
                          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          }
                          setHoverSample(null);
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
                  value={card.cdPrintSize ?? "cd-50x124"}
                  onChange={handleCdPrintSizeChange}
                  options={(Object.keys(CD_PRINT_SIZE_OPTIONS) as CdPrintSize[]).map((k) => ({
                    value: k,
                    label: CD_PRINT_SIZE_OPTIONS[k].label,
                  }))}
                />
              </div>
            ) : (
              <div>
                <span className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  LP 物理打印尺寸
                </span>
                <AppleGlassSelect<PrintSize>
                  ariaLabel="LP 物理打印尺寸"
                  menuPlacement="top"
                  value={card.printSize}
                  onChange={handlePrintSizeChange}
                  options={(Object.keys(PRINT_SIZE_OPTIONS) as PrintSize[]).map((k) => ({
                    value: k,
                    label: PRINT_SIZE_OPTIONS[k].label,
                  }))}
                />
              </div>
            )}
          </div>

          <AnimatePresence initial={false}>
            {isCustomSize && (
              <motion.div
                key="custom-card-size-panel"
                initial={{ height: 0, opacity: 0 }}
                animate={{
                  height: "auto",
                  opacity: 1,
                  transition: {
                    height: { type: "spring", stiffness: 360, damping: 28, mass: 0.78 },
                    opacity: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
                  },
                }}
                exit={{
                  height: 0,
                  opacity: 0,
                  transition: {
                    height: { type: "spring", stiffness: 420, damping: 36, mass: 0.7 },
                    opacity: { duration: 0.14, ease: "easeOut" },
                  },
                }}
                className="-mx-1 overflow-hidden px-1"
              >
                <div className="space-y-3 pt-1 pb-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                      自定义主卡尺寸（A4 高度上限 {MAX_CARD_TOTAL_HEIGHT_MM} mm）
                    </span>
                    <span className="font-mono text-[11px] font-medium text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      总高 {formatMmDisplay(totalCardHeightMm)} mm · 冗余{" "}
                      {formatMmDisplay(a4MarginRemainingMm)} mm
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                          主卡宽度（同步背卡高）
                        </span>
                        <MmNumberInput
                          ariaLabel="自定义主卡宽度"
                          value={effectiveDims.widthMm}
                          min={customBounds.minWidthMm}
                          max={maxAllowedCustomWidth}
                          onCommit={(nextW) =>
                            updateCustomCardSize(nextW, effectiveDims.frontHeightMm)
                          }
                        />
                      </div>
                      <input
                        type="range"
                        aria-label="自定义主卡宽度滑块"
                        min={customBounds.minWidthMm}
                        max={maxAllowedCustomWidth}
                        step={0.5}
                        value={effectiveDims.widthMm}
                        onChange={(e) =>
                          updateCustomCardSize(
                            Number(e.target.value),
                            effectiveDims.frontHeightMm
                          )
                        }
                        style={
                          {
                            "--range-pct": `${
                              maxAllowedCustomWidth > customBounds.minWidthMm
                                ? ((effectiveDims.widthMm - customBounds.minWidthMm) /
                                    (maxAllowedCustomWidth - customBounds.minWidthMm)) *
                                  100
                                : 0
                            }%`,
                          } as React.CSSProperties
                        }
                        className="w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                          主卡高度（上限 {formatMmDisplay(maxAllowedCustomFront)} mm）
                        </span>
                        <MmNumberInput
                          ariaLabel="自定义主卡高度"
                          value={effectiveDims.frontHeightMm}
                          min={customBounds.minFrontHeightMm}
                          max={maxAllowedCustomFront}
                          onCommit={(nextH) =>
                            updateCustomCardSize(effectiveDims.widthMm, nextH)
                          }
                        />
                      </div>
                      <input
                        type="range"
                        aria-label="自定义主卡高度滑块"
                        min={customBounds.minFrontHeightMm}
                        max={maxAllowedCustomFront}
                        step={0.5}
                        value={effectiveDims.frontHeightMm}
                        onChange={(e) =>
                          updateCustomCardSize(
                            effectiveDims.widthMm,
                            Number(e.target.value)
                          )
                        }
                        style={
                          {
                            "--range-pct": `${
                              maxAllowedCustomFront > customBounds.minFrontHeightMm
                                ? ((effectiveDims.frontHeightMm -
                                    customBounds.minFrontHeightMm) /
                                    (maxAllowedCustomFront -
                                      customBounds.minFrontHeightMm)) *
                                  100
                                : 0
                            }%`,
                          } as React.CSSProperties
                        }
                        className="w-full cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="text-[11px] leading-relaxed text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                    主卡 {formatMmDisplay(effectiveDims.frontHeightMm)} mm + 折脊{" "}
                    {formatMmDisplay(activeSpineMm)} mm + 背卡{" "}
                    {formatMmDisplay(effectiveDims.backHeightMm)} mm = 总高{" "}
                    {formatMmDisplay(totalCardHeightMm)} mm（至少保留 5 mm 空白冗余）
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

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
                onChange={(val) => updateCdSpineThickness(Number(val))}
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
                  onChange={(e) => updateCdSpineThickness(Number(e.target.value))}
                  style={{ "--range-pct": `${((cdSpineMm - 4) / (28 - 4)) * 100}%` } as React.CSSProperties}
                  className="w-full cursor-pointer"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                  翻折处厚度预设
                  <span className="hidden sm:inline">（适配多张 LP 外盒，0mm 为标准对折）</span>
                </span>
                <span className="shrink-0 font-mono text-xs font-semibold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                  {lpSpineMm === 0 ? (
                    <>
                      0 mm<span className="hidden sm:inline">（对折）</span>
                    </>
                  ) : (
                    `${lpSpineMm} mm`
                  )}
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
                onChange={(val) => updateLpSpineThickness(Number(val))}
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
                  onChange={(e) => updateLpSpineThickness(Number(e.target.value))}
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
    </div>
  );
};
