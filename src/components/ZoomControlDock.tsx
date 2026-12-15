import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import { FluidSegmentedControl } from "./FluidSegmentedControl";

export type ZoomCameraPreset = "front-angle" | "front" | "back" | "side-spine";

interface ZoomControlDockProps {
  zoomMode: "2d" | "3d";
  onZoomModeChange: (mode: "2d" | "3d") => void;
  activePreset: ZoomCameraPreset;
  onSelectPreset: (preset: ZoomCameraPreset) => void;
  foldDegrees: number;
  onFoldDegreesChange: (deg: number) => void;
  onToggleFoldReset: () => void;
  isTrifold: boolean;
  isDarkMode: boolean;
}

export const ZoomControlDock: React.FC<ZoomControlDockProps> = ({
  zoomMode,
  onZoomModeChange,
  activePreset,
  onSelectPreset,
  foldDegrees,
  onFoldDegreesChange,
  onToggleFoldReset,
  isTrifold,
  isDarkMode,
}) => {
  const shadowFilterId = useId();
  const shadowMaskId = useId();
  const dockWrapRef = useRef<HTMLDivElement | null>(null);
  const dockTabRef = useRef<HTMLButtonElement | null>(null);
  const dockBarRef = useRef<HTMLDivElement | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [dockShape, setDockShape] = useState<{
    w: number;
    h: number;
    glassClipPath: string;
    shadowPath: string;
    outerPath: string;
    innerHighlightPath: string;
  } | null>(null);

  const is2d = zoomMode === "2d";

  const updateDockShape = () => {
    const tabEl = dockTabRef.current;
    const barEl = dockBarRef.current;
    if (!tabEl || !barEl) return;

    // Read unscaled layout dimensions so fluid morph scaleX/scaleY animations never distort SVG clip geometry
    const w = barEl.offsetWidth;
    const barH = barEl.offsetHeight;
    const tabW = tabEl.offsetWidth;
    const tabH = tabEl.offsetHeight;
    if (w <= 0 || barH <= 0 || tabW <= 0 || tabH <= 0) return;

    const h = tabH + barH;
    const rb0 = Math.min(16, barH / 2);
    const rt0 = Math.min(9, Math.max(4, tabH * 0.4));
    const rf0 = Math.min(8, Math.max(0, (w - tabW) / 2 - rb0 - 2), tabH * 0.42);
    const tx1Base = (w - tabW) / 2;
    const tx2Base = (w + tabW) / 2;

    const buildPath = (inset: number) => {
      const left = inset;
      const right = w - inset;
      const top = inset;
      const bottom = h - inset;
      const barTop = tabH + inset;
      const rb = Math.max(4, rb0 - inset);
      const rt = Math.max(3, rt0 - inset);
      const rf = rf0 > 0 ? rf0 + inset : 0;
      const tx1 = tx1Base + inset;
      const tx2 = tx2Base - inset;

      return [
        `M ${tx1 + rt} ${top}`,
        `L ${tx2 - rt} ${top}`,
        `Q ${tx2} ${top} ${tx2} ${top + rt}`,
        `L ${tx2} ${barTop - rf}`,
        `Q ${tx2} ${barTop} ${tx2 + rf} ${barTop}`,
        `L ${right - rb} ${barTop}`,
        `A ${rb} ${rb} 0 0 1 ${right} ${barTop + rb}`,
        `L ${right} ${bottom - rb}`,
        `A ${rb} ${rb} 0 0 1 ${right - rb} ${bottom}`,
        `L ${left + rb} ${bottom}`,
        `A ${rb} ${rb} 0 0 1 ${left} ${bottom - rb}`,
        `L ${left} ${barTop + rb}`,
        `A ${rb} ${rb} 0 0 1 ${left + rb} ${barTop}`,
        `L ${tx1 - rf} ${barTop}`,
        `Q ${tx1} ${barTop} ${tx1} ${barTop - rf}`,
        `L ${tx1} ${top + rt}`,
        `Q ${tx1} ${top} ${tx1 + rt} ${top}`,
        "Z",
      ].join(" ");
    };

    setDockShape({
      w,
      h,
      shadowPath: buildPath(0.5),
      glassClipPath: buildPath(0.5),
      outerPath: buildPath(0.25),
      innerHighlightPath: buildPath(1.0),
    });
  };

  useLayoutEffect(() => {
    if (!dockCollapsed) {
      updateDockShape();
    }
  }, [zoomMode, dockCollapsed, isDarkMode, isTrifold]);

  useEffect(() => {
    if (dockCollapsed) return;
    const wrapEl = dockWrapRef.current;
    if (!wrapEl) return;
    const ro = new ResizeObserver(() => updateDockShape());
    ro.observe(wrapEl);
    if (dockTabRef.current) ro.observe(dockTabRef.current);
    if (dockBarRef.current) ro.observe(dockBarRef.current);
    window.addEventListener("resize", updateDockShape);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateDockShape);
    };
  }, [dockCollapsed]);

  return (
    <div
      data-zoom-toolbar="true"
      className="pointer-events-none absolute inset-x-0 bottom-[calc(0.875rem+env(safe-area-inset-bottom))] z-30 flex justify-center sm:bottom-5"
    >
      <div className="relative flex w-full justify-center">
        <AnimatePresence initial={false} mode="sync">
          {!dockCollapsed ? (
            <motion.div
              key="zoom-dock-expanded"
              ref={dockWrapRef}
              initial={{ opacity: 0, scaleX: 0.22, scaleY: 0.36, y: 2 }}
              animate={{
                opacity: 1,
                scaleX: 1,
                scaleY: 1,
                y: 0,
                transition: {
                  scaleX: { type: "spring", stiffness: 360, damping: 25, mass: 0.78 },
                  scaleY: { type: "spring", stiffness: 420, damping: 24, mass: 0.72 },
                  y: { type: "spring", stiffness: 380, damping: 26 },
                  opacity: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
                },
              }}
              exit={{
                opacity: 0,
                scaleX: 0.18,
                scaleY: 0.32,
                y: 2,
                pointerEvents: "none",
                transition: {
                  scaleX: { duration: 0.28, ease: [0.36, 0, 0.2, 1] },
                  scaleY: { duration: 0.25, ease: [0.36, 0, 0.2, 1] },
                  y: { duration: 0.25, ease: [0.36, 0, 0.2, 1] },
                  opacity: { duration: 0.2, delay: 0.04, ease: "easeIn" },
                },
              }}
              transformTemplate={({ scaleX, scaleY, y }, generated) =>
                Number(scaleX) === 1 &&
                Number(scaleY) === 1 &&
                (y === 0 || y === "0px" || y === undefined)
                  ? "none"
                  : generated
              }
              style={{ transformOrigin: "50% 100%" }}
              className="pointer-events-auto absolute bottom-0 w-[min(840px,calc(100vw-16px))] sm:w-[min(840px,94vw)]"
            >
              {dockShape && (
                <>
                  {/* Strictly exterior drop shadow (masked outside glass perimeter so zero fringe bleeds onto border) */}
                  <svg
                    aria-hidden="true"
                    width={dockShape.w}
                    height={dockShape.h}
                    viewBox={`0 0 ${dockShape.w} ${dockShape.h}`}
                    style={{ width: dockShape.w, height: dockShape.h }}
                    className="pointer-events-none absolute top-0 left-0 z-0 overflow-visible"
                  >
                    <defs>
                      <filter
                        id={shadowFilterId}
                        x="-30%"
                        y="-40%"
                        width="160%"
                        height="220%"
                      >
                        <feOffset dx="0" dy="8" in="SourceAlpha" result="off" />
                        <feGaussianBlur stdDeviation="20" in="off" result="blur" />
                        <feFlood
                          floodColor="#000000"
                          floodOpacity={isDarkMode ? 0.48 : 0.16}
                          result="color"
                        />
                        <feComposite in="color" in2="blur" operator="in" />
                      </filter>
                      <mask
                        id={shadowMaskId}
                        maskUnits="userSpaceOnUse"
                        x={-120}
                        y={-120}
                        width={dockShape.w + 240}
                        height={dockShape.h + 240}
                      >
                        <rect
                          x={-120}
                          y={-120}
                          width={dockShape.w + 240}
                          height={dockShape.h + 240}
                          fill="#ffffff"
                        />
                        <path d={dockShape.shadowPath} fill="#000000" />
                      </mask>
                    </defs>
                    <g mask={`url(#${shadowMaskId})`}>
                      <path
                        d={dockShape.shadowPath}
                        fill="#000000"
                        filter={`url(#${shadowFilterId})`}
                      />
                    </g>
                  </svg>

                  {/* True Apple Music Dropdown Frosted Glass Backdrop (60px blur, 220% saturate) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 left-0 z-[1]"
                    style={{
                      width: dockShape.w,
                      height: dockShape.h,
                      background: isDarkMode
                        ? "rgba(34, 34, 38, 0.56)"
                        : "rgba(255, 255, 255, 0.52)",
                      backdropFilter: "blur(60px) saturate(220%)",
                      WebkitBackdropFilter: "blur(60px) saturate(220%)",
                      clipPath: `path('${dockShape.glassClipPath}')`,
                    }}
                  />

                  {/* Crisp Dual-Stroke Glass Border matching .am-glass-dropdown (0.5px outer + 1px #fff3 inner) */}
                  <svg
                    aria-hidden="true"
                    width={dockShape.w}
                    height={dockShape.h}
                    viewBox={`0 0 ${dockShape.w} ${dockShape.h}`}
                    style={{ width: dockShape.w, height: dockShape.h }}
                    className="pointer-events-none absolute top-0 left-0 z-20 overflow-visible"
                  >
                    <path
                      d={dockShape.innerHighlightPath}
                      fill="none"
                      stroke="rgba(255, 255, 255, 0.2)"
                      strokeWidth="1"
                    />
                    <path
                      d={dockShape.outerPath}
                      fill="none"
                      stroke="rgba(0, 0, 0, 0.2)"
                      strokeWidth="0.5"
                    />
                  </svg>
                </>
              )}

              {/* Fluid inner content melt layer (softens with blur on collapse without disrupting outer backdrop-filter) */}
              <motion.div
                initial={{ opacity: 0, filter: "blur(6px)", scale: 0.94 }}
                animate={{
                  opacity: 1,
                  filter: "blur(0px)",
                  scale: 1,
                  transition: { duration: 0.22, delay: 0.04, ease: [0.22, 1, 0.36, 1] },
                }}
                exit={{
                  opacity: 0,
                  filter: "blur(6px)",
                  scale: 0.92,
                  transition: { duration: 0.16, ease: "easeIn" },
                }}
                className="relative z-10"
              >
                <div className="flex justify-center">
                  <button
                    ref={dockTabRef}
                    type="button"
                    onClick={() => setDockCollapsed(true)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-t-[10px] px-4 py-1 text-[11px] font-medium text-[#6E6E73] transition-colors hover:text-[#1D1D1F] dark:text-[#AEAEB2] dark:hover:text-white ${
                      dockShape ? "bg-transparent" : "am-glass-dropdown !border-b-0"
                    }`}
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                    <span>收起控制栏</span>
                  </button>
                </div>

                <div
                  ref={dockBarRef}
                  className={`flex flex-col gap-2 rounded-2xl px-2.5 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5 sm:px-4 sm:py-2.5 ${
                    dockShape ? "bg-transparent" : "am-glass-dropdown"
                  }`}
                >
                  {/* Mode Switch & Camera Angle Presets */}
                  <div className="flex w-full min-w-0 items-center justify-between gap-1.5 sm:w-auto sm:flex-wrap sm:justify-start sm:gap-2">
                    <FluidSegmentedControl
                      ariaLabel="查看模式切换"
                      shape="rounded"
                      layout="auto"
                      size="sm"
                      value={zoomMode}
                      onChange={(nextMode) => onZoomModeChange(nextMode)}
                      className="shrink-0 [&_button]:px-2.5 sm:[&_button]:px-3"
                      options={[
                        {
                          value: "2d",
                          title: "平面高清",
                          ariaLabel: "平面高清",
                          label: (
                            <>
                              <span className="sm:hidden">平面</span>
                              <span className="hidden sm:inline">平面高清</span>
                            </>
                          ),
                        },
                        {
                          value: "3d",
                          title: "3D 实体",
                          ariaLabel: "3D 实体",
                          label: (
                            <>
                              <span className="sm:hidden">3D</span>
                              <span className="hidden sm:inline">3D 实体</span>
                            </>
                          ),
                        },
                      ]}
                    />

                    <div className="mx-0.5 h-4 w-px shrink-0 bg-black/[0.1] dark:bg-white/[0.14]" />

                    <div
                      aria-disabled={is2d}
                      className={`min-w-0 flex-1 transition-all duration-200 sm:flex-none ${
                        is2d ? "pointer-events-none select-none opacity-40 grayscale" : "opacity-100"
                      }`}
                    >
                      <FluidSegmentedControl<ZoomCameraPreset>
                        ariaLabel="3D 视角预设"
                        shape="rounded"
                        layout="auto"
                        size="sm"
                        disabled={is2d}
                        value={activePreset}
                        onChange={(preset) => onSelectPreset(preset)}
                        className="w-full sm:w-auto [&>div]:w-full sm:[&>div]:w-auto [&>div>button]:flex-1 [&>div>button]:px-1.5 sm:[&>div>button]:flex-none sm:[&>div>button]:px-3"
                        options={[
                          {
                            value: "front-angle",
                            title: "立体正面",
                            ariaLabel: "立体正面",
                            label: (
                              <>
                                <span className="sm:hidden">正面</span>
                                <span className="hidden sm:inline">立体正面</span>
                              </>
                            ),
                          },
                          { value: "front", label: "正视", title: "正视", ariaLabel: "正视" },
                          { value: "back", label: "背面", title: "背面", ariaLabel: "背面" },
                          { value: "side-spine", label: "折脊", title: "折脊", ariaLabel: "折脊" },
                        ]}
                      />
                    </div>
                  </div>

                  {/* Fold Angle Slider + Quick Fold/Unfold Reset */}
                  <div
                    aria-disabled={is2d}
                    className={`flex w-full items-center justify-between gap-2 transition-all duration-200 sm:w-auto sm:justify-start sm:gap-2.5 ${
                      is2d ? "pointer-events-none select-none opacity-40 grayscale" : "opacity-100"
                    }`}
                  >
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-[#6E6E73] sm:flex-none dark:text-[#AEAEB2]">
                      <span className="shrink-0 whitespace-nowrap">
                        {isTrifold ? "折叠" : "对折"}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={179}
                        disabled={is2d}
                        value={foldDegrees}
                        onChange={(e) => onFoldDegreesChange(Number(e.target.value))}
                        style={{ "--range-pct": `${(foldDegrees / 179) * 100}%` } as React.CSSProperties}
                        className="min-w-0 flex-1 cursor-pointer disabled:cursor-not-allowed sm:w-24 sm:flex-none"
                      />
                      <span className="w-8 shrink-0 text-right font-mono text-[11px] text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                        {foldDegrees}°
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={is2d}
                      onClick={onToggleFoldReset}
                      className="am-glass-btn inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1 text-xs font-medium whitespace-nowrap disabled:cursor-not-allowed"
                    >
                      <RotateCcw className="h-3 w-3 text-[#6E6E73] dark:text-[#AEAEB2]" />
                      <span>
                        {foldDegrees > 90
                          ? "展开"
                          : isTrifold
                            ? "3折"
                            : "对折"}
                      </span>
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          ) : (
            <motion.div
              key="zoom-dock-collapsed"
              initial={{ opacity: 0, scaleX: 1.9, scaleY: 0.68, y: -3 }}
              animate={{
                opacity: 1,
                scaleX: 1,
                scaleY: 1,
                y: 0,
                transition: {
                  scaleX: { type: "spring", stiffness: 360, damping: 22, mass: 0.76, delay: 0.05 },
                  scaleY: { type: "spring", stiffness: 380, damping: 21, mass: 0.76, delay: 0.05 },
                  y: { type: "spring", stiffness: 360, damping: 24, delay: 0.05 },
                  opacity: { duration: 0.2, delay: 0.05, ease: [0.22, 1, 0.36, 1] },
                },
              }}
              exit={{
                opacity: 0,
                scaleX: 1.85,
                scaleY: 0.72,
                y: -3,
                pointerEvents: "none",
                transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
              }}
              transformTemplate={({ scaleX, scaleY, y }, generated) =>
                Number(scaleX) === 1 &&
                Number(scaleY) === 1 &&
                (y === 0 || y === "0px" || y === undefined)
                  ? "none"
                  : generated
              }
              style={{ transformOrigin: "50% 100%" }}
              className="pointer-events-auto absolute bottom-0 flex justify-center"
            >
              <button
                type="button"
                onClick={() => setDockCollapsed(false)}
                style={{
                  backdropFilter: "blur(60px) saturate(220%)",
                  WebkitBackdropFilter: "blur(60px) saturate(220%)",
                }}
                className="am-glass-dropdown inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                <motion.span
                  initial={{ opacity: 0, filter: "blur(4px)" }}
                  animate={{
                    opacity: 1,
                    filter: "blur(0px)",
                    transition: { duration: 0.22, delay: 0.07 },
                  }}
                  exit={{
                    opacity: 0,
                    filter: "blur(4px)",
                    transition: { duration: 0.14 },
                  }}
                  className="inline-flex items-center gap-1.5"
                >
                  <ChevronUp className="h-4 w-4 text-[#1D1D1F] dark:text-[#F5F5F7]" />
                  <span>展开控制栏</span>
                </motion.span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
