import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftRight,
  Copy,
  Download,
  FileText,
  GripHorizontal,
  Loader2,
  X,
} from "lucide-react";
import { PRINT_SIZE_OPTIONS, type VinylCardData } from "../types/card";
import { resolveDisplayCoverUrl, VinylCard } from "./VinylCard";
import { AppleGlassSelect, type AppleGlassSelectOption } from "./AppleGlassSelect";

const EXPORT_WIDTH_OPTIONS: Array<AppleGlassSelectOption<number>> = [
  {
    value: 2480,
    label: "2480px（300 DPI 印刷级无损）",
  },
  {
    value: 3000,
    label: "3000px（超清母版无压缩）",
  },
  {
    value: 4200,
    label: "4200px（500 DPI 极清母版）",
  },
];

interface PrintSheetModalProps {
  open: boolean;
  onClose: () => void;
  card: VinylCardData;
  savedCards: VinylCardData[];
  isTwoUp: boolean;
  onIsTwoUpChange: (enabled: boolean) => void;
  slotIds: [string, string];
  onAssignSlotCard: (slotIndex: 0 | 1, cardId: string) => void;
  onSwapSlots: () => void;
  onDuplicateCurrentToBoth: () => void;
  includePurchaseInfo: boolean;
  onIncludePurchaseInfoChange: (enabled: boolean) => void;
  exportWidth: number;
  onExportWidthChange: (width: number) => void;
  onExportPng: () => Promise<void>;
  onExportPdf: () => Promise<void>;
}

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const SHEET_PX_PER_MM = 2; // A4 210x297mm -> 420x594px canvas

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}> = ({ checked, onChange, label, description }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="flex w-full cursor-pointer items-center justify-between gap-3 py-1 text-left"
  >
    <div className="min-w-0 flex-1">
      <div className="text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
        {label}
      </div>
      {description && (
        <div className="mt-0.5 text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
          {description}
        </div>
      )}
    </div>

    <span
      className={`relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-200 ${
        checked ? "bg-[#1D1D1F] dark:bg-[#F5F5F7]" : "bg-black/[0.16] dark:bg-white/[0.2]"
      }`}
    >
      <span
        className={`inline-block h-[18px] w-[18px] transform rounded-full shadow-sm transition-transform duration-200 ${
          checked
            ? "translate-x-[18px] bg-white dark:bg-[#1D1D1F]"
            : "translate-x-0 bg-white dark:bg-[#E5E5EA]"
        }`}
      />
    </span>
  </button>
);

export const PrintSheetModal: React.FC<PrintSheetModalProps> = ({
  open,
  onClose,
  card,
  savedCards,
  isTwoUp,
  onIsTwoUpChange,
  slotIds,
  onAssignSlotCard,
  onSwapSlots,
  onDuplicateCurrentToBoth,
  includePurchaseInfo,
  onIncludePurchaseInfoChange,
  exportWidth,
  onExportWidthChange,
  onExportPng,
  onExportPdf,
}) => {
  const [exportingPng, setExportingPng] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [activeAssignSlot, setActiveAssignSlot] = useState<0 | 1>(1);
  const [draggingIndex, setDraggingIndex] = useState<0 | 1 | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<0 | 1 | null>(null);

  // Deduplicated pool: active edited card first + remaining archive cards
  const cardPool = useMemo(() => {
    const map = new Map<string, VinylCardData>();
    map.set(card.id, card);
    savedCards.forEach((c) => {
      if (!map.has(c.id)) {
        map.set(c.id, c);
      }
    });
    return Array.from(map.values());
  }, [card, savedCards]);

  const sizeSpec =
    PRINT_SIZE_OPTIONS[card.printSize] ?? PRINT_SIZE_OPTIONS["95x210"];

  // Resolve active ordered cards (all unified to primary printSize, showCropMarks & global includePurchaseInfo)
  const resolvedCards: VinylCardData[] = (isTwoUp ? slotIds : [slotIds[0]]).map(
    (id) => {
      const found = cardPool.find((c) => c.id === id) ?? card;
      return {
        ...found,
        printSize: card.printSize,
        showCropMarks: card.showCropMarks,
        showPurchaseFlap: includePurchaseInfo,
      };
    }
  );

  const widthCm = (sizeSpec.widthMm / 10).toFixed(1);
  const frontCm = (sizeSpec.frontHeightMm / 10).toFixed(1);
  const backCm = (sizeSpec.backHeightMm / 10).toFixed(1);
  const cardTotalHeightMm = includePurchaseInfo
    ? sizeSpec.backHeightMm + sizeSpec.frontHeightMm
    : sizeSpec.frontHeightMm;
  const cardTotalCm = (cardTotalHeightMm / 10).toFixed(1);

  const gapMm = 14;
  const count = resolvedCards.length;
  const topMarginMm = Math.max(12, (A4_HEIGHT_MM - cardTotalHeightMm) / 2);
  const leftMarginMm =
    (A4_WIDTH_MM - (sizeSpec.widthMm * count + gapMm * (count - 1))) / 2;
  const scaleFactor =
    (sizeSpec.widthMm * SHEET_PX_PER_MM) / sizeSpec.widthPxPreview;

  const verticalPadCm = ((A4_HEIGHT_MM - cardTotalHeightMm) / 20).toFixed(2);
  const sidePadCm = (leftMarginMm / 10).toFixed(2);

  const handlePngClick = async () => {
    setExportingPng(true);
    try {
      await onExportPng();
    } finally {
      setExportingPng(false);
    }
  };

  const handlePdfClick = async () => {
    setExportingPdf(true);
    try {
      await onExportPdf();
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePickCardFromPool = (pickedId: string) => {
    if (!isTwoUp) {
      onAssignSlotCard(0, pickedId);
      return;
    }
    onAssignSlotCard(activeAssignSlot, pickedId);
    setActiveAssignSlot((prev) => (prev === 0 ? 1 : 0));
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="print-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[12px] dark:bg-black/55"
        >
          <motion.div
            key="print-sheet-dialog"
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="am-glass-modal flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[26px]"
          >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.07] bg-white/40 px-6 py-4 backdrop-blur-[12px] dark:border-white/[0.08] dark:bg-white/[0.03]">
          <div>
            <h2
              style={{ fontFamily: "var(--font-display)" }}
              className="text-base font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
            >
              A4 排版与无损导出工作台
            </h2>
            <p className="mt-0.5 text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
              标准 A4 纸张（21.0 × 29.7 cm）· 统一尺寸：
              {includePurchaseInfo
                ? `正背一体 ${widthCm} × ${cardTotalCm} cm（正面 ${frontCm} + 背面 ${backCm} cm）`
                : `仅主体 ${widthCm} × ${frontCm} cm`}
              · 上下各留白 {verticalPadCm} cm / 左右各留白 {sidePadCm} cm
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭排版导出弹窗"
            className="am-glass-btn rounded-full p-2 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="studio-scroll flex-1 space-y-4 overflow-y-auto p-6">
          {/* Unified Layout Settings & Card Selection Strip */}
          <div className="am-glass-card rounded-2xl p-4">
            <div className="mb-3.5 grid grid-cols-1 gap-3 border-b border-black/[0.06] pb-3.5 md:grid-cols-2 md:gap-6 dark:border-white/[0.08]">
              <ToggleSwitch
                checked={includePurchaseInfo}
                onChange={onIncludePurchaseInfoChange}
                label="包含背面购买信息"
                description={`作用于所有卡片 · ${
                  includePurchaseInfo
                    ? `${widthCm} × ${cardTotalCm} cm 对折`
                    : `仅主体 ${widthCm} × ${frontCm} cm`
                }`}
              />

              <ToggleSwitch
                checked={isTwoUp}
                onChange={onIsTwoUpChange}
                label="A4 双卡并排拼版"
                description={
                  isTwoUp
                    ? "已开启：A4 并排两张（间距 1.4 cm）"
                    : "已关闭：A4 单卡居中排版"
                }
              />
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {isTwoUp ? "自由选择排版卡片" : "选择当前排版卡片"}
                </span>

                {isTwoUp && (
                  <div className="flex items-center gap-1.5">
                    {([0, 1] as const).map((slotIdx) => {
                      const slotCard = resolvedCards[slotIdx];
                      const isActiveTarget = activeAssignSlot === slotIdx;
                      return (
                        <button
                          key={slotIdx}
                          type="button"
                          onClick={() => setActiveAssignSlot(slotIdx)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                            isActiveTarget
                              ? "am-glass-btn-contrast font-semibold"
                              : "am-glass-btn text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
                          }`}
                        >
                          <span>卡位 {slotIdx + 1}：</span>
                          <span className="max-w-[110px] truncate">
                            {slotCard?.title || "未命名"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {isTwoUp && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onSwapSlots}
                    className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium"
                  >
                    <ArrowLeftRight className="h-3 w-3 text-[#6E6E73] dark:text-[#98989D]" />
                    <span>互换左右</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDuplicateCurrentToBoth}
                    className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium"
                  >
                    <Copy className="h-3 w-3 text-[#6E6E73] dark:text-[#98989D]" />
                    <span>双份当前卡</span>
                  </button>
                </div>
              )}
            </div>

            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {cardPool.map((item) => {
                const isSlot1 = slotIds[0] === item.id;
                const isSlot2 = isTwoUp && slotIds[1] === item.id;
                const isSelected = isSlot1 || isSlot2;
                const thumbUrl = resolveDisplayCoverUrl(item.coverUrl);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handlePickCardFromPool(item.id)}
                    className={`flex shrink-0 items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-left transition-all ${
                      isSelected
                        ? "border-[#1D1D1F]/45 bg-black/[0.06] ring-1 ring-black/15 dark:border-white/50 dark:bg-white/[0.14] dark:ring-white/25"
                        : "border-black/[0.07] bg-white/55 hover:bg-white/80 dark:border-white/[0.09] dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                    }`}
                  >
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-[6px] border border-black/[0.08] bg-[#E8E8ED] dark:border-white/[0.12] dark:bg-[#2C2C2E]">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={item.title}
                          draggable={false}
                          className="h-full w-full object-cover select-none"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 max-w-[150px]">
                      <div className="truncate text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {item.title || "未命名专辑"}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                        <span>{item.originalYear || "年份未知"}</span>
                        {item.id === card.id && (
                          <span className="rounded-full bg-black/[0.06] px-1.5 py-0.5 text-[9px] text-[#1D1D1F] dark:bg-white/[0.12] dark:text-[#F5F5F7]">
                            当前
                          </span>
                        )}
                        {isSlot1 && (
                          <span className="rounded-full bg-[#1D1D1F] px-1.5 py-0.5 text-[9px] font-medium text-white dark:bg-white dark:text-[#1D1D1F]">
                            位1
                          </span>
                        )}
                        {isSlot2 && (
                          <span className="rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-medium text-white dark:bg-white/75 dark:text-[#1D1D1F]">
                            位2
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {isTwoUp && (
              <p className="mt-2.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                提示：先点击上方「卡位 1」或「卡位 2」再点选卡片即可自由替换；也可以直接在下方 A4 预览纸面上左右拖动卡片调整顺序。
              </p>
            )}
          </div>

          {/* Live A4 Sheet Preview with Drag-to-Reorder */}
          <div className="no-scrollbar flex justify-center overflow-auto rounded-2xl border border-black/[0.07] bg-[#E5E5EA]/65 p-6 backdrop-blur-[12px] dark:border-white/[0.08] dark:bg-black/30">
            <div className="inline-flex flex-col shadow-[0_18px_46px_rgba(0,0,0,0.16)]">
              <div className="flex">
                {/* Exact A4 Paper (210 × 297 mm) */}
                <div
                  className="relative shrink-0 bg-white"
                  style={{
                    width: `${A4_WIDTH_MM * SHEET_PX_PER_MM}px`,
                    height: `${A4_HEIGHT_MM * SHEET_PX_PER_MM}px`,
                  }}
                >
                  <div
                    className="absolute flex items-start"
                    style={{
                      left: `${leftMarginMm * SHEET_PX_PER_MM}px`,
                      top: `${topMarginMm * SHEET_PX_PER_MM}px`,
                      gap: `${gapMm * SHEET_PX_PER_MM}px`,
                    }}
                  >
                    {resolvedCards.map((slotCard, index) => {
                      const slotIdx = index as 0 | 1;
                      const isDragTarget =
                        isTwoUp &&
                        dragOverIndex === slotIdx &&
                        draggingIndex !== null &&
                        draggingIndex !== slotIdx;
                      const isBeingDragged = isTwoUp && draggingIndex === slotIdx;

                      return (
                        <div
                          key={`${slotIdx}-${slotCard.id}`}
                          draggable={isTwoUp}
                          onDragStart={(e) => {
                            if (!isTwoUp) return;
                            setDraggingIndex(slotIdx);
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", String(slotIdx));
                          }}
                          onDragOver={(e) => {
                            if (!isTwoUp) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            if (dragOverIndex !== slotIdx) {
                              setDragOverIndex(slotIdx);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverIndex === slotIdx) {
                              setDragOverIndex(null);
                            }
                          }}
                          onDrop={(e) => {
                            if (!isTwoUp) return;
                            e.preventDefault();
                            const from =
                              draggingIndex ??
                              (Number(e.dataTransfer.getData("text/plain")) as 0 | 1);
                            if (from !== slotIdx) {
                              onSwapSlots();
                            }
                            setDraggingIndex(null);
                            setDragOverIndex(null);
                          }}
                          onDragEnd={() => {
                            setDraggingIndex(null);
                            setDragOverIndex(null);
                          }}
                          className={`group relative flex flex-col transition-opacity ${
                            isTwoUp ? "cursor-grab active:cursor-grabbing" : ""
                          } ${isBeingDragged ? "opacity-55" : "opacity-100"}`}
                        >
                          {isTwoUp && (
                            <div className="absolute -top-4 left-0 flex items-center gap-1 text-[9.5px] whitespace-nowrap text-[#6E6E73] opacity-85 group-hover:opacity-100 dark:text-[#AEAEB2]">
                              <GripHorizontal className="h-3 w-3" />
                              <span>拖动调序 · 卡位 {slotIdx + 1}</span>
                            </div>
                          )}

                          <div
                            className={`transition-shadow ${
                              isDragTarget
                                ? "ring-2 ring-dashed ring-[#1D1D1F] ring-offset-2 dark:ring-white"
                                : "ring-1 ring-black/[0.1]"
                            }`}
                            style={{
                              width: `${sizeSpec.widthMm * SHEET_PX_PER_MM}px`,
                              height: `${cardTotalHeightMm * SHEET_PX_PER_MM}px`,
                            }}
                          >
                            <div
                              style={{
                                transform: `scale(${scaleFactor})`,
                                transformOrigin: "top left",
                              }}
                            >
                              <VinylCard
                                card={slotCard}
                                viewMode="unfolded"
                                forcePurchaseFlap={includePurchaseInfo}
                                disableSelectionAndDrag
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.07] bg-white/45 px-6 py-4 backdrop-blur-[12px] dark:border-white/[0.08] dark:bg-white/[0.04]">
          <div className="flex items-center gap-2.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
            <span className="whitespace-nowrap font-medium">PNG 清晰度</span>
            <AppleGlassSelect
              ariaLabel="无损 PNG 分辨率"
              size="sm"
              menuPlacement="top"
              value={exportWidth}
              options={EXPORT_WIDTH_OPTIONS}
              onChange={(nextWidth) => onExportWidthChange(nextWidth)}
              className="w-[230px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={exportingPng || exportingPdf}
              onClick={handlePngClick}
              className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium disabled:opacity-50 whitespace-nowrap"
            >
              {exportingPng ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#98989D]" />
              )}
              <span>{exportingPng ? "生成 PNG 中..." : "导出无损 PNG"}</span>
            </button>

            <button
              type="button"
              disabled={exportingPng || exportingPdf}
              onClick={handlePdfClick}
              className="am-glass-btn-primary inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              {exportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              <span>{exportingPdf ? "生成可编辑 PDF 中..." : "导出可编辑 PDF"}</span>
            </button>
          </div>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
