import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CardTextAlign } from "../types/card";
import {
  buildJustifiedLayout,
  measureDomWrappedLines,
  type MeasuredLine,
} from "../utils/textLayout";

export interface KinsokuTextProps {
  as?: "div" | "p" | "h2" | "span" | "li";
  text: string;
  fontFamily: string;
  fontSizePx: number;
  lineHeightPx: number;
  fontWeight?: number;
  letterSpacingEm?: number;
  tabularNums?: boolean;
  whiteSpace?: "pre-line" | "pre-wrap" | "normal";
  align?: CardTextAlign;
  explicitWidthPx?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const KinsokuText: React.FC<KinsokuTextProps> = ({
  as = "div",
  text,
  fontFamily,
  fontSizePx,
  lineHeightPx,
  fontWeight = 400,
  letterSpacingEm = 0,
  tabularNums = false,
  whiteSpace = "pre-line",
  align = "left",
  explicitWidthPx,
  className = "",
  style,
}) => {
  const elRef = useRef<HTMLElement | null>(null);
  const [measuredWidthPx, setMeasuredWidthPx] = useState<number>(
    explicitWidthPx && explicitWidthPx > 0 ? explicitWidthPx : 0
  );
  const [fontTick, setFontTick] = useState(0);

  useEffect(() => {
    if (typeof document === "undefined" || !("fonts" in document)) return;
    let active = true;
    const bump = () => {
      if (active) setFontTick((t) => t + 1);
    };
    document.fonts.ready.then(bump).catch(() => {});
    const fontSet = document.fonts as FontFaceSet & {
      addEventListener?: (type: string, listener: () => void) => void;
      removeEventListener?: (type: string, listener: () => void) => void;
    };
    fontSet.addEventListener?.("loadingdone", bump);
    return () => {
      active = false;
      fontSet.removeEventListener?.("loadingdone", bump);
    };
  }, []);

  useLayoutEffect(() => {
    if (explicitWidthPx && explicitWidthPx > 0) {
      setMeasuredWidthPx(explicitWidthPx);
      return;
    }
    const el = elRef.current;
    if (!el) return;
    const readWidth = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setMeasuredWidthPx((prev) => (Math.abs(prev - w) > 0.25 ? w : prev));
      }
    };
    readWidth();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(readWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [explicitWidthPx, text, fontSizePx, fontFamily]);

  const effectiveWidthPx =
    explicitWidthPx && explicitWidthPx > 0 ? explicitWidthPx : measuredWidthPx;
  const letterSpacingPx = letterSpacingEm ? fontSizePx * letterSpacingEm : 0;

  const lines: MeasuredLine[] | null = useMemo(() => {
    if (!text || effectiveWidthPx <= 0 || typeof document === "undefined") {
      return null;
    }
    // Reference fontTick so webfont completion triggers re-measurement
    void fontTick;
    return measureDomWrappedLines({
      text,
      widthPx: effectiveWidthPx,
      fontFamily,
      fontSizePx,
      lineHeightPx,
      fontWeight,
      letterSpacingPx,
      tabularNums,
      whiteSpace,
    });
  }, [
    text,
    effectiveWidthPx,
    fontFamily,
    fontSizePx,
    lineHeightPx,
    fontWeight,
    letterSpacingPx,
    tabularNums,
    whiteSpace,
    fontTick,
  ]);

  const Tag = as as React.ElementType;
  const baseStyle: React.CSSProperties = {
    lineBreak: "strict",
    wordBreak: "normal",
    overflowWrap: "break-word",
    ...(whiteSpace === "pre-wrap" ? { whiteSpace: "pre-wrap" } : {}),
    ...style,
    textAlign: align,
  };

  if (!lines || lines.length === 0) {
    return (
      <Tag ref={elRef} className={className} style={baseStyle}>
        {text}
      </Tag>
    );
  }

  // Keep single-line inline span behavior intact (e.g., editionMeta flex-end/center badge hugging)
  if (as === "span" && lines.length === 1 && align !== "justify") {
    return (
      <Tag ref={elRef} className={className} style={baseStyle}>
        {lines[0].text}
      </Tag>
    );
  }

  return (
    <Tag ref={elRef} className={className} style={baseStyle}>
      {lines.map((line, idx) => {
        if (!line.text) {
          return (
            <span
              key={idx}
              aria-hidden="true"
              className="block"
              style={{ height: `${lineHeightPx}px` }}
            />
          );
        }

        const isJustifiedLine =
          align === "justify" && !line.isParagraphEnd && effectiveWidthPx > 0;

        if (isJustifiedLine) {
          const { groups, totalWeight } = buildJustifiedLayout(line.text);
          const chars = Array.from(line.text);
          const overflows =
            line.domWidthPx > effectiveWidthPx + 0.5 && chars.length > 1;
          if (!overflows && groups.length > 1 && totalWeight > 0) {
            return (
              <span
                key={idx}
                className="flex w-full items-baseline whitespace-pre"
                style={{ textAlign: "left" }}
              >
                {groups.map((g, gIdx) => (
                  <React.Fragment key={gIdx}>
                    <span className="shrink-0">{g.text}</span>
                    {gIdx < groups.length - 1 && (
                      <span
                        aria-hidden="true"
                        style={{
                          flexGrow: g.gapWeightAfter,
                          flexShrink: 1,
                          flexBasis: g.hasSpaceAfter ? "0.24em" : "0px",
                          minWidth: g.hasSpaceAfter ? "0.2em" : "0px",
                        }}
                      />
                    )}
                  </React.Fragment>
                ))}
              </span>
            );
          }
        }

        const chars = Array.from(line.text);
        let adjustedLetterSpacing: string | undefined;
        if (
          effectiveWidthPx > 0 &&
          line.domWidthPx > effectiveWidthPx + 0.5 &&
          chars.length > 1
        ) {
          const tighten = Math.max(
            -fontSizePx * 0.05,
            (effectiveWidthPx - line.domWidthPx) / (chars.length - 1)
          );
          adjustedLetterSpacing = `${letterSpacingPx + tighten}px`;
        }

        return (
          <span
            key={idx}
            className="block"
            style={{
              ...(whiteSpace === "pre-wrap" ? { whiteSpace: "pre-wrap" } : {}),
              textAlign: align === "justify" ? "left" : align,
              letterSpacing: adjustedLetterSpacing,
            }}
          >
            {line.text}
          </span>
        );
      })}
    </Tag>
  );
};
