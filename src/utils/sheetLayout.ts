import { getEffectiveCardDimensions, type VinylCardData } from "../types/card";

export type SheetOrientation = "portrait" | "landscape";

export interface SheetCardSlotConfig {
  uid: string;
  cardId: string;
  includePurchaseInfo: boolean;
}

export interface SheetItemInput {
  uid: string;
  card: VinylCardData;
  includePurchaseInfo: boolean;
}

export interface PlacedSheetCard {
  uid: string;
  card: VinylCardData;
  includePurchaseInfo: boolean;
  rotated: boolean;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  rawWidthMm: number;
  rawHeightMm: number;
  frontHeightMm: number;
  backHeightMm: number;
  spineHeightMm: number;
  isCd: boolean;
  isTrifold: boolean;
  widthPxPreview: number;
}

export interface SheetPackResult {
  fits: boolean;
  orientation: SheetOrientation;
  sheetWidthMm: number;
  sheetHeightMm: number;
  placements: PlacedSheetCard[];
  usedWidthMm: number;
  usedHeightMm: number;
  marginXMm: number;
  marginYMm: number;
}

const A4_SHORT_MM = 210;
const A4_LONG_MM = 297;
const MIN_MARGIN_MM = 2.5; // >= 0.5 cm (5 mm) total blank margin along A4 height (297 - 5 = 292 mm)
const CARD_GAP_MM = 6;
const EPS = 0.01;

interface MeasuredItem {
  uid: string;
  card: VinylCardData;
  includePurchaseInfo: boolean;
  rawWidthMm: number;
  rawHeightMm: number;
  frontHeightMm: number;
  backHeightMm: number;
  spineHeightMm: number;
  isCd: boolean;
  isTrifold: boolean;
  widthPxPreview: number;
}

function measureSheetItem(item: SheetItemInput): MeasuredItem {
  const dims = getEffectiveCardDimensions(item.card);
  const showBack = item.includePurchaseInfo;
  const spineMm = showBack && dims.isTrifold ? dims.spineHeightMm : 0;
  const rawHeightMm = showBack
    ? dims.backHeightMm + spineMm + dims.frontHeightMm
    : dims.frontHeightMm;

  return {
    uid: item.uid,
    card: item.card,
    includePurchaseInfo: showBack,
    rawWidthMm: dims.widthMm,
    rawHeightMm,
    frontHeightMm: dims.frontHeightMm,
    backHeightMm: dims.backHeightMm,
    spineHeightMm: spineMm,
    isCd: dims.isCd,
    isTrifold: dims.isTrifold,
    widthPxPreview: dims.widthPxPreview,
  };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CandidatePlacement {
  measured: MeasuredItem;
  rotated: boolean;
  x: number;
  y: number;
  w: number; // unpadded width
  h: number; // unpadded height
  pw: number; // padded width
  ph: number; // padded height
}

type RotationPolicy = "upright-only" | "rotated-only" | "either";
type Heuristic = "bbox" | "bl" | "bssf" | "blsf" | "baf";

function isContainedIn(a: Rect, b: Rect): boolean {
  return (
    a.x >= b.x - EPS &&
    a.y >= b.y - EPS &&
    a.x + a.w <= b.x + b.w + EPS &&
    a.y + a.h <= b.y + b.h + EPS
  );
}

function rectsIntersect(a: Rect, b: Rect): boolean {
  return !(
    a.x >= b.x + b.w - EPS ||
    a.x + a.w <= b.x + EPS ||
    a.y >= b.y + b.h - EPS ||
    a.y + a.h <= b.y + EPS
  );
}

function splitFreeRects(freeRects: Rect[], placed: Rect): Rect[] {
  const next: Rect[] = [];
  for (const r of freeRects) {
    if (!rectsIntersect(r, placed)) {
      next.push(r);
      continue;
    }
    // Left split
    if (placed.x > r.x + EPS) {
      next.push({ x: r.x, y: r.y, w: placed.x - r.x, h: r.h });
    }
    // Right split
    const placedRight = placed.x + placed.w;
    const rRight = r.x + r.w;
    if (placedRight < rRight - EPS) {
      next.push({ x: placedRight, y: r.y, w: rRight - placedRight, h: r.h });
    }
    // Top split
    if (placed.y > r.y + EPS) {
      next.push({ x: r.x, y: r.y, w: r.w, h: placed.y - r.y });
    }
    // Bottom split
    const placedBottom = placed.y + placed.h;
    const rBottom = r.y + r.h;
    if (placedBottom < rBottom - EPS) {
      next.push({ x: r.x, y: placedBottom, w: r.w, h: rBottom - placedBottom });
    }
  }

  // Prune redundant rects contained inside other rects
  const pruned: Rect[] = [];
  for (let i = 0; i < next.length; i++) {
    const a = next[i];
    if (a.w <= EPS || a.h <= EPS) continue;
    let redundant = false;
    for (let j = 0; j < next.length; j++) {
      if (i === j) continue;
      if (isContainedIn(a, next[j])) {
        redundant = true;
        break;
      }
    }
    if (!redundant) {
      pruned.push(a);
    }
  }
  return pruned;
}

function scorePlacement(
  rect: Rect,
  w: number,
  h: number,
  pw: number,
  ph: number,
  rotated: boolean,
  heuristic: Heuristic,
  curMaxRight: number,
  curMaxBottom: number
): [number, number, number] {
  const remW = rect.w - pw;
  const remH = rect.h - ph;
  const rotBias = rotated ? 0.001 : 0;

  switch (heuristic) {
    case "bbox": {
      const nextRight = Math.max(curMaxRight, rect.x + w);
      const nextBottom = Math.max(curMaxBottom, rect.y + h);
      return [
        nextRight * nextBottom,
        rect.y + rect.x * 0.5,
        Math.min(remW, remH) + rotBias,
      ];
    }
    case "bl":
      return [rect.y, rect.x, rotBias];
    case "bssf":
      return [Math.min(remW, remH), Math.max(remW, remH), rect.y * 0.01 + rotBias];
    case "blsf":
      return [Math.max(remW, remH), Math.min(remW, remH), rect.y * 0.01 + rotBias];
    case "baf":
      return [rect.w * rect.h - pw * ph, Math.min(remW, remH), rect.y * 0.01 + rotBias];
  }
}

function compareTuple(a: [number, number, number], b: [number, number, number]): number {
  if (Math.abs(a[0] - b[0]) > 1e-6) return a[0] - b[0];
  if (Math.abs(a[1] - b[1]) > 1e-6) return a[1] - b[1];
  return a[2] - b[2];
}

function finalizeResult(
  placedList: CandidatePlacement[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  preserveOrder: boolean
): SheetPackResult {
  if (placedList.length === 0) {
    return {
      fits: true,
      orientation: sheetWidthMm > sheetHeightMm ? "landscape" : "portrait",
      sheetWidthMm,
      sheetHeightMm,
      placements: [],
      usedWidthMm: 0,
      usedHeightMm: 0,
      marginXMm: sheetWidthMm / 2,
      marginYMm: sheetHeightMm / 2,
    };
  }

  let maxRight = 0;
  let maxBottom = 0;
  for (const p of placedList) {
    maxRight = Math.max(maxRight, p.x + p.w);
    maxBottom = Math.max(maxBottom, p.y + p.h);
  }

  const originX = (sheetWidthMm - maxRight) / 2;
  const originY = (sheetHeightMm - maxBottom) / 2;

  const placements: PlacedSheetCard[] = placedList.map((entry) => ({
    uid: entry.measured.uid,
    card: entry.measured.card,
    includePurchaseInfo: entry.measured.includePurchaseInfo,
    rotated: entry.rotated,
    xMm: originX + entry.x,
    yMm: originY + entry.y,
    widthMm: entry.w,
    heightMm: entry.h,
    rawWidthMm: entry.measured.rawWidthMm,
    rawHeightMm: entry.measured.rawHeightMm,
    frontHeightMm: entry.measured.frontHeightMm,
    backHeightMm: entry.measured.backHeightMm,
    spineHeightMm: entry.measured.spineHeightMm,
    isCd: entry.measured.isCd,
    isTrifold: entry.measured.isTrifold,
    widthPxPreview: entry.measured.widthPxPreview,
  }));

  if (!preserveOrder) {
    // Visual reading order: top-to-bottom, left-to-right
    placements.sort((a, b) => {
      if (Math.abs(a.yMm - b.yMm) > 8) return a.yMm - b.yMm;
      return a.xMm - b.xMm;
    });
  }

  return {
    fits: true,
    orientation: sheetWidthMm > sheetHeightMm ? "landscape" : "portrait",
    sheetWidthMm,
    sheetHeightMm,
    placements,
    usedWidthMm: maxRight,
    usedHeightMm: maxBottom,
    marginXMm: originX,
    marginYMm: originY,
  };
}

function tryMaxRectsSequential(
  items: MeasuredItem[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  rotationPolicy: RotationPolicy,
  heuristic: Heuristic,
  preserveOrder: boolean
): SheetPackResult | null {
  const usableW = sheetWidthMm - MIN_MARGIN_MM * 2;
  const usableH = sheetHeightMm - MIN_MARGIN_MM * 2;
  const binW = usableW + CARD_GAP_MM;
  const binH = usableH + CARD_GAP_MM;

  let freeRects: Rect[] = [{ x: 0, y: 0, w: binW, h: binH }];
  const placed: CandidatePlacement[] = [];
  let curMaxRight = 0;
  let curMaxBottom = 0;

  for (const m of items) {
    const orientations: Array<{ rotated: boolean; w: number; h: number }> = [];
    if (rotationPolicy === "upright-only" || rotationPolicy === "either") {
      orientations.push({ rotated: false, w: m.rawWidthMm, h: m.rawHeightMm });
    }
    if (rotationPolicy === "rotated-only" || rotationPolicy === "either") {
      orientations.push({ rotated: true, w: m.rawHeightMm, h: m.rawWidthMm });
    }

    let best: CandidatePlacement | null = null;
    let bestScore: [number, number, number] | null = null;

    for (const ori of orientations) {
      if (ori.w > usableW + EPS || ori.h > usableH + EPS) continue;
      const pw = ori.w + CARD_GAP_MM;
      const ph = ori.h + CARD_GAP_MM;

      for (const rect of freeRects) {
        if (pw <= rect.w + EPS && ph <= rect.h + EPS) {
          const sc = scorePlacement(
            rect,
            ori.w,
            ori.h,
            pw,
            ph,
            ori.rotated,
            heuristic,
            curMaxRight,
            curMaxBottom
          );
          if (!bestScore || compareTuple(sc, bestScore) < 0) {
            bestScore = sc;
            best = {
              measured: m,
              rotated: ori.rotated,
              x: rect.x,
              y: rect.y,
              w: ori.w,
              h: ori.h,
              pw,
              ph,
            };
          }
        }
      }
    }

    if (!best) return null;

    placed.push(best);
    curMaxRight = Math.max(curMaxRight, best.x + best.w);
    curMaxBottom = Math.max(curMaxBottom, best.y + best.h);
    freeRects = splitFreeRects(freeRects, {
      x: best.x,
      y: best.y,
      w: best.pw,
      h: best.ph,
    });
  }

  return finalizeResult(placed, sheetWidthMm, sheetHeightMm, preserveOrder);
}

/**
 * Global best-fit MaxRects: at each step picks whichever remaining card & orientation
 * yields the tightest fit into available free rectangles.
 */
function tryMaxRectsBestChoice(
  items: MeasuredItem[],
  sheetWidthMm: number,
  sheetHeightMm: number,
  rotationPolicy: RotationPolicy,
  heuristic: Heuristic
): SheetPackResult | null {
  const usableW = sheetWidthMm - MIN_MARGIN_MM * 2;
  const usableH = sheetHeightMm - MIN_MARGIN_MM * 2;
  const binW = usableW + CARD_GAP_MM;
  const binH = usableH + CARD_GAP_MM;

  let freeRects: Rect[] = [{ x: 0, y: 0, w: binW, h: binH }];
  const remaining = [...items];
  const placed: CandidatePlacement[] = [];
  let curMaxRight = 0;
  let curMaxBottom = 0;

  while (remaining.length > 0) {
    let bestIdx = -1;
    let bestCandidate: CandidatePlacement | null = null;
    let bestScore: [number, number, number] | null = null;

    for (let idx = 0; idx < remaining.length; idx++) {
      const m = remaining[idx];
      const orientations: Array<{ rotated: boolean; w: number; h: number }> = [];
      if (rotationPolicy === "upright-only" || rotationPolicy === "either") {
        orientations.push({ rotated: false, w: m.rawWidthMm, h: m.rawHeightMm });
      }
      if (rotationPolicy === "rotated-only" || rotationPolicy === "either") {
        orientations.push({ rotated: true, w: m.rawHeightMm, h: m.rawWidthMm });
      }

      for (const ori of orientations) {
        if (ori.w > usableW + EPS || ori.h > usableH + EPS) continue;
        const pw = ori.w + CARD_GAP_MM;
        const ph = ori.h + CARD_GAP_MM;
        for (const rect of freeRects) {
          if (pw <= rect.w + EPS && ph <= rect.h + EPS) {
            const sc = scorePlacement(
              rect,
              ori.w,
              ori.h,
              pw,
              ph,
              ori.rotated,
              heuristic,
              curMaxRight,
              curMaxBottom
            );
            if (!bestScore || compareTuple(sc, bestScore) < 0) {
              bestScore = sc;
              bestIdx = idx;
              bestCandidate = {
                measured: m,
                rotated: ori.rotated,
                x: rect.x,
                y: rect.y,
                w: ori.w,
                h: ori.h,
                pw,
                ph,
              };
            }
          }
        }
      }
    }

    if (bestIdx < 0 || !bestCandidate) return null;

    remaining.splice(bestIdx, 1);
    placed.push(bestCandidate);
    curMaxRight = Math.max(curMaxRight, bestCandidate.x + bestCandidate.w);
    curMaxBottom = Math.max(curMaxBottom, bestCandidate.y + bestCandidate.h);
    freeRects = splitFreeRects(freeRects, {
      x: bestCandidate.x,
      y: bestCandidate.y,
      w: bestCandidate.pw,
      h: bestCandidate.ph,
    });
  }

  return finalizeResult(placed, sheetWidthMm, sheetHeightMm, false);
}

export function packCardsOnSheet(
  items: SheetItemInput[],
  orientation: SheetOrientation
): SheetPackResult {
  const sheetWidthMm = orientation === "landscape" ? A4_LONG_MM : A4_SHORT_MM;
  const sheetHeightMm = orientation === "landscape" ? A4_SHORT_MM : A4_LONG_MM;
  const measured = items.map(measureSheetItem);

  if (measured.length === 0) {
    return finalizeResult([], sheetWidthMm, sheetHeightMm, true);
  }

  const usableArea = (sheetWidthMm - MIN_MARGIN_MM * 2) * (sheetHeightMm - MIN_MARGIN_MM * 2);
  const totalCardArea = measured.reduce(
    (sum, m) => sum + m.rawWidthMm * m.rawHeightMm,
    0
  );
  if (totalCardArea > usableArea + 1) {
    return {
      fits: false,
      orientation,
      sheetWidthMm,
      sheetHeightMm,
      placements: [],
      usedWidthMm: 0,
      usedHeightMm: 0,
      marginXMm: MIN_MARGIN_MM,
      marginYMm: MIN_MARGIN_MM,
    };
  }

  const heuristics: Heuristic[] = ["bbox", "bl", "bssf", "baf", "blsf"];

  // 1. Preserve user's exact visual order with uniform upright / uniform rotated first
  for (const policy of ["upright-only", "rotated-only"] as RotationPolicy[]) {
    for (const h of heuristics) {
      const res = tryMaxRectsSequential(
        measured,
        sheetWidthMm,
        sheetHeightMm,
        policy,
        h,
        true
      );
      if (res) return res;
    }
  }

  // 2. Preserve user's order while allowing mixed per-card rotation
  for (const h of heuristics) {
    const res = tryMaxRectsSequential(
      measured,
      sheetWidthMm,
      sheetHeightMm,
      "either",
      h,
      true
    );
    if (res) return res;
  }

  // 3. Geometric size orderings (largest/tallest first) regardless of card identity/order
  const orderings: MeasuredItem[][] = [
    [...measured].sort(
      (a, b) =>
        Math.max(b.rawWidthMm, b.rawHeightMm) - Math.max(a.rawWidthMm, a.rawHeightMm) ||
        b.rawWidthMm * b.rawHeightMm - a.rawWidthMm * a.rawHeightMm
    ),
    [...measured].sort(
      (a, b) =>
        b.rawWidthMm * b.rawHeightMm - a.rawWidthMm * a.rawHeightMm ||
        Math.max(b.rawWidthMm, b.rawHeightMm) - Math.max(a.rawWidthMm, a.rawHeightMm)
    ),
    [...measured].sort((a, b) => b.rawHeightMm - a.rawHeightMm || b.rawWidthMm - a.rawWidthMm),
    [...measured].sort((a, b) => b.rawWidthMm - a.rawWidthMm || b.rawHeightMm - a.rawHeightMm),
  ];

  for (const policy of ["upright-only", "rotated-only", "either"] as RotationPolicy[]) {
    for (const ordered of orderings) {
      for (const h of heuristics) {
        const res = tryMaxRectsSequential(
          ordered,
          sheetWidthMm,
          sheetHeightMm,
          policy,
          h,
          false
        );
        if (res) return res;
      }
    }
  }

  // 4. Global free-choice best-fit MaxRects search
  for (const policy of ["upright-only", "rotated-only", "either"] as RotationPolicy[]) {
    for (const h of heuristics) {
      const res = tryMaxRectsBestChoice(
        measured,
        sheetWidthMm,
        sheetHeightMm,
        policy,
        h
      );
      if (res) return res;
    }
  }

  return {
    fits: false,
    orientation,
    sheetWidthMm,
    sheetHeightMm,
    placements: [],
    usedWidthMm: 0,
    usedHeightMm: 0,
    marginXMm: MIN_MARGIN_MM,
    marginYMm: MIN_MARGIN_MM,
  };
}
