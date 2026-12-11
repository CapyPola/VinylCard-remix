import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";

export interface FluidSegmentOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

interface FluidSegmentedControlProps<T extends string> {
  value: T | null;
  options: ReadonlyArray<FluidSegmentOption<T>>;
  onChange: (value: T) => void;
  shape?: "pill" | "rounded";
  layout?: "equal" | "auto";
  size?: "xs" | "sm" | "md" | "tall";
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

interface SegmentRect {
  left: number;
  width: number;
  height: number;
}

export function FluidSegmentedControl<T extends string>({
  value,
  options,
  onChange,
  shape = "pill",
  layout = "equal",
  size = "md",
  disabled = false,
  ariaLabel,
  className = "",
}: FluidSegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [rects, setRects] = useState<SegmentRect[]>([]);
  const [visualValue, setVisualValue] = useState<T | null>(value);
  const [isFluidActive, setIsFluidActive] = useState(false);

  const prevVisualRef = useRef<T | null>(value);
  const settleTimerRef = useRef<number | null>(null);

  // Sync visualValue if parent prop changes externally (e.g. preset load, slider scrub)
  useEffect(() => {
    setVisualValue(value);
  }, [value]);

  const activeIndex =
    visualValue === null ? -1 : options.findIndex((opt) => opt.value === visualValue);

  const triggerFluidMotion = (prev: T | null, next: T | null) => {
    const hadPrev = prev !== null && options.some((opt) => opt.value === prev);
    const hasNext = next !== null && options.some((opt) => opt.value === next);

    if (settleTimerRef.current) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }

    if (hadPrev && hasNext && prev !== next) {
      setIsFluidActive(true);
      settleTimerRef.current = window.setTimeout(() => {
        setIsFluidActive(false);
        settleTimerRef.current = null;
      }, 420);
    } else {
      setIsFluidActive(false);
    }
  };

  useEffect(() => {
    const prev = prevVisualRef.current;
    if (prev !== visualValue) {
      prevVisualRef.current = visualValue;
      triggerFluidMotion(prev, visualValue);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visualValue, options]);

  const measure = () => {
    const trackEl = trackRef.current;
    if (!trackEl) return;
    const next: SegmentRect[] = options.map((_, idx) => {
      const btn = buttonRefs.current[idx];
      if (!btn) return { left: 0, width: 0, height: 0 };
      return {
        left: btn.offsetLeft,
        width: btn.offsetWidth,
        height: btn.offsetHeight,
      };
    });
    setRects((prev) => {
      if (
        prev.length === next.length &&
        prev.every(
          (r, i) =>
            Math.abs(r.left - next[i].left) < 0.5 &&
            Math.abs(r.width - next[i].width) < 0.5 &&
            Math.abs(r.height - next[i].height) < 0.5
        )
      ) {
        return prev;
      }
      return next;
    });
  };

  useLayoutEffect(() => {
    measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.length, size, layout, shape]);

  useEffect(() => {
    const trackEl = trackRef.current;
    if (!trackEl) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(trackEl);
    buttonRefs.current.forEach((btn) => {
      if (btn) ro.observe(btn);
    });
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.length]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
    };
  }, []);

  const outerRadiusClass = shape === "rounded" ? "rounded-xl" : "rounded-full";
  const innerRadiusClass = shape === "rounded" ? "rounded-[9px]" : "rounded-full";

  const heightClass =
    size === "xs"
      ? "h-7"
      : size === "sm"
        ? "h-8"
        : size === "tall"
          ? "min-h-[46px]"
          : "h-9";

  const hasOnlyIcons = options.every(
    (opt) => opt.icon && (opt.label === null || opt.label === undefined || opt.label === "")
  );

  const buttonTextSizeClass = hasOnlyIcons
    ? size === "xs"
      ? "px-2 text-[11px]"
      : "px-2.5 text-xs"
    : size === "xs"
      ? "px-2.5 text-[11px]"
      : size === "sm"
        ? "px-3 text-xs"
        : size === "tall"
          ? "px-1.5 py-1.5 text-xs"
          : layout === "equal"
            ? "px-2 text-xs"
            : "px-3 text-xs";

  const activeRect = activeIndex >= 0 ? rects[activeIndex] : undefined;
  const fallbackRect = rects[0];
  const hasMeasured = Boolean(fallbackRect && fallbackRect.width > 0);
  const targetRect = activeRect ?? fallbackRect;
  const showIndicator = Boolean(hasMeasured && activeRect && activeRect.width > 0);

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`relative ${
        layout === "equal" ? "grid w-full" : "inline-flex items-center"
      } ${heightClass} ${outerRadiusClass} bg-black/[0.05] p-[3px] dark:bg-white/[0.08] ${className}`}
      style={
        layout === "equal"
          ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
          : undefined
      }
    >
      <div
        ref={trackRef}
        className={`relative ${
          layout === "equal"
            ? "col-span-full grid h-full w-full"
            : "flex h-full items-center"
        }`}
        style={
          layout === "equal"
            ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
            : undefined
        }
      >
        {hasMeasured && targetRect && (
          <>
            {/* Liquid metaball bridge layer (GPU-promoted; active during glide, quiet at rest) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-150"
              style={{
                filter: "url(#am-fluid-gooey)",
                transform: "translateZ(0)",
                willChange: "opacity",
                opacity: showIndicator && isFluidActive ? 1 : 0,
              }}
            >
              {/* Leading agile droplet */}
              <motion.div
                initial={false}
                animate={{
                  x: targetRect.left,
                  width: targetRect.width,
                }}
                transition={{
                  x: { type: "spring", stiffness: 440, damping: 28, mass: 0.52 },
                  width: { type: "spring", stiffness: 420, damping: 28, mass: 0.56 },
                }}
                style={{ willChange: "transform, width" }}
                className={`absolute top-0 bottom-0 left-0 ${innerRadiusClass} bg-[#1D1D1F] dark:bg-[#F5F5F7]`}
              />

              {/* Mid elastic waist bridge */}
              <motion.div
                initial={false}
                animate={{
                  x: targetRect.left,
                  width: targetRect.width,
                }}
                transition={{
                  x: { type: "spring", stiffness: 325, damping: 24, mass: 0.72 },
                  width: { type: "spring", stiffness: 315, damping: 24, mass: 0.74 },
                }}
                style={{ willChange: "transform, width" }}
                className={`absolute top-[2px] bottom-[2px] left-0 ${innerRadiusClass} bg-[#1D1D1F] dark:bg-[#F5F5F7]`}
              />

              {/* Trailing viscous tail droplet */}
              <motion.div
                initial={false}
                animate={{
                  x: targetRect.left + targetRect.width * 0.06,
                  width: Math.max(10, targetRect.width * 0.88),
                }}
                transition={{
                  x: { type: "spring", stiffness: 250, damping: 22, mass: 0.86 },
                  width: { type: "spring", stiffness: 265, damping: 23, mass: 0.84 },
                }}
                style={{ willChange: "transform, width" }}
                className={`absolute top-[3.5px] bottom-[3.5px] left-0 ${innerRadiusClass} bg-[#1D1D1F] dark:bg-[#F5F5F7]`}
              />
            </div>

            {/* Crisp outer-frame-matched shape at rest (glides in sync, crossfades seamlessly on settle) */}
            <motion.div
              aria-hidden="true"
              initial={false}
              animate={{
                x: targetRect.left,
                width: targetRect.width,
                opacity: !showIndicator ? 0 : isFluidActive ? 0 : 1,
              }}
              transition={{
                x: { type: "spring", stiffness: 440, damping: 28, mass: 0.52 },
                width: { type: "spring", stiffness: 420, damping: 28, mass: 0.56 },
                opacity: { duration: isFluidActive ? 0.04 : 0.14, ease: "easeOut" },
              }}
              style={{ willChange: "transform, width, opacity" }}
              className={`pointer-events-none absolute top-0 bottom-0 left-0 z-[1] ${innerRadiusClass} bg-[#1D1D1F] dark:bg-[#F5F5F7]`}
            />
          </>
        )}

        {options.map((opt, idx) => {
          const isActive = visualValue !== null && opt.value === visualValue;
          const isOptDisabled = disabled || Boolean(opt.disabled);
          const hasLabel =
            opt.label !== null && opt.label !== undefined && opt.label !== "";
          return (
            <button
              key={opt.value}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isActive}
              aria-label={opt.ariaLabel ?? opt.title}
              disabled={isOptDisabled}
              title={opt.title}
              onClick={() => {
                if (!isOptDisabled && opt.value !== visualValue) {
                  const prev = prevVisualRef.current;
                  prevVisualRef.current = opt.value;
                  setVisualValue(opt.value);
                  triggerFluidMotion(prev, opt.value);
                  onChange(opt.value);
                }
              }}
              className={`relative z-10 flex h-full items-center justify-center ${
                hasLabel ? "gap-1.5" : ""
              } ${innerRadiusClass} ${buttonTextSizeClass} leading-none whitespace-nowrap transition-colors duration-200 ${
                isOptDisabled ? "cursor-not-allowed" : "cursor-pointer"
              } ${
                !hasMeasured && isActive
                  ? "bg-[#1D1D1F] font-semibold text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]"
                  : isActive
                    ? "font-semibold text-white dark:text-[#1D1D1F]"
                    : "font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
              }`}
            >
              {opt.icon}
              {hasLabel ? opt.label : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
