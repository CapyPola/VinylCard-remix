import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useSpring } from "motion/react";
import { Plus, X } from "lucide-react";
import {
  processMoreAlbumUploadFile,
  tryUploadMediaToServer,
} from "../utils/imageProcessor";
import { resolveDisplayCoverUrl } from "./VinylCard";

interface MoreAlbumsFluidGridProps {
  albums: string[];
  mode?: "editor" | "preview";
  radiusPct?: number;
  gridGapClass?: string;
  interactive?: boolean;
  onSwap: (fromIdx: number, toIdx: number) => void;
  onUploadFile?: (idx: number, dataUrl: string) => void;
  onRemove?: (idx: number) => void;
}

interface SlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ActiveDragState {
  activeIdx: number;
  key: string;
  thumbUrl: string;
  cellW: number;
  cellH: number;
  settling: boolean;
}

interface MagnetInfo {
  targetIdx: number;
  strength: number;
  pullX: number;
  pullY: number;
}

interface DisplacedStretch {
  scaleX: number;
  scaleY: number;
}

interface DragSessionRef {
  pointerId: number;
  activeIdx: number;
  key: string;
  thumbUrl: string;
  startClientX: number;
  startClientY: number;
  prevClientX: number;
  prevClientY: number;
  prevTime: number;
  grabOffsetX: number; // local CSS px inside cell
  grabOffsetY: number;
  cellW: number;
  cellH: number;
  started: boolean;
  lastSwapTime: number;
  lastSwappedPair: string | null;
  lastMagnetIdx: number | null;
}

const FIXED_KEYS = Array.from({ length: 8 }, (_, i) => `more-album-item-${i}`);

// Fast overdamped viscous spring (zeta >= 1.28 -> crisp, silky glide, zero bounce)
const VISCOUS_POS_TRANSITION = {
  type: "spring" as const,
  stiffness: 430,
  damping: 48,
  mass: 0.76,
};

const VISCOUS_SHAPE_TRANSITION = {
  type: "spring" as const,
  stiffness: 460,
  damping: 48,
  mass: 0.72,
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

export const MoreAlbumsFluidGrid: React.FC<MoreAlbumsFluidGridProps> = ({
  albums,
  mode = "editor",
  radiusPct = 6,
  gridGapClass = "gap-2",
  interactive = true,
  onSwap,
  onUploadFile,
  onRemove,
}) => {
  const slotCount = mode === "preview" ? Math.min(8, albums.length) : 8;
  const normalizedRadiusPct = clamp(radiusPct, 0, 50);

  // slotKeys[posIdx] = key currently residing at grid position posIdx
  const [slotKeys, setSlotKeys] = useState<string[]>(() => [...FIXED_KEYS]);
  const [slotRects, setSlotRects] = useState<SlotRect[]>([]);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [magnetInfo, setMagnetInfo] = useState<MagnetInfo | null>(null);
  const [displacedMap, setDisplacedMap] = useState<Record<string, DisplacedStretch>>({});

  const gridRef = useRef<HTMLDivElement | null>(null);
  const anchorRefs = useRef<(HTMLDivElement | null)[]>(Array(8).fill(null));
  const sessionRef = useRef<DragSessionRef | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const decayTimerRef = useRef<number | null>(null);
  const displacedTimersRef = useRef<Record<string, number>>({});
  const prevPosByKeyRef = useRef<Record<string, number>>({});

  const albumsRef = useRef(albums);
  albumsRef.current = albums;
  const slotKeysRef = useRef(slotKeys);
  slotKeysRef.current = slotKeys;
  const slotRectsRef = useRef(slotRects);
  slotRectsRef.current = slotRects;
  const slotCountRef = useRef(slotCount);
  slotCountRef.current = slotCount;
  const radiusPctRef = useRef(normalizedRadiusPct);
  radiusPctRef.current = normalizedRadiusPct;
  const onSwapRef = useRef(onSwap);
  onSwapRef.current = onSwap;

  // Fast overdamped viscous MotionValues for dragged item (zero bounce)
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const dragX = useSpring(rawX, { stiffness: 640, damping: 56, mass: 0.62 });
  const dragY = useSpring(rawY, { stiffness: 640, damping: 56, mass: 0.62 });

  const rawScaleX = useMotionValue(1);
  const rawScaleY = useMotionValue(1);
  const fluidScaleX = useSpring(rawScaleX, { stiffness: 460, damping: 46, mass: 0.68 });
  const fluidScaleY = useSpring(rawScaleY, { stiffness: 460, damping: 46, mass: 0.68 });

  const rawRotate = useMotionValue(0);
  const fluidRotate = useSpring(rawRotate, { stiffness: 460, damping: 46, mass: 0.68 });

  const rawRadius = useMotionValue(4);
  const fluidRadius = useSpring(rawRadius, { stiffness: 460, damping: 46, mass: 0.68 });

  const measureRects = useCallback(() => {
    const gridEl = gridRef.current;
    if (!gridEl) return;
    const count = slotCountRef.current;
    const next: SlotRect[] = [];
    for (let i = 0; i < count; i++) {
      const el = anchorRefs.current[i];
      if (!el) {
        next.push({ x: 0, y: 0, w: 0, h: 0 });
      } else {
        next.push({
          x: el.offsetLeft,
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
            Math.abs(r.x - next[i].x) < 0.5 &&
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
  }, [measureRects, slotCount, albums.length, gridGapClass]);

  useEffect(() => {
    const gridEl = gridRef.current;
    if (!gridEl) return;
    const ro = new ResizeObserver(() => measureRects());
    ro.observe(gridEl);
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

  // Track slot position changes of non-dragged keys to apply smooth viscous displacement elongation
  useEffect(() => {
    const rects = slotRectsRef.current;
    const nextPosMap: Record<string, number> = {};
    for (let idx = 0; idx < slotCount; idx++) {
      const k = slotKeys[idx];
      if (k) nextPosMap[k] = idx;
    }

    const prevPosMap = prevPosByKeyRef.current;
    const updates: Record<string, DisplacedStretch> = {};

    Object.entries(nextPosMap).forEach(([k, newIdx]) => {
      const oldIdx = prevPosMap[k];
      if (
        oldIdx !== undefined &&
        oldIdx !== newIdx &&
        sessionRef.current?.key !== k &&
        rects[oldIdx] &&
        rects[newIdx]
      ) {
        const dx = Math.abs(rects[newIdx].x - rects[oldIdx].x);
        const dy = Math.abs(rects[newIdx].y - rects[oldIdx].y);
        updates[k] =
          dx >= dy
            ? { scaleX: 1.075, scaleY: 0.94 }
            : { scaleX: 0.94, scaleY: 1.075 };

        if (displacedTimersRef.current[k]) {
          window.clearTimeout(displacedTimersRef.current[k]);
        }
        displacedTimersRef.current[k] = window.setTimeout(() => {
          setDisplacedMap((prev) => {
            if (!prev[k]) return prev;
            const copy = { ...prev };
            delete copy[k];
            return copy;
          });
        }, 105);
      }
    });

    prevPosByKeyRef.current = nextPosMap;
    if (Object.keys(updates).length > 0) {
      setDisplacedMap((prev) => ({ ...prev, ...updates }));
    }
  }, [slotKeys, slotCount]);

  const computeBaseRadiusPx = (cellW: number) =>
    (cellW * radiusPctRef.current) / 100;

  const triggerFluidDecay = () => {
    if (decayTimerRef.current) window.clearTimeout(decayTimerRef.current);
    decayTimerRef.current = window.setTimeout(() => {
      const sess = sessionRef.current;
      if (!sess?.started) return;
      const baseR = computeBaseRadiusPx(sess.cellW);
      rawScaleX.set(1.045);
      rawScaleY.set(1.045);
      rawRotate.set(0);
      rawRadius.set(Math.min(sess.cellW * 0.5, baseR + 2.5));
    }, 45);
  };

  const triggerViscousSwapMorph = (dx: number, dy: number, cellW: number) => {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const baseR = computeBaseRadiusPx(cellW);
    if (absX >= absY) {
      rawScaleX.set(1.1);
      rawScaleY.set(0.94);
    } else {
      rawScaleX.set(0.94);
      rawScaleY.set(1.1);
    }
    rawRadius.set(Math.min(cellW * 0.5, baseR + 4));
    window.setTimeout(() => {
      if (!sessionRef.current?.started) return;
      rawScaleX.set(1.045);
      rawScaleY.set(1.045);
      rawRadius.set(Math.min(cellW * 0.5, baseR + 2.5));
    }, 75);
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

      const destRect = slotRectsRef.current[sess.activeIdx];
      if (cancelled || !destRect || destRect.w <= 0) {
        setActiveDrag(null);
        return;
      }

      const baseR = computeBaseRadiusPx(destRect.w);
      setActiveDrag((prev) => (prev ? { ...prev, settling: true } : null));

      // Fast smooth viscous glide into the final slot — zero overshoot / zero bounce
      const easeOutFluid = [0.22, 1, 0.36, 1] as const;
      animate(dragX, destRect.x, { duration: 0.15, ease: easeOutFluid });
      animate(dragY, destRect.y, { duration: 0.15, ease: easeOutFluid });
      animate(fluidScaleX, 1, { duration: 0.15, ease: easeOutFluid });
      animate(fluidScaleY, 1, { duration: 0.15, ease: easeOutFluid });
      animate(fluidRotate, 0, { duration: 0.13, ease: easeOutFluid });
      animate(fluidRadius, baseR, { duration: 0.15, ease: easeOutFluid });
      rawX.jump(destRect.x);
      rawY.jump(destRect.y);
      rawScaleX.jump(1);
      rawScaleY.jump(1);
      rawRotate.jump(0);
      rawRadius.jump(baseR);

      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = window.setTimeout(() => {
        setActiveDrag(null);
      }, 155);
    },
    [
      dragX,
      dragY,
      fluidRadius,
      fluidRotate,
      fluidScaleX,
      fluidScaleY,
      rawRadius,
      rawRotate,
      rawScaleX,
      rawScaleY,
      rawX,
      rawY,
    ]
  );

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const sess = sessionRef.current;
      if (!sess || e.pointerId !== sess.pointerId) return;

      const gridEl = gridRef.current;
      if (!gridEl) return;
      const gridRect = gridEl.getBoundingClientRect();
      const scaleX = gridEl.offsetWidth > 0 ? gridRect.width / gridEl.offsetWidth : 1;
      const scaleY = gridEl.offsetHeight > 0 ? gridRect.height / gridEl.offsetHeight : 1;

      const distScreen = Math.hypot(
        e.clientX - sess.startClientX,
        e.clientY - sess.startClientY
      );

      if (!sess.started) {
        if (distScreen < 5) return;
        const rects = slotRectsRef.current;
        const originRect = rects[sess.activeIdx];
        if (!originRect || originRect.w <= 0) return;

        if (settleTimerRef.current) {
          window.clearTimeout(settleTimerRef.current);
          settleTimerRef.current = null;
        }

        sess.started = true;
        const localPointerX = (e.clientX - gridRect.left) / scaleX;
        const localPointerY = (e.clientY - gridRect.top) / scaleY;
        const startLeft = localPointerX - sess.grabOffsetX;
        const startTop = localPointerY - sess.grabOffsetY;
        const baseR = computeBaseRadiusPx(sess.cellW);

        rawX.jump(startLeft);
        rawY.jump(startTop);
        dragX.jump(startLeft);
        dragY.jump(startTop);

        rawScaleX.jump(1);
        rawScaleY.jump(1);
        fluidScaleX.jump(1);
        fluidScaleY.jump(1);
        rawRotate.jump(0);
        fluidRotate.jump(0);
        rawRadius.jump(baseR);
        fluidRadius.jump(baseR);

        // Smooth viscous lift
        rawScaleX.set(1.05);
        rawScaleY.set(1.045);
        rawRadius.set(Math.min(sess.cellW * 0.5, baseR + 2.5));

        setActiveDrag({
          activeIdx: sess.activeIdx,
          key: sess.key,
          thumbUrl: sess.thumbUrl,
          cellW: sess.cellW,
          cellH: sess.cellH,
          settling: false,
        });
      }

      const now = performance.now();
      const dt = Math.max(8, now - sess.prevTime);
      const vx = (((e.clientX - sess.prevClientX) / scaleX) / dt) * 16;
      const vy = (((e.clientY - sess.prevClientY) / scaleY) / dt) * 16;
      sess.prevClientX = e.clientX;
      sess.prevClientY = e.clientY;
      sess.prevTime = now;

      const localPointerX = (e.clientX - gridRect.left) / scaleX;
      const localPointerY = (e.clientY - gridRect.top) / scaleY;
      let baseLeft = localPointerX - sess.grabOffsetX;
      let baseTop = localPointerY - sess.grabOffsetY;
      const centerX = baseLeft + sess.cellW / 2;
      const centerY = baseTop + sess.cellH / 2;

      const rects = slotRectsRef.current;
      const count = slotCountRef.current;
      const magneticRadius = Math.max(sess.cellW, sess.cellH) * 0.96;
      const swapThreshold = Math.min(sess.cellW, sess.cellH) * 0.56;

      let closestIdx = -1;
      let closestDist = Infinity;
      let closestDx = 0;
      let closestDy = 0;

      for (let i = 0; i < count; i++) {
        if (i === sess.activeIdx) continue;
        const r = rects[i];
        if (!r || r.w <= 0) continue;
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        const dx = cx - centerX;
        const dy = cy - centerY;
        const dist = Math.hypot(dx, dy);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = i;
          closestDx = dx;
          closestDy = dy;
        }
      }

      let nextMagnet: MagnetInfo | null = null;
      let magBiasX = 0;
      let magBiasY = 0;
      let magStrength = 0;

      if (closestIdx !== -1 && closestDist < magneticRadius) {
        magStrength = clamp(1 - closestDist / magneticRadius, 0, 1);
        const stickyCurve = magStrength * magStrength * (3 - 2 * magStrength);
        baseLeft += closestDx * stickyCurve * 0.24;
        baseTop += closestDy * stickyCurve * 0.24;

        const pullMag = Math.max(0.001, closestDist);
        const leanPx = stickyCurve * Math.min(6, sess.cellW * 0.085);
        nextMagnet = {
          targetIdx: closestIdx,
          strength: stickyCurve,
          pullX: (-closestDx / pullMag) * leanPx,
          pullY: (-closestDy / pullMag) * leanPx,
        };

        const absDx = Math.abs(closestDx);
        const absDy = Math.abs(closestDy);
        if (absDx + absDy > 0.1) {
          const axisBias = (absDx - absDy) / (absDx + absDy);
          magBiasX = axisBias * stickyCurve * 0.065;
          magBiasY = -axisBias * stickyCurve * 0.065;
        }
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
        (now - sess.lastSwapTime > 105 || pairKey !== sess.lastSwappedPair)
      ) {
        const fromIdx = sess.activeIdx;
        const toIdx = closestIdx;

        const updatedKeys = [...slotKeysRef.current];
        const tmpKey = updatedKeys[fromIdx];
        updatedKeys[fromIdx] = updatedKeys[toIdx];
        updatedKeys[toIdx] = tmpKey;
        slotKeysRef.current = updatedKeys;
        setSlotKeys(updatedKeys);

        onSwapRef.current(fromIdx, toIdx);

        sess.activeIdx = toIdx;
        sess.lastSwapTime = now;
        sess.lastSwappedPair = pairKey;
        sess.lastMagnetIdx = null;
        setMagnetInfo(null);

        setActiveDrag((prev) =>
          prev
            ? {
                ...prev,
                activeIdx: toIdx,
              }
            : null
        );

        triggerViscousSwapMorph(closestDx, closestDy, sess.cellW);
      } else {
        const speed = Math.hypot(vx, vy);
        const speedNorm = clamp(speed / 24, 0, 1);
        const velBias =
          speed > 1.2
            ? (Math.abs(vx) - Math.abs(vy)) / (Math.abs(vx) + Math.abs(vy) + 0.001)
            : 0;
        const velDeform = speedNorm * 0.08 * velBias;
        const baseR = computeBaseRadiusPx(sess.cellW);

        rawScaleX.set(1.045 + velDeform + magBiasX + magStrength * 0.02);
        rawScaleY.set(1.045 - velDeform + magBiasY + magStrength * 0.02);
        rawRotate.set(clamp(vx * 0.25, -4.5, 4.5));
        rawRadius.set(
          Math.min(sess.cellW * 0.5, baseR + speedNorm * 2.5 + magStrength * 3)
        );
        triggerFluidDecay();
      }

      rawX.set(baseLeft);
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
    fluidRadius,
    fluidRotate,
    fluidScaleX,
    fluidScaleY,
    rawRadius,
    rawRotate,
    rawScaleX,
    rawScaleY,
    rawX,
    rawY,
  ]);

  const handleSlotPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    idx: number,
    slotKey: string,
    thumbUrl: string
  ) => {
    if (!interactive || e.button !== 0 || activeDrag?.settling) return;
    e.stopPropagation();

    const gridEl = gridRef.current;
    const anchorEl = anchorRefs.current[idx];
    if (!gridEl || !anchorEl) return;

    const gridRect = gridEl.getBoundingClientRect();
    const anchorRect = anchorEl.getBoundingClientRect();
    const scaleX = gridEl.offsetWidth > 0 ? gridRect.width / gridEl.offsetWidth : 1;
    const scaleY = gridEl.offsetHeight > 0 ? gridRect.height / gridEl.offsetHeight : 1;

    sessionRef.current = {
      pointerId: e.pointerId,
      activeIdx: idx,
      key: slotKey,
      thumbUrl,
      startClientX: e.clientX,
      startClientY: e.clientY,
      prevClientX: e.clientX,
      prevClientY: e.clientY,
      prevTime: performance.now(),
      grabOffsetX: (e.clientX - anchorRect.left) / scaleX,
      grabOffsetY: (e.clientY - anchorRect.top) / scaleY,
      cellW: anchorEl.offsetWidth,
      cellH: anchorEl.offsetHeight,
      started: false,
      lastSwapTime: 0,
      lastSwappedPair: null,
      lastMagnetIdx: null,
    };
  };

  return (
    <div ref={gridRef} className={`relative grid grid-cols-4 ${gridGapClass} select-none`}>
      {/* Layer 1: Static anchor cells (upload buttons & vacated magnetic cradles) */}
      {Array.from({ length: slotCount }).map((_, idx) => {
        const url = albums[idx] ?? "";
        const resolvedThumb = resolveDisplayCoverUrl(url);
        const isDraggedSlot = activeDrag !== null && activeDrag.activeIdx === idx;

        return (
          <div
            key={`anchor-${idx}`}
            ref={(el) => {
              anchorRefs.current[idx] = el;
            }}
            className="relative aspect-square"
          >
            {isDraggedSlot ? (
              <motion.div
                initial={false}
                animate={{
                  scale: activeDrag.settling ? 0.98 : 0.94,
                  opacity: activeDrag.settling ? 0.25 : 0.85,
                }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                style={{ borderRadius: `${normalizedRadiusPct}%` }}
                className="h-full w-full border border-dashed border-black/25 bg-black/[0.04] shadow-inner dark:border-white/25 dark:bg-white/[0.06]"
              />
            ) : !resolvedThumb && mode === "editor" ? (
              <label
                style={{ borderRadius: `${normalizedRadiusPct}%` }}
                className="flex h-full w-full cursor-pointer flex-col items-center justify-center border border-black/[0.08] bg-black/[0.04] p-1 text-center text-[#86868B] transition-colors hover:bg-black/[0.06] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#98989D] dark:hover:bg-white/[0.1]"
              >
                <Plus className="h-4 w-4" />
                <span className="mt-0.5 text-[9px]">#{idx + 1}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={async (e) => {
                    const inputEl = e.currentTarget;
                    const file = inputEl.files?.[0];
                    if (file && onUploadFile) {
                      try {
                        const processed = await processMoreAlbumUploadFile(file);
                        const uploadedUrl = await tryUploadMediaToServer(
                          "more-albums",
                          processed.dataUrl
                        );
                        onUploadFile(idx, uploadedUrl || processed.dataUrl);
                      } catch {
                        // Ignore unsupported or corrupted files silently in slot uploader
                      } finally {
                        inputEl.value = "";
                      }
                    }
                  }}
                />
              </label>
            ) : (
              <div className="pointer-events-none h-full w-full opacity-0" />
            )}
          </div>
        );
      })}

      {/* Layer 2: Fixed-DOM-order persistent items positioned by slotRects[posIdx] so swapped covers glide smoothly */}
      {slotRects.length >= slotCount &&
        FIXED_KEYS.map((slotKey) => {
          const posIdx = slotKeys.indexOf(slotKey);
          if (posIdx < 0 || posIdx >= slotCount) return null;

          const rect = slotRects[posIdx];
          if (!rect || rect.w <= 0) return null;

          const url = albums[posIdx] ?? "";
          const resolvedThumb = resolveDisplayCoverUrl(url);
          if (!resolvedThumb) return null;

          const isThisDragged = activeDrag?.key === slotKey;
          const isMagnetTarget = !isThisDragged && magnetInfo?.targetIdx === posIdx;
          const displacedStretch = !isThisDragged ? displacedMap[slotKey] : undefined;
          const isDisplaced = Boolean(displacedStretch);

          const baseRadiusPx = (rect.w * normalizedRadiusPct) / 100;
          const targetRadiusPx = isMagnetTarget
            ? Math.min(rect.w * 0.5, baseRadiusPx + magnetInfo.strength * 3.5)
            : baseRadiusPx;

          const targetX = rect.x + (isMagnetTarget ? magnetInfo.pullX : 0);
          const targetY = rect.y + (isMagnetTarget ? magnetInfo.pullY : 0);
          const targetScale = isMagnetTarget ? 1 - magnetInfo.strength * 0.06 : 1;
          const targetScaleX = displacedStretch ? displacedStretch.scaleX : targetScale;
          const targetScaleY = displacedStretch ? displacedStretch.scaleY : targetScale;

          return (
            <motion.div
              key={slotKey}
              initial={false}
              animate={{
                x: targetX,
                y: targetY,
                scaleX: targetScaleX,
                scaleY: targetScaleY,
                borderRadius: targetRadiusPx,
              }}
              transition={
                isThisDragged
                  ? { duration: 0 }
                  : {
                      x: VISCOUS_POS_TRANSITION,
                      y: VISCOUS_POS_TRANSITION,
                      scaleX: VISCOUS_SHAPE_TRANSITION,
                      scaleY: VISCOUS_SHAPE_TRANSITION,
                      borderRadius: VISCOUS_SHAPE_TRANSITION,
                    }
              }
              onPointerDown={(e) =>
                handleSlotPointerDown(e, posIdx, slotKey, resolvedThumb)
              }
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: rect.w,
                height: rect.h,
                zIndex: isDisplaced ? 25 : isMagnetTarget ? 20 : 10,
                opacity: isThisDragged ? 0 : 1,
                pointerEvents: isThisDragged || !interactive ? "none" : "auto",
              }}
              className={`group overflow-hidden border ${
                mode === "preview"
                  ? "border-black/10 bg-black/5"
                  : "bg-black/[0.04] dark:bg-white/[0.06]"
              } ${interactive ? "cursor-grab touch-none active:cursor-grabbing" : ""} ${
                isMagnetTarget
                  ? mode === "preview"
                    ? "border-black/35 shadow-[0_6px_16px_rgba(0,0,0,0.14)] ring-2 ring-black/15"
                    : "border-black/35 shadow-[0_6px_16px_rgba(0,0,0,0.14)] ring-2 ring-black/15 dark:border-white/45 dark:shadow-[0_6px_16px_rgba(0,0,0,0.38)] dark:ring-white/20"
                  : mode === "preview"
                    ? "border-black/10"
                    : "border-black/[0.08] dark:border-white/[0.12]"
              }`}
            >
              <img
                src={resolvedThumb}
                alt={`Other album ${posIdx + 1}`}
                draggable={false}
                className="pointer-events-none h-full w-full object-cover select-none"
                referrerPolicy="no-referrer"
              />
              {mode === "editor" && onRemove && (
                <button
                  type="button"
                  aria-label={`移除第 ${posIdx + 1} 张专辑封面`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(posIdx);
                  }}
                  className="absolute top-1 right-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </motion.div>
          );
        })}

      {/* Floating viscous dragged thumbnail */}
      {activeDrag && (
        <motion.div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: activeDrag.cellW,
            height: activeDrag.cellH,
            x: dragX,
            y: dragY,
            scaleX: fluidScaleX,
            scaleY: fluidScaleY,
            rotate: fluidRotate,
            borderRadius: fluidRadius,
            zIndex: 40,
            pointerEvents: "none",
          }}
          className="overflow-hidden border border-white/60 bg-white/20 shadow-[0_16px_32px_-8px_rgba(0,0,0,0.28),0_4px_12px_rgba(0,0,0,0.12)] ring-1 ring-black/10 dark:border-white/30 dark:ring-white/20"
        >
          <img
            src={activeDrag.thumbUrl}
            alt="Dragging album cover"
            draggable={false}
            className="h-full w-full object-cover select-none"
            referrerPolicy="no-referrer"
          />
          {magnetInfo && magnetInfo.strength > 0.2 && (
            <div
              className="pointer-events-none absolute inset-0 rounded-[inherit] ring-2 ring-inset ring-white/55 transition-opacity"
              style={{ opacity: magnetInfo.strength * 0.65 }}
            />
          )}
        </motion.div>
      )}
    </div>
  );
};
