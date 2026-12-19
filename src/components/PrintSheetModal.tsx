import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Download,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { type VinylCardData } from "../types/card";
import {
  DEFAULT_COVER_PLACEHOLDER_URL,
  handleCoverImageError,
  resolveDisplayCoverUrl,
  VinylCard,
} from "./VinylCard";
import { AppleGlassSelect, type AppleGlassSelectOption } from "./AppleGlassSelect";
import {
  packCardsOnSheet,
  type SheetCardSlotConfig,
  type SheetItemInput,
  type SheetOrientation,
} from "../utils/sheetLayout";
import { FluidSegmentedControl } from "./FluidSegmentedControl";
import {
  getFolderExportEnvironmentStatus,
  getSavedExportRootLabel,
  pickExportRootDirectory,
} from "../utils/exportFolderSaver";

const EXPORT_WIDTH_OPTIONS: Array<AppleGlassSelectOption<number>> = [
  {
    value: 2480,
    label: "2480px（300DPI）",
  },
  {
    value: 3000,
    label: "3000px（360DPI）",
  },
  {
    value: 4200,
    label: "4200px（500DPI）",
  },
];

interface PrintSheetModalProps {
  open: boolean;
  onClose: () => void;
  card: VinylCardData;
  otherFormatCard?: VinylCardData;
  savedCards: VinylCardData[];
  sheetItems: SheetCardSlotConfig[];
  onSheetItemsChange: (items: SheetCardSlotConfig[]) => void;
  orientation: SheetOrientation;
  onOrientationChange: (orientation: SheetOrientation) => void;
  pngWithA4Border: boolean;
  onPngWithA4BorderChange: (withBorder: boolean) => void;
  onShowNotice: (type: "info" | "error" | "success", message: string) => void;
  exportWidth: number;
  onExportWidthChange: (width: number) => void;
  onExportPng: () => Promise<void>;
  onExportPdf: () => Promise<void>;
}

const SHEET_PX_PER_MM = 2; // 210x297mm -> 420x594px (or 594x420px in landscape)

export const PrintSheetModal: React.FC<PrintSheetModalProps> = ({
  open,
  onClose,
  card,
  otherFormatCard,
  savedCards,
  sheetItems,
  onSheetItemsChange,
  orientation,
  onOrientationChange,
  pngWithA4Border,
  onPngWithA4BorderChange,
  onShowNotice,
  exportWidth,
  onExportWidthChange,
  onExportPng,
  onExportPdf,
}) => {
  const [exportingPng, setExportingPng] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportRootLabel, setExportRootLabel] = useState("");
  const folderEnvStatus = useMemo(() => getFolderExportEnvironmentStatus(), []);
  const folderExportSupported = folderEnvStatus === "supported";

  useEffect(() => {
    if (!open || !folderExportSupported) return;
    let active = true;
    void getSavedExportRootLabel().then((label) => {
      if (active) setExportRootLabel(label);
    });
    return () => {
      active = false;
    };
  }, [open, folderExportSupported]);

  const handlePickExportFolder = async () => {
    if (folderEnvStatus === "iframe") {
      onShowNotice(
        "info",
        "当前处于嵌入式预览窗口，浏览器禁止直接选择本地文件夹；请在新标签页打开独立页面，或在部署站点（Chrome / Edge）中使用自动归档至 VinylCard/{PNG,PDF,JSON}。"
      );
      return;
    }
    if (folderEnvStatus === "unsupported") {
      onShowNotice(
        "info",
        "当前浏览器不支持自动创建本地文件夹，导出时将自动走普通下载（推荐使用桌面版 Chrome / Edge）。"
      );
      return;
    }
    const result = await pickExportRootDirectory();
    if (result.ok) {
      setExportRootLabel(result.pathLabel);
      onShowNotice(
        "success",
        `已绑定导出目录：${result.pathLabel}（自动归档至 PNG / PDF / JSON 子文件夹）`
      );
    } else if (!result.cancelled && result.error) {
      onShowNotice("error", result.error);
    }
  };
  const [draggingPoolCardId, setDraggingPoolCardId] = useState<string | null>(null);
  const [draggingSlotUid, setDraggingSlotUid] = useState<string | null>(null);
  const [dragOverSheet, setDragOverSheet] = useState(false);
  const [dragOverSlotUid, setDragOverSlotUid] = useState<string | null>(null);
  const [isDraggingOutsidePaper, setIsDraggingOutsidePaper] = useState(false);
  const sheetViewportRef = useRef<HTMLDivElement | null>(null);
  const [sheetViewportWidth, setSheetViewportWidth] = useState<number>(0);

  useEffect(() => {
    if (!open) return;
    const el = sheetViewportRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = el.getBoundingClientRect().width;
      if (next > 0) setSheetViewportWidth(next);
    };
    updateWidth();
    const rafId = window.requestAnimationFrame(updateWidth);
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    window.addEventListener("resize", updateWidth);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("resize", updateWidth);
    };
  }, [open, orientation]);

  // Selectable pool strictly reflects savedCards (我的卡片), deduplicated by id
  const { cardPool, cardPoolMap, resolveCardMap } = useMemo(() => {
    const poolMap = new Map<string, VinylCardData>();
    savedCards.forEach((c) => {
      if (!poolMap.has(c.id)) {
        poolMap.set(c.id, c);
      }
    });

    // Separate lookup map for resolving already-placed active/unsaved slots on the sheet
    const lookupMap = new Map<string, VinylCardData>(poolMap);
    if (otherFormatCard && !lookupMap.has(otherFormatCard.id)) {
      lookupMap.set(otherFormatCard.id, otherFormatCard);
    }
    if (!lookupMap.has(card.id)) {
      lookupMap.set(card.id, card);
    }

    return {
      cardPool: Array.from(poolMap.values()),
      cardPoolMap: poolMap,
      resolveCardMap: lookupMap,
    };
  }, [card, otherFormatCard, savedCards]);

  const resolveSheetItems = (configs: SheetCardSlotConfig[]): SheetItemInput[] =>
    configs.map((slot) => ({
      uid: slot.uid,
      card: resolveCardMap.get(slot.cardId) ?? card,
      includePurchaseInfo: slot.includePurchaseInfo,
    }));

  const resolvedItems = useMemo(
    () => resolveSheetItems(sheetItems),
    [sheetItems, resolveCardMap, card]
  );

  const packResult = useMemo(
    () => packCardsOnSheet(resolvedItems, orientation),
    [resolvedItems, orientation]
  );

  const sheetWidthCm = (packResult.sheetWidthMm / 10).toFixed(1);
  const sheetHeightCm = (packResult.sheetHeightMm / 10).toFixed(1);
  const marginXCm = (packResult.marginXMm / 10).toFixed(2);
  const marginYCm = (packResult.marginYMm / 10).toFixed(2);
  const rawSheetWidthPx = packResult.sheetWidthMm * SHEET_PX_PER_MM;
  const rawSheetHeightPx = packResult.sheetHeightMm * SHEET_PX_PER_MM;
  const previewHorizontalPad =
    sheetViewportWidth > 0 && sheetViewportWidth < 560 ? 32 : 56;
  const sheetPreviewScale =
    sheetViewportWidth > 0
      ? Math.min(
          1,
          Math.max(0.32, (sheetViewportWidth - previewHorizontalPad) / rawSheetWidthPx)
        )
      : 1;

  const countByCardId = useMemo(() => {
    const counts = new Map<string, number>();
    sheetItems.forEach((s) => {
      counts.set(s.cardId, (counts.get(s.cardId) ?? 0) + 1);
    });
    return counts;
  }, [sheetItems]);

  const tryAddCardToSheet = (sourceCard: VinylCardData) => {
    const defaultIncludeBack = sourceCard.showPurchaseFlap ?? true;
    const baseUid = `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextSlot: SheetCardSlotConfig = {
      uid: baseUid,
      cardId: sourceCard.id,
      includePurchaseInfo: defaultIncludeBack,
    };
    const nextConfigs = [...sheetItems, nextSlot];
    const nextPack = packCardsOnSheet(resolveSheetItems(nextConfigs), orientation);
    if (nextPack.fits) {
      onSheetItemsChange(nextConfigs);
      return;
    }

    // If full card (with back) overflows remaining space, try front-only (无背卡)
    if (defaultIncludeBack) {
      const frontOnlySlot: SheetCardSlotConfig = {
        uid: baseUid,
        cardId: sourceCard.id,
        includePurchaseInfo: false,
      };
      const frontOnlyConfigs = [...sheetItems, frontOnlySlot];
      const frontOnlyPack = packCardsOnSheet(
        resolveSheetItems(frontOnlyConfigs),
        orientation
      );
      if (frontOnlyPack.fits) {
        onSheetItemsChange(frontOnlyConfigs);
        onShowNotice(
          "info",
          "含背面购买信息时空间不足，已自动以「仅正面（无背卡）」放入空位"
        );
        return;
      }
    }

    const otherOri: SheetOrientation =
      orientation === "portrait" ? "landscape" : "portrait";
    const fitsOtherWithBack = packCardsOnSheet(resolveSheetItems(nextConfigs), otherOri).fits;
    const fitsOtherFrontOnly =
      defaultIncludeBack &&
      packCardsOnSheet(
        resolveSheetItems([...sheetItems, { ...nextSlot, includePurchaseInfo: false }]),
        otherOri
      ).fits;

    onShowNotice(
      "error",
      fitsOtherWithBack || fitsOtherFrontOnly
        ? `当前${orientation === "portrait" ? "竖向" : "横向"}页面空间不足，无法放入该卡片；可切换为${otherOri === "landscape" ? "横向" : "竖向"}排版或关闭部分卡片背面信息`
        : "当前 A4 页面空间不足，无法继续放入该卡片"
    );
  };

  const handleToggleSlotPurchaseInfo = (uid: string) => {
    const target = sheetItems.find((s) => s.uid === uid);
    if (!target) return;
    const nextInclude = !target.includePurchaseInfo;
    const nextConfigs = sheetItems.map((s) =>
      s.uid === uid ? { ...s, includePurchaseInfo: nextInclude } : s
    );
    const nextPack = packCardsOnSheet(resolveSheetItems(nextConfigs), orientation);
    if (!nextPack.fits) {
      const otherOri: SheetOrientation =
        orientation === "portrait" ? "landscape" : "portrait";
      const fitsOther = packCardsOnSheet(resolveSheetItems(nextConfigs), otherOri).fits;
      onShowNotice(
        "error",
        fitsOther
          ? `开启该卡片背面信息后超出当前${orientation === "portrait" ? "竖向" : "横向"}页面空间；可先切换${otherOri === "landscape" ? "横向" : "竖向"}排版或移除部分卡片`
          : "页面剩余空间不足，开启该卡片背面信息后将超出 A4 纸张范围"
      );
      return;
    }
    onSheetItemsChange(nextConfigs);
  };

  const handleRemoveSlot = (uid: string) => {
    onSheetItemsChange(sheetItems.filter((s) => s.uid !== uid));
  };

  const handleResetToCurrentCard = () => {
    const resetSlot: SheetCardSlotConfig = {
      uid: `slot-${Date.now()}-reset`,
      cardId: card.id,
      includePurchaseInfo: card.showPurchaseFlap ?? true,
    };
    const nextPack = packCardsOnSheet(resolveSheetItems([resetSlot]), orientation);
    if (!nextPack.fits) {
      onOrientationChange("portrait");
    }
    onSheetItemsChange([resetSlot]);
  };

  const handleSwitchOrientation = (nextOri: SheetOrientation) => {
    if (nextOri === orientation) return;
    const nextPack = packCardsOnSheet(resolvedItems, nextOri);
    if (!nextPack.fits) {
      onShowNotice(
        "error",
        `当前已放卡片尺寸在${nextOri === "landscape" ? "横向" : "竖向"}排版下超出 A4 纸张范围，请先减少卡片或关闭部分背面信息`
      );
      return;
    }
    onOrientationChange(nextOri);
  };

  const handleReorderSlots = (fromUid: string, toUid: string) => {
    if (fromUid === toUid) return;
    const fromIdx = sheetItems.findIndex((s) => s.uid === fromUid);
    const toIdx = sheetItems.findIndex((s) => s.uid === toUid);
    if (fromIdx < 0 || toIdx < 0) return;

    const nextConfigs = [...sheetItems];
    const [moved] = nextConfigs.splice(fromIdx, 1);
    nextConfigs.splice(toIdx, 0, moved);

    const nextPack = packCardsOnSheet(resolveSheetItems(nextConfigs), orientation);
    if (!nextPack.fits) {
      onShowNotice("error", "调整顺序后页面空间排布不下，已保持原排版不变");
      return;
    }
    onSheetItemsChange(nextConfigs);
  };

  const handlePngClick = async () => {
    if (packResult.placements.length === 0) return;
    setExportingPng(true);
    try {
      await onExportPng();
      if (folderExportSupported) {
        const label = await getSavedExportRootLabel();
        setExportRootLabel(label);
      }
    } finally {
      setExportingPng(false);
    }
  };

  const handlePdfClick = async () => {
    if (packResult.placements.length === 0) return;
    setExportingPdf(true);
    try {
      await onExportPdf();
      if (folderExportSupported) {
        const label = await getSavedExportRootLabel();
        setExportRootLabel(label);
      }
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="print-sheet-overlay"
          initial={false}
          animate={{ opacity: 1 }}
          exit={{ opacity: 1, transition: { duration: 0.24 } }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          onDragOver={(e) => {
            const hasSlot =
              Boolean(draggingSlotUid) ||
              e.dataTransfer.types.includes("application/x-vinylcard-slot-uid");
            if (!hasSlot) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (!isDraggingOutsidePaper) setIsDraggingOutsidePaper(true);
          }}
          onDrop={(e) => {
            const slotUid =
              draggingSlotUid ||
              e.dataTransfer.getData("application/x-vinylcard-slot-uid");
            if (!slotUid) return;
            e.preventDefault();
            handleRemoveSlot(slotUid);
            setDraggingSlotUid(null);
            setDragOverSlotUid(null);
            setIsDraggingOutsidePaper(false);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4"
        >
          <motion.div
            key="print-sheet-backdrop"
            aria-hidden="true"
            initial={
              {
                "--print-blur": "0px",
                backgroundColor: "rgba(0, 0, 0, 0)",
              } as Record<string, string>
            }
            animate={
              {
                "--print-blur": "14px",
                backgroundColor: "rgba(0, 0, 0, 0.34)",
              } as Record<string, string>
            }
            exit={
              {
                "--print-blur": "0px",
                backgroundColor: "rgba(0, 0, 0, 0)",
              } as Record<string, string>
            }
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            style={{
              backdropFilter: "blur(var(--print-blur)) saturate(140%)",
              WebkitBackdropFilter: "blur(var(--print-blur)) saturate(140%)",
              willChange: "backdrop-filter, background-color",
            }}
            className="pointer-events-none absolute inset-0 -z-10"
          />
          <motion.div
            key="print-sheet-dialog"
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{
              opacity: 0,
              scale: 0.97,
              y: 10,
              transition: { duration: 0.18, ease: [0.32, 0, 0.67, 0] },
            }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            style={{ willChange: "opacity, transform" }}
            className="am-glass-modal relative z-10 flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[22px] sm:max-h-[92vh] sm:rounded-[26px]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-black/[0.07] bg-white/40 px-4 py-3 backdrop-blur-[12px] sm:px-6 sm:py-4 dark:border-white/[0.08] dark:bg-white/[0.03]">
              <div className="min-w-0">
                <h2
                  style={{ fontFamily: "var(--font-display)" }}
                  className="text-base font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
                >
                  自动排版与导出工作台
                </h2>
                <p className="mt-0.5 text-[11px] text-[#6E6E73] tabular-nums sm:text-xs dark:text-[#98989D]">
                  {orientation === "landscape" ? "横向" : "竖向"} A4 纸张（{sheetWidthCm} ×{" "}
                  {sheetHeightCm} cm）· 已放入 {packResult.placements.length} 张卡片
                  {packResult.placements.length > 0 && (
                    <>
                      {" "}
                      · 上下留白 {marginYCm} cm / 左右留白 {marginXCm} cm
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭排版导出弹窗"
                className="am-glass-btn shrink-0 rounded-full p-2 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="studio-scroll flex-1 space-y-3.5 overflow-y-auto p-3 sm:space-y-4 sm:p-6">
              <div className="am-glass-card space-y-3.5 rounded-2xl p-3 sm:p-4">
                {/* Row 1: Orientation & Quick Actions */}
                <div className="flex flex-col gap-2.5 border-b border-black/[0.06] pb-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 dark:border-white/[0.08]">
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
                    <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      排版方向
                    </span>
                    <div className="no-scrollbar max-w-full overflow-x-auto pb-0.5">
                      <div className="inline-flex min-w-max items-center">
                        <FluidSegmentedControl<SheetOrientation>
                          ariaLabel="排版方向"
                          shape="rounded"
                          layout="auto"
                          size="sm"
                          value={orientation}
                          onChange={(nextOri) => handleSwitchOrientation(nextOri)}
                          options={[
                            { value: "portrait", label: "竖向排版 (21×29.7cm)" },
                            { value: "landscape", label: "横向排版 (29.7×21cm)" },
                          ]}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleResetToCurrentCard}
                      className="am-glass-btn inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap sm:flex-none"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#98989D]" />
                      <span>仅排当前卡</span>
                    </button>
                    {sheetItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onSheetItemsChange([])}
                        className="am-glass-btn inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] whitespace-nowrap sm:flex-none dark:text-[#98989D] dark:hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>清空纸面</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Row 2: Active Placed Cards (Per-card Back Toggle + Remove) */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      已放入排版（{sheetItems.length} 张 · 可单独开关背面购买信息）
                    </span>
                  </div>

                  {sheetItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-black/[0.12] px-3 py-2.5 text-center text-[11.5px] text-[#6E6E73] dark:border-white/[0.14] dark:text-[#98989D]">
                      纸面暂无卡片，请点击或拖拽下方卡片库中的卡片放入 A4 纸面
                    </div>
                  ) : (
                    <div className="vc-thumb-scrollbar grid max-h-[148px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                      {packResult.placements.map((placed, idx) => {
                        const thumbUrl = resolveDisplayCoverUrl(placed.card.coverUrl);
                        const wCm = (placed.rawWidthMm / 10).toFixed(1);
                        const hCm = (placed.rawHeightMm / 10).toFixed(1);
                        return (
                          <div
                            key={placed.uid}
                            className="flex h-[54px] w-full min-w-0 items-center gap-2 rounded-xl border border-black/[0.08] bg-white/55 px-2.5 dark:border-white/[0.1] dark:bg-white/[0.06]"
                          >
                            <span className="shrink-0 font-mono text-[10.5px] font-bold text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                              #{idx + 1}
                            </span>
                            <div className="h-8 w-8 shrink-0 overflow-hidden rounded-[6px] border border-black/[0.08] bg-[#E8E8ED] dark:border-white/[0.12] dark:bg-[#2C2C2E]">
                              <img
                                src={thumbUrl || DEFAULT_COVER_PLACEHOLDER_URL}
                                alt={placed.card.title || "默认唱片封面"}
                                draggable={false}
                                onError={handleCoverImageError}
                                className="h-full w-full object-cover select-none"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[11.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                {placed.card.title || "未命名专辑"}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1 overflow-hidden text-[10px] whitespace-nowrap text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                                <span className="shrink-0 font-semibold uppercase">
                                  {placed.isCd ? "CD" : "LP"}
                                </span>
                                <span className="truncate">
                                  {wCm}×{hCm}cm
                                </span>
                                {placed.rotated && (
                                  <span className="shrink-0 rounded bg-black/[0.06] px-1 text-[9px] dark:bg-white/[0.12]">
                                    横置
                                  </span>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleToggleSlotPurchaseInfo(placed.uid)}
                              title="单独切换该卡片是否包含背面购买信息"
                              className={`shrink-0 rounded-full px-2 py-1 text-[10px] transition-colors whitespace-nowrap ${
                                placed.includePurchaseInfo
                                  ? "am-glass-btn-contrast font-semibold"
                                  : "am-glass-btn font-medium text-[#6E6E73] dark:text-[#98989D]"
                              }`}
                            >
                              {placed.includePurchaseInfo ? "含背面" : "仅正面"}
                            </button>

                            <button
                              type="button"
                              aria-label={`移除第 ${idx + 1} 张卡片`}
                              onClick={() => handleRemoveSlot(placed.uid)}
                              className="shrink-0 rounded-full p-1 text-[#86868B] transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:hover:bg-white/[0.12] dark:hover:text-white"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Row 3: Card Pool (Click or Drag onto A4 sheet) */}
                <div className="border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      可选卡片库（共 {cardPool.length} 张 · 点击或拖拽卡片至下方 A4 纸面即可放入）
                    </span>
                    <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      支持多张不同尺寸混排 · 将纸上卡片拖出纸外可移除
                    </span>
                  </div>

                  {cardPool.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-black/[0.12] px-3 py-2.5 text-center text-[11.5px] text-[#6E6E73] dark:border-white/[0.14] dark:text-[#98989D]">
                      我的卡片暂无可排项目，请先在左侧点击「保存卡片」添加至我的卡片
                    </div>
                  ) : (
                    <div className="vc-thumb-scrollbar grid max-h-[192px] grid-cols-1 gap-2 overflow-y-auto pr-1 pb-0.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                      {cardPool.map((item) => {
                      const placedCount = countByCardId.get(item.id) ?? 0;
                      const thumbUrl = resolveDisplayCoverUrl(item.coverUrl);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            setDraggingPoolCardId(item.id);
                            e.dataTransfer.effectAllowed = "copy";
                            e.dataTransfer.setData("application/x-vinylcard-pool-id", item.id);
                          }}
                          onDragEnd={() => {
                            setDraggingPoolCardId(null);
                            setDragOverSheet(false);
                          }}
                          onClick={() => tryAddCardToSheet(item)}
                          className={`flex h-[56px] w-full min-w-0 cursor-grab items-center gap-2.5 rounded-[10px] border px-2.5 text-left transition-all active:cursor-grabbing ${
                            placedCount > 0
                              ? "border-[#1D1D1F]/40 bg-black/[0.05] dark:border-white/45 dark:bg-white/[0.12]"
                              : "border-black/[0.07] bg-white/55 hover:bg-white/80 dark:border-white/[0.09] dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                          }`}
                        >
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-[6px] border border-black/[0.08] bg-[#E8E8ED] dark:border-white/[0.12] dark:bg-[#2C2C2E]">
                            <img
                              src={thumbUrl || DEFAULT_COVER_PLACEHOLDER_URL}
                              alt={item.title || "默认唱片封面"}
                              draggable={false}
                              onError={handleCoverImageError}
                              className="h-full w-full object-cover select-none"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {item.title || "未命名专辑"}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1 overflow-hidden text-[10px] whitespace-nowrap text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                              <span className="shrink-0 rounded-[4px] bg-black/[0.06] px-1 py-0.2 text-[8.5px] font-bold uppercase dark:bg-white/[0.12]">
                                {item.cardFormat === "cd" ? "CD" : "LP"}
                              </span>
                              <span className="truncate">{item.originalYear || "年份未知"}</span>
                              {item.id === card.id && (
                                <span className="shrink-0 rounded-full bg-black/[0.06] px-1.5 py-0.5 text-[9px] text-[#1D1D1F] dark:bg-white/[0.12] dark:text-[#F5F5F7]">
                                  当前
                                </span>
                              )}
                              {placedCount > 0 && (
                                <span className="shrink-0 rounded-full bg-[#1D1D1F] px-1.5 py-0.5 text-[9px] font-medium text-white tabular-nums dark:bg-white dark:text-[#1D1D1F]">
                                  ×{placedCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                    </div>
                  )}
                </div>
              </div>

              {/* Live A4 Sheet Preview with Drop-to-Add, Drag-to-Reorder & Drag-Out-to-Remove */}
              <div className="relative overflow-hidden rounded-2xl border border-black/[0.07] bg-[#E5E5EA]/70 dark:border-white/[0.08] dark:bg-black/30">
                {draggingSlotUid && isDraggingOutsidePaper && (
                  <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center">
                    <div className="am-glass-dropdown rounded-full px-3.5 py-1 text-[11px] font-semibold text-[#D70015] dark:text-[#FF453A]">
                      松手即可将该卡片移出排版
                    </div>
                  </div>
                )}
                <div
                  ref={sheetViewportRef}
                  className="no-scrollbar flex justify-center overflow-hidden rounded-2xl p-4 sm:overflow-auto sm:p-7"
                >
                  <div
                    className="relative shrink-0 bg-white shadow-[0_8px_24px_rgba(0,0,0,0.12)] ring-1 ring-black/[0.05] dark:ring-white/[0.08]"
                    style={{
                      width: `${rawSheetWidthPx * sheetPreviewScale}px`,
                      height: `${rawSheetHeightPx * sheetPreviewScale}px`,
                    }}
                  >
                  <div
                    onDragOver={(e) => {
                      const hasPool =
                        Boolean(draggingPoolCardId) ||
                        e.dataTransfer.types.includes("application/x-vinylcard-pool-id");
                      const hasSlot =
                        Boolean(draggingSlotUid) ||
                        e.dataTransfer.types.includes("application/x-vinylcard-slot-uid");
                      if (!hasPool && !hasSlot) return;
                      e.preventDefault();
                      e.stopPropagation();
                      if (hasPool) {
                        e.dataTransfer.dropEffect = "copy";
                        if (!dragOverSheet) setDragOverSheet(true);
                      } else {
                        e.dataTransfer.dropEffect = "move";
                        if (isDraggingOutsidePaper) setIsDraggingOutsidePaper(false);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setDragOverSheet(false);
                      }
                    }}
                    onDrop={(e) => {
                      const poolId =
                        draggingPoolCardId ||
                        e.dataTransfer.getData("application/x-vinylcard-pool-id");
                      const slotUid =
                        draggingSlotUid ||
                        e.dataTransfer.getData("application/x-vinylcard-slot-uid");
                      setDragOverSheet(false);
                      setDraggingPoolCardId(null);
                      if (poolId) {
                        e.preventDefault();
                        e.stopPropagation();
                        const found = cardPoolMap.get(poolId);
                        if (found) {
                          tryAddCardToSheet(found);
                        }
                        return;
                      }
                      if (slotUid) {
                        e.preventDefault();
                        e.stopPropagation();
                        setDraggingSlotUid(null);
                        setDragOverSlotUid(null);
                        setIsDraggingOutsidePaper(false);
                      }
                    }}
                    className={`relative shrink-0 bg-white transition-shadow ${
                      dragOverSheet
                        ? "ring-2 ring-dashed ring-[#007AFF] ring-offset-4 dark:ring-[#0A84FF]"
                        : draggingSlotUid && isDraggingOutsidePaper
                          ? "ring-2 ring-dashed ring-[#FF3B30]/75 ring-offset-4 dark:ring-[#FF453A]/75"
                          : ""
                    }`}
                    style={{
                      width: `${rawSheetWidthPx}px`,
                      height: `${rawSheetHeightPx}px`,
                      transform: `scale(${sheetPreviewScale})`,
                      transformOrigin: "top left",
                    }}
                  >
                    {packResult.placements.length === 0 ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center text-[#86868B]">
                        <Layers className="h-7 w-7 opacity-45" />
                        <p className="text-xs font-medium">
                          点击或拖拽上方卡片到此处开始 A4 自动排版
                        </p>
                      </div>
                    ) : (
                      packResult.placements.map((placed, index) => {
                        const scaleFactor =
                          (placed.rawWidthMm * SHEET_PX_PER_MM) / placed.widthPxPreview;
                        const boxW = placed.widthMm * SHEET_PX_PER_MM;
                        const boxH = placed.heightMm * SHEET_PX_PER_MM;
                        const canReorder = packResult.placements.length > 1;
                        const isBeingDragged = draggingSlotUid === placed.uid;
                        const isDragTarget =
                          canReorder &&
                          dragOverSlotUid === placed.uid &&
                          draggingSlotUid !== null &&
                          draggingSlotUid !== placed.uid;

                        return (
                          <div
                            key={placed.uid}
                            draggable
                            onDragStart={(e) => {
                              setDraggingSlotUid(placed.uid);
                              setIsDraggingOutsidePaper(false);
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("application/x-vinylcard-slot-uid", placed.uid);
                            }}
                            onDragOver={(e) => {
                              if (!draggingSlotUid) return;
                              e.preventDefault();
                              e.stopPropagation();
                              e.dataTransfer.dropEffect = "move";
                              if (isDraggingOutsidePaper) setIsDraggingOutsidePaper(false);
                              if (canReorder && dragOverSlotUid !== placed.uid) {
                                setDragOverSlotUid(placed.uid);
                              }
                            }}
                            onDragLeave={() => {
                              if (dragOverSlotUid === placed.uid) {
                                setDragOverSlotUid(null);
                              }
                            }}
                            onDrop={(e) => {
                              const fromUid =
                                draggingSlotUid ||
                                e.dataTransfer.getData("application/x-vinylcard-slot-uid");
                              setDraggingSlotUid(null);
                              setDragOverSlotUid(null);
                              setIsDraggingOutsidePaper(false);
                              if (!fromUid) return;
                              e.preventDefault();
                              e.stopPropagation();
                              if (canReorder) {
                                handleReorderSlots(fromUid, placed.uid);
                              }
                            }}
                            onDragEnd={() => {
                              setDraggingSlotUid(null);
                              setDragOverSlotUid(null);
                              setIsDraggingOutsidePaper(false);
                            }}
                            style={{
                              position: "absolute",
                              left: `${placed.xMm * SHEET_PX_PER_MM}px`,
                              top: `${placed.yMm * SHEET_PX_PER_MM}px`,
                              width: `${boxW}px`,
                              height: `${boxH}px`,
                            }}
                            className={`group cursor-grab active:cursor-grabbing transition-opacity ${
                              isBeingDragged ? "opacity-45" : "opacity-100"
                            } ${
                              isDragTarget
                                ? "ring-2 ring-dashed ring-[#1D1D1F] ring-offset-2"
                                : "ring-1 ring-black/[0.1]"
                            }`}
                          >
                            <div
                              className="pointer-events-none"
                              style={{
                                transform: placed.rotated
                                  ? `translateX(${boxW}px) rotate(90deg) scale(${scaleFactor})`
                                  : `scale(${scaleFactor})`,
                                transformOrigin: "top left",
                              }}
                            >
                              <VinylCard
                                card={placed.card}
                                viewMode="unfolded"
                                forcePurchaseFlap={placed.includePurchaseInfo}
                                disableSelectionAndDrag
                              />
                            </div>

                            <div className="pointer-events-none absolute top-1 left-1 rounded bg-black/55 px-1.5 py-0.5 font-mono text-[9px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                              #{index + 1} · 拖出纸外可移除
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-col gap-2.5 border-t border-black/[0.07] bg-white/45 px-4 py-3 backdrop-blur-[12px] sm:px-6 sm:py-3.5 lg:flex-row lg:flex-nowrap lg:items-center lg:justify-between lg:gap-3 dark:border-white/[0.08] dark:bg-white/[0.04]">
              <div className="flex flex-col gap-2.5 text-xs text-[#6E6E73] lg:flex-row lg:flex-nowrap lg:items-center lg:gap-3 dark:text-[#98989D]">
                <div className="flex min-w-0 items-center gap-2 lg:shrink-0">
                  <span className="shrink-0 whitespace-nowrap font-medium">图片清晰度</span>
                  <AppleGlassSelect
                    ariaLabel="图片清晰度"
                    size="md"
                    shape="rounded"
                    compactText
                    triggerVariant="transparent"
                    menuPlacement="top"
                    value={exportWidth}
                    options={EXPORT_WIDTH_OPTIONS}
                    onChange={(nextWidth) => onExportWidthChange(nextWidth)}
                    className="min-w-0 flex-1 lg:w-[164px] lg:flex-none"
                  />
                </div>

                <div className="flex min-w-0 items-center gap-2 lg:shrink-0">
                  <span className="shrink-0 whitespace-nowrap font-medium">图片边框</span>
                  <div className="min-w-0 flex-1 lg:w-[216px] lg:flex-none">
                    <FluidSegmentedControl<"a4" | "borderless">
                      ariaLabel="图片边框"
                      shape="rounded"
                      layout="equal"
                      size="md"
                      value={pngWithA4Border ? "a4" : "borderless"}
                      onChange={(mode) => onPngWithA4BorderChange(mode === "a4")}
                      options={[
                        {
                          value: "a4",
                          label: "带 A4 纸边框",
                          title: "以当前 A4 排版合成导出为一张图片",
                        },
                        {
                          value: "borderless",
                          label: "无白边独立图",
                          title: "去掉 A4 白边，按卡片实际尺寸逐张独立导出",
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 lg:flex-row lg:flex-nowrap lg:items-center lg:gap-2">
                {folderEnvStatus !== "unsupported" && (
                  <button
                    type="button"
                    onClick={() => void handlePickExportFolder()}
                    title={
                      folderEnvStatus === "supported"
                        ? exportRootLabel
                          ? `当前导出目录：${exportRootLabel}（点击更改）`
                          : "选择导出磁盘目录，自动创建并归档至 VinylCard/PNG、PDF、JSON"
                        : "当前为嵌套预览窗口，打开独立网页（Chrome / Edge）后可绑定本地目录"
                    }
                    className="am-glass-btn inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-medium whitespace-nowrap lg:w-auto lg:max-w-[140px]"
                  >
                    <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                    <span className="truncate">
                      {folderEnvStatus === "supported"
                        ? exportRootLabel || "导出目录"
                        : "导出目录"}
                    </span>
                  </button>
                )}

                <div className="grid w-full grid-cols-2 items-center gap-2 lg:flex lg:w-auto lg:flex-nowrap lg:gap-2">
                  <button
                    type="button"
                    disabled={
                      exportingPng || exportingPdf || packResult.placements.length === 0
                    }
                    onClick={handlePngClick}
                    className="am-glass-btn inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-medium disabled:opacity-50 whitespace-nowrap"
                  >
                    {exportingPng ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#98989D]" />
                    )}
                    <span>导出为PNG</span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      exportingPng || exportingPdf || packResult.placements.length === 0
                    }
                    onClick={handlePdfClick}
                    className="am-glass-btn-primary inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                  >
                    {exportingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    <span>导出为PDF</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
