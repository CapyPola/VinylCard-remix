import React, { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Sparkles,
  X,
} from "lucide-react";

export interface OnboardingTourStep {
  id: string;
  target: string;
  title: string;
  badge: string;
  description: string;
  actionHint: string;
  preferredPlacement: "right" | "left" | "bottom" | "top";
  ensureTab?: "edit" | "cover" | "archive" | "community";
}

export const ONBOARDING_TOUR_STEPS: OnboardingTourStep[] = [
  {
    id: "format-switch",
    target: "format-switch",
    title: "切换 LP / CD 实体制式",
    badge: "制式选择",
    description:
      "在这里切换制作黑胶 LP 长卡或 CD 三折卡。两种制式拥有各自独立的尺寸、顶脊折痕与内容缓存，互不干扰。",
    actionHint: "点击即可在 LP 与 CD 制式间切换",
    preferredPlacement: "right",
    ensureTab: "edit",
  },
  {
    id: "sidebar-nav",
    target: "sidebar-nav",
    title: "四大核心工作区",
    badge: "功能导航",
    description:
      "在「信息录入」编辑文字与曲目；「封面上传」导入专辑封面；「我的卡片」管理本机收藏；「卡片社区」浏览并复用精选分享卡片。",
    actionHint: "按顺序切换栏目即可完成整张卡片设计",
    preferredPlacement: "right",
    ensureTab: "edit",
  },
  {
    id: "editor-pane",
    target: "editor-pane",
    title: "智能解析与详细设置区",
    badge: "内容与排版",
    description:
      "支持粘贴流媒体链接一键填入信息；下方各个折叠区块可以调整封面圆角与阴影、拖拽排布文字模块顺序、自定义纸张与物理尺寸。",
    actionHint: "点击标题栏可折叠或展开对应设置面板",
    preferredPlacement: "right",
    ensureTab: "edit",
  },
  {
    id: "preview-stage",
    target: "preview-stage",
    title: "实时所见即所得预览画布",
    badge: "直接交互",
    description:
      "这里会同步展示卡片正面、顶脊折痕与背面购入折页。点击画面中的任意文字模块就能在顶部单独更换字体，正文模块还支持直接上下拖拽排序。",
    actionHint: "试试直接点击预览卡片上的文字模块",
    preferredPlacement: "left",
    ensureTab: "edit",
  },
  {
    id: "preview-actions",
    target: "preview-actions",
    title: "3D 折叠检视与 A4 无损导出",
    badge: "预览与输出",
    description:
      "「放大查看」支持平面细节滚轮缩放及实时交互 3D 实体折叠预览；「排版 / 导出」可在一张 A4 纸上自由拼版，导出超清 PNG 或可编辑 PDF。",
    actionHint: "成品制作完成后，从这里导出高清打印文件",
    preferredPlacement: "bottom",
    ensureTab: "edit",
  },
  {
    id: "archive-actions",
    target: "archive-actions",
    title: "保存档案库与文件备份",
    badge: "持久化与分享",
    description:
      "点击「保存至档案库」将卡片存入本地我的卡片；也可以导出包含完整封面与文字的 .vinylcard.json 档案文件，随时重新导入继续编辑。",
    actionHint: "重要作品记得顺手保存至档案库或导出备份",
    preferredPlacement: "right",
    ensureTab: "edit",
  },
];

interface OnboardingTourOverlayProps {
  open: boolean;
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onClose: () => void;
  onEnsureTab?: (tab: "edit" | "cover" | "archive" | "community") => void;
}

interface TargetBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function findVisibleTargetRect(targetName: string): TargetBox | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${targetName}"]`);
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width > 4 && r.height > 4) {
      const pad = 8;
      return {
        left: Math.max(6, r.left - pad),
        top: Math.max(6, r.top - pad),
        width: Math.min(window.innerWidth - 12, r.width + pad * 2),
        height: Math.min(window.innerHeight - 12, r.height + pad * 2),
      };
    }
  }
  return null;
}

export const OnboardingTourOverlay: React.FC<OnboardingTourOverlayProps> = ({
  open,
  stepIndex,
  onStepChange,
  onClose,
  onEnsureTab,
}) => {
  const [targetBox, setTargetBox] = useState<TargetBox | null>(null);
  const [viewport, setViewport] = useState({ w: 1280, h: 800 });

  const currentStep =
    ONBOARDING_TOUR_STEPS[stepIndex] ?? ONBOARDING_TOUR_STEPS[0];

  useEffect(() => {
    if (!open) return;
    if (currentStep?.ensureTab && onEnsureTab) {
      onEnsureTab(currentStep.ensureTab);
    }
  }, [open, currentStep, onEnsureTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight") {
        if (stepIndex < ONBOARDING_TOUR_STEPS.length - 1) {
          onStepChange(stepIndex + 1);
        } else {
          onClose();
        }
      } else if (e.key === "ArrowLeft" && stepIndex > 0) {
        onStepChange(stepIndex - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, stepIndex, onStepChange, onClose]);

  useLayoutEffect(() => {
    if (!open || !currentStep) return;

    const measure = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      setTargetBox(findVisibleTargetRect(currentStep.target));
    };

    measure();
    const t1 = window.setTimeout(measure, 60);
    const t2 = window.setTimeout(measure, 180);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, currentStep, stepIndex]);

  if (typeof document === "undefined") return null;

  // Compute optimal coach card position & curved arrow geometry relative to targetBox
  const cardWidth = Math.min(340, viewport.w - 32);
  const estimatedCardHeight = 236;
  const gap = 48;

  let cardLeft = (viewport.w - cardWidth) / 2;
  let cardTop = (viewport.h - estimatedCardHeight) / 2;
  let resolvedSide: "right" | "left" | "bottom" | "top" =
    currentStep.preferredPlacement;

  if (targetBox) {
    const spaceRight = viewport.w - (targetBox.left + targetBox.width);
    const spaceLeft = targetBox.left;
    const spaceBottom = viewport.h - (targetBox.top + targetBox.height);
    const spaceTop = targetBox.top;

    if (
      resolvedSide === "right" &&
      spaceRight < cardWidth + gap + 16 &&
      spaceLeft >= cardWidth + gap + 16
    ) {
      resolvedSide = "left";
    } else if (
      resolvedSide === "left" &&
      spaceLeft < cardWidth + gap + 16 &&
      spaceRight >= cardWidth + gap + 16
    ) {
      resolvedSide = "right";
    } else if (
      (resolvedSide === "right" || resolvedSide === "left") &&
      spaceRight < cardWidth + gap + 16 &&
      spaceLeft < cardWidth + gap + 16
    ) {
      resolvedSide = spaceBottom >= estimatedCardHeight + gap ? "bottom" : "top";
    } else if (
      resolvedSide === "bottom" &&
      spaceBottom < estimatedCardHeight + gap + 16 &&
      spaceTop >= estimatedCardHeight + gap + 16
    ) {
      resolvedSide = "top";
    }

    if (resolvedSide === "right") {
      cardLeft = Math.min(
        viewport.w - cardWidth - 16,
        targetBox.left + targetBox.width + gap
      );
      cardTop = Math.max(
        16,
        Math.min(
          viewport.h - estimatedCardHeight - 16,
          targetBox.top + targetBox.height / 2 - estimatedCardHeight / 2
        )
      );
    } else if (resolvedSide === "left") {
      cardLeft = Math.max(16, targetBox.left - cardWidth - gap);
      cardTop = Math.max(
        16,
        Math.min(
          viewport.h - estimatedCardHeight - 16,
          targetBox.top + targetBox.height / 2 - estimatedCardHeight / 2
        )
      );
    } else if (resolvedSide === "bottom") {
      cardLeft = Math.max(
        16,
        Math.min(
          viewport.w - cardWidth - 16,
          targetBox.left + targetBox.width / 2 - cardWidth / 2
        )
      );
      cardTop = Math.min(
        viewport.h - estimatedCardHeight - 16,
        targetBox.top + targetBox.height + gap
      );
    } else {
      cardLeft = Math.max(
        16,
        Math.min(
          viewport.w - cardWidth - 16,
          targetBox.left + targetBox.width / 2 - cardWidth / 2
        )
      );
      cardTop = Math.max(16, targetBox.top - estimatedCardHeight - gap);
    }
  }

  // Curved directional arrow start (from card edge) -> end (to target highlight edge)
  let arrowStart = { x: 0, y: 0 };
  let arrowEnd = { x: 0, y: 0 };
  let arrowControl = { x: 0, y: 0 };
  let showArrow = false;

  if (targetBox) {
    showArrow = true;
    const targetCenterY = targetBox.top + targetBox.height / 2;
    const targetCenterX = targetBox.left + targetBox.width / 2;

    if (resolvedSide === "right") {
      const endY = Math.max(
        targetBox.top + 14,
        Math.min(targetBox.top + targetBox.height - 14, targetCenterY)
      );
      const startY = Math.max(
        cardTop + 34,
        Math.min(cardTop + estimatedCardHeight - 34, endY + 14)
      );
      arrowStart = { x: cardLeft - 6, y: startY };
      arrowEnd = {
        x: targetBox.left + targetBox.width + 8,
        y: endY,
      };
      arrowControl = {
        x: (arrowStart.x + arrowEnd.x) / 2,
        y: endY,
      };
    } else if (resolvedSide === "left") {
      const endY = Math.max(
        targetBox.top + 14,
        Math.min(targetBox.top + targetBox.height - 14, targetCenterY)
      );
      const startY = Math.max(
        cardTop + 34,
        Math.min(cardTop + estimatedCardHeight - 34, endY + 14)
      );
      arrowStart = { x: cardLeft + cardWidth + 6, y: startY };
      arrowEnd = {
        x: targetBox.left - 8,
        y: endY,
      };
      arrowControl = {
        x: (arrowStart.x + arrowEnd.x) / 2,
        y: endY,
      };
    } else if (resolvedSide === "bottom") {
      const endX = Math.max(
        targetBox.left + 16,
        Math.min(targetBox.left + targetBox.width - 16, targetCenterX)
      );
      const startX = Math.max(
        cardLeft + 36,
        Math.min(cardLeft + cardWidth - 36, endX + 14)
      );
      arrowStart = { x: startX, y: cardTop - 6 };
      arrowEnd = {
        x: endX,
        y: targetBox.top + targetBox.height + 8,
      };
      arrowControl = {
        x: endX,
        y: (arrowStart.y + arrowEnd.y) / 2,
      };
    } else {
      const endX = Math.max(
        targetBox.left + 16,
        Math.min(targetBox.left + targetBox.width - 16, targetCenterX)
      );
      const startX = Math.max(
        cardLeft + 36,
        Math.min(cardLeft + cardWidth - 36, endX + 14)
      );
      arrowStart = { x: startX, y: cardTop + estimatedCardHeight + 6 };
      arrowEnd = {
        x: endX,
        y: targetBox.top - 8,
      };
      arrowControl = {
        x: endX,
        y: (arrowStart.y + arrowEnd.y) / 2,
      };
    }
  }

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === ONBOARDING_TOUR_STEPS.length - 1;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="onboarding-tour-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          style={{ isolation: "isolate" }}
          className="fixed inset-0 z-[105] overflow-hidden select-none"
        >
          {/* Click-blocking backdrop + GPU-safe CSS box-shadow spotlight cutout (avoids Chromium SVG mask repaint artifacts under CustomCursor) */}
          <div
            aria-hidden="true"
            className="pointer-events-auto fixed inset-0 overflow-hidden"
          >
            {targetBox ? (
              <motion.div
                initial={false}
                animate={{
                  left: targetBox.left,
                  top: targetBox.top,
                  width: targetBox.width,
                  height: targetBox.height,
                }}
                transition={{ type: "spring", stiffness: 360, damping: 32 }}
                style={{
                  transform: "translateZ(0)",
                  willChange: "left, top, width, height",
                  boxShadow:
                    "0 0 0 9999px rgba(12, 12, 14, 0.44), 0 0 0 2px rgba(255, 255, 255, 0.92), 0 0 0 6px rgba(255, 255, 255, 0.22)",
                }}
                className="pointer-events-none fixed rounded-2xl"
              />
            ) : (
              <div className="pointer-events-none fixed inset-0 bg-[rgba(12,12,14,0.44)]" />
            )}
          </div>

          {/* Curved Indicator Arrow pointing from Coach Card to Spotlight Region */}
          {showArrow && (
            <svg
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 z-10 h-full w-full overflow-visible"
              width={viewport.w}
              height={viewport.h}
              style={{ transform: "translateZ(0)" }}
            >
              <defs>
                <marker
                  id="vinylcard-tour-arrowhead-shadow"
                  markerUnits="userSpaceOnUse"
                  markerWidth="16"
                  markerHeight="16"
                  refX="11"
                  refY="8"
                  orient="auto"
                >
                  <path
                    d="M 4 3.5 L 11 8 L 4 12.5"
                    fill="none"
                    stroke="#000000"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </marker>
                <marker
                  id="vinylcard-tour-arrowhead"
                  markerUnits="userSpaceOnUse"
                  markerWidth="16"
                  markerHeight="16"
                  refX="11"
                  refY="8"
                  orient="auto"
                >
                  <path
                    d="M 4 3.5 L 11 8 L 4 12.5"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </marker>
              </defs>
              <motion.path
                key={`arrow-shadow-${currentStep.id}`}
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 0.35 }}
                transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                d={`M ${arrowStart.x} ${arrowStart.y} Q ${arrowControl.x} ${arrowControl.y} ${arrowEnd.x} ${arrowEnd.y}`}
                fill="none"
                stroke="#000000"
                strokeWidth="4"
                strokeLinecap="round"
                markerEnd="url(#vinylcard-tour-arrowhead-shadow)"
              />
              <motion.path
                key={`arrow-${currentStep.id}`}
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                d={`M ${arrowStart.x} ${arrowStart.y} Q ${arrowControl.x} ${arrowControl.y} ${arrowEnd.x} ${arrowEnd.y}`}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2.2"
                strokeLinecap="round"
                markerEnd="url(#vinylcard-tour-arrowhead)"
              />
            </svg>
          )}

          {/* Floating Frosted Glass Coach Card */}
          <motion.div
            key={`coach-${currentStep.id}`}
            initial={{ opacity: 0, scale: 0.96, y: 6 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              left: cardLeft,
              top: cardTop,
            }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{
              left: { type: "spring", stiffness: 360, damping: 32 },
              top: { type: "spring", stiffness: 360, damping: 32 },
              opacity: { duration: 0.18 },
              scale: { duration: 0.2 },
            }}
            role="dialog"
            aria-modal="true"
            aria-label={`新手导航：${currentStep.title}`}
            style={{
              width: cardWidth,
              transform: "translateZ(0)",
              backdropFilter: "blur(60px) saturate(220%)",
              WebkitBackdropFilter: "blur(60px) saturate(220%)",
            }}
            className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] fixed z-20 flex flex-col gap-3.5 rounded-2xl p-4"
          >
            {/* Step Progress & Close */}
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-5 items-center gap-1 rounded-full bg-[#1D1D1F] px-2 text-[10.5px] font-semibold text-white tabular-nums dark:bg-[#F5F5F7] dark:text-[#1D1D1F]">
                  <Compass className="h-3 w-3" />
                  <span>
                    {stepIndex + 1} / {ONBOARDING_TOUR_STEPS.length}
                  </span>
                </span>
                <span className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                  {currentStep.badge}
                </span>
              </div>
              <button
                type="button"
                aria-label="退出新手导航"
                onClick={onClose}
                className="am-glass-btn flex h-6 w-6 items-center justify-center rounded-full"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Title & Description */}
            <div>
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {currentStep.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                {currentStep.description}
              </p>
            </div>

            {/* Actionable Hint Pill-Free Strip */}
            <div className="flex items-center gap-1.5 rounded-xl bg-black/[0.045] px-2.5 py-1.5 text-[11px] font-medium text-[#1D1D1F] dark:bg-white/[0.07] dark:text-[#F5F5F7]">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
              <span>{currentStep.actionHint}</span>
            </div>

            {/* Navigation Footer */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                onClick={onClose}
                className="text-[11px] font-medium text-[#6E6E73] transition-colors hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
              >
                跳过引导
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isFirst}
                  onClick={() => onStepChange(Math.max(0, stepIndex - 1))}
                  className="am-glass-btn inline-flex h-7 items-center gap-0.5 rounded-full px-2.5 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3 w-3" />
                  <span>上一步</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isLast) {
                      onClose();
                    } else {
                      onStepChange(stepIndex + 1);
                    }
                  }}
                  className="am-glass-btn-contrast inline-flex h-7 items-center gap-0.5 rounded-full px-3 text-[11px] font-semibold"
                >
                  <span>{isLast ? "完成引导" : "下一步"}</span>
                  {!isLast && <ChevronRight className="h-3 w-3" />}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
