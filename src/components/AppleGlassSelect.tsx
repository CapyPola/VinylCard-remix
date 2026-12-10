import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";

export interface AppleGlassSelectOption<T extends string | number = string> {
  value: T;
  label: string;
  description?: string;
  swatchHex?: string;
  fontFamily?: string;
}

interface AppleGlassSelectProps<T extends string | number> {
  value: T;
  options: Array<AppleGlassSelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: "sm" | "md";
  menuPlacement?: "bottom" | "top";
  className?: string;
}

export function AppleGlassSelect<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  size = "md",
  menuPlacement = "bottom",
  className = "",
}: AppleGlassSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    left: number;
    top: number;
    bottom: number;
    width: number;
  }>({ left: 0, top: 0, bottom: 0, width: 210 });

  const selected = options.find((opt) => opt.value === value) ?? options[0];

  const syncMenuPosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.max(rect.width, 210);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    setMenuPos({
      left: Math.min(Math.max(8, rect.left), maxLeft),
      top: rect.bottom + 8,
      bottom: window.innerHeight - rect.top + 8,
      width,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    syncMenuPosition();
  }, [open, menuPlacement]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const handleReposition = () => syncMenuPosition();

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open]);

  const portalRoot = typeof document !== "undefined" ? document.body : null;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`am-glass-input flex w-full items-center justify-between gap-2 text-left ${
          size === "sm"
            ? "rounded-xl px-3 py-1.5 text-xs font-medium"
            : "rounded-xl px-3.5 py-2 text-sm font-medium"
        } ${
          open
            ? "border-black/35 bg-white/85 dark:border-white/40 dark:bg-white/15"
            : ""
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected?.swatchHex && (
            <span
              className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/25"
              style={{ backgroundColor: selected.swatchHex }}
            />
          )}
          <span
            className="truncate text-[#1D1D1F] dark:text-[#F5F5F7]"
            style={
              selected?.fontFamily
                ? { fontFamily: selected.fontFamily }
                : undefined
            }
          >
            {selected?.label}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#6E6E73] transition-transform duration-150 dark:text-[#98989D] ${
            open ? "rotate-180 text-[#1D1D1F] dark:text-[#F5F5F7]" : ""
          }`}
        />
      </button>

      {portalRoot &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={menuRef}
                role="listbox"
                initial={{
                  opacity: 0,
                  y: menuPlacement === "top" ? 6 : -6,
                }}
                animate={{ opacity: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  y: menuPlacement === "top" ? 4 : -4,
                }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  position: "fixed",
                  left: `${menuPos.left}px`,
                  width: `${menuPos.width}px`,
                  ...(menuPlacement === "top"
                    ? { bottom: `${menuPos.bottom}px` }
                    : { top: `${menuPos.top}px` }),
                  zIndex: 9999,
                }}
                className="am-glass-dropdown rounded-2xl p-1.5"
              >
                <div className="no-scrollbar max-h-64 overflow-y-auto">
                  {options.map((opt, idx) => {
                    const isSelected = opt.value === value;
                    return (
                      <React.Fragment key={String(opt.value)}>
                        {idx > 0 && (
                          <div
                            aria-hidden="true"
                            className="mx-3 my-0.5 h-px bg-black/[0.07] dark:bg-white/[0.09]"
                          />
                        )}
                        <button
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            onChange(opt.value);
                            setOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2.5 rounded-[10px] px-3 py-2 text-left transition-colors ${
                            isSelected
                              ? "bg-black/[0.08] text-[#1D1D1F] dark:bg-white/[0.14] dark:text-[#F5F5F7]"
                              : "text-[#1D1D1F] hover:bg-black/[0.045] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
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
                                {opt.label}
                              </div>
                              {opt.description && (
                                <div className="mt-0.5 truncate text-[10.5px] text-[#6E6E73] dark:text-[#98989D]">
                                  {opt.description}
                                </div>
                              )}
                            </div>
                          </div>
                          {isSelected && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[#1D1D1F] dark:text-[#F5F5F7]" />
                          )}
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          portalRoot
        )}
    </div>
  );
}
