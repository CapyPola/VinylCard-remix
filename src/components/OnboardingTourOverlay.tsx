import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
  ensureTab?: "edit" | "archive" | "community" | "feedback" | "account";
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
      "在「信息录入」上传封面、编辑文字与排布曲目；「我的卡片」管理本机收藏；「卡片社区」浏览并复用精选分享卡片；「意见反馈」交流使用建议。",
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
    title: "高清细节与 3D 折叠检视",
    badge: "预览检查",
    description:
      "点击右上角「放大查看」可进入独立检视模式，支持平面细节滚轮缩放以及实时可交互的 3D 实体折痕预览。",
    actionHint: "点击任意文字模块后，上方工具栏也会平滑滑出字体与对齐控件",
    preferredPlacement: "bottom",
    ensureTab: "edit",
  },
  {
    id: "archive-actions",
    target: "archive-actions",
    title: "保存档案库与 A4 无损导出",
    badge: "存档与输出",
    description:
      "点击「保存至档案库」存入我的卡片；点击「排版 / 导出」可在 A4 纸上自由拼版并导出超清 PNG 或可编辑 PDF，也支持 .vinylcard.json 档案备份。",
    actionHint: "制作完成后，在这里完成存档、拼版打印或文件导出",
    preferredPlacement: "right",
    ensureTab: "edit",
  },
];

interface OnboardingTourOverlayProps {
  open: boolean;
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onClose: () => void;
  onEnsureTab?: (
    tab: "edit" | "archive" | "community" | "feedback" | "account"
  ) => void;
}

interface TargetBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const MOBILE_TARGET_FALLBACKS: Record<string, string> = {
  "sidebar-nav": "sidebar-nav-mobile",
  "archive-actions": "archive-actions-mobile",
};

function findVisibleTargetElement(targetName: string): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const candidateNames = MOBILE_TARGET_FALLBACKS[targetName]
    ? [targetName, MOBILE_TARGET_FALLBACKS[targetName]]
    : [targetName];

  for (const name of candidateNames) {
    const nodes = document.querySelectorAll<HTMLElement>(
      `[data-tour="${name}"]`
    );
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        return el;
      }
    }
  }
  return null;
}

function findVisibleTargetRect(targetName: string): TargetBox | null {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return null;
  }
  const el = findVisibleTargetElement(targetName);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 4 || r.height <= 4) return null;
  const pad = 8;
  const left = Math.max(6, Math.round(r.left - pad));
  const top = Math.max(6, Math.round(r.top - pad));
  const right = Math.min(window.innerWidth - 6, Math.round(r.right + pad));
  const bottom = Math.min(
    window.innerHeight - 6,
    Math.round(r.bottom + pad)
  );
  if (bottom <= top || right <= left) return null;
  return {
    left,
    top,
    width: Math.max(24, right - left),
    height: Math.max(24, bottom - top),
  };
}

function scrollTourTargetIntoView(targetName: string): void {
  if (typeof window === "undefined") return;
  const el = findVisibleTargetElement(targetName);
  if (!el) return;

  const isMobile = window.innerWidth < 1024;
  // Never scroll for fixed bottom nav bar itself
  if (el.dataset.tour === "sidebar-nav-mobile") {
    return;
  }

  const rect = el.getBoundingClientRect();
  const safeTop = isMobile ? 20 : 24;
  const safeBottom = window.innerHeight - (isMobile ? 96 : 24);
  const elHeight = rect.height;

  // If tall container (like editor-pane on mobile), align its top near viewport top
  if (elHeight > safeBottom - safeTop) {
    if (Math.abs(rect.top - safeTop) > 36) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      if (isMobile) {
        window.setTimeout(() => {
          window.scrollBy({ top: -16, behavior: "smooth" });
        }, 40);
      }
    }
    return;
  }

  if (rect.top < safeTop || rect.bottom > safeBottom) {
    el.scrollIntoView({
      behavior: "smooth",
      block: isMobile ? "center" : "nearest",
    });
  }
}

function scrollAppToTop(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  window.scrollTo({ top: 0, behavior: "smooth" });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  document
    .querySelectorAll<HTMLElement>(
      '[data-tour="editor-pane"], main, .overflow-y-auto'
    )
    .forEach((container) => {
      if (container.scrollTop > 0) {
        container.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
}

function buildEvenOddSpotlightPath(
  vw: number,
  vh: number,
  box: TargetBox | null
): string {
  if (!box || box.width <= 0 || box.height <= 0) {
    return `M 0 0 H ${vw} V ${vh} H 0 Z`;
  }
  const { left: x, top: y, width: w, height: h } = box;
  const r = Math.min(16, w / 2, h / 2);
  const x2 = x + w;
  const y2 = y + h;
  return [
    `M 0 0 H ${vw} V ${vh} H 0 Z`,
    `M ${x + r} ${y}`,
    `H ${x2 - r}`,
    `A ${r} ${r} 0 0 1 ${x2} ${y + r}`,
    `V ${y2 - r}`,
    `A ${r} ${r} 0 0 1 ${x2 - r} ${y2}`,
    `H ${x + r}`,
    `A ${r} ${r} 0 0 1 ${x} ${y2 - r}`,
    `V ${y + r}`,
    `A ${r} ${r} 0 0 1 ${x + r} ${y} Z`,
  ].join(" ");
}

function buildArrowheadPath(
  tipX: number,
  tipY: number,
  fromX: number,
  fromY: number,
  wingLen = 8,
  wingSpreadDeg = 32
): string {
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const spread = (wingSpreadDeg * Math.PI) / 180;
  const x1 = tipX - wingLen * Math.cos(angle - spread);
  const y1 = tipY - wingLen * Math.sin(angle - spread);
  const x2 = tipX - wingLen * Math.cos(angle + spread);
  const y2 = tipY - wingLen * Math.sin(angle + spread);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

export const OnboardingTourOverlay: React.FC<OnboardingTourOverlayProps> = ({
  open,
  stepIndex,
  onStepChange,
  onClose,
  onEnsureTab,
}) => {
  const [targetBox, setTargetBox] = useState<TargetBox | null>(null);
  const [viewport, setViewport] = useState(() =>
    typeof window !== "undefined"
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 800 }
  );
  const [measuredCardHeight, setMeasuredCardHeight] = useState(236);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const pathRef = useRef<SVGPathElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const animRectRef = useRef<TargetBox | null>(null);
  const animRafRef = useRef<number | null>(null);

  const currentStep =
    ONBOARDING_TOUR_STEPS[stepIndex] ?? ONBOARDING_TOUR_STEPS[0];

  // Synchronous fallback ensures first paint already has target rect, card position & arrow
  const resolvedTargetBox =
    targetBox ?? (open ? findVisibleTargetRect(currentStep.target) : null);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      if (animRafRef.current !== null) {
        window.cancelAnimationFrame(animRafRef.current);
        animRafRef.current = null;
      }
      animRectRef.current = null;
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        scrollAppToTop();
      }
      return;
    }
    wasOpenRef.current = true;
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
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport((prev) =>
        prev.w === vw && prev.h === vh ? prev : { w: vw, h: vh }
      );

      const nextBox = findVisibleTargetRect(currentStep.target);
      setTargetBox((prev) => {
        if (!prev && !nextBox) return prev;
        if (
          prev &&
          nextBox &&
          prev.left === nextBox.left &&
          prev.top === nextBox.top &&
          prev.width === nextBox.width &&
          prev.height === nextBox.height
        ) {
          return prev;
        }
        return nextBox;
      });
    };

    const scrollTimer = window.setTimeout(() => {
      scrollTourTargetIntoView(currentStep.target);
      measure();
    }, 80);

    measure();
    const rafId = window.requestAnimationFrame(measure);
    const t1 = window.setTimeout(measure, 180);
    const t2 = window.setTimeout(measure, 360);
    const t3 = window.setTimeout(measure, 580);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(scrollTimer);
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, currentStep, stepIndex]);

  useLayoutEffect(() => {
    if (!open || !cardRef.current) return;
    const el = cardRef.current;
    const updateHeight = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 40) {
        setMeasuredCardHeight((prev) => (Math.abs(prev - h) > 1 ? h : prev));
      }
    };
    updateHeight();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, stepIndex]);

  // Smoothly interpolate SVG evenodd spotlight cutout + border ring without 9999px box-shadow flicker
  useLayoutEffect(() => {
    if (!open || !resolvedTargetBox) return;

    const applyRect = (rect: TargetBox) => {
      animRectRef.current = rect;
      if (pathRef.current) {
        pathRef.current.setAttribute(
          "d",
          buildEvenOddSpotlightPath(viewport.w, viewport.h, rect)
        );
      }
      if (ringRef.current) {
        ringRef.current.style.left = `${rect.left}px`;
        ringRef.current.style.top = `${rect.top}px`;
        ringRef.current.style.width = `${rect.width}px`;
        ringRef.current.style.height = `${rect.height}px`;
      }
    };

    const from = animRectRef.current;
    if (!from) {
      applyRect(resolvedTargetBox);
      return;
    }

    if (
      Math.abs(from.left - resolvedTargetBox.left) < 0.5 &&
      Math.abs(from.top - resolvedTargetBox.top) < 0.5 &&
      Math.abs(from.width - resolvedTargetBox.width) < 0.5 &&
      Math.abs(from.height - resolvedTargetBox.height) < 0.5
    ) {
      applyRect(resolvedTargetBox);
      return;
    }

    if (animRafRef.current !== null) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }

    const startRect = { ...from };
    const endRect = { ...resolvedTargetBox };
    const startTime = performance.now();
    const duration = 260;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      // Cubic ease-out matching [0.16, 1, 0.3, 1] feel
      const eased = 1 - Math.pow(1 - t, 3);
      applyRect({
        left: startRect.left + (endRect.left - startRect.left) * eased,
        top: startRect.top + (endRect.top - startRect.top) * eased,
        width: startRect.width + (endRect.width - startRect.width) * eased,
        height: startRect.height + (endRect.height - startRect.height) * eased,
      });
      if (t < 1) {
        animRafRef.current = window.requestAnimationFrame(tick);
      } else {
        animRafRef.current = null;
      }
    };

    animRafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (animRafRef.current !== null) {
        window.cancelAnimationFrame(animRafRef.current);
        animRafRef.current = null;
      }
    };
  }, [open, resolvedTargetBox, viewport.w, viewport.h]);

  const layout = useMemo(() => {
    const isMobile = viewport.w < 1024;
    const cardWidth = Math.min(340, viewport.w - 24);
    const cardHeight = measuredCardHeight;
    const gap = isMobile ? 28 : 46;
    const bottomSafe = isMobile ? 88 : 16;

    let cardLeft = (viewport.w - cardWidth) / 2;
    let cardTop = Math.max(16, (viewport.h - bottomSafe - cardHeight) / 2);
    let resolvedSide: "right" | "left" | "bottom" | "top" =
      currentStep.preferredPlacement;

    if (resolvedTargetBox) {
      const spaceRight =
        viewport.w - (resolvedTargetBox.left + resolvedTargetBox.width);
      const spaceLeft = resolvedTargetBox.left;
      const spaceBottom =
        viewport.h -
        bottomSafe -
        (resolvedTargetBox.top + resolvedTargetBox.height);
      const spaceTop = resolvedTargetBox.top;

      if (isMobile) {
        resolvedSide = spaceBottom >= spaceTop ? "bottom" : "top";
      } else if (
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
        resolvedSide = spaceBottom >= cardHeight + gap ? "bottom" : "top";
      } else if (
        resolvedSide === "bottom" &&
        spaceBottom < cardHeight + gap + 16 &&
        spaceTop >= cardHeight + gap + 16
      ) {
        resolvedSide = "top";
      }

      if (resolvedSide === "right") {
        cardLeft = Math.min(
          viewport.w - cardWidth - 16,
          resolvedTargetBox.left + resolvedTargetBox.width + gap
        );
        cardTop = Math.max(
          16,
          Math.min(
            viewport.h - cardHeight - bottomSafe,
            resolvedTargetBox.top +
              resolvedTargetBox.height / 2 -
              cardHeight / 2
          )
        );
      } else if (resolvedSide === "left") {
        cardLeft = Math.max(16, resolvedTargetBox.left - cardWidth - gap);
        cardTop = Math.max(
          16,
          Math.min(
            viewport.h - cardHeight - bottomSafe,
            resolvedTargetBox.top +
              resolvedTargetBox.height / 2 -
              cardHeight / 2
          )
        );
      } else if (resolvedSide === "bottom") {
        cardLeft = Math.max(
          12,
          Math.min(
            viewport.w - cardWidth - 12,
            resolvedTargetBox.left +
              resolvedTargetBox.width / 2 -
              cardWidth / 2
          )
        );
        cardTop = Math.max(
          12,
          Math.min(
            viewport.h - cardHeight - bottomSafe,
            resolvedTargetBox.top + resolvedTargetBox.height + gap
          )
        );
      } else {
        cardLeft = Math.max(
          12,
          Math.min(
            viewport.w - cardWidth - 12,
            resolvedTargetBox.left +
              resolvedTargetBox.width / 2 -
              cardWidth / 2
          )
        );
        cardTop = Math.max(
          12,
          Math.min(
            viewport.h - cardHeight - bottomSafe,
            resolvedTargetBox.top - cardHeight - gap
          )
        );
      }
    }

    let arrowStart = { x: 0, y: 0 };
    let arrowEnd = { x: 0, y: 0 };
    let arrowControl = { x: 0, y: 0 };
    let showArrow = false;

    if (resolvedTargetBox) {
      showArrow = true;
      const targetCenterY =
        resolvedTargetBox.top + resolvedTargetBox.height / 2;
      const targetCenterX =
        resolvedTargetBox.left + resolvedTargetBox.width / 2;

      if (resolvedSide === "right") {
        const endY = Math.max(
          resolvedTargetBox.top + 14,
          Math.min(
            resolvedTargetBox.top + resolvedTargetBox.height - 14,
            targetCenterY
          )
        );
        const startY = Math.max(
          cardTop + 34,
          Math.min(cardTop + cardHeight - 34, endY + 14)
        );
        arrowStart = { x: cardLeft - 6, y: startY };
        arrowEnd = {
          x: resolvedTargetBox.left + resolvedTargetBox.width + 8,
          y: endY,
        };
        arrowControl = {
          x: (arrowStart.x + arrowEnd.x) / 2,
          y: endY,
        };
      } else if (resolvedSide === "left") {
        const endY = Math.max(
          resolvedTargetBox.top + 14,
          Math.min(
            resolvedTargetBox.top + resolvedTargetBox.height - 14,
            targetCenterY
          )
        );
        const startY = Math.max(
          cardTop + 34,
          Math.min(cardTop + cardHeight - 34, endY + 14)
        );
        arrowStart = { x: cardLeft + cardWidth + 6, y: startY };
        arrowEnd = {
          x: resolvedTargetBox.left - 8,
          y: endY,
        };
        arrowControl = {
          x: (arrowStart.x + arrowEnd.x) / 2,
          y: endY,
        };
      } else if (resolvedSide === "bottom") {
        const endX = Math.max(
          resolvedTargetBox.left + 16,
          Math.min(
            resolvedTargetBox.left + resolvedTargetBox.width - 16,
            targetCenterX
          )
        );
        const startX = Math.max(
          cardLeft + 36,
          Math.min(cardLeft + cardWidth - 36, endX + 14)
        );
        arrowStart = { x: startX, y: cardTop - 6 };
        arrowEnd = {
          x: endX,
          y: resolvedTargetBox.top + resolvedTargetBox.height + 8,
        };
        arrowControl = {
          x: endX,
          y: (arrowStart.y + arrowEnd.y) / 2,
        };
      } else {
        const endX = Math.max(
          resolvedTargetBox.left + 16,
          Math.min(
            resolvedTargetBox.left + resolvedTargetBox.width - 16,
            targetCenterX
          )
        );
        const startX = Math.max(
          cardLeft + 36,
          Math.min(cardLeft + cardWidth - 36, endX + 14)
        );
        arrowStart = { x: startX, y: cardTop + cardHeight + 6 };
        arrowEnd = {
          x: endX,
          y: resolvedTargetBox.top - 8,
        };
        arrowControl = {
          x: endX,
          y: (arrowStart.y + arrowEnd.y) / 2,
        };
      }
    }

    return {
      cardWidth,
      cardLeft: Math.round(cardLeft),
      cardTop: Math.round(cardTop),
      showArrow,
      arrowStart,
      arrowBodyPath: `M ${arrowStart.x.toFixed(1)} ${arrowStart.y.toFixed(1)} Q ${arrowControl.x.toFixed(1)} ${arrowControl.y.toFixed(1)} ${arrowEnd.x.toFixed(1)} ${arrowEnd.y.toFixed(1)}`,
      arrowHeadPath: buildArrowheadPath(
        arrowEnd.x,
        arrowEnd.y,
        arrowControl.x,
        arrowControl.y
      ),
    };
  }, [
    viewport,
    measuredCardHeight,
    currentStep.preferredPlacement,
    resolvedTargetBox,
  ]);

  if (typeof document === "undefined") return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === ONBOARDING_TOUR_STEPS.length - 1;
  const initialSpotlightPath = buildEvenOddSpotlightPath(
    viewport.w,
    viewport.h,
    animRectRef.current ?? resolvedTargetBox
  );

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="onboarding-tour-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[105] overflow-hidden select-none"
        >
          {/* SVG evenodd cutout scrim: eliminates 9999px box-shadow flicker & Chromium mask artifacts */}
          <svg
            aria-hidden="true"
            className="pointer-events-auto fixed inset-0 h-full w-full"
            width={viewport.w}
            height={viewport.h}
          >
            <path
              ref={pathRef}
              d={initialSpotlightPath}
              fillRule="evenodd"
              fill="rgba(12, 12, 14, 0.46)"
            />
          </svg>

          {/* Clean Spotlight Ring (pure border, no 9999px shadow spread) */}
          {resolvedTargetBox && (
            <div
              ref={ringRef}
              aria-hidden="true"
              style={{
                left: (animRectRef.current ?? resolvedTargetBox).left,
                top: (animRectRef.current ?? resolvedTargetBox).top,
                width: (animRectRef.current ?? resolvedTargetBox).width,
                height: (animRectRef.current ?? resolvedTargetBox).height,
              }}
              className="pointer-events-none fixed rounded-2xl border-2 border-white/90"
            />
          )}

          {/* Crisp Single-Stroke Curved Indicator Arrow (no SVG marker glitches or black halo) */}
          {layout.showArrow && (
            <motion.svg
              key={`arrow-layer-${currentStep.id}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2, delay: 0.05 }}
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 z-10 h-full w-full overflow-visible"
              width={viewport.w}
              height={viewport.h}
            >
              <circle
                cx={layout.arrowStart.x}
                cy={layout.arrowStart.y}
                r="2.5"
                fill="#FFFFFF"
                fillOpacity="0.92"
              />
              <path
                d={layout.arrowBodyPath}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d={layout.arrowHeadPath}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </motion.svg>
          )}

          {/* Persistent Apple Music Frosted Glass Coach Card (glides smoothly without remount flicker) */}
          <motion.div
            ref={cardRef}
            initial={{
              opacity: 0,
              scale: 0.96,
              left: layout.cardLeft,
              top: layout.cardTop,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              left: layout.cardLeft,
              top: layout.cardTop,
            }}
            exit={{ opacity: 0, scale: 0.96 }}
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
              width: layout.cardWidth,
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

            {/* Title, Description & Action Hint */}
            <motion.div
              key={`content-${currentStep.id}`}
              initial={{ opacity: 0.45 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.16 }}
            >
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {currentStep.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                {currentStep.description}
              </p>

              <div className="mt-3.5 flex items-center gap-1.5 rounded-xl bg-black/[0.045] px-2.5 py-1.5 text-[11px] font-medium text-[#1D1D1F] dark:bg-white/[0.07] dark:text-[#F5F5F7]">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                <span>{currentStep.actionHint}</span>
              </div>
            </motion.div>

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
