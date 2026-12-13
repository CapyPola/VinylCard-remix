import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface GlassTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  wrapperClassName?: string;
}

export const GlassTextarea: React.FC<GlassTextareaProps> = ({
  wrapperClassName = "",
  className = "",
  rows = 2,
  value,
  defaultValue,
  ...props
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [customHeight, setCustomHeight] = useState<number | null>(null);

  const syncAutoHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el || customHeight !== null) return;
    const style = window.getComputedStyle(el);
    const lineHeight = parseFloat(style.lineHeight) || 20;
    const padY =
      (parseFloat(style.paddingTop) || 0) +
      (parseFloat(style.paddingBottom) || 0);
    const borderY =
      (parseFloat(style.borderTopWidth) || 0) +
      (parseFloat(style.borderBottomWidth) || 0);
    const minHeight = Math.ceil(rows * lineHeight + padY + borderY);

    el.style.height = "auto";
    const neededHeight = Math.ceil(el.scrollHeight + borderY);
    el.style.height = `${Math.max(minHeight, neededHeight)}px`;
  }, [customHeight, rows]);

  useLayoutEffect(() => {
    syncAutoHeight();
  }, [syncAutoHeight, value, defaultValue]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      syncAutoHeight();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncAutoHeight]);

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = textareaRef.current;
    if (!el) return;
    const startY = e.clientY;
    const startHeight = el.getBoundingClientRect().height;
    const minHeight = Math.max(30, rows * 20);

    const onMove = (ev: PointerEvent) => {
      const next = Math.max(minHeight, Math.round(startHeight + (ev.clientY - startY)));
      setCustomHeight(next);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <div className={`relative ${wrapperClassName || "w-full"}`}>
      <textarea
        ref={textareaRef}
        rows={rows}
        value={value}
        defaultValue={defaultValue}
        style={customHeight !== null ? { height: `${customHeight}px` } : undefined}
        className={`am-glass-input block resize-none ${
          customHeight !== null ? "overflow-y-auto" : "overflow-hidden"
        } ${className}`}
        {...props}
      />
      <div
        role="separator"
        aria-hidden="true"
        onPointerDown={handleResizePointerDown}
        onDoubleClick={() => setCustomHeight(null)}
        title="拖拽调整文本框高度（双击恢复自适应）"
        className="absolute right-[5px] bottom-[5px] flex h-3.5 w-3.5 cursor-ns-resize items-end justify-end text-black/28 transition-colors hover:text-black/55 dark:text-white/30 dark:hover:text-white/60"
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          className="block"
        >
          <path
            d="M 8.5 1.5 A 7 7 0 0 1 1.5 8.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
};
