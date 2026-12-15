import type { CardTextAlign } from "../types/card";

/**
 * Characters prohibited at the start of a wrapped line (避头标点 / CJK & Western kinsoku).
 */
export const KINSOKU_NO_START_RE =
  /^[、。，．：；！？＇＂）】〕〉》」』｝］～—…‥‧々ゝゞー゛゜ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ.,;:!?)\]}'"’”›»%‰℃°]/u;

/**
 * Characters prohibited at the end of a wrapped line (避尾标点 / opening brackets & quotes).
 */
export const KINSOKU_NO_END_RE = /[（【〔〈《「『｛［‘“([{‹«]$/u;

/**
 * Lines consisting purely of punctuation/symbols/whitespace should never appear alone from wrapping.
 */
const PUNCT_ONLY_LINE_RE =
  /^[\s、。，．：；！？＇＂（）【】〔〕〈〉《》「」』｝］～—…‥·‧.,;:!?()[\]{}'"’”‘“‹«%‰℃°]+$/u;

const CJK_OR_FULLWIDTH_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/u;

function popTrailingSegmentForKinsoku(line: string): { rest: string; moved: string } {
  const chars = Array.from(line);
  if (chars.length <= 1) {
    return { rest: "", moved: line };
  }

  // If the line ends with a short trailing ASCII/numeric word preceded by whitespace,
  // move that whole short word down with the punctuation so we don't split inside "1985." or "Ohta)".
  const shortWordMatch = line.match(/^(.*?\s)([A-Za-z0-9'’\-.:/]{1,12})$/u);
  if (shortWordMatch && shortWordMatch[1].trim().length > 0) {
    return {
      rest: shortWordMatch[1].trimEnd(),
      moved: shortWordMatch[2],
    };
  }

  // Otherwise move the last code point (and any immediately preceding NO_END bracket attached to it)
  let cutCount = 1;
  while (
    cutCount < chars.length - 1 &&
    KINSOKU_NO_END_RE.test(chars[chars.length - 1 - cutCount])
  ) {
    cutCount += 1;
  }
  const rest = chars.slice(0, chars.length - cutCount).join("").trimEnd();
  const moved = chars.slice(chars.length - cutCount).join("");
  return { rest, moved };
}

/**
 * Enforces strict CJK + Western kinsoku rules on wrapped lines of a single paragraph:
 * 1. Never allow closing punctuation (。 ， ） 》 . , etc.) at the start of a wrapped line.
 * 2. Never allow opening brackets/quotes (（ 《 “ ( etc.) stranded at the end of a wrapped line.
 * 3. Never allow a punctuation-only wrapped line.
 */
export function enforceKinsokuOnLines(rawLines: string[]): string[] {
  if (rawLines.length <= 1) return [...rawLines];
  const lines = rawLines.map((l) => l);

  let changed = true;
  let guard = 0;
  while (changed && guard < 32) {
    changed = false;
    guard += 1;

    // Pass 1: Move stranded opening brackets at line end down to the start of the next line
    for (let i = 0; i < lines.length - 1; i += 1) {
      while (lines[i].length > 0 && KINSOKU_NO_END_RE.test(lines[i])) {
        const chars = Array.from(lines[i]);
        const lastChar = chars.pop() ?? "";
        lines[i] = chars.join("").trimEnd();
        lines[i + 1] = `${lastChar}${lines[i + 1]}`;
        changed = true;
      }
      if (lines[i].length === 0) {
        lines.splice(i, 1);
        i -= 1;
      }
    }

    // Pass 2: Pull preceding char/word down whenever a wrapped line starts with closing punctuation
    // or consists solely of punctuation
    for (let i = 1; i < lines.length; i += 1) {
      let iter = 0;
      while (
        iter < 8 &&
        lines[i - 1].length > 0 &&
        (KINSOKU_NO_START_RE.test(lines[i]) || PUNCT_ONLY_LINE_RE.test(lines[i]))
      ) {
        iter += 1;
        const prevChars = Array.from(lines[i - 1]);
        if (prevChars.length <= 1) {
          // Avoid leaving a 0-char previous line; merge instead
          lines[i - 1] = `${lines[i - 1]}${lines[i]}`;
          lines.splice(i, 1);
          i -= 1;
          changed = true;
          break;
        }
        const { rest, moved } = popTrailingSegmentForKinsoku(lines[i - 1]);
        if (!rest) {
          // Merging is safer than creating an empty line
          lines[i - 1] = `${lines[i - 1]}${lines[i]}`;
          lines.splice(i, 1);
          i -= 1;
          changed = true;
          break;
        }
        lines[i - 1] = rest;
        lines[i] = `${moved}${lines[i]}`;
        changed = true;
      }
    }
  }

  return lines.filter((l, idx) => l.length > 0 || lines.length === 1 || idx === 0);
}

/**
 * Pure Canvas/non-DOM fallback wrapper with kinsoku awareness.
 */
export function wrapMixedTextKinsoku(
  measureWidth: (text: string) => number,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split(/\r?\n/);
  const result: string[] = [];

  for (const para of paragraphs) {
    if (para === "") {
      result.push("");
      continue;
    }

    // Group opening brackets with the following token and closing punctuation with the preceding token
    const rawTokens = para.match(/[A-Za-z0-9'’\-.:/]+ ?|\s+|./gu) ?? [para];
    const tokens: string[] = [];
    for (let i = 0; i < rawTokens.length; i += 1) {
      let tok = rawTokens[i];
      while (KINSOKU_NO_END_RE.test(tok) && i + 1 < rawTokens.length) {
        i += 1;
        tok += rawTokens[i];
      }
      if (KINSOKU_NO_START_RE.test(tok) && tokens.length > 0 && !/^\s+$/.test(tokens[tokens.length - 1])) {
        tokens[tokens.length - 1] += tok;
      } else {
        tokens.push(tok);
      }
    }

    const paraLines: string[] = [];
    let currentLine = "";

    for (const token of tokens) {
      const testLine = currentLine + token;
      if (measureWidth(testLine) <= maxWidth) {
        currentLine = testLine;
        continue;
      }
      if (currentLine !== "") {
        paraLines.push(currentLine.trimEnd());
        currentLine = token.trimStart();
      } else {
        currentLine = token;
      }
      if (measureWidth(currentLine) > maxWidth) {
        let partial = "";
        for (const ch of currentLine) {
          if (measureWidth(partial + ch) <= maxWidth || partial === "") {
            partial += ch;
          } else {
            paraLines.push(partial);
            partial = ch;
          }
        }
        currentLine = partial;
      }
    }
    if (currentLine.trimEnd().length > 0) {
      paraLines.push(currentLine.trimEnd());
    }

    const fixed = enforceKinsokuOnLines(paraLines);
    result.push(...fixed);
  }

  return result;
}

export interface DomTextMeasureOptions {
  text: string;
  widthPx: number;
  fontFamily: string;
  fontSizePx: number;
  lineHeightPx: number;
  fontWeight: number;
  letterSpacingPx?: number;
  tabularNums?: boolean;
  whiteSpace?: "pre-line" | "pre-wrap" | "normal";
  fallbackMeasureWidth?: (text: string) => number;
}

export interface MeasuredLine {
  text: string;
  domWidthPx: number;
  isParagraphEnd: boolean;
}

let sharedMeasureEl: HTMLDivElement | null = null;

function getSharedMeasureEl(): HTMLDivElement | null {
  if (typeof document === "undefined" || !document.body) return null;
  if (!sharedMeasureEl || !sharedMeasureEl.isConnected) {
    const el = document.createElement("div");
    el.setAttribute("aria-hidden", "true");
    el.style.position = "fixed";
    el.style.left = "-99999px";
    el.style.top = "0px";
    el.style.visibility = "hidden";
    el.style.pointerEvents = "none";
    el.style.zIndex = "-1";
    el.style.margin = "0";
    el.style.padding = "0";
    el.style.border = "0";
    el.style.fontStyle = "normal";
    el.style.textTransform = "none";
    el.style.wordSpacing = "normal";
    el.style.setProperty("text-size-adjust", "100%");
    el.style.setProperty("-webkit-text-size-adjust", "100%");
    el.style.contain = "layout style";
    document.body.appendChild(el);
    sharedMeasureEl = el;
  }
  return sharedMeasureEl;
}

function getVisualRects(range: Range): DOMRect[] {
  const raw = range.getClientRects();
  const out: DOMRect[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const r = raw[i];
    if (r.width > 0.01 && r.height > 0.5) {
      out.push(r);
    }
  }
  return out;
}

function measureRectsSpanWidth(rects: DOMRect[]): number {
  if (rects.length === 0) return 0;
  let minL = rects[0].left;
  let maxR = rects[0].right;
  for (let i = 1; i < rects.length; i += 1) {
    if (rects[i].left < minL) minL = rects[i].left;
    if (rects[i].right > maxR) maxR = rects[i].right;
  }
  return Math.max(0, maxR - minL);
}

function extractSingleParagraphDomLines(
  box: HTMLDivElement,
  paraText: string,
  lineHeightPx: number
): MeasuredLine[] {
  if (!paraText) {
    return [{ text: "", domWidthPx: 0, isParagraphEnd: true }];
  }

  box.textContent = paraText;
  const textNode = box.firstChild;
  if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
    return [{ text: paraText, domWidthPx: 0, isParagraphEnd: true }];
  }

  const offsets: number[] = [0];
  let acc = 0;
  for (const ch of paraText) {
    acc += ch.length;
    offsets.push(acc);
  }

  const range = document.createRange();
  range.setStart(textNode, 0);
  range.setEnd(textNode, paraText.length);
  const fullRects = getVisualRects(range);

  if (fullRects.length === 0) {
    return [{ text: paraText, domWidthPx: 0, isParagraphEnd: true }];
  }

  const topThreshold = Math.max(2, lineHeightPx * 0.45);
  const firstTop = fullRects[0].top;
  const isSingleLine = fullRects.every((r) => Math.abs(r.top - firstTop) < topThreshold);
  if (isSingleLine) {
    return [
      {
        text: paraText,
        domWidthPx: measureRectsSpanWidth(fullRects),
        isParagraphEnd: true,
      },
    ];
  }

  const rawLines: string[] = [];
  const lineWidths: number[] = [];
  let startIdx = 0;

  while (startIdx < offsets.length - 1) {
    // Skip spaces consumed by CSS soft-wrapping at the start of continuation lines
    if (startIdx > 0) {
      while (
        startIdx < offsets.length - 1 &&
        (paraText.slice(offsets[startIdx], offsets[startIdx + 1]) === " " ||
          paraText.slice(offsets[startIdx], offsets[startIdx + 1]) === "\t")
      ) {
        startIdx += 1;
      }
      if (startIdx >= offsets.length - 1) break;
    }

    // Determine current line's baseline Y coordinate
    let lineTop = firstTop;
    let probeIdx = startIdx + 1;
    while (probeIdx < offsets.length) {
      range.setStart(textNode, offsets[startIdx]);
      range.setEnd(textNode, offsets[probeIdx]);
      const probeRects = getVisualRects(range);
      if (probeRects.length > 0) {
        lineTop = probeRects[0].top;
        break;
      }
      probeIdx += 1;
    }

    // Binary search for largest endIdx on this visual line
    let lo = startIdx + 1;
    let hi = offsets.length - 1;
    let best = lo;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      range.setStart(textNode, offsets[startIdx]);
      range.setEnd(textNode, offsets[mid]);
      const rects = getVisualRects(range);
      const wrapped = rects.some((r) => r.top >= lineTop + topThreshold);
      if (!wrapped) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    // Trim trailing spaces when line-wrapped
    let trimmedBest = best;
    if (best < offsets.length - 1) {
      while (trimmedBest > startIdx + 1) {
        const ch = paraText.slice(offsets[trimmedBest - 1], offsets[trimmedBest]);
        if (ch === " " || ch === "\t") {
          trimmedBest -= 1;
        } else {
          break;
        }
      }
    }

    const lineStr = paraText.slice(offsets[startIdx], offsets[trimmedBest]);
    range.setStart(textNode, offsets[startIdx]);
    range.setEnd(textNode, offsets[trimmedBest]);
    const w = measureRectsSpanWidth(getVisualRects(range));

    rawLines.push(lineStr);
    lineWidths.push(w);
    startIdx = best;
  }

  const fixedStrings = enforceKinsokuOnLines(rawLines);
  if (fixedStrings.length === rawLines.length && fixedStrings.every((s, idx) => s === rawLines[idx])) {
    return fixedStrings.map((s, idx) => ({
      text: s,
      domWidthPx: lineWidths[idx] ?? 0,
      isParagraphEnd: idx === fixedStrings.length - 1,
    }));
  }

  // Re-measure any line whose text changed due to kinsoku adjustment
  const prevWidth = box.style.width;
  const prevWhiteSpace = box.style.whiteSpace;
  box.style.width = "max-content";
  box.style.whiteSpace = "pre";
  const measured = fixedStrings.map((s, idx) => {
    const origIdx = rawLines.indexOf(s);
    if (origIdx >= 0) {
      return {
        text: s,
        domWidthPx: lineWidths[origIdx],
        isParagraphEnd: idx === fixedStrings.length - 1,
      };
    }
    box.textContent = s;
    const node = box.firstChild;
    let w = 0;
    if (node) {
      range.setStart(node, 0);
      range.setEnd(node, s.length);
      w = measureRectsSpanWidth(getVisualRects(range));
    }
    return {
      text: s,
      domWidthPx: w,
      isParagraphEnd: idx === fixedStrings.length - 1,
    };
  });
  box.style.width = prevWidth;
  box.style.whiteSpace = prevWhiteSpace;
  return measured;
}

/**
 * Measures wrapped lines using a hidden 1x preview DOM element styled identically
 * to `VinylCard.tsx`, guaranteeing 1:1 line-break parity with the live preview
 * plus strict CJK/Western kinsoku protection.
 */
export function measureDomWrappedLines(opts: DomTextMeasureOptions): MeasuredLine[] {
  const {
    text,
    widthPx,
    fontFamily,
    fontSizePx,
    lineHeightPx,
    fontWeight,
    letterSpacingPx = 0,
    tabularNums = false,
    whiteSpace = "pre-line",
    fallbackMeasureWidth,
  } = opts;

  if (!text) return [];

  const box = getSharedMeasureEl();
  if (!box || widthPx <= 0) {
    const fallbackLines = wrapMixedTextKinsoku(
      fallbackMeasureWidth ?? ((s) => s.length * fontSizePx * 0.75),
      text,
      Math.max(1, widthPx)
    );
    const paragraphs = text.split(/\r?\n/);
    if (paragraphs.length === 1) {
      return fallbackLines.map((l, i) => ({
        text: l,
        domWidthPx: fallbackMeasureWidth ? fallbackMeasureWidth(l) : 0,
        isParagraphEnd: i === fallbackLines.length - 1,
      }));
    }
    const out: MeasuredLine[] = [];
    for (const p of paragraphs) {
      const pLines = wrapMixedTextKinsoku(
        fallbackMeasureWidth ?? ((s) => s.length * fontSizePx * 0.75),
        p,
        Math.max(1, widthPx)
      );
      pLines.forEach((l, i) => {
        out.push({
          text: l,
          domWidthPx: fallbackMeasureWidth ? fallbackMeasureWidth(l) : 0,
          isParagraphEnd: i === pLines.length - 1,
        });
      });
    }
    return out;
  }

  box.style.boxSizing = "border-box";
  box.style.width = `${widthPx}px`;
  box.style.fontFamily = fontFamily;
  box.style.fontSize = `${fontSizePx}px`;
  box.style.lineHeight = `${lineHeightPx}px`;
  box.style.fontWeight = String(fontWeight);
  box.style.letterSpacing = letterSpacingPx ? `${letterSpacingPx}px` : "normal";
  box.style.fontVariantNumeric = tabularNums ? "tabular-nums" : "normal";
  box.style.whiteSpace = whiteSpace;
  box.style.wordBreak = "normal";
  box.style.overflowWrap = "break-word";
  box.style.lineBreak = "strict";
  box.style.textAlign = "left";

  const paragraphs = text.split(/\r?\n/);
  const result: MeasuredLine[] = [];

  for (const rawPara of paragraphs) {
    const normalizedPara =
      whiteSpace === "pre-wrap"
        ? rawPara
        : rawPara.replace(/[ \t]+/g, " ").trim();
    if (normalizedPara === "") {
      result.push({ text: "", domWidthPx: 0, isParagraphEnd: true });
      continue;
    }
    const lines = extractSingleParagraphDomLines(box, normalizedPara, lineHeightPx);
    result.push(...lines);
  }

  return result;
}

function setCanvasLetterSpacing(ctx: CanvasRenderingContext2D, px: number) {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in c) {
    c.letterSpacing = `${px}px`;
  }
}

export interface JustifiedGroup {
  text: string;
  gapWeightAfter: number;
  hasSpaceAfter: boolean;
}

/**
 * Splits a single line into atomic non-breaking text segments with proportional
 * inter-segment gap weights for balanced mixed CJK + Western justification.
 * Opening brackets stick to what follows; closing punctuation sticks to what precedes;
 * ASCII words stay intact without extra letter-spacing inside words.
 */
export function buildJustifiedLayout(text: string): {
  groups: JustifiedGroup[];
  totalWeight: number;
} {
  const units = text.match(/[A-Za-z0-9'’\-.:/]+|\s+|./gu) ?? [text];
  if (units.length <= 1) {
    return {
      groups: [{ text, gapWeightAfter: 0, hasSpaceAfter: false }],
      totalWeight: 0,
    };
  }

  const boundaryWeights: number[] = new Array(units.length - 1).fill(0);
  for (let i = 0; i < units.length - 1; i += 1) {
    const cur = units[i];
    const next = units[i + 1];
    if (KINSOKU_NO_END_RE.test(cur) || KINSOKU_NO_START_RE.test(next)) {
      boundaryWeights[i] = 0;
      continue;
    }
    if (/^\s+$/.test(cur) || /^\s+$/.test(next)) {
      boundaryWeights[i] = 1.5;
    } else if (CJK_OR_FULLWIDTH_RE.test(cur) || CJK_OR_FULLWIDTH_RE.test(next)) {
      boundaryWeights[i] = 1.0;
    } else {
      boundaryWeights[i] = 0.6;
    }
  }

  // Collapse whitespace units and zero-weight boundaries into clean printable groups
  const groups: JustifiedGroup[] = [];
  let accText = "";
  let totalWeight = 0;

  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i];
    if (/^\s+$/.test(unit)) {
      if (groups.length > 0) {
        const last = groups[groups.length - 1];
        const prevW = i > 0 ? boundaryWeights[i - 1] : 0;
        const nextW = i < boundaryWeights.length ? boundaryWeights[i] : 0;
        const added = Math.max(1.8, prevW + nextW);
        totalWeight += added - last.gapWeightAfter;
        last.gapWeightAfter = added;
        last.hasSpaceAfter = true;
      }
      continue;
    }

    accText += unit;
    const nextIsSpace = i + 1 < units.length && /^\s+$/.test(units[i + 1]);
    const wAfter = i < boundaryWeights.length ? boundaryWeights[i] : 0;

    if (nextIsSpace || wAfter > 0 || i === units.length - 1) {
      const gapW = i === units.length - 1 ? 0 : nextIsSpace ? 0 : wAfter;
      groups.push({
        text: accText,
        gapWeightAfter: gapW,
        hasSpaceAfter: false,
      });
      totalWeight += gapW;
      accText = "";
    }
  }

  if (accText) {
    groups.push({ text: accText, gapWeightAfter: 0, hasSpaceAfter: false });
  }

  if (groups.length > 0) {
    totalWeight -= groups[groups.length - 1].gapWeightAfter;
    groups[groups.length - 1].gapWeightAfter = 0;
    groups[groups.length - 1].hasSpaceAfter = false;
  }

  return { groups, totalWeight };
}

function drawJustifiedLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  centerY: number,
  maxWidth: number,
  fontSizePx: number,
  baseLetterSpacingPx: number
) {
  const { groups, totalWeight } = buildJustifiedLayout(text);
  if (groups.length <= 1) {
    ctx.textAlign = "left";
    ctx.fillText(text, x, centerY, maxWidth);
    return;
  }

  setCanvasLetterSpacing(ctx, baseLetterSpacingPx);
  const spaceNaturalW = ctx.measureText(" ").width;
  const groupWidths = groups.map((g) => ctx.measureText(g.text).width);
  const baseSpaceSum = groups.reduce(
    (sum, g) => sum + (g.hasSpaceAfter ? spaceNaturalW : 0),
    0
  );
  const naturalSum = groupWidths.reduce((a, b) => a + b, 0) + baseSpaceSum;
  const extraSpace = maxWidth - naturalSum;

  // If line overflows or is very close to natural width, clamp cleanly without stretching
  if (extraSpace <= 0.5) {
    ctx.textAlign = "left";
    if (naturalSum > maxWidth) {
      const chars = Array.from(text);
      if (chars.length > 1) {
        const tighten = Math.max(-fontSizePx * 0.05, (maxWidth - naturalSum) / (chars.length - 1));
        setCanvasLetterSpacing(ctx, baseLetterSpacingPx + tighten);
      }
      ctx.fillText(text, x, centerY, maxWidth);
      setCanvasLetterSpacing(ctx, baseLetterSpacingPx);
    } else {
      ctx.fillText(text, x, centerY);
    }
    return;
  }

  if (totalWeight <= 0) {
    const chars = Array.from(text);
    if (chars.length <= 1) {
      ctx.textAlign = "left";
      ctx.fillText(text, x, centerY);
      return;
    }
    const charWidths = chars.map((c) => ctx.measureText(c).width);
    const charSum = charWidths.reduce((a, b) => a + b, 0);
    const perGap = Math.max(0, (maxWidth - charSum) / (chars.length - 1));
    ctx.textAlign = "left";
    let curX = x;
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, curX, centerY);
      curX += charWidths[idx] + perGap;
    });
    return;
  }

  const gapPerWeight = extraSpace / totalWeight;
  ctx.textAlign = "left";
  let curX = x;
  for (let i = 0; i < groups.length; i += 1) {
    const g = groups[i];
    ctx.fillText(g.text, curX, centerY);
    curX += groupWidths[i];
    if (i < groups.length - 1) {
      curX += (g.hasSpaceAfter ? spaceNaturalW : 0) + g.gapWeightAfter * gapPerWeight;
    }
  }
}

export interface DrawAlignedLineOptions {
  ctx: CanvasRenderingContext2D;
  line: MeasuredLine;
  x: number;
  centerY: number;
  maxWidth: number;
  scale: number;
  fontSizePx: number;
  align: CardTextAlign;
  baseLetterSpacingPx?: number;
}

/**
 * Draws a single line on Canvas 2D matching DOM preview alignment & horizontal density.
 */
export function drawMeasuredLine(opts: DrawAlignedLineOptions): void {
  const {
    ctx,
    line,
    x,
    centerY,
    maxWidth,
    scale,
    fontSizePx,
    align,
    baseLetterSpacingPx = 0,
  } = opts;
  if (!line.text) return;

  if (align === "justify" && !line.isParagraphEnd && maxWidth > 0) {
    drawJustifiedLine(
      ctx,
      line.text,
      x,
      centerY,
      maxWidth,
      fontSizePx,
      baseLetterSpacingPx
    );
    setCanvasLetterSpacing(ctx, 0);
    return;
  }

  // Standard left / center / right (and final line of justify -> left)
  setCanvasLetterSpacing(ctx, baseLetterSpacingPx);
  const naturalW = ctx.measureText(line.text).width;
  const glyphs = Array.from(line.text);

  // Calibrate subtle letter-spacing difference between small-px DOM rendering and scaled Canvas
  let appliedLetterSpacing = baseLetterSpacingPx;
  if (glyphs.length >= 4 && line.domWidthPx > 0) {
    const targetCanvasW = Math.min(maxWidth, line.domWidthPx * scale);
    const diff = targetCanvasW - naturalW;
    if (Math.abs(diff) > 0.5) {
      const perChar = diff / (glyphs.length - 1);
      const minDelta = -fontSizePx * 0.035;
      const maxDelta = fontSizePx * 0.055;
      const clampedDelta = Math.max(minDelta, Math.min(maxDelta, perChar));
      appliedLetterSpacing = baseLetterSpacingPx + clampedDelta;
      setCanvasLetterSpacing(ctx, appliedLetterSpacing);
    }
  }

  const finalW = ctx.measureText(line.text).width;
  if (finalW > maxWidth && glyphs.length > 1) {
    const tighten = (maxWidth - finalW) / (glyphs.length - 1);
    setCanvasLetterSpacing(
      ctx,
      appliedLetterSpacing + Math.max(-fontSizePx * 0.05, tighten)
    );
  }

  const clampedAfter = ctx.measureText(line.text).width;
  const shouldUseMaxWidthArg = clampedAfter > maxWidth + 0.5;

  if (align === "center") {
    ctx.textAlign = "center";
    if (shouldUseMaxWidthArg) {
      ctx.fillText(line.text, x + maxWidth / 2, centerY, maxWidth);
    } else {
      ctx.fillText(line.text, x + maxWidth / 2, centerY);
    }
  } else if (align === "right") {
    ctx.textAlign = "right";
    if (shouldUseMaxWidthArg) {
      ctx.fillText(line.text, x + maxWidth, centerY, maxWidth);
    } else {
      ctx.fillText(line.text, x + maxWidth, centerY);
    }
  } else {
    ctx.textAlign = "left";
    if (shouldUseMaxWidthArg) {
      ctx.fillText(line.text, x, centerY, maxWidth);
    } else {
      ctx.fillText(line.text, x, centerY);
    }
  }

  setCanvasLetterSpacing(ctx, 0);
}

export function drawAlignedLinesBlock(opts: {
  ctx: CanvasRenderingContext2D;
  lines: MeasuredLine[];
  x: number;
  startY: number;
  lineHeightPx: number;
  maxWidth: number;
  scale: number;
  fontSizePx: number;
  align: CardTextAlign;
  baseLetterSpacingPx?: number;
}): number {
  const {
    ctx,
    lines,
    x,
    startY,
    lineHeightPx,
    maxWidth,
    scale,
    fontSizePx,
    align,
    baseLetterSpacingPx = 0,
  } = opts;
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    drawMeasuredLine({
      ctx,
      line,
      x,
      centerY: startY + i * lineHeightPx + lineHeightPx / 2,
      maxWidth,
      scale,
      fontSizePx,
      align,
      baseLetterSpacingPx,
    });
  });
  return startY + lines.length * lineHeightPx;
}
