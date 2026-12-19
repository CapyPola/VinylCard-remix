import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as Select from "@radix-ui/react-select";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";

export interface FluidMenuListProps {
  open: boolean;
  itemCount: number;
  className?: string;
  children: (
    registerItem: (index: number) => {
      ref: (el: HTMLDivElement | null) => void;
      onPointerEnter: () => void;
      onPointerMove: () => void;
      onFocus: () => void;
    }
  ) => React.ReactNode;
}

interface MenuItemRect {
  top: number;
  height: number;
}

/**
 * Renders a dropdown item list with a sticky gooey fluid hover pill (#am-fluid-gooey)
 * that stretches viscously when sliding between options and settles crisply at rest.
 */
export const FluidMenuList: React.FC<FluidMenuListProps> = ({
  open,
  itemCount,
  className = "",
  children,
}) => {
  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [rects, setRects] = useState<MenuItemRect[]>([]);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [isFluidActive, setIsFluidActive] = useState(false);

  const prevHoveredRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const lastRectRef = useRef<MenuItemRect | null>(null);

  useEffect(() => {
    if (!open) {
      setHoveredIndex(null);
      setIsFluidActive(false);
      prevHoveredRef.current = null;
      lastRectRef.current = null;
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    }
  }, [open]);

  useEffect(() => {
    const prev = prevHoveredRef.current;
    if (prev !== hoveredIndex) {
      prevHoveredRef.current = hoveredIndex;
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      if (prev !== null && hoveredIndex !== null) {
        setIsFluidActive(true);
        settleTimerRef.current = window.setTimeout(() => {
          setIsFluidActive(false);
          settleTimerRef.current = null;
        }, 400);
      } else {
        setIsFluidActive(false);
      }
    }
  }, [hoveredIndex]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  const measure = () => {
    const next: MenuItemRect[] = Array.from({ length: itemCount }, (_, idx) => {
      const el = itemRefs.current[idx];
      if (!el) return { top: 0, height: 0 };
      return {
        top: el.offsetTop,
        height: el.offsetHeight,
      };
    });
    setRects((prev) => {
      if (
        prev.length === next.length &&
        prev.every(
          (r, i) =>
            Math.abs(r.top - next[i].top) < 0.5 &&
            Math.abs(r.height - next[i].height) < 0.5
        )
      ) {
        return prev;
      }
      return next;
    });
  };

  useLayoutEffect(() => {
    if (open) measure();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemCount]);

  useEffect(() => {
    if (!open) return;
    const listEl = listRef.current;
    if (!listEl || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(listEl);
    itemRefs.current.forEach((el) => {
      if (el) ro.observe(el);
    });
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemCount]);

  const activeRect =
    hoveredIndex !== null && rects[hoveredIndex]?.height > 0
      ? rects[hoveredIndex]
      : null;
  if (activeRect) {
    lastRectRef.current = activeRect;
  }
  const displayRect = activeRect ?? lastRectRef.current;
  const showHoverPill = Boolean(activeRect);

  const registerItem = (index: number) => ({
    ref: (el: HTMLDivElement | null) => {
      itemRefs.current[index] = el;
    },
    onPointerEnter: () => {
      setHoveredIndex(index);
    },
    onPointerMove: () => {
      setHoveredIndex((prev) => (prev === index ? prev : index));
    },
    onFocus: () => {
      setHoveredIndex(index);
    },
  });

  return (
    <div
      ref={listRef}
      onPointerLeave={() => setHoveredIndex(null)}
      className={`relative space-y-0.5 ${className}`}
    >
      <AnimatePresence>
        {showHoverPill && displayRect && (
          <motion.div
            key="fluid-menu-hover-pill"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12, ease: "easeOut" } }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            className="pointer-events-none absolute inset-0 z-0"
          >
            {/* Viscous Gooey Metaball Layer (renders opaque shapes into #am-fluid-gooey, composited softly at 8.5%/13% opacity) */}
            <div
              className="pointer-events-none absolute inset-0 transition-opacity duration-150"
              style={{
                opacity: isFluidActive ? 1 : 0,
              }}
            >
              <div
                className="h-full w-full opacity-[0.085] dark:opacity-[0.14]"
                style={{
                  filter: "url(#am-fluid-gooey)",
                  transform: "translateZ(0)",
                }}
              >
                {/* Leading agile droplet */}
                <motion.div
                  initial={false}
                  animate={{
                    y: displayRect.top,
                    height: displayRect.height,
                  }}
                  transition={{
                    y: { type: "spring", stiffness: 460, damping: 28, mass: 0.5 },
                    height: { type: "spring", stiffness: 440, damping: 28, mass: 0.55 },
                  }}
                  style={{ willChange: "transform, height" }}
                  className="absolute right-0 left-0 top-0 rounded-[10px] bg-[#1D1D1F] dark:bg-white"
                />

                {/* Mid elastic waist bridge */}
                <motion.div
                  initial={false}
                  animate={{
                    y: displayRect.top,
                    height: displayRect.height,
                  }}
                  transition={{
                    y: { type: "spring", stiffness: 315, damping: 23, mass: 0.72 },
                    height: { type: "spring", stiffness: 305, damping: 23, mass: 0.75 },
                  }}
                  style={{ willChange: "transform, height" }}
                  className="absolute right-[4px] left-[4px] top-0 rounded-[10px] bg-[#1D1D1F] dark:bg-white"
                />

                {/* Trailing viscous tail droplet */}
                <motion.div
                  initial={false}
                  animate={{
                    y: displayRect.top + displayRect.height * 0.08,
                    height: Math.max(12, displayRect.height * 0.84),
                  }}
                  transition={{
                    y: { type: "spring", stiffness: 220, damping: 21, mass: 0.9 },
                    height: { type: "spring", stiffness: 235, damping: 22, mass: 0.88 },
                  }}
                  style={{ willChange: "transform, height" }}
                  className="absolute right-[8px] left-[8px] top-0 rounded-[10px] bg-[#1D1D1F] dark:bg-white"
                />
              </div>
            </div>

            {/* Crisp settled highlight pill */}
            <motion.div
              initial={false}
              animate={{
                y: displayRect.top,
                height: displayRect.height,
                opacity: isFluidActive ? 0 : 1,
              }}
              transition={{
                y: { type: "spring", stiffness: 460, damping: 28, mass: 0.5 },
                height: { type: "spring", stiffness: 440, damping: 28, mass: 0.55 },
                opacity: { duration: isFluidActive ? 0.04 : 0.14, ease: "easeOut" },
              }}
              style={{ willChange: "transform, height, opacity" }}
              className="pointer-events-none absolute right-0 left-0 top-0 rounded-[10px] bg-black/[0.075] dark:bg-white/[0.12]"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {children(registerItem)}
    </div>
  );
};

export interface AppleGlassSelectOption<T extends string | number = string> {
  value: T;
  label: string;
  description?: string;
  swatchHex?: string;
  fontFamily?: string;
  group?: string;
}

interface AppleGlassSelectProps<T extends string | number> {
  value: T;
  options: Array<AppleGlassSelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: "xs" | "sm" | "md";
  shape?: "rounded" | "pill";
  compactText?: boolean;
  menuPlacement?: "bottom" | "top";
  triggerVariant?: "input" | "transparent";
  className?: string;
}

export function AppleGlassSelect<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  size = "md",
  shape = "rounded",
  compactText = false,
  menuPlacement = "bottom",
  triggerVariant = "input",
  className = "",
}: AppleGlassSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const selected = options.find((opt) => opt.value === value) ?? options[0];
  const isTransparentTrigger = triggerVariant === "transparent";

  return (
    <div className={`relative ${className}`}>
      <Select.Root
        value={String(value)}
        open={open}
        onOpenChange={setOpen}
        onValueChange={(nextStr) => {
          const matched = options.find((opt) => String(opt.value) === nextStr);
          if (matched) {
            onChange(matched.value);
          }
        }}
      >
        <Select.Trigger
          type="button"
          aria-label={ariaLabel}
          className={`group flex w-full items-center justify-between gap-1.5 overflow-hidden text-left outline-none ${
            isTransparentTrigger
              ? "am-glass-btn data-[state=open]:bg-black/[0.06] dark:data-[state=open]:bg-white/[0.1]"
              : "am-glass-input data-[state=open]:!border-black/[0.18] data-[state=open]:!bg-black/[0.085] dark:data-[state=open]:!border-white/[0.24] dark:data-[state=open]:!bg-white/[0.13]"
          } ${
            size === "xs"
              ? `h-7 px-2.5 text-[11px] font-medium ${shape === "pill" ? "rounded-full" : "rounded-lg"}`
              : size === "sm"
                ? `h-8 px-3 text-xs font-medium ${shape === "pill" ? "rounded-full" : "rounded-xl"}`
                : `h-9 px-3.5 font-medium ${shape === "pill" ? "rounded-full" : "rounded-xl"} ${compactText || shape === "pill" ? "text-xs" : "text-sm"}`
          }`}
        >
          <div className="min-w-0 flex-1 truncate">
            <Select.Value asChild>
              <span className="block min-w-0 truncate text-[#1D1D1F] dark:text-[#F5F5F7]">
                {selected?.label}
              </span>
            </Select.Value>
          </div>
          <Select.Icon asChild>
            <ChevronDown
              className={`shrink-0 text-[#6E6E73] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-data-[state=open]:rotate-180 group-data-[state=open]:text-[#1D1D1F] dark:text-[#98989D] dark:group-data-[state=open]:text-[#F5F5F7] ${
                size === "xs" ? "h-3.5 w-3.5" : "h-4 w-4"
              }`}
            />
          </Select.Icon>
        </Select.Trigger>

        <AnimatePresence>
          {open && (
            <Select.Portal forceMount>
              <Select.Content
                forceMount
                position="popper"
                side={menuPlacement}
                sideOffset={8}
                align="start"
                collisionPadding={8}
                style={{ zIndex: 9990 }}
                className="outline-none"
              >
                <motion.div
                  initial={{
                    opacity: 0,
                    scale: 0.94,
                    y: menuPlacement === "top" ? 6 : -6,
                  }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{
                    opacity: 0,
                    scale: 0.95,
                    y: menuPlacement === "top" ? 4 : -4,
                    transition: { duration: 0.14, ease: [0.32, 0.72, 0, 1] },
                  }}
                  transition={{
                    opacity: { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
                    scale: { type: "spring", stiffness: 460, damping: 32, mass: 0.6 },
                    y: { type: "spring", stiffness: 460, damping: 32, mass: 0.6 },
                  }}
                  style={{
                    transformOrigin:
                      menuPlacement === "top" ? "bottom center" : "top center",
                    minWidth: "max(var(--radix-select-trigger-width), 148px)",
                    maxWidth: "calc(100vw - 16px)",
                    pointerEvents: open ? "auto" : "none",
                    backdropFilter: "blur(60px) saturate(220%)",
                    WebkitBackdropFilter: "blur(60px) saturate(220%)",
                  }}
                  className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] rounded-2xl p-2 outline-none"
                >
                  <Select.Viewport className="no-scrollbar max-h-[320px] overflow-y-auto">
                    <FluidMenuList open={open} itemCount={options.length}>
                      {(registerItem) => {
                        const renderOptionItem = (opt: AppleGlassSelectOption<T>, idx: number) => (
                          <Select.Item
                            key={String(opt.value)}
                            value={String(opt.value)}
                            {...registerItem(idx)}
                            className={`relative z-10 flex w-full cursor-pointer select-none items-center justify-between gap-2.5 rounded-[10px] px-3 text-left outline-none transition-colors data-[state=checked]:bg-black/[0.06] dark:data-[state=checked]:bg-white/[0.11] ${
                              opt.description ? "py-2.5" : "min-h-[34px] py-1.5"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {opt.swatchHex && (
                                <span
                                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/25"
                                  style={{ backgroundColor: opt.swatchHex }}
                                />
                              )}
                              <div className="min-w-0">
                                <div
                                  className="truncate text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
                                  style={
                                    opt.fontFamily
                                      ? { fontFamily: opt.fontFamily }
                                      : undefined
                                  }
                                >
                                  <Select.ItemText>{opt.label}</Select.ItemText>
                                </div>
                                {opt.description && (
                                  <div className="mt-0.5 truncate text-[10.5px] text-[#6E6E73] dark:text-[#98989D]">
                                    {opt.description}
                                  </div>
                                )}
                              </div>
                            </div>
                            <Select.ItemIndicator className="shrink-0 text-[#1D1D1F] dark:text-[#F5F5F7]">
                              <Check className="h-3.5 w-3.5" />
                            </Select.ItemIndicator>
                          </Select.Item>
                        );

                        const hasGroups = options.some((opt) => Boolean(opt.group));
                        if (!hasGroups) {
                          return options.map((opt, idx) => renderOptionItem(opt, idx));
                        }

                        const groups: Array<{
                          label: string;
                          items: Array<{ opt: AppleGlassSelectOption<T>; idx: number }>;
                        }> = [];
                        const groupMap = new Map<string, Array<{ opt: AppleGlassSelectOption<T>; idx: number }>>();
                        options.forEach((opt, idx) => {
                          const key = opt.group || "";
                          let list = groupMap.get(key);
                          if (!list) {
                            list = [];
                            groupMap.set(key, list);
                            groups.push({ label: key, items: list });
                          }
                          list.push({ opt, idx });
                        });

                        return groups.map((grp, grpIdx) => (
                          <Select.Group
                            key={grp.label || `group-${grpIdx}`}
                            className={
                              grpIdx > 0
                                ? "mt-1.5 border-t border-black/[0.07] pt-1.5 dark:border-white/[0.09]"
                                : ""
                            }
                          >
                            {grp.label && (
                              <Select.Label className="relative z-10 px-3 pt-1 pb-1 text-[10.5px] font-semibold tracking-wider text-[#6E6E73] select-none dark:text-[#98989D]">
                                {grp.label}
                              </Select.Label>
                            )}
                            {grp.items.map(({ opt, idx }) => renderOptionItem(opt, idx))}
                          </Select.Group>
                        ));
                      }}
                    </FluidMenuList>
                  </Select.Viewport>
                </motion.div>
              </Select.Content>
            </Select.Portal>
          )}
        </AnimatePresence>
      </Select.Root>
    </div>
  );
}
