import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from "motion/react";
import { GripVertical } from "lucide-react";
import type { CardTextModuleId } from "../types/card";

export interface FluidModuleOrderItem {
  id: CardTextModuleId;
  label: string;
  hasContent: boolean;
  isVisible: boolean;
}

interface FluidModuleOrderListProps {
  items: FluidModuleOrderItem[];
  onReorder: (nextOrder: CardTextModuleId[]) => void;
  onToggleVisibility: (modId: CardTextModuleId) => void;
}

interface SlotRect {
  y: number;
  w: number;
  h: number;
}

interface ActiveDragState {
  id: CardTextModuleId;
  label: string;
  hasContent: boolean;
  isVisible: boolean;
  activeIdx: number;
  rowW: number;
  rowH: number;
  settling: boolean;
}

interface MagnetInfo {
  targetIdx: number;
  strength: number;
  pullY: number;
}

interface DisplacedStretch {
  scaleX: number;
  scaleY: number;
}

interface DragSession {
  pointerId: number;
  id: CardTextModuleId;
  label: string;
  hasContent: boolean;
  isVisible: boolean;
  activeIdx: number;
  startClientX: number;
  startClientY: number;
  prevClientY: number;
  prevTime: number;
  grabOffsetY: number;
  rowW: number;
  rowH: number;
  started: boolean;
  lastSwapTime: number;
  lastSwappedPair: string | null;
  lastMagnetIdx: number | null;
}

// Overdamped viscous spring (smooth silky glide, zero harsh bounce)
const VISCOUS_POS_TRANSITION = {
  type: "spring" as const,
  stiffness: 430,
  damping: 44,
  mass: 0.72,
};

const VISCOUS_SHAPE_TRANSITION = {
  type: "spring" as const,
  stiffness: 460,
  damping: 46,
  mass: 0.68,
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function arrayMove<T>(arr: readonly T[], fromIndex: number, toIndex: number): T[] {
  const next = [...arr];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

const FROSTED_ROW_STYLE: React.CSSProperties = {
  backdropFilter: "blur(60px) saturate(220%)",
  WebkitBackdropFilter: "blur(60px) saturate(220%)",
  boxShadow: "inset 0 0 0 1px #fff3, 0 4px 18px rgba(0, 0, 0, 0.09)",
};

const FLOATING_ROW_STYLE: React.CSSProperties = {
  backdropFilter: "blur(60px) saturate(220%)",
  WebkitBackdropFilter: "blur(60px) saturate(220%)",
  boxShadow: "inset 0 0 0 1px rgba(255, 255, 255, 0.28), 0 14px 38px var(--am-dialog-shadow)",
};

const RowCheckboxButton: React.FC<{
  label: string;
  hasContent: boolean;
  isVisible: boolean;
  onToggle: () => void;
}> = ({ label, hasContent, isVisible, onToggle }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={isVisible}
    aria-label={`是否显示${label}`}
    disabled={!hasContent}
    onPointerDown={(e) => e.stopPropagation()}
    onClick={(e) => {
      e.stopPropagation();
      onToggle();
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
);

export const FluidModuleOrderList: React.FC<FluidModuleOrderListProps> = ({
  items,
  onReorder,
  onToggleVisibility,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const anchorRefs = useRef<(HTMLDivElement | null)[]>([]);
  const sessionRef = useRef<DragSession | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const decayTimerRef = useRef<number | null>(null);
  const displacedTimersRef = useRef<Record<string, number>>({});
  const prevPosByIdRef = useRef<Record<string, number>>({});

  const [slotRects, setSlotRects] = useState<SlotRect[]>([]);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [magnetInfo, setMagnetInfo] = useState<MagnetInfo | null>(null);
  const [displacedMap, setDisplacedMap] = useState<Record<string, DisplacedStretch>>({});

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const slotRectsRef = useRef(slotRects);
  slotRectsRef.current = slotRects;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  // Viscous spring motion values for floating dragged row & gooey bridge
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const dragX = useSpring(rawX, { stiffness: 520, damping: 46, mass: 0.62 });
  const dragY = useSpring(rawY, { stiffness: 620, damping: 52, mass: 0.62 });

  const rawScaleX = useMotionValue(1);
  const rawScaleY = useMotionValue(1);
  const fluidScaleX = useSpring(rawScaleX, { stiffness: 460, damping: 44, mass: 0.68 });
  const fluidScaleY = useSpring(rawScaleY, { stiffness: 460, damping: 44, mass: 0.68 });

  const rawTargetY = useMotionValue(0);
  const targetAnchorY = useSpring(rawTargetY, { stiffness: 460, damping: 42, mass: 0.68 });

  const activeRowHRef = useRef(36);
  activeRowHRef.current = activeDrag?.rowH ?? 36;

  // Elastic waist bridge transforms linking target slot droplet <-> dragged bar droplet
  const waistY = useTransform([dragY, targetAnchorY], ([dy, ty]: number[]) => {
    const h = activeRowHRef.current;
    return (dy + ty) / 2 + h * 0.14;
  });

  const waistScaleX = useTransform([dragY, targetAnchorY], ([dy, ty]: number[]) =>
    clamp(0.94 - Math.abs(dy - ty) * 0.0045, 0.36, 0.94)
  );

  const measureRects = useCallback(() => {
    const count = itemsRef.current.length;
    const next: SlotRect[] = [];
    for (let i = 0; i < count; i++) {
      const el = anchorRefs.current[i];
      if (!el) {
        next.push({ y: 0, w: 0, h: 0 });
      } else {
        next.push({
          y: el.offsetTop,
          w: el.offsetWidth,
          h: el.offsetHeight,
        });
      }
    }
    setSlotRects((prev) => {
      if (
        prev.length === next.length &&
        prev.every(
          (r, i) =>
            Math.abs(r.y - next[i].y) < 0.5 &&
            Math.abs(r.w - next[i].w) < 0.5 &&
            Math.abs(r.h - next[i].h) < 0.5
        )
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    measureRects();
  }, [measureRects, items.length]);

  useEffect(() => {
    const containerEl = containerRef.current;
    if (!containerEl || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measureRects());
    ro.observe(containerEl);
    window.addEventListener("resize", measureRects);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measureRects);
    };
  }, [measureRects]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      if (decayTimerRef.current) window.clearTimeout(decayTimerRef.current);
      Object.values(displacedTimersRef.current).forEach((t) => window.clearTimeout(t));
    };
  }, []);

  // Keep activeIdx synced if items reorder or change externally
  useEffect(() => {
    if (!activeDrag) return;
    const nextIdx = items.findIndex((item) => item.id === activeDrag.id);
    if (nextIdx === -1) {
      sessionRef.current = null;
      setActiveDrag(null);
      setMagnetInfo(null);
      return;
    }
    const targetRect = slotRects[nextIdx];
    if (targetRect && targetRect.h > 0) {
      rawTargetY.set(targetRect.y);
    }
    if (sessionRef.current && sessionRef.current.id === activeDrag.id) {
      sessionRef.current.activeIdx = nextIdx;
    }
    if (activeDrag.activeIdx !== nextIdx) {
      setActiveDrag((prev) => (prev ? { ...prev, activeIdx: nextIdx } : null));
    }
  }, [items, slotRects, activeDrag, rawTargetY]);

  // Apply viscous stretch to displaced non-dragged rows when they glide to a new slot
  useEffect(() => {
    const nextPosMap: Record<string, number> = {};
    items.forEach((item, idx) => {
      nextPosMap[item.id] = idx;
    });

    const prevPosMap = prevPosByIdRef.current;
    const updates: Record<string, DisplacedStretch> = {};

    Object.entries(nextPosMap).forEach(([id, newIdx]) => {
      const oldIdx = prevPosMap[id];
      if (
        oldIdx !== undefined &&
        oldIdx !== newIdx &&
        sessionRef.current?.id !== id
      ) {
        updates[id] = { scaleX: 0.975, scaleY: 1.07 };
        if (displacedTimersRef.current[id]) {
          window.clearTimeout(displacedTimersRef.current[id]);
        }
        displacedTimersRef.current[id] = window.setTimeout(() => {
          setDisplacedMap((prev) => {
            if (!prev[id]) return prev;
            const copy = { ...prev };
            delete copy[id];
            return copy;
          });
        }, 110);
      }
    });

    prevPosByIdRef.current = nextPosMap;
    if (Object.keys(updates).length > 0) {
      setDisplacedMap((prev) => ({ ...prev, ...updates }));
    }
  }, [items]);

  const triggerFluidDecay = () => {
    if (decayTimerRef.current) window.clearTimeout(decayTimerRef.current);
    decayTimerRef.current = window.setTimeout(() => {
      if (!sessionRef.current?.started) return;
      rawScaleX.set(1.022);
      rawScaleY.set(1.022);
    }, 55);
  };

  const triggerViscousSwapMorph = () => {
    rawScaleX.set(0.968);
    rawScaleY.set(1.068);
    window.setTimeout(() => {
      if (!sessionRef.current?.started) return;
      rawScaleX.set(1.022);
      rawScaleY.set(1.022);
    }, 85);
  };

  const finishDrag = useCallback(
    (cancelled = false) => {
      const sess = sessionRef.current;
      sessionRef.current = null;
      if (decayTimerRef.current) window.clearTimeout(decayTimerRef.current);
      setMagnetInfo(null);

      if (!sess || !sess.started) {
        setActiveDrag(null);
        return;
      }

      const currentIdx = itemsRef.current.findIndex((it) => it.id === sess.id);
      const destRect = slotRectsRef.current[currentIdx >= 0 ? currentIdx : sess.activeIdx];
      if (cancelled || !destRect || destRect.h <= 0) {
        setActiveDrag(null);
        return;
      }

      setActiveDrag((prev) => (prev ? { ...prev, settling: true } : null));

      const easeOutFluid = [0.22, 1, 0.36, 1] as const;
      animate(dragX, 0, { duration: 0.16, ease: easeOutFluid });
      animate(dragY, destRect.y, { duration: 0.16, ease: easeOutFluid });
      animate(fluidScaleX, 1, { duration: 0.16, ease: easeOutFluid });
      animate(fluidScaleY, 1, { duration: 0.16, ease: easeOutFluid });
      rawX.jump(0);
      rawY.jump(destRect.y);
      rawScaleX.jump(1);
      rawScaleY.jump(1);

      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = window.setTimeout(() => {
        setActiveDrag(null);
      }, 165);
    },
    [dragX, dragY, fluidScaleX, fluidScaleY, rawScaleX, rawScaleY, rawX, rawY]
  );

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const sess = sessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;

      const containerEl = containerRef.current;
      if (!containerEl) return;
      const containerRect = containerEl.getBoundingClientRect();
      const scaleX =
        containerEl.offsetWidth > 0 ? containerRect.width / containerEl.offsetWidth : 1;
      const scaleY =
        containerEl.offsetHeight > 0 ? containerRect.height / containerEl.offsetHeight : 1;

      const distScreen = Math.hypot(
        e.clientX - sess.startClientX,
        e.clientY - sess.startClientY
      );

      if (!sess.started) {
        if (distScreen < 4) return;
        const rects = slotRectsRef.current;
        const originRect = rects[sess.activeIdx];
        if (!originRect || originRect.h <= 0) return;

        if (settleTimerRef.current) {
          window.clearTimeout(settleTimerRef.current);
          settleTimerRef.current = null;
        }

        sess.started = true;
        const localPointerY = (e.clientY - containerRect.top) / scaleY;
        const startTop = localPointerY - sess.grabOffsetY;

        rawX.jump(0);
        rawY.jump(startTop);
        dragX.jump(0);
        dragY.jump(startTop);
        rawTargetY.jump(originRect.y);
        targetAnchorY.jump(originRect.y);

        rawScaleX.jump(1);
        rawScaleY.jump(1);
        fluidScaleX.jump(1);
        fluidScaleY.jump(1);

        // Soft viscous lift
        rawScaleX.set(1.025);
        rawScaleY.set(1.022);

        setActiveDrag({
          id: sess.id,
          label: sess.label,
          hasContent: sess.hasContent,
          isVisible: sess.isVisible,
          activeIdx: sess.activeIdx,
          rowW: sess.rowW,
          rowH: sess.rowH,
          settling: false,
        });
      }

      const now = performance.now();
      const dt = Math.max(8, now - sess.prevTime);
      const vy = (((e.clientY - sess.prevClientY) / scaleY) / dt) * 16;
      sess.prevClientY = e.clientY;
      sess.prevTime = now;

      const localDeltaX = (e.clientX - sess.startClientX) / scaleX;
      const localPointerY = (e.clientY - containerRect.top) / scaleY;
      const rects = slotRectsRef.current;
      const count = itemsRef.current.length;

      const minBoundY = (rects[0]?.y ?? 0) - 10;
      const lastRect = rects[count - 1];
      const maxBoundY =
        lastRect && lastRect.h > 0 ? lastRect.y + 10 : Math.max(0, containerEl.offsetHeight - sess.rowH);

      let baseTop = clamp(localPointerY - sess.grabOffsetY, minBoundY, maxBoundY);
      const dragCenterY = baseTop + sess.rowH / 2;

      const activeRect = rects[sess.activeIdx];
      const activeDist = activeRect
        ? Math.abs(activeRect.y + activeRect.h / 2 - dragCenterY)
        : Infinity;

      const rowPitch = sess.rowH + 8;
      const magneticRadius = rowPitch * 0.96;
      const swapThreshold = sess.rowH * 0.62;

      let closestIdx = -1;
      let closestDist = Infinity;
      let closestDy = 0;

      for (let i = 0; i < count; i++) {
        if (i === sess.activeIdx) continue;
        const r = rects[i];
        if (!r || r.h <= 0) continue;
        const cy = r.y + r.h / 2;
        const dy = cy - dragCenterY;
        const dist = Math.abs(dy);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = i;
          closestDy = dy;
        }
      }

      let nextMagnet: MagnetInfo | null = null;
      let magStrength = 0;

      if (closestIdx !== -1 && closestDist < magneticRadius) {
        magStrength = clamp(1 - closestDist / magneticRadius, 0, 1);
        const stickyCurve = magStrength * magStrength * (3 - 2 * magStrength);
        baseTop += closestDy * stickyCurve * 0.16;

        const dir = closestDy >= 0 ? -1 : 1;
        nextMagnet = {
          targetIdx: closestIdx,
          strength: stickyCurve,
          pullY: dir * stickyCurve * Math.min(4.5, sess.rowH * 0.12),
        };
      }

      if (nextMagnet || sess.lastMagnetIdx !== null) {
        sess.lastMagnetIdx = nextMagnet ? nextMagnet.targetIdx : null;
        setMagnetInfo(nextMagnet);
      }

      const pairKey =
        closestIdx !== -1
          ? [Math.min(sess.activeIdx, closestIdx), Math.max(sess.activeIdx, closestIdx)].join("-")
          : null;

      if (
        closestIdx !== -1 &&
        closestDist < swapThreshold &&
        closestDist < activeDist - 4 &&
        (now - sess.lastSwapTime > 105 || pairKey !== sess.lastSwappedPair)
      ) {
        const fromIdx = sess.activeIdx;
        const toIdx = closestIdx;
        const currentIds = itemsRef.current.map((it) => it.id);
        const nextIds = arrayMove(currentIds, fromIdx, toIdx);

        onReorderRef.current(nextIds);

        sess.activeIdx = toIdx;
        sess.lastSwapTime = now;
        sess.lastSwappedPair = pairKey;
        sess.lastMagnetIdx = null;
        setMagnetInfo(null);

        const nextTargetRect = rects[toIdx];
        if (nextTargetRect) {
          rawTargetY.set(nextTargetRect.y);
        }

        setActiveDrag((prev) => (prev ? { ...prev, activeIdx: toIdx } : null));
        triggerViscousSwapMorph();
      } else {
        const speedNorm = clamp(Math.abs(vy) / 22, 0, 1);
        const stretchY = speedNorm * 0.058;
        const squeezeX = speedNorm * 0.024;
        rawScaleX.set(1.022 - squeezeX + magStrength * 0.008);
        rawScaleY.set(1.022 + stretchY + magStrength * 0.012);
        triggerFluidDecay();
      }

      rawX.set(clamp(localDeltaX * 0.12, -7, 7));
      rawY.set(baseTop);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const sess = sessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;
      finishDrag(false);
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const sess = sessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;
      finishDrag(true);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };
  }, [
    dragX,
    dragY,
    finishDrag,
    fluidScaleX,
    fluidScaleY,
    rawScaleX,
    rawScaleY,
    rawTargetY,
    rawX,
    rawY,
    targetAnchorY,
  ]);

  const handleRowPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    idx: number,
    item: FluidModuleOrderItem
  ) => {
    if (!item.hasContent || e.button !== 0 || activeDrag?.settling) return;
    e.stopPropagation();

    const anchorEl = anchorRefs.current[idx];
    if (!anchorEl) return;
    const anchorRect = anchorEl.getBoundingClientRect();
    const containerEl = containerRef.current;
    const containerRect = containerEl?.getBoundingClientRect();
    const scaleY =
      containerEl && containerEl.offsetHeight > 0 && containerRect
        ? containerRect.height / containerEl.offsetHeight
        : 1;

    sessionRef.current = {
      pointerId: e.pointerId,
      id: item.id,
      label: item.label,
      hasContent: item.hasContent,
      isVisible: item.isVisible,
      activeIdx: idx,
      startClientX: e.clientX,
      startClientY: e.clientY,
      prevClientY: e.clientY,
      prevTime: performance.now(),
      grabOffsetY: (e.clientY - anchorRect.top) / scaleY,
      rowW: anchorEl.offsetWidth,
      rowH: anchorEl.offsetHeight,
      started: false,
      lastSwapTime: 0,
      lastSwappedPair: null,
      lastMagnetIdx: null,
    };
  };

  return (
    <div ref={containerRef} className="relative space-y-2 select-none">
      {/* Layer 1: Static layout anchors & vacated magnetic cradle */}
      {items.map((item, idx) => {
        const isDraggedSlot = activeDrag !== null && activeDrag.activeIdx === idx;
        return (
          <div
            key={`anchor-${item.id}`}
            ref={(el) => {
              anchorRefs.current[idx] = el;
            }}
            className="relative"
          >
            {/* Invisible height-preserving skeleton matching the frosted row */}
            <div
              aria-hidden="true"
              className="pointer-events-none flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium opacity-0"
            >
              <span className="flex min-w-0 items-center gap-2">
                <GripVertical className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {idx + 1}. {item.label}
                </span>
              </span>
              <span className="inline-flex h-5 shrink-0 items-center gap-1.5 py-0.5 text-[11px]">
                <span>显示</span>
                <span className="block h-4 w-4 shrink-0" />
              </span>
            </div>

            {isDraggedSlot && (
              <motion.div
                initial={false}
                animate={{
                  scaleY: activeDrag.settling ? 0.99 : 0.95,
                  scaleX: activeDrag.settling ? 0.995 : 0.985,
                  opacity: activeDrag.settling ? 0.2 : 0.72,
                }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-none absolute inset-0 rounded-xl border border-dashed border-black/20 bg-black/[0.035] dark:border-white/25 dark:bg-white/[0.05]"
              />
            )}
          </div>
        );
      })}

      {/* Layer 2: Viscous Sticky Gooey Liquid Bridge (#am-fluid-gooey) during active drag */}
      {activeDrag && !activeDrag.settling && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 opacity-[0.14] dark:opacity-[0.22]"
        >
          <div
            className="relative h-full w-full"
            style={{
              filter: "url(#am-fluid-gooey)",
              transform: "translateZ(0)",
            }}
          >
            {/* Anchored droplet at current target slot */}
            <motion.div
              style={{
                y: targetAnchorY,
                height: activeDrag.rowH,
              }}
              className="absolute top-0 right-[6px] left-[6px] rounded-xl bg-[#1D1D1F] dark:bg-white"
            />
            {/* Elastic viscous waist droplet bridging target slot and floating bar */}
            <motion.div
              style={{
                y: waistY,
                scaleX: waistScaleX,
                height: Math.max(12, activeDrag.rowH * 0.72),
              }}
              className="absolute top-0 right-[10px] left-[10px] rounded-xl bg-[#1D1D1F] dark:bg-white"
            />
            {/* Leading droplet attached to the floating dragged row */}
            <motion.div
              style={{
                x: dragX,
                y: dragY,
                height: activeDrag.rowH,
              }}
              className="absolute top-0 right-[4px] left-[4px] rounded-xl bg-[#1D1D1F] dark:bg-white"
            />
          </div>
        </div>
      )}

      {/* Layer 3: Persistent frosted glass option bars gliding viscously between slots */}
      {slotRects.length >= items.length &&
        items.map((item, idx) => {
          const rect = slotRects[idx];
          if (!rect || rect.h <= 0) return null;

          const isThisDragged = activeDrag?.id === item.id;
          const isMagnetTarget = !isThisDragged && magnetInfo?.targetIdx === idx;
          const displacedStretch = !isThisDragged ? displacedMap[item.id] : undefined;

          const targetY = rect.y + (isMagnetTarget ? magnetInfo.pullY : 0);
          const targetScaleX = displacedStretch
            ? displacedStretch.scaleX
            : isMagnetTarget
              ? 1 + magnetInfo.strength * 0.012
              : 1;
          const targetScaleY = displacedStretch
            ? displacedStretch.scaleY
            : isMagnetTarget
              ? 1 - magnetInfo.strength * 0.032
              : 1;

          return (
            <motion.div
              key={item.id}
              initial={false}
              animate={{
                y: targetY,
                scaleX: targetScaleX,
                scaleY: targetScaleY,
              }}
              transition={
                isThisDragged
                  ? { duration: 0 }
                  : {
                      y: VISCOUS_POS_TRANSITION,
                      scaleX: VISCOUS_SHAPE_TRANSITION,
                      scaleY: VISCOUS_SHAPE_TRANSITION,
                    }
              }
              onPointerDown={(e) => handleRowPointerDown(e, idx, item)}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                height: rect.h,
                zIndex: displacedStretch ? 25 : isMagnetTarget ? 22 : 10,
                opacity: isThisDragged ? 0 : item.hasContent ? 1 : 0.45,
                pointerEvents: isThisDragged ? "none" : "auto",
                ...FROSTED_ROW_STYLE,
              }}
              className={`am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                item.hasContent
                  ? "cursor-grab touch-none active:cursor-grabbing hover:bg-white/65 dark:hover:bg-[rgba(48,48,54,0.64)]"
                  : "cursor-not-allowed"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2 text-[#1D1D1F] dark:text-[#F5F5F7]">
                <GripVertical
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-[#86868B] dark:text-[#98989D]"
                />
                <span className="truncate">
                  {idx + 1}. {item.label}
                </span>
              </span>

              <RowCheckboxButton
                label={item.label}
                hasContent={item.hasContent}
                isVisible={item.isVisible}
                onToggle={() => onToggleVisibility(item.id)}
              />
            </motion.div>
          );
        })}

      {/* Layer 4: Floating dragged frosted glass option bar */}
      {activeDrag && (
        <motion.div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: activeDrag.rowW,
            height: activeDrag.rowH,
            x: dragX,
            y: dragY,
            scaleX: fluidScaleX,
            scaleY: fluidScaleY,
            zIndex: 40,
            pointerEvents: "none",
            ...FLOATING_ROW_STYLE,
          }}
          className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium"
        >
          <span className="flex min-w-0 items-center gap-2 text-[#1D1D1F] dark:text-[#F5F5F7]">
            <GripVertical
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0 text-[#1D1D1F]/70 dark:text-white/75"
            />
            <span className="truncate">
              {activeDrag.activeIdx + 1}. {activeDrag.label}
            </span>
          </span>

          <RowCheckboxButton
            label={activeDrag.label}
            hasContent={activeDrag.hasContent}
            isVisible={activeDrag.isVisible}
            onToggle={() => {}}
          />
        </motion.div>
      )}
    </div>
  );
};
