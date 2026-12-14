import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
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

    const barRect = barEl.getBoundingClientRect();
    const tabRect = tabEl.getBoundingClientRect();
    const w = Math.round(barRect.width * 2) / 2;
    const barH = Math.round(barRect.height * 2) / 2;
    const tabW = Math.round(tabRect.width * 2) / 2;
    const tabH = Math.round(tabRect.height * 2) / 2;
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
    updateDockShape();
  }, [zoomMode, dockCollapsed, isDarkMode, isTrifold]);

  useEffect(() => {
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
  }, []);

  return (
    <>
      {/* Unified Bottom Control Dock matching .am-glass-dropdown frosted glass & dual-stroke border */}
      <div
        ref={dockWrapRef}
        data-zoom-toolbar="true"
        className={`absolute inset-x-0 bottom-[calc(0.875rem+env(safe-area-inset-bottom))] z-30 mx-auto w-[min(840px,94vw)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] sm:bottom-5 ${
          dockCollapsed ? "pointer-events-none translate-y-[calc(100%+28px)]" : "pointer-events-auto"
        }`}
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

        <div className="relative z-10 flex justify-center">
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
          className={`relative z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2 sm:gap-2.5 sm:px-4 sm:py-2.5 ${
            dockShape ? "bg-transparent" : "am-glass-dropdown"
          }`}
        >
          {/* Mode Switch & Camera Angle Presets */}
          <div className="no-scrollbar flex max-w-full flex-nowrap items-center gap-2 overflow-x-auto sm:flex-wrap">
            <FluidSegmentedControl
              ariaLabel="查看模式切换"
              shape="rounded"
              layout="auto"
              size="sm"
              value={zoomMode}
              onChange={(nextMode) => onZoomModeChange(nextMode)}
              options={[
                { value: "2d", label: "平面高清" },
                { value: "3d", label: "3D 实体" },
              ]}
            />

            <div className="mx-0.5 h-4 w-px shrink-0 bg-black/[0.1] dark:bg-white/[0.14]" />

            <div
              aria-disabled={is2d}
              className={`shrink-0 transition-all duration-200 ${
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
                options={[
                  { value: "front-angle", label: "立体正面" },
                  { value: "front", label: "正视" },
                  { value: "back", label: "背面" },
                  { value: "side-spine", label: "折脊" },
                ]}
              />
            </div>
          </div>

          {/* Fold Angle Slider + Quick Fold/Unfold Reset */}
          <div
            aria-disabled={is2d}
            className={`flex w-full flex-wrap items-center justify-between gap-2 transition-all duration-200 sm:w-auto sm:justify-start sm:gap-2.5 ${
              is2d ? "pointer-events-none select-none opacity-40 grayscale" : "opacity-100"
            }`}
          >
            <label className="flex items-center gap-2 text-xs font-medium text-[#6E6E73] dark:text-[#AEAEB2]">
              <span className="whitespace-nowrap">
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
                className="w-24 cursor-pointer disabled:cursor-not-allowed"
              />
              <span className="w-8 text-right font-mono text-[11px] text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
                {foldDegrees}°
              </span>
            </label>

            <button
              type="button"
              disabled={is2d}
              onClick={onToggleFoldReset}
              className="am-glass-btn inline-flex items-center gap-1 rounded-xl px-3 py-1 text-xs font-medium whitespace-nowrap disabled:cursor-not-allowed"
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
      </div>

      {/* Collapsed expand button matching .am-glass-dropdown frosted glass & reduced radius */}
      {dockCollapsed && (
        <div
          data-zoom-toolbar="true"
          className="pointer-events-auto absolute inset-x-0 bottom-[calc(0.875rem+env(safe-area-inset-bottom))] z-30 mx-auto flex justify-center sm:bottom-5"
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
            <ChevronUp className="h-4 w-4 text-[#1D1D1F] dark:text-[#F5F5F7]" />
            <span>展开控制栏</span>
          </button>
        </div>
      )}
    </>
  );
};
