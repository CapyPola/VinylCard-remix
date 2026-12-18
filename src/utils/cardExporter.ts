import {
  canSpineFitText,
  getCoverShadowSpec,
  getEffectiveCardDimensions,
  groupTracksByCdDisc,
  groupTracksByVinylSide,
  isCdModuleVisible,
  isCustomTextModuleId,
  isLpModuleVisible,
  normalizeCdModuleOrder,
  normalizeLpModuleOrder,
  PAPER_STOCK_OPTIONS,
  PRINT_SIZE_OPTIONS,
  resolveCdTrackColumns,
  resolveCdTrackDisplayMode,
  resolveCoverArtCreditDisplay,
  resolveCoverRadiusPct,
  resolveCustomTextModule,
  resolveEffectiveAwards,
  resolveEffectiveCharacteristics,
  resolveEffectiveEditionInfo,
  resolveEffectiveTagline,
  resolveLpTrackColumns,
  resolveLpTrackDisplayMode,
  resolveMetaColumnWidths,
  resolveModuleFontFamily,
  resolveModuleFontScale,
  resolveModuleTextAlign,
  resolveMoreAlbumsRadiusPct,
  resolveShowSpineText,
  resolveSpineDisplayMode,
  resolveSpineTextColor,
  type CardTextAlign,
  type CardTextModuleId,
  type VinylCardData,
} from "../types/card";
import {
  formatBackArtistDisplay,
  formatPurchaseDateDisplay,
  formatPurchasePriceDisplay,
  resolveDisplayCoverUrl,
} from "../components/VinylCard";
import { extractDominantColorFromImage } from "./coverColor";
import { packCardsOnSheet, type SheetOrientation } from "./sheetLayout";
import {
  drawAlignedLinesBlock,
  drawMeasuredLine,
  measureDomWrappedLines,
  type MeasuredLine,
} from "./textLayout";

const FONT_FAMILY =
  '"Plus Jakarta Sans", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
const MONO_FONT_FAMILY =
  '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace';

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

function setCtxLetterSpacing(ctx: CanvasRenderingContext2D, px: number) {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in c) {
    c.letterSpacing = `${px}px`;
  }
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    let triedProxy = false;
    const attempt = (targetSrc: string) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => {
        if (!triedProxy && /^https?:\/\//i.test(targetSrc)) {
          triedProxy = true;
          attempt(`/api/image-proxy?url=${encodeURIComponent(targetSrc)}`);
          return;
        }
        resolve(null);
      };
      img.src = targetSrc;
    };
    attempt(src);
  });
}

function measureCardLines(opts: {
  mCtx: CanvasRenderingContext2D;
  text: string;
  maxWidthScaled: number;
  scale: number;
  fontWeight: number;
  fontSize1x: number;
  lineHeight1x: number;
  fontFamily: string;
  letterSpacingEm?: number;
  tabularNums?: boolean;
  whiteSpace?: "pre-line" | "pre-wrap" | "normal";
}): MeasuredLine[] {
  const {
    mCtx,
    text,
    maxWidthScaled,
    scale,
    fontWeight,
    fontSize1x,
    lineHeight1x,
    fontFamily,
    letterSpacingEm = 0,
    tabularNums = false,
    whiteSpace = "pre-line",
  } = opts;
  if (!text) return [];
  const letterSpacing1x = letterSpacingEm ? fontSize1x * letterSpacingEm : 0;
  const scaledFontPx = fontSize1x * scale;
  mCtx.font = `${fontWeight} ${scaledFontPx}px ${fontFamily}`;
  setCtxLetterSpacing(mCtx, letterSpacing1x * scale);
  const lines = measureDomWrappedLines({
    text,
    widthPx: maxWidthScaled / scale,
    fontFamily,
    fontSizePx: fontSize1x,
    lineHeightPx: lineHeight1x,
    fontWeight,
    letterSpacingPx: letterSpacing1x,
    tabularNums,
    whiteSpace,
    fallbackMeasureWidth: (s) => mCtx.measureText(s).width / scale,
  });
  setCtxLetterSpacing(mCtx, 0);
  return lines;
}

function resolveHeadingAlignForCanvas(align: CardTextAlign): "left" | "center" | "right" {
  return align === "center" ? "center" : align === "right" ? "right" : "left";
}

function drawHeadingText(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  centerY: number,
  contentW: number,
  align: CardTextAlign
) {
  const hAlign = resolveHeadingAlignForCanvas(align);
  ctx.textAlign = hAlign;
  ctx.textBaseline = "middle";
  const drawX =
    hAlign === "center" ? x + contentW / 2 : hAlign === "right" ? x + contentW : x;
  ctx.fillText(label, drawX, centerY);
}

function truncateTextWithEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (maxWidth <= 0) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "…";
  const ellW = ctx.measureText(ellipsis).width;
  if (ellW >= maxWidth) return "";
  let out = "";
  for (const ch of text) {
    if (ctx.measureText(out + ch).width + ellW > maxWidth) break;
    out += ch;
  }
  return out + ellipsis;
}

function drawBadgeChar(
  ctx: CanvasRenderingContext2D,
  char: string,
  centerX: number,
  centerY: number,
  radius: number,
  bgColor: string,
  fgColor: string,
  scale: number
) {
  ctx.save();
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = fgColor;
  ctx.font = `700 ${7.5 * scale}px ${FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(char, centerX, centerY);
  ctx.restore();
}

function renderBackSquareFace(
  ctx: CanvasRenderingContext2D,
  card: VinylCardData,
  barColor: string,
  originX: number,
  originY: number,
  faceW: number,
  faceH: number,
  scale: number,
  rotated180: boolean
) {
  const stock = PAPER_STOCK_OPTIONS[card.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];
  const padX = 18 * scale;
  const contentW = faceW - padX * 2;

  ctx.save();
  if (rotated180) {
    ctx.translate(originX + faceW / 2, originY + faceH / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-(originX + faceW / 2), -(originY + faceH / 2));
  }

  // Top 15px half of the 30px color bar
  const halfBarH = 15 * scale;
  ctx.fillStyle = barColor;
  ctx.fillRect(originX + padX, originY, contentW, halfBarH);

  const bodyTop = originY + halfBarH + 18 * scale;
  const bodyBottom = originY + faceH - 20 * scale;

  const backFont = resolveModuleFontFamily(card, "backPurchase");
  const backScale = resolveModuleFontScale(card, "backPurchase");
  const backCustomFont = Boolean(
    card.moduleFonts?.backPurchase && card.moduleFonts.backPurchase !== "default"
  );
  const gradeVal = (card.recordGrade ?? "").trim();
  const hasGrade = gradeVal.length > 0;

  // Header row (14px line box, tracking-[0.08em])
  const headerLineH = 14 * backScale * scale;
  ctx.fillStyle = stock.inkHex;
  ctx.globalAlpha = 0.55;
  ctx.font = `600 ${10.5 * backScale * scale}px ${backFont}`;
  setCtxLetterSpacing(ctx, 10.5 * backScale * 0.08 * scale);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("购入记录", originX + padX, bodyTop + headerLineH / 2);
  ctx.textAlign = "right";
  ctx.fillText("PURCHASE LOG", originX + faceW - padX, bodyTop + headerLineH / 2);
  setCtxLetterSpacing(ctx, 0);
  ctx.globalAlpha = 1;

  // Title (mt-[10px], wrap cleanly without truncating)
  const titleY = bodyTop + headerLineH + 10 * scale;
  const titleSize1x = 16 * backScale;
  const titleSize = titleSize1x * scale;
  const titleLineH1x = 19 * backScale;
  const titleLineH = titleLineH1x * scale;
  const titleLines = measureCardLines({
    mCtx: ctx,
    text: card.title.trim() ? card.title : "Untitled Album",
    maxWidthScaled: contentW,
    scale,
    fontWeight: 700,
    fontSize1x: titleSize1x,
    lineHeight1x: titleLineH1x,
    fontFamily: backFont,
    letterSpacingEm: -0.015,
    whiteSpace: "pre-wrap",
  });
  ctx.fillStyle = stock.inkHex;
  ctx.font = `700 ${titleSize}px ${backFont}`;
  drawAlignedLinesBlock({
    ctx,
    lines: titleLines,
    x: originX + padX,
    startY: titleY,
    lineHeightPx: titleLineH,
    maxWidth: contentW,
    scale,
    fontSizePx: titleSize,
    align: "left",
    baseLetterSpacingPx: titleSize * -0.015,
  });

  // Subtitle: Artist · Year (left, wraps cleanly) + Catalog Number (right), mt-[4px]
  const subY = titleY + titleLines.length * titleLineH + 4 * scale;
  const subLineH1x = 15 * backScale;
  const subLineH = subLineH1x * scale;
  ctx.globalAlpha = 0.7;
  ctx.textBaseline = "middle";

  const catalogText = card.catalogNumber.trim();
  let catalogW = 0;
  if (catalogText) {
    ctx.font = `500 ${10.5 * backScale * scale}px ${backCustomFont ? backFont : MONO_FONT_FAMILY}`;
    catalogW = ctx.measureText(catalogText).width;
    ctx.textAlign = "right";
    ctx.fillText(catalogText, originX + faceW - padX, subY + subLineH / 2);
  }

  const backArtistText = formatBackArtistDisplay(card.personnel);
  const backYearText = card.originalYear.trim();
  const backLeftLabel = backArtistText || (backYearText ? "" : "Archival Sleeve");
  const backSubtitleText = backLeftLabel
    ? backYearText
      ? `${backLeftLabel}  · ${backYearText}`
      : backLeftLabel
    : backYearText;

  const availLeftW = Math.max(40 * scale, contentW - (catalogW > 0 ? catalogW + 8 * scale : 0));
  const subLines = backSubtitleText
    ? measureCardLines({
        mCtx: ctx,
        text: backSubtitleText,
        maxWidthScaled: availLeftW,
        scale,
        fontWeight: 500,
        fontSize1x: 11 * backScale,
        lineHeight1x: subLineH1x,
        fontFamily: backFont,
        tabularNums: true,
        whiteSpace: "normal",
      })
    : [];
  ctx.font = `500 ${11 * backScale * scale}px ${backFont}`;
  drawAlignedLinesBlock({
    ctx,
    lines: subLines,
    x: originX + padX,
    startY: subY,
    lineHeightPx: subLineH,
    maxWidth: availLeftW,
    scale,
    fontSizePx: 11 * backScale * scale,
    align: "left",
  });
  ctx.globalAlpha = 1;

  const subBlockH = Math.max(1, subLines.length) * subLineH;
  // pb-[10px] + 1.5px borderBottom
  const topRuleY = subY + subBlockH + 10 * scale;
  ctx.fillStyle = stock.ruleHex;
  ctx.fillRect(originX + padX, topRuleY, contentW, 1.5 * scale);
  const middleTop = topRuleY + 1.5 * scale;

  // Footer: pt-[10px] + 13px line box + 1px borderTop
  const footerLineH = 13 * backScale * scale;
  const footerRuleY = bodyBottom - footerLineH - 10 * scale - 1 * scale;
  ctx.fillStyle = stock.subtleRuleHex;
  ctx.fillRect(originX + padX, footerRuleY, contentW, 1 * scale);

  ctx.fillStyle = stock.inkHex;
  ctx.globalAlpha = 0.5;
  ctx.font = `400 ${9.5 * backScale * scale}px ${backFont}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  const genreDisplay = truncateTextWithEllipsis(
    ctx,
    card.genre.trim() || "Archive",
    contentW
  );
  ctx.fillText(
    genreDisplay,
    originX + faceW - padX,
    footerRuleY + 1 * scale + 10 * scale + footerLineH / 2
  );
  ctx.globalAlpha = 1;

  // Middle purchase details block
  const middleH = footerRuleY - middleTop;
  const rowGap = (hasGrade ? 11 : 16) * scale;
  const rowPb = (hasGrade ? 8 : 10) * scale;
  const stdValLineH = 20 * backScale * scale;
  const priceValLineH = 25 * backScale * scale;
  const smallRowsCount = hasGrade ? 3 : 2;
  const singleSmallRowH = stdValLineH + rowPb + 1 * scale;
  const blockH =
    smallRowsCount * singleSmallRowH + smallRowsCount * rowGap + priceValLineH;
  let rowY = middleTop + Math.max(6 * scale, (middleH - blockH) / 2);

  const drawFieldRow = (
    label: string,
    value: string,
    valueSize: number,
    valueLineH: number,
    isBold: boolean,
    withBottomDivider: boolean
  ) => {
    const scaledValueSize = valueSize * backScale;
    const scaledLineH = valueLineH * backScale * scale;
    const lineCenterY = rowY + scaledLineH / 2;
    ctx.fillStyle = stock.inkHex;
    ctx.globalAlpha = 0.6;
    ctx.font = `500 ${11.5 * backScale * scale}px ${backFont}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, originX + padX, lineCenterY);
    const labelW = ctx.measureText(label).width;

    ctx.globalAlpha = 1;
    ctx.font = `${isBold ? 700 : 600} ${scaledValueSize * scale}px ${backFont}`;
    if (isBold) setCtxLetterSpacing(ctx, scaledValueSize * -0.01 * scale);
    ctx.textAlign = "right";
    const maxValW = Math.max(0, contentW - labelW - 16 * scale);
    const valClipped = truncateTextWithEllipsis(ctx, value, maxValW);
    ctx.fillText(valClipped, originX + faceW - padX, lineCenterY);
    if (isBold) setCtxLetterSpacing(ctx, 0);

    if (withBottomDivider) {
      const divY = rowY + scaledLineH + rowPb;
      ctx.save();
      ctx.strokeStyle = stock.subtleRuleHex;
      ctx.lineWidth = 1 * scale;
      ctx.setLineDash([3 * scale, 2.5 * scale]);
      ctx.beginPath();
      ctx.moveTo(originX + padX, divY);
      ctx.lineTo(originX + faceW - padX, divY);
      ctx.stroke();
      ctx.restore();
      rowY = divY + 1 * scale + rowGap;
    }
  };

  drawFieldRow("购买渠道", (card.purchaseChannel ?? "").trim() || "—", 16, 20, false, true);
  drawFieldRow("购买时间", formatPurchaseDateDisplay(card.purchaseDate), 16, 20, false, true);
  if (hasGrade) {
    drawFieldRow("唱片成色", gradeVal, 16, 20, false, true);
  }
  drawFieldRow("购入金额", formatPurchasePriceDisplay(card.purchasePrice), 23, 25, true, false);

  ctx.restore();
}

function renderFrontBodyFace(
  ctx: CanvasRenderingContext2D,
  mCtx: CanvasRenderingContext2D,
  card: VinylCardData,
  coverImg: HTMLImageElement | null,
  barColor: string,
  originX: number,
  originY: number,
  faceW: number,
  faceH: number,
  scale: number,
  moreAlbumImageMap?: Map<string, HTMLImageElement | null>
) {
  const stock = PAPER_STOCK_OPTIONS[card.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];
  const padX = 18 * scale;
  const contentW = faceW - padX * 2;
  const barH = 15 * scale;

  const hasOriginalMeta = Boolean(
    card.originalLabel.trim() ||
      card.originalYear.trim() ||
      (card.originalRegion ?? "").trim()
  );
  const hasReissueMeta = Boolean(
    card.reissueLabel.trim() || card.reissueYear.trim() || card.reissueRegion.trim()
  );
  const hasRightColumn = hasOriginalMeta || hasReissueMeta || Boolean(card.catalogNumber.trim());

  const originalLine = [
    card.originalLabel.trim(),
    card.originalYear.trim(),
    (card.originalRegion ?? "").trim(),
  ]
    .filter(Boolean)
    .join(" / ");
  const reissueLine = [
    card.reissueLabel.trim(),
    card.reissueYear.trim(),
    card.reissueRegion.trim(),
  ]
    .filter(Boolean)
    .join(" / ");

  const effectiveTagline = resolveEffectiveTagline(card);
  const effectiveEditionInfo = resolveEffectiveEditionInfo(card);
  const awards = resolveEffectiveAwards(card);
  const tracks = (card.tracklist ?? []).filter((t) => t.trim().length > 0);
  const characteristics = resolveEffectiveCharacteristics(card);
  const moreAlbums = (card.lpMoreAlbums ?? []).filter((u) => u.trim().length > 0);
  const resolvedCredit = resolveCoverArtCreditDisplay(card);

  const genreFont = resolveModuleFontFamily(card, "genre");
  const titleFont = resolveModuleFontFamily(card, "title");
  const personnelFont = resolveModuleFontFamily(card, "personnel");
  const editionMetaFont = resolveModuleFontFamily(card, "editionMeta");
  const taglineFont = resolveModuleFontFamily(card, "tagline");
  const editionInfoFont = resolveModuleFontFamily(card, "editionInfo");
  const awardsFont = resolveModuleFontFamily(card, "awards");
  const tracksFont = resolveModuleFontFamily(card, "tracks");
  const characteristicsFont = resolveModuleFontFamily(card, "characteristics");
  const coverCreditFont = resolveModuleFontFamily(card, "coverCredit");
  const moreAlbumsFont = resolveModuleFontFamily(card, "moreAlbums");

  const genreScale = resolveModuleFontScale(card, "genre");
  const titleScale = resolveModuleFontScale(card, "title");
  const personnelScale = resolveModuleFontScale(card, "personnel");
  const editionMetaScale = resolveModuleFontScale(card, "editionMeta");
  const taglineScale = resolveModuleFontScale(card, "tagline");
  const editionInfoScale = resolveModuleFontScale(card, "editionInfo");
  const awardsScale = resolveModuleFontScale(card, "awards");
  const tracksScale = resolveModuleFontScale(card, "tracks");
  const characteristicsScale = resolveModuleFontScale(card, "characteristics");
  const coverCreditScale = resolveModuleFontScale(card, "coverCredit");
  const moreAlbumsScale = resolveModuleFontScale(card, "moreAlbums");

  const genreAlign = resolveModuleTextAlign(card, "genre");
  const titleAlign = resolveModuleTextAlign(card, "title");
  const personnelAlign = resolveModuleTextAlign(card, "personnel");
  const editionMetaAlign = resolveModuleTextAlign(card, "editionMeta");
  const taglineAlign = resolveModuleTextAlign(card, "tagline");
  const editionInfoAlign = resolveModuleTextAlign(card, "editionInfo");
  const awardsAlign = resolveModuleTextAlign(card, "awards");
  const tracksAlign = resolveModuleTextAlign(card, "tracks");
  const characteristicsAlign = resolveModuleTextAlign(card, "characteristics");
  const coverCreditAlign = resolveModuleTextAlign(card, "coverCredit");

  const radiusPct = resolveMoreAlbumsRadiusPct(card);
  const coverRadiusPct = resolveCoverRadiusPct(card);
  const showLpCover = card.showLpCover !== false;
  const metaCols = resolveMetaColumnWidths(card);

  let y = originY;

  const barY = y;
  y += barH + 5 * scale;

  const genreSize1x = 20 * genreScale;
  const genreSize = genreSize1x * scale;
  const genreLineH1x = 23 * genreScale;
  const genreLineH = genreLineH1x * scale;
  const genreY = y;
  const genreLines = measureCardLines({
    mCtx,
    text: card.genre.trim() || "Genre / Style",
    maxWidthScaled: contentW,
    scale,
    fontWeight: 700,
    fontSize1x: genreSize1x,
    lineHeight1x: genreLineH1x,
    fontFamily: genreFont,
    letterSpacingEm: -0.015,
    whiteSpace: "normal",
  });
  y += genreLines.length * genreLineH + 10 * scale;

  const coverSize = contentW;
  const coverY = y;
  if (showLpCover) {
    y += coverSize + 8 * scale;
  }

  const titleSize1x = 20 * titleScale;
  const titleSize = titleSize1x * scale;
  const titleLineH1x = 23 * titleScale;
  const titleLineH = titleLineH1x * scale;
  const titleLines = measureCardLines({
    mCtx,
    text: card.title.trim() ? card.title : "Untitled Album",
    maxWidthScaled: contentW,
    scale,
    fontWeight: 700,
    fontSize1x: titleSize1x,
    lineHeight1x: titleLineH1x,
    fontFamily: titleFont,
    letterSpacingEm: -0.02,
    whiteSpace: "pre-wrap",
  });
  const titleY = y;
  y += titleLines.length * titleLineH + 4 * scale;
  const titleRuleY = y;
  y += 1.5 * scale;

  const dividerOffsetX = contentW * metaCols.leftRatio;
  const leftColW = hasRightColumn ? dividerOffsetX - 12 * scale : contentW;
  const rightColW = hasRightColumn ? contentW - dividerOffsetX - 1 * scale - 12 * scale : 0;

  const personnelSize1x = 10 * personnelScale;
  const personnelLineH1x = 14 * personnelScale;
  const personnelLines = measureCardLines({
    mCtx,
    text: card.personnel.trim() || "—",
    maxWidthScaled: leftColW,
    scale,
    fontWeight: 500,
    fontSize1x: personnelSize1x,
    lineHeight1x: personnelLineH1x,
    fontFamily: personnelFont,
    whiteSpace: "pre-line",
  });
  const personnelLineH = personnelLineH1x * scale;
  const leftH = personnelLines.length * personnelLineH;

  const metaSize1x = 9.5 * editionMetaScale;
  const metaLineH1x = 13 * editionMetaScale;
  const badgeGap = 4 * scale;
  const badgeRadius = 6 * scale;
  const badgeIndent = badgeRadius * 2 + badgeGap;

  const originalLines = hasOriginalMeta
    ? measureCardLines({
        mCtx,
        text: originalLine,
        maxWidthScaled: Math.max(20 * scale, rightColW - badgeIndent),
        scale,
        fontWeight: 500,
        fontSize1x: metaSize1x,
        lineHeight1x: metaLineH1x,
        fontFamily: editionMetaFont,
        tabularNums: true,
        whiteSpace: "normal",
      })
    : [];
  const reissueLines = hasReissueMeta
    ? measureCardLines({
        mCtx,
        text: reissueLine,
        maxWidthScaled: Math.max(20 * scale, rightColW - badgeIndent),
        scale,
        fontWeight: 500,
        fontSize1x: metaSize1x,
        lineHeight1x: metaLineH1x,
        fontFamily: editionMetaFont,
        tabularNums: true,
        whiteSpace: "normal",
      })
    : [];
  const catalogLines = card.catalogNumber.trim()
    ? measureCardLines({
        mCtx,
        text: card.catalogNumber.trim(),
        maxWidthScaled: Math.max(20 * scale, rightColW),
        scale,
        fontWeight: 500,
        fontSize1x: metaSize1x,
        lineHeight1x: metaLineH1x,
        fontFamily: editionMetaFont,
        letterSpacingEm: 0.01,
        tabularNums: true,
        whiteSpace: "normal",
      })
    : [];

  const rightLineH = metaLineH1x * scale;
  let rightH = 0;
  if (originalLines.length > 0) {
    rightH += originalLines.length * rightLineH;
  }
  if (reissueLines.length > 0) {
    rightH += reissueLines.length * rightLineH + (originalLines.length > 0 ? 2 * scale : 0);
  }
  if (catalogLines.length > 0) {
    rightH +=
      catalogLines.length * rightLineH +
      (originalLines.length > 0 || reissueLines.length > 0 ? 2 * scale : 0);
  }

  const metaPadY = 4 * scale;
  const metaContentH = Math.max(leftH, rightH);
  const metaStartY = y + metaPadY;
  y += metaPadY * 2 + metaContentH;
  const metaBottomRuleY = y;
  y += 1.5 * scale;

  const taglineLines = effectiveTagline
    ? measureCardLines({
        mCtx,
        text: effectiveTagline,
        maxWidthScaled: contentW,
        scale,
        fontWeight: 700,
        fontSize1x: 10.5 * taglineScale,
        lineHeight1x: 14 * taglineScale,
        fontFamily: taglineFont,
        whiteSpace: "pre-line",
      })
    : [];
  const taglineLineH = 14 * taglineScale * scale;

  const editionLines = effectiveEditionInfo
    ? measureCardLines({
        mCtx,
        text: effectiveEditionInfo,
        maxWidthScaled: contentW,
        scale,
        fontWeight: 400,
        fontSize1x: 8.2 * editionInfoScale,
        lineHeight1x: 11.5 * editionInfoScale,
        fontFamily: editionInfoFont,
        whiteSpace: "pre-line",
      })
    : [];
  const bodyLineH = 11.5 * editionInfoScale * scale;

  const awardWrapped = awards.map((item) =>
    measureCardLines({
      mCtx,
      text: item.trim(),
      maxWidthScaled: contentW,
      scale,
      fontWeight: 400,
      fontSize1x: 8.2 * awardsScale,
      lineHeight1x: 11.5 * awardsScale,
      fontFamily: awardsFont,
      whiteSpace: "pre-line",
    })
  );
  const awardLineH = 11.5 * awardsScale * scale;

  const lpTrackMode = resolveLpTrackDisplayMode(card);
  const lpTrackCols = resolveLpTrackColumns(card, tracks.length);
  const isTwoColTracks = lpTrackCols === 2;
  const trackColW = isTwoColTracks ? (contentW - 12 * scale) / 2 : contentW;
  const trackWrapped = tracks.map((t) =>
    measureCardLines({
      mCtx,
      text: t,
      maxWidthScaled: trackColW,
      scale,
      fontWeight: 400,
      fontSize1x: 8 * tracksScale,
      lineHeight1x: 11 * tracksScale,
      fontFamily: tracksFont,
      tabularNums: true,
      whiteSpace: "normal",
    })
  );
  const lpSideGroupsWrapped =
    lpTrackMode === "by-side"
      ? groupTracksByVinylSide(tracks).map((g) => ({
          sideLabel: g.sideLabel,
          wrappedTracks: g.tracks.map((t) =>
            measureCardLines({
              mCtx,
              text: t,
              maxWidthScaled: trackColW,
              scale,
              fontWeight: 400,
              fontSize1x: 8 * tracksScale,
              lineHeight1x: 11 * tracksScale,
              fontFamily: tracksFont,
              tabularNums: true,
              whiteSpace: "normal",
            })
          ),
        }))
      : [];
  const trackLineH = 11 * tracksScale * scale;
  const sideHeaderLineH = 10 * tracksScale * scale;

  const charWrapped = characteristics.map((p) =>
    measureCardLines({
      mCtx,
      text: p.trim(),
      maxWidthScaled: contentW,
      scale,
      fontWeight: 400,
      fontSize1x: 8.2 * characteristicsScale,
      lineHeight1x: 11.5 * characteristicsScale,
      fontFamily: characteristicsFont,
      whiteSpace: "pre-line",
    })
  );
  const charLineH = 11.5 * characteristicsScale * scale;

  const creditStr = resolvedCredit
    ? resolvedCredit.startsWith("*")
      ? resolvedCredit
      : `*${resolvedCredit}`
    : "";
  const creditLines = creditStr
    ? measureCardLines({
        mCtx,
        text: creditStr,
        maxWidthScaled: contentW,
        scale,
        fontWeight: 500,
        fontSize1x: 8 * coverCreditScale,
        lineHeight1x: 11 * coverCreditScale,
        fontFamily: coverCreditFont,
        whiteSpace: "pre-wrap",
      })
    : [];
  const noteLines = card.coverArtNote.trim()
    ? measureCardLines({
        mCtx,
        text: card.coverArtNote.trim(),
        maxWidthScaled: contentW,
        scale,
        fontWeight: 400,
        fontSize1x: 8 * coverCreditScale,
        lineHeight1x: 11 * coverCreditScale,
        fontFamily: coverCreditFont,
        whiteSpace: "pre-line",
      })
    : [];
  const noteLineH = 11 * coverCreditScale * scale;
  const maxContentBottom = originY + faceH - 14 * scale;

  // Draw color bar
  ctx.fillStyle = barColor;
  ctx.fillRect(originX + padX, barY, contentW, barH);

  // Genre Header
  ctx.fillStyle = stock.inkHex;
  ctx.font = `700 ${genreSize}px ${genreFont}`;
  drawAlignedLinesBlock({
    ctx,
    lines: genreLines,
    x: originX + padX,
    startY: genreY,
    lineHeightPx: genreLineH,
    maxWidth: contentW,
    scale,
    fontSizePx: genreSize,
    align: genreAlign,
    baseLetterSpacingPx: genreSize * -0.015,
  });

  // Stepless dual-layer cover shadow & clipped cover matching CSS boxShadow + borderRadius
  if (showLpCover) {
    const coverRadiusPx = Math.min(coverSize / 2, coverSize * (coverRadiusPct / 100));
    const shadowSpec = getCoverShadowSpec(card.coverShadow);
    if (shadowSpec.strength > 0) {
      ctx.save();
      ctx.shadowColor = `rgba(20, 18, 15, ${shadowSpec.alpha1})`;
      ctx.shadowBlur = shadowSpec.blur1 * scale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = stock.bgHex;
      ctx.beginPath();
      ctx.roundRect(originX + padX, coverY, coverSize, coverSize, coverRadiusPx);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.shadowColor = `rgba(20, 18, 15, ${shadowSpec.alpha2})`;
      ctx.shadowBlur = shadowSpec.blur2 * scale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = shadowSpec.offsetY2 * scale;
      ctx.fillStyle = stock.bgHex;
      ctx.beginPath();
      ctx.roundRect(originX + padX, coverY, coverSize, coverSize, coverRadiusPx);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(originX + padX, coverY, coverSize, coverSize, coverRadiusPx);
    ctx.clip();

    if (coverImg) {
      const iw = coverImg.naturalWidth || coverImg.width;
      const ih = coverImg.naturalHeight || coverImg.height;
      const minSide = Math.min(iw, ih);
      const sx = (iw - minSide) / 2;
      const sy = (ih - minSide) / 2;
      ctx.drawImage(coverImg, sx, sy, minSide, minSide, originX + padX, coverY, coverSize, coverSize);
    } else {
      ctx.fillStyle = "#E4DFD4";
      ctx.fillRect(originX + padX, coverY, coverSize, coverSize);
      ctx.fillStyle = "#5A554C";
      ctx.font = `600 ${12 * scale}px ${FONT_FAMILY}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        card.originalLabel || "ARCHIVAL SLEEVE",
        originX + padX + coverSize / 2,
        coverY + coverSize / 2
      );
    }

    ctx.restore();
  }

  // Album Title
  ctx.fillStyle = stock.inkHex;
  ctx.font = `700 ${titleSize}px ${titleFont}`;
  drawAlignedLinesBlock({
    ctx,
    lines: titleLines,
    x: originX + padX,
    startY: titleY,
    lineHeightPx: titleLineH,
    maxWidth: contentW,
    scale,
    fontSizePx: titleSize,
    align: titleAlign,
    baseLetterSpacingPx: titleSize * -0.02,
  });
  ctx.fillStyle = stock.ruleHex;
  ctx.fillRect(originX + padX, titleRuleY, contentW, 1.5 * scale);

  // Personnel + Metadata
  ctx.fillStyle = stock.inkHex;
  const personnelSizePx = 10 * personnelScale * scale;
  ctx.font = `500 ${personnelSizePx}px ${personnelFont}`;
  const leftOffsetY = metaStartY + (metaContentH - leftH) / 2;
  drawAlignedLinesBlock({
    ctx,
    lines: personnelLines,
    x: originX + padX,
    startY: leftOffsetY,
    lineHeightPx: personnelLineH,
    maxWidth: leftColW,
    scale,
    fontSizePx: personnelSizePx,
    align: personnelAlign,
  });

  if (hasRightColumn) {
    const dividerX = originX + padX + dividerOffsetX;
    ctx.fillStyle = stock.ruleHex;
    ctx.fillRect(dividerX, metaStartY + 1 * scale, 1 * scale, Math.max(0, metaContentH - 2 * scale));

    let rY = metaStartY + (metaContentH - rightH) / 2;
    const metaSizePx = 9.5 * editionMetaScale * scale;
    const rightColStartX = dividerX + 1 * scale + 12 * scale;
    const rightColEdgeX = originX + faceW - padX;
    const availRightTextW = Math.max(20 * scale, rightColW - badgeIndent);

    const drawMetaBadgeBlock = (lines: MeasuredLine[], badgeChar: string) => {
      if (lines.length === 0) return;
      ctx.font = `500 ${metaSizePx}px ${editionMetaFont}`;
      const line0W = Math.min(
        availRightTextW,
        lines[0].domWidthPx > 0 ? lines[0].domWidthPx * scale : ctx.measureText(lines[0].text).width
      );
      const badgeCenterY = rY + rightLineH / 2;
      let textBoxX = rightColStartX + badgeIndent;
      let badgeCenterX = rightColStartX + badgeRadius;
      let textBoxW = availRightTextW;

      if (editionMetaAlign === "right") {
        badgeCenterX =
          lines.length > 1
            ? rightColStartX + badgeRadius
            : Math.max(
                rightColStartX + badgeRadius,
                rightColEdgeX - line0W - badgeGap - badgeRadius
              );
      } else if (editionMetaAlign === "center" && lines.length === 1) {
        const groupW = badgeIndent + line0W;
        const groupStartX = rightColStartX + Math.max(0, (rightColW - groupW) / 2);
        badgeCenterX = groupStartX + badgeRadius;
        textBoxX = groupStartX + badgeIndent;
        textBoxW = Math.max(1, line0W);
      }

      ctx.fillStyle = stock.inkHex;
      drawAlignedLinesBlock({
        ctx,
        lines,
        x: textBoxX,
        startY: rY,
        lineHeightPx: rightLineH,
        maxWidth: textBoxW,
        scale,
        fontSizePx: metaSizePx,
        align:
          editionMetaAlign === "center" && lines.length === 1
            ? "left"
            : editionMetaAlign,
      });

      drawBadgeChar(
        ctx,
        badgeChar,
        badgeCenterX,
        badgeCenterY,
        badgeRadius,
        stock.inkHex,
        stock.bgHex,
        scale
      );
      rY += lines.length * rightLineH;
    };

    if (originalLines.length > 0) {
      drawMetaBadgeBlock(originalLines, "首");
      rY += 2 * scale;
    }

    if (reissueLines.length > 0) {
      drawMetaBadgeBlock(reissueLines, "再");
      rY += 2 * scale;
    }

    if (catalogLines.length > 0) {
      ctx.fillStyle = stock.inkHex;
      ctx.font = `500 ${metaSizePx}px ${editionMetaFont}`;
      drawAlignedLinesBlock({
        ctx,
        lines: catalogLines,
        x: rightColStartX,
        startY: rY,
        lineHeightPx: rightLineH,
        maxWidth: Math.max(20 * scale, rightColW),
        scale,
        fontSizePx: metaSizePx,
        align: editionMetaAlign === "justify" ? "left" : editionMetaAlign,
        baseLetterSpacingPx: metaSizePx * 0.01,
      });
    }
  }

  ctx.fillStyle = stock.ruleHex;
  ctx.fillRect(originX + padX, metaBottomRuleY, contentW, 1.5 * scale);

  // Clipped body in LP module order with dynamic dividers
  ctx.save();
  ctx.beginPath();
  ctx.rect(
    originX + padX,
    metaBottomRuleY + 1.5 * scale,
    contentW,
    Math.max(0, maxContentBottom - (metaBottomRuleY + 1.5 * scale))
  );
  ctx.clip();

  const orderedModules = normalizeLpModuleOrder(card.lpModuleOrder, card.customTextModules);
  const visibleModules = orderedModules.filter((modId) => isLpModuleVisible(card, modId));
  let curY = y;

  visibleModules.forEach((modId: CardTextModuleId, idx: number) => {
    const showDividerBelow = idx < visibleModules.length - 1;

    switch (modId) {
      case "tagline": {
        curY += 4.5 * scale;
        const taglineFontSizePx = 10.5 * taglineScale * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${taglineFontSizePx}px ${taglineFont}`;
        curY = drawAlignedLinesBlock({
          ctx,
          lines: taglineLines,
          x: originX + padX,
          startY: curY,
          lineHeightPx: taglineLineH,
          maxWidth: contentW,
          scale,
          fontSizePx: taglineFontSizePx,
          align: taglineAlign,
        });
        curY += 4.5 * scale;
        break;
      }
      case "editionInfo": {
        const subH = 12 * editionInfoScale * scale;
        const subTotal = subH + 4 * scale;
        curY += 4 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${9 * editionInfoScale * scale}px ${editionInfoFont}`;
        setCtxLetterSpacing(ctx, 9 * editionInfoScale * 0.02 * scale);
        drawHeadingText(ctx, "版本信息", originX + padX, curY + subH / 2, contentW, editionInfoAlign);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const bodyFontSizePx = 8.2 * editionInfoScale * scale;
        ctx.font = `400 ${bodyFontSizePx}px ${editionInfoFont}`;
        curY = drawAlignedLinesBlock({
          ctx,
          lines: editionLines,
          x: originX + padX,
          startY: curY,
          lineHeightPx: bodyLineH,
          maxWidth: contentW,
          scale,
          fontSizePx: bodyFontSizePx,
          align: editionInfoAlign,
        });
        curY += 4 * scale;
        break;
      }
      case "awards": {
        const subH = 12 * awardsScale * scale;
        const subTotal = subH + 4 * scale;
        curY += 4 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${9 * awardsScale * scale}px ${awardsFont}`;
        setCtxLetterSpacing(ctx, 9 * awardsScale * 0.02 * scale);
        drawHeadingText(ctx, "奖项/评价", originX + padX, curY + subH / 2, contentW, awardsAlign);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const awardFontSizePx = 8.2 * awardsScale * scale;
        awardWrapped.forEach((lines, aIdx) => {
          ctx.font = `400 ${awardFontSizePx}px ${awardsFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: awardLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: awardFontSizePx,
            align: awardsAlign,
          });
          if (aIdx < awardWrapped.length - 1) curY += 3 * scale;
        });
        curY += 4 * scale;
        break;
      }
      case "tracks": {
        const subH = 12 * tracksScale * scale;
        const subTotal = subH + 4 * scale;
        curY += 4 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${9 * tracksScale * scale}px ${tracksFont}`;
        setCtxLetterSpacing(ctx, 9 * tracksScale * 0.02 * scale);
        drawHeadingText(ctx, "曲目列表", originX + padX, curY + subH / 2, contentW, tracksAlign);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const trackFontSizePx = 8 * tracksScale * scale;
        const drawSideGroup = (
          group: { sideLabel: string; wrappedTracks: MeasuredLine[][] },
          colX: number,
          startY: number
        ): number => {
          let gy = startY;
          if (group.sideLabel) {
            ctx.save();
            ctx.globalAlpha = 0.7;
            ctx.font = `700 ${7.5 * tracksScale * scale}px ${tracksFont}`;
            setCtxLetterSpacing(ctx, 7.5 * tracksScale * 0.04 * scale);
            drawHeadingText(ctx, group.sideLabel, colX, gy + sideHeaderLineH / 2, trackColW, tracksAlign);
            setCtxLetterSpacing(ctx, 0);
            ctx.restore();
            gy += sideHeaderLineH + 1.5 * scale;
          }
          ctx.font = `400 ${trackFontSizePx}px ${tracksFont}`;
          group.wrappedTracks.forEach((lines, tIdx) => {
            gy = drawAlignedLinesBlock({
              ctx,
              lines,
              x: colX,
              startY: gy,
              lineHeightPx: trackLineH,
              maxWidth: trackColW,
              scale,
              fontSizePx: trackFontSizePx,
              align: tracksAlign,
            });
            if (tIdx < group.wrappedTracks.length - 1) gy += 1 * scale;
          });
          return gy - startY;
        };

        if (lpTrackMode === "by-side") {
          if (isTwoColTracks) {
            const col2X = originX + padX + trackColW + 12 * scale;
            for (let i = 0; i < lpSideGroupsWrapped.length; i += 2) {
              const leftGroup = lpSideGroupsWrapped[i];
              const rightGroup = lpSideGroupsWrapped[i + 1];
              const leftGroupH = drawSideGroup(leftGroup, originX + padX, curY);
              const rightGroupH = rightGroup
                ? drawSideGroup(rightGroup, col2X, curY)
                : 0;
              curY += Math.max(leftGroupH, rightGroupH);
              if (i + 2 < lpSideGroupsWrapped.length) curY += 6 * scale;
            }
          } else {
            lpSideGroupsWrapped.forEach((group, gIdx) => {
              curY += drawSideGroup(group, originX + padX, curY);
              if (gIdx < lpSideGroupsWrapped.length - 1) curY += 5 * scale;
            });
          }
        } else {
          ctx.font = `400 ${trackFontSizePx}px ${tracksFont}`;
          if (isTwoColTracks) {
            const col2X = originX + padX + trackColW + 12 * scale;
            for (let i = 0; i < trackWrapped.length; i += 2) {
              const leftLines = trackWrapped[i] ?? [];
              const rightLines = trackWrapped[i + 1] ?? [];
              drawAlignedLinesBlock({
                ctx,
                lines: leftLines,
                x: originX + padX,
                startY: curY,
                lineHeightPx: trackLineH,
                maxWidth: trackColW,
                scale,
                fontSizePx: trackFontSizePx,
                align: tracksAlign,
              });
              drawAlignedLinesBlock({
                ctx,
                lines: rightLines,
                x: col2X,
                startY: curY,
                lineHeightPx: trackLineH,
                maxWidth: trackColW,
                scale,
                fontSizePx: trackFontSizePx,
                align: tracksAlign,
              });
              curY += Math.max(leftLines.length, rightLines.length) * trackLineH;
              if (i + 2 < trackWrapped.length) curY += 1 * scale;
            }
          } else {
            trackWrapped.forEach((lines, tIdx) => {
              curY = drawAlignedLinesBlock({
                ctx,
                lines,
                x: originX + padX,
                startY: curY,
                lineHeightPx: trackLineH,
                maxWidth: contentW,
                scale,
                fontSizePx: trackFontSizePx,
                align: tracksAlign,
              });
              if (tIdx < trackWrapped.length - 1) curY += 1 * scale;
            });
          }
        }
        curY += 4 * scale;
        break;
      }
      case "characteristics": {
        const subH = 12 * characteristicsScale * scale;
        const subTotal = subH + 4 * scale;
        curY += 4 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${9 * characteristicsScale * scale}px ${characteristicsFont}`;
        setCtxLetterSpacing(ctx, 9 * characteristicsScale * 0.02 * scale);
        drawHeadingText(ctx, "音乐特性", originX + padX, curY + subH / 2, contentW, characteristicsAlign);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const charFontSizePx = 8.2 * characteristicsScale * scale;
        charWrapped.forEach((lines, pIdx) => {
          ctx.font = `400 ${charFontSizePx}px ${characteristicsFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: charLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: charFontSizePx,
            align: characteristicsAlign,
          });
          if (pIdx < charWrapped.length - 1) curY += 3 * scale;
        });
        curY += 4 * scale;
        break;
      }
      case "coverCredit": {
        curY += 4 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.globalAlpha = 0.9;
        const creditFontSizePx = 8 * coverCreditScale * scale;

        if (creditLines.length > 0) {
          ctx.font = `500 ${creditFontSizePx}px ${coverCreditFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines: creditLines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: noteLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: creditFontSizePx,
            align: coverCreditAlign,
          });
          curY += noteLines.length > 0 ? 4 * scale : 0;
        }

        if (noteLines.length > 0) {
          ctx.font = `400 ${creditFontSizePx}px ${coverCreditFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines: noteLines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: noteLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: creditFontSizePx,
            align: coverCreditAlign,
          });
        }
        ctx.globalAlpha = 1;
        curY += 4 * scale;
        break;
      }
      case "moreAlbums": {
        const subH = 12 * moreAlbumsScale * scale;
        const subTotal = subH + 4 * scale;
        curY += 4 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${9 * moreAlbumsScale * scale}px ${moreAlbumsFont}`;
        setCtxLetterSpacing(ctx, 9 * moreAlbumsScale * 0.02 * scale);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText("更多专辑", originX + padX, curY + subH / 2);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const gap = 6 * scale;
        const cellSize = (contentW - gap * 3) / 4;
        const cellRadius = Math.min(cellSize / 2, cellSize * (radiusPct / 100));
        const displayAlbums = moreAlbums.slice(0, 8);
        const rows = Math.ceil(displayAlbums.length / 4);
        displayAlbums.forEach((albumUrl, aIdx) => {
          const col = aIdx % 4;
          const row = Math.floor(aIdx / 4);
          const cellX = originX + padX + col * (cellSize + gap);
          const cellY = curY + row * (cellSize + gap);
          const thumbImg = moreAlbumImageMap?.get(albumUrl.trim()) ?? null;

          ctx.save();
          ctx.beginPath();
          ctx.roundRect(cellX, cellY, cellSize, cellSize, cellRadius);
          ctx.clip();
          if (thumbImg) {
            const iw = thumbImg.naturalWidth || thumbImg.width;
            const ih = thumbImg.naturalHeight || thumbImg.height;
            const minSide = Math.min(iw, ih);
            ctx.drawImage(
              thumbImg,
              (iw - minSide) / 2,
              (ih - minSide) / 2,
              minSide,
              minSide,
              cellX,
              cellY,
              cellSize,
              cellSize
            );
          } else {
            ctx.fillStyle = "rgba(0,0,0,0.06)";
            ctx.fillRect(cellX, cellY, cellSize, cellSize);
          }
          ctx.restore();
        });
        if (rows > 0) {
          curY += rows * cellSize + Math.max(0, rows - 1) * gap;
        }
        curY += 4 * scale;
        break;
      }
      default: {
        if (!isCustomTextModuleId(modId)) break;
        const customMod = resolveCustomTextModule(card, modId);
        if (!customMod) break;
        const customTitle = customMod.title.trim();
        const customBody = customMod.content.trim();
        if (!customTitle && !customBody) break;

        const customFont = resolveModuleFontFamily(card, modId);
        const customScale = resolveModuleFontScale(card, modId);
        const customAlign = resolveModuleTextAlign(card, modId);

        curY += 4 * scale;
        ctx.fillStyle = stock.inkHex;

        if (customTitle) {
          const subH = 12 * customScale * scale;
          const subTotal = subH + (customBody ? 4 * scale : 0);
          ctx.font = `700 ${9 * customScale * scale}px ${customFont}`;
          setCtxLetterSpacing(ctx, 9 * customScale * 0.02 * scale);
          drawHeadingText(ctx, customTitle, originX + padX, curY + subH / 2, contentW, customAlign);
          setCtxLetterSpacing(ctx, 0);
          curY += subTotal;
        }

        if (customBody) {
          const customBodyFontSizePx = 8.2 * customScale * scale;
          const customBodyLineH = 11.5 * customScale * scale;
          const customLines = measureCardLines({
            mCtx,
            text: customBody,
            maxWidthScaled: contentW,
            scale,
            fontWeight: 400,
            fontSize1x: 8.2 * customScale,
            lineHeight1x: 11.5 * customScale,
            fontFamily: customFont,
            whiteSpace: "pre-line",
          });
          ctx.font = `400 ${customBodyFontSizePx}px ${customFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines: customLines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: customBodyLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: customBodyFontSizePx,
            align: customAlign,
          });
        }

        curY += 4 * scale;
        break;
      }
    }

    if (showDividerBelow) {
      ctx.fillStyle = stock.subtleRuleHex;
      ctx.fillRect(originX + padX, curY, contentW, 1 * scale);
      curY += 1 * scale;
    }
  });

  ctx.restore();
}

function renderCdBackSquareFace(
  ctx: CanvasRenderingContext2D,
  card: VinylCardData,
  barColor: string,
  originX: number,
  originY: number,
  faceW: number,
  faceH: number,
  scale: number,
  rotated180: boolean
) {
  const stock = PAPER_STOCK_OPTIONS[card.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];
  const padX = 12 * scale;
  const contentW = faceW - padX * 2;

  ctx.save();
  if (rotated180) {
    ctx.translate(originX + faceW / 2, originY + faceH / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-(originX + faceW / 2), -(originY + faceH / 2));
  }

  const barH = 10 * scale;
  ctx.fillStyle = barColor;
  ctx.fillRect(originX + padX, originY, contentW, barH);

  const bodyTop = originY + barH + 10 * scale;
  const bodyBottom = originY + faceH - 11 * scale;

  const backFont = resolveModuleFontFamily(card, "backPurchase");
  const backScale = resolveModuleFontScale(card, "backPurchase");
  const backCustomFont = Boolean(
    card.moduleFonts?.backPurchase && card.moduleFonts.backPurchase !== "default"
  );
  const gradeVal = (card.recordGrade ?? "").trim();
  const hasGrade = gradeVal.length > 0;

  const headerLineH = 11 * backScale * scale;
  ctx.fillStyle = stock.inkHex;
  ctx.globalAlpha = 0.55;
  ctx.font = `600 ${8 * backScale * scale}px ${backFont}`;
  setCtxLetterSpacing(ctx, 8 * backScale * 0.08 * scale);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("购入记录 / 更多专辑", originX + padX, bodyTop + headerLineH / 2);
  ctx.textAlign = "right";
  ctx.fillText("PURCHASE LOG", originX + faceW - padX, bodyTop + headerLineH / 2);
  setCtxLetterSpacing(ctx, 0);
  ctx.globalAlpha = 1;

  const titleY = bodyTop + headerLineH + 5 * scale;
  const titleSize1x = 12 * backScale;
  const titleSize = titleSize1x * scale;
  const titleLineH1x = 14.5 * backScale;
  const titleLineH = titleLineH1x * scale;
  const titleLines = measureCardLines({
    mCtx: ctx,
    text: card.title.trim() ? card.title : "Untitled Album",
    maxWidthScaled: contentW,
    scale,
    fontWeight: 700,
    fontSize1x: titleSize1x,
    lineHeight1x: titleLineH1x,
    fontFamily: backFont,
    letterSpacingEm: -0.015,
    whiteSpace: "pre-wrap",
  });
  ctx.fillStyle = stock.inkHex;
  ctx.font = `700 ${titleSize}px ${backFont}`;
  drawAlignedLinesBlock({
    ctx,
    lines: titleLines,
    x: originX + padX,
    startY: titleY,
    lineHeightPx: titleLineH,
    maxWidth: contentW,
    scale,
    fontSizePx: titleSize,
    align: "left",
    baseLetterSpacingPx: titleSize * -0.015,
  });

  const subY = titleY + titleLines.length * titleLineH + 2 * scale;
  const subLineH1x = 11 * backScale;
  const subLineH = subLineH1x * scale;
  ctx.globalAlpha = 0.7;
  ctx.textBaseline = "middle";

  const catalogText = card.catalogNumber.trim();
  let catalogW = 0;
  if (catalogText) {
    ctx.font = `500 ${8 * backScale * scale}px ${backCustomFont ? backFont : MONO_FONT_FAMILY}`;
    catalogW = ctx.measureText(catalogText).width;
    ctx.textAlign = "right";
    ctx.fillText(catalogText, originX + faceW - padX, subY + subLineH / 2);
  }

  const backArtistText = formatBackArtistDisplay(card.personnel);
  const backYearText = card.originalYear.trim();
  const backLeftLabel = backArtistText || (backYearText ? "" : "Archival Sleeve");
  const backSubtitleText = backLeftLabel
    ? backYearText
      ? `${backLeftLabel} · ${backYearText}`
      : backLeftLabel
    : backYearText;

  const availLeftW = Math.max(30 * scale, contentW - (catalogW > 0 ? catalogW + 6 * scale : 0));
  const subLines = backSubtitleText
    ? measureCardLines({
        mCtx: ctx,
        text: backSubtitleText,
        maxWidthScaled: availLeftW,
        scale,
        fontWeight: 500,
        fontSize1x: 8.5 * backScale,
        lineHeight1x: subLineH1x,
        fontFamily: backFont,
        tabularNums: true,
        whiteSpace: "normal",
      })
    : [];
  ctx.font = `500 ${8.5 * backScale * scale}px ${backFont}`;
  drawAlignedLinesBlock({
    ctx,
    lines: subLines,
    x: originX + padX,
    startY: subY,
    lineHeightPx: subLineH,
    maxWidth: availLeftW,
    scale,
    fontSizePx: 8.5 * backScale * scale,
    align: "left",
  });
  ctx.globalAlpha = 1;

  const subBlockH = Math.max(1, subLines.length) * subLineH;
  const topRuleY = subY + subBlockH + 5 * scale;
  ctx.fillStyle = stock.ruleHex;
  ctx.fillRect(originX + padX, topRuleY, contentW, 1.5 * scale);
  const middleTop = topRuleY + 1.5 * scale;

  const footerLineH = 10 * backScale * scale;
  const footerRuleY = bodyBottom - footerLineH - 5 * scale - 1 * scale;
  ctx.fillStyle = stock.subtleRuleHex;
  ctx.fillRect(originX + padX, footerRuleY, contentW, 1 * scale);

  ctx.fillStyle = stock.inkHex;
  ctx.globalAlpha = 0.5;
  ctx.font = `400 ${7.5 * backScale * scale}px ${backFont}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  const genreDisplay = truncateTextWithEllipsis(
    ctx,
    card.genre.trim() || "CD Archive",
    contentW
  );
  ctx.fillText(
    genreDisplay,
    originX + faceW - padX,
    footerRuleY + 1 * scale + 5 * scale + footerLineH / 2
  );
  ctx.globalAlpha = 1;

  const middleH = footerRuleY - middleTop;
  const rowGap = (hasGrade ? 5 : 8) * scale;
  const rowPb = (hasGrade ? 4 : 6) * scale;
  const stdValLineH = 14 * backScale * scale;
  const priceValLineH = 18 * backScale * scale;
  const smallRowsCount = hasGrade ? 3 : 2;
  const singleSmallRowH = stdValLineH + rowPb + 1 * scale;
  const blockH =
    smallRowsCount * singleSmallRowH + smallRowsCount * rowGap + priceValLineH;
  let rowY = middleTop + Math.max(3 * scale, (middleH - blockH) / 2);

  const drawFieldRow = (
    label: string,
    value: string,
    valueSize: number,
    valueLineH: number,
    isBold: boolean,
    withBottomDivider: boolean
  ) => {
    const scaledValueSize = valueSize * backScale;
    const scaledLineH = valueLineH * backScale * scale;
    const lineCenterY = rowY + scaledLineH / 2;
    ctx.fillStyle = stock.inkHex;
    ctx.globalAlpha = 0.6;
    ctx.font = `500 ${8.5 * backScale * scale}px ${backFont}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, originX + padX, lineCenterY);
    const labelW = ctx.measureText(label).width;

    ctx.globalAlpha = 1;
    ctx.font = `${isBold ? 700 : 600} ${scaledValueSize * scale}px ${backFont}`;
    if (isBold) setCtxLetterSpacing(ctx, scaledValueSize * -0.01 * scale);
    ctx.textAlign = "right";
    const maxValW = Math.max(0, contentW - labelW - 8 * scale);
    const valClipped = truncateTextWithEllipsis(ctx, value, maxValW);
    ctx.fillText(valClipped, originX + faceW - padX, lineCenterY);
    if (isBold) setCtxLetterSpacing(ctx, 0);

    if (withBottomDivider) {
      const divY = rowY + scaledLineH + rowPb;
      ctx.save();
      ctx.strokeStyle = stock.subtleRuleHex;
      ctx.lineWidth = 1 * scale;
      ctx.setLineDash([2.5 * scale, 2 * scale]);
      ctx.beginPath();
      ctx.moveTo(originX + padX, divY);
      ctx.lineTo(originX + faceW - padX, divY);
      ctx.stroke();
      ctx.restore();
      rowY = divY + 1 * scale + rowGap;
    }
  };

  drawFieldRow("购买渠道", (card.purchaseChannel ?? "").trim() || "—", 11.5, 14, false, true);
  drawFieldRow("购买时间", formatPurchaseDateDisplay(card.purchaseDate), 11.5, 14, false, true);
  if (hasGrade) {
    drawFieldRow("唱片成色", gradeVal, 11.5, 14, false, true);
  }
  drawFieldRow("购入金额", formatPurchasePriceDisplay(card.purchasePrice), 16, 18, true, false);

  ctx.restore();
}

function renderSpineFace(
  ctx: CanvasRenderingContext2D,
  card: VinylCardData,
  barColor: string,
  originX: number,
  originY: number,
  faceW: number,
  faceH: number,
  spineMm: number,
  scale: number,
  rotated180: boolean,
  isCompactCd = true
) {
  if (faceH <= 0) return;
  const stock = PAPER_STOCK_OPTIONS[card.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];
  const padX = (isCompactCd ? 12 : 18) * scale;
  const contentW = faceW - padX * 2;
  const displayMode = resolveSpineDisplayMode(card);
  const spinePreviewHeight = faceH / scale;
  const showText =
    resolveShowSpineText(card) && canSpineFitText(spinePreviewHeight, isCompactCd);
  const spineTextHex =
    resolveSpineTextColor(card) === "white" ? "#FFFFFF" : stock.inkHex;
  const spineFont = resolveModuleFontFamily(card, "spine");
  const spineScale = resolveModuleFontScale(card, "spine");

  ctx.save();
  if (rotated180) {
    ctx.translate(originX + faceW / 2, originY + faceH / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-(originX + faceW / 2), -(originY + faceH / 2));
  }

  const pillW = (isCompactCd ? 3 : 4) * scale;
  if (displayMode === "solid") {
    ctx.fillStyle = barColor;
    const overlapY = originY > 0 ? 0.5 : 0;
    ctx.fillRect(originX + padX, originY - overlapY, contentW, faceH + overlapY * 2);
  } else {
    // Classic style: accent bars on left/right edges
    const pillH = faceH * 0.55;
    const pillY = originY + (faceH - pillH) / 2;
    ctx.fillStyle = barColor;
    ctx.fillRect(originX + padX, pillY, pillW, pillH);
    ctx.fillRect(originX + faceW - padX - pillW, pillY, pillW, pillH);
  }

  if (showText) {
    const textMaxW = Math.max(
      20,
      displayMode === "solid"
        ? contentW - 16 * scale
        : contentW - pillW * 2 - 16 * scale
    );
    const spineAlignRaw = resolveModuleTextAlign(card, "spine");
    const spineAlign =
      spineAlignRaw === "left" || spineAlignRaw === "right" ? spineAlignRaw : "center";
    const textLeftX =
      displayMode === "solid"
        ? originX + padX + 8 * scale
        : originX + padX + pillW + 8 * scale;
    const textRightX = textLeftX + textMaxW;
    const centerX = originX + faceW / 2;
    const drawX =
      spineAlign === "left" ? textLeftX : spineAlign === "right" ? textRightX : centerX;
    const centerY = originY + faceH / 2;
    const cat = card.catalogNumber.trim();
    const artist = formatBackArtistDisplay(card.personnel);
    const subParts = [artist, cat].filter(Boolean).join(" · ");
    const titleStr = card.title.trim()
      ? card.title.replace(/[\r\n]+/g, " ")
      : isCompactCd
        ? "CD Album"
        : "LP Album";

    ctx.fillStyle = spineTextHex;
    ctx.textAlign = spineAlign;
    ctx.textBaseline = "middle";
    setCtxLetterSpacing(ctx, 0);

    if (spineMm < 8) {
      ctx.font = `700 ${(isCompactCd ? 8 : 9.5) * spineScale * scale}px ${spineFont}`;
      const single = truncateTextWithEllipsis(
        ctx,
        titleStr + (subParts ? ` · ${subParts}` : ""),
        textMaxW
      );
      ctx.fillText(single, drawX, centerY);
    } else {
      ctx.font = `700 ${(isCompactCd ? 9 : 11) * spineScale * scale}px ${spineFont}`;
      const line1 = truncateTextWithEllipsis(ctx, titleStr, textMaxW);
      if (subParts) {
        const subOffset = (isCompactCd ? 6 : 7) * spineScale * scale;
        ctx.fillText(line1, drawX, centerY - subOffset);
        ctx.globalAlpha = 0.65;
        ctx.font = `500 ${(isCompactCd ? 7.5 : 9) * spineScale * scale}px ${spineFont}`;
        const line2 = truncateTextWithEllipsis(ctx, subParts, textMaxW);
        ctx.fillText(line2, drawX, centerY + subOffset);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillText(line1, drawX, centerY);
      }
    }
  }

  ctx.restore();
}

async function preloadMoreAlbumImages(
  cards: VinylCardData[]
): Promise<Map<string, HTMLImageElement | null>> {
  const urls = new Set<string>();
  for (const c of cards) {
    for (const rawUrl of [...(c.cdMoreAlbums ?? []), ...(c.lpMoreAlbums ?? [])]) {
      const trimmed = rawUrl.trim();
      if (trimmed) urls.add(trimmed);
    }
  }
  const map = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    Array.from(urls).map(async (rawUrl) => {
      const img = await loadImage(resolveDisplayCoverUrl(rawUrl));
      map.set(rawUrl, img);
    })
  );
  return map;
}

function renderCdFrontBodyFace(
  ctx: CanvasRenderingContext2D,
  mCtx: CanvasRenderingContext2D,
  card: VinylCardData,
  coverImg: HTMLImageElement | null,
  barColor: string,
  originX: number,
  originY: number,
  faceW: number,
  faceH: number,
  scale: number,
  moreAlbumImageMap?: Map<string, HTMLImageElement | null>
) {
  const stock = PAPER_STOCK_OPTIONS[card.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];
  const padX = 12 * scale;
  const contentW = faceW - padX * 2;
  const barH = 10 * scale;

  const hasOriginalMeta = Boolean(
    card.originalLabel.trim() ||
      card.originalYear.trim() ||
      (card.originalRegion ?? "").trim()
  );
  const hasReissueMeta = Boolean(
    card.reissueLabel.trim() || card.reissueYear.trim() || card.reissueRegion.trim()
  );
  const hasRightColumn = hasOriginalMeta || hasReissueMeta || Boolean(card.catalogNumber.trim());

  const originalLine = [
    card.originalLabel.trim(),
    card.originalYear.trim(),
    (card.originalRegion ?? "").trim(),
  ]
    .filter(Boolean)
    .join(" / ");
  const reissueLine = [
    card.reissueLabel.trim(),
    card.reissueYear.trim(),
    card.reissueRegion.trim(),
  ]
    .filter(Boolean)
    .join(" / ");

  const effectiveTagline = resolveEffectiveTagline(card);
  const effectiveEditionInfo = resolveEffectiveEditionInfo(card);
  const awards = resolveEffectiveAwards(card);
  const tracks = (card.tracklist ?? []).filter((t) => t.trim().length > 0);
  const characteristics = resolveEffectiveCharacteristics(card);
  const moreAlbums = (card.cdMoreAlbums ?? []).filter((u) => u.trim().length > 0);
  const resolvedCredit = resolveCoverArtCreditDisplay(card);
  const showCdCover = card.showCdCover !== false;
  const coverRadiusPct = resolveCoverRadiusPct(card);

  const genreFont = resolveModuleFontFamily(card, "genre");
  const titleFont = resolveModuleFontFamily(card, "title");
  const personnelFont = resolveModuleFontFamily(card, "personnel");
  const editionMetaFont = resolveModuleFontFamily(card, "editionMeta");
  const taglineFont = resolveModuleFontFamily(card, "tagline");
  const editionInfoFont = resolveModuleFontFamily(card, "editionInfo");
  const awardsFont = resolveModuleFontFamily(card, "awards");
  const tracksFont = resolveModuleFontFamily(card, "tracks");
  const characteristicsFont = resolveModuleFontFamily(card, "characteristics");
  const coverCreditFont = resolveModuleFontFamily(card, "coverCredit");
  const moreAlbumsFont = resolveModuleFontFamily(card, "moreAlbums");

  const genreScale = resolveModuleFontScale(card, "genre");
  const titleScale = resolveModuleFontScale(card, "title");
  const personnelScale = resolveModuleFontScale(card, "personnel");
  const editionMetaScale = resolveModuleFontScale(card, "editionMeta");
  const taglineScale = resolveModuleFontScale(card, "tagline");
  const editionInfoScale = resolveModuleFontScale(card, "editionInfo");
  const awardsScale = resolveModuleFontScale(card, "awards");
  const tracksScale = resolveModuleFontScale(card, "tracks");
  const characteristicsScale = resolveModuleFontScale(card, "characteristics");
  const coverCreditScale = resolveModuleFontScale(card, "coverCredit");
  const moreAlbumsScale = resolveModuleFontScale(card, "moreAlbums");
  const metaCols = resolveMetaColumnWidths(card);

  const genreAlign = resolveModuleTextAlign(card, "genre");
  const titleAlign = resolveModuleTextAlign(card, "title");
  const personnelAlign = resolveModuleTextAlign(card, "personnel");
  const editionMetaAlign = resolveModuleTextAlign(card, "editionMeta");
  const taglineAlign = resolveModuleTextAlign(card, "tagline");
  const editionInfoAlign = resolveModuleTextAlign(card, "editionInfo");
  const awardsAlign = resolveModuleTextAlign(card, "awards");
  const tracksAlign = resolveModuleTextAlign(card, "tracks");
  const characteristicsAlign = resolveModuleTextAlign(card, "characteristics");
  const coverCreditAlign = resolveModuleTextAlign(card, "coverCredit");

  let y = originY;
  const barY = y;
  y += barH + 4 * scale;

  const genreSize1x = 13.5 * genreScale;
  const genreSize = genreSize1x * scale;
  const genreLineH1x = 16 * genreScale;
  const genreLineH = genreLineH1x * scale;
  const genreY = y;
  const genreLines = measureCardLines({
    mCtx,
    text: card.genre.trim() || "Genre / Style",
    maxWidthScaled: contentW,
    scale,
    fontWeight: 700,
    fontSize1x: genreSize1x,
    lineHeight1x: genreLineH1x,
    fontFamily: genreFont,
    letterSpacingEm: -0.015,
    whiteSpace: "normal",
  });
  y += genreLines.length * genreLineH + 6 * scale;

  const coverSize = contentW;
  const coverY = y;
  if (showCdCover) {
    y += coverSize + 6 * scale;
  }

  const titleSize1x = 15 * titleScale;
  const titleSize = titleSize1x * scale;
  const titleLineH1x = 17.5 * titleScale;
  const titleLineH = titleLineH1x * scale;
  const titleLines = measureCardLines({
    mCtx,
    text: card.title.trim() ? card.title : "Untitled Album",
    maxWidthScaled: contentW,
    scale,
    fontWeight: 700,
    fontSize1x: titleSize1x,
    lineHeight1x: titleLineH1x,
    fontFamily: titleFont,
    letterSpacingEm: -0.02,
    whiteSpace: "pre-wrap",
  });
  const titleY = y;
  y += titleLines.length * titleLineH + 3 * scale;
  const titleRuleY = y;
  y += 1.5 * scale;

  const dividerOffsetX = contentW * metaCols.leftRatio;
  const leftColW = hasRightColumn ? dividerOffsetX - 8 * scale : contentW;
  const rightColW = hasRightColumn ? contentW - dividerOffsetX - 1 * scale - 8 * scale : 0;

  const personnelSize1x = 8.5 * personnelScale;
  const personnelLineH1x = 11.5 * personnelScale;
  const personnelLines = measureCardLines({
    mCtx,
    text: card.personnel.trim() || "—",
    maxWidthScaled: leftColW,
    scale,
    fontWeight: 500,
    fontSize1x: personnelSize1x,
    lineHeight1x: personnelLineH1x,
    fontFamily: personnelFont,
    whiteSpace: "pre-line",
  });
  const personnelLineH = personnelLineH1x * scale;
  const leftH = personnelLines.length * personnelLineH;

  const metaSize1x = 8 * editionMetaScale;
  const metaLineH1x = 10.5 * editionMetaScale;
  const badgeGap = 3 * scale;
  const badgeRadius = 5 * scale;
  const badgeIndent = badgeRadius * 2 + badgeGap;

  const originalLines = hasOriginalMeta
    ? measureCardLines({
        mCtx,
        text: originalLine,
        maxWidthScaled: Math.max(16 * scale, rightColW - badgeIndent),
        scale,
        fontWeight: 500,
        fontSize1x: metaSize1x,
        lineHeight1x: metaLineH1x,
        fontFamily: editionMetaFont,
        tabularNums: true,
        whiteSpace: "normal",
      })
    : [];
  const reissueLines = hasReissueMeta
    ? measureCardLines({
        mCtx,
        text: reissueLine,
        maxWidthScaled: Math.max(16 * scale, rightColW - badgeIndent),
        scale,
        fontWeight: 500,
        fontSize1x: metaSize1x,
        lineHeight1x: metaLineH1x,
        fontFamily: editionMetaFont,
        tabularNums: true,
        whiteSpace: "normal",
      })
    : [];
  const catalogLines = card.catalogNumber.trim()
    ? measureCardLines({
        mCtx,
        text: card.catalogNumber.trim(),
        maxWidthScaled: Math.max(16 * scale, rightColW),
        scale,
        fontWeight: 500,
        fontSize1x: metaSize1x,
        lineHeight1x: metaLineH1x,
        fontFamily: editionMetaFont,
        letterSpacingEm: 0.01,
        tabularNums: true,
        whiteSpace: "normal",
      })
    : [];

  const rightLineH = metaLineH1x * scale;
  let rightH = 0;
  if (originalLines.length > 0) rightH += originalLines.length * rightLineH;
  if (reissueLines.length > 0) {
    rightH += reissueLines.length * rightLineH + (originalLines.length > 0 ? 1.5 * scale : 0);
  }
  if (catalogLines.length > 0) {
    rightH +=
      catalogLines.length * rightLineH +
      (originalLines.length > 0 || reissueLines.length > 0 ? 1.5 * scale : 0);
  }

  const metaPadY = 3 * scale;
  const metaContentH = Math.max(leftH, rightH);
  const metaStartY = y + metaPadY;
  y += metaPadY * 2 + metaContentH;
  const metaBottomRuleY = y;
  y += 1.5 * scale;

  const taglineLines = effectiveTagline
    ? measureCardLines({
        mCtx,
        text: effectiveTagline,
        maxWidthScaled: contentW,
        scale,
        fontWeight: 700,
        fontSize1x: 8.5 * taglineScale,
        lineHeight1x: 11.5 * taglineScale,
        fontFamily: taglineFont,
        whiteSpace: "pre-line",
      })
    : [];
  const taglineLineH = 11.5 * taglineScale * scale;

  const editionLines = effectiveEditionInfo
    ? measureCardLines({
        mCtx,
        text: effectiveEditionInfo,
        maxWidthScaled: contentW,
        scale,
        fontWeight: 400,
        fontSize1x: 7.2 * editionInfoScale,
        lineHeight1x: 10 * editionInfoScale,
        fontFamily: editionInfoFont,
        whiteSpace: "pre-line",
      })
    : [];
  const editionLineH = 10 * editionInfoScale * scale;

  const cdTrackMode = resolveCdTrackDisplayMode(card);
  const cdTrackCols = resolveCdTrackColumns(card);
  const isTwoColTracks = cdTrackCols === 2;
  const trackColW = isTwoColTracks ? (contentW - 8 * scale) / 2 : contentW;
  const cdTrackWrapped = tracks.map((t) =>
    measureCardLines({
      mCtx,
      text: t,
      maxWidthScaled: trackColW,
      scale,
      fontWeight: 400,
      fontSize1x: 7 * tracksScale,
      lineHeight1x: 9.5 * tracksScale,
      fontFamily: tracksFont,
      tabularNums: true,
      whiteSpace: "normal",
    })
  );
  const cdDiscGroupsWrapped =
    cdTrackMode === "by-disc"
      ? groupTracksByCdDisc(tracks).map((g) => ({
          discLabel: g.discLabel,
          wrappedTracks: g.tracks.map((t) =>
            measureCardLines({
              mCtx,
              text: t,
              maxWidthScaled: trackColW,
              scale,
              fontWeight: 400,
              fontSize1x: 7 * tracksScale,
              lineHeight1x: 9.5 * tracksScale,
              fontFamily: tracksFont,
              tabularNums: true,
              whiteSpace: "normal",
            })
          ),
        }))
      : [];
  const trackLineH = 9.5 * tracksScale * scale;
  const discHeaderLineH = 9 * tracksScale * scale;

  const awardWrapped = awards.map((item) =>
    measureCardLines({
      mCtx,
      text: item.trim(),
      maxWidthScaled: contentW,
      scale,
      fontWeight: 400,
      fontSize1x: 7 * awardsScale,
      lineHeight1x: 9.5 * awardsScale,
      fontFamily: awardsFont,
      whiteSpace: "pre-line",
    })
  );
  const awardLineH = 9.5 * awardsScale * scale;

  const charWrapped = characteristics.map((para) =>
    measureCardLines({
      mCtx,
      text: para.trim(),
      maxWidthScaled: contentW,
      scale,
      fontWeight: 400,
      fontSize1x: 7 * characteristicsScale,
      lineHeight1x: 9.5 * characteristicsScale,
      fontFamily: characteristicsFont,
      whiteSpace: "pre-line",
    })
  );
  const charLineH = 9.5 * characteristicsScale * scale;

  const creditStr = resolvedCredit
    ? resolvedCredit.startsWith("*")
      ? resolvedCredit
      : `*${resolvedCredit}`
    : "";
  const creditLines = creditStr
    ? measureCardLines({
        mCtx,
        text: creditStr,
        maxWidthScaled: contentW,
        scale,
        fontWeight: 500,
        fontSize1x: 7 * coverCreditScale,
        lineHeight1x: 9.5 * coverCreditScale,
        fontFamily: coverCreditFont,
        whiteSpace: "pre-wrap",
      })
    : [];
  const noteLines = card.coverArtNote.trim()
    ? measureCardLines({
        mCtx,
        text: card.coverArtNote.trim(),
        maxWidthScaled: contentW,
        scale,
        fontWeight: 400,
        fontSize1x: 7 * coverCreditScale,
        lineHeight1x: 9.5 * coverCreditScale,
        fontFamily: coverCreditFont,
        whiteSpace: "pre-line",
      })
    : [];
  const noteLineH = 9.5 * coverCreditScale * scale;

  const maxContentBottom = originY + faceH - 10 * scale;

  // Draw top bar
  ctx.fillStyle = barColor;
  ctx.fillRect(originX + padX, barY, contentW, barH);

  // Genre
  ctx.fillStyle = stock.inkHex;
  ctx.font = `700 ${genreSize}px ${genreFont}`;
  drawAlignedLinesBlock({
    ctx,
    lines: genreLines,
    x: originX + padX,
    startY: genreY,
    lineHeightPx: genreLineH,
    maxWidth: contentW,
    scale,
    fontSizePx: genreSize,
    align: genreAlign,
    baseLetterSpacingPx: genreSize * -0.015,
  });

  // Cover shadow + clipped rounded cover
  if (showCdCover) {
    const coverRadiusPx = Math.min(coverSize / 2, coverSize * (coverRadiusPct / 100));
    const shadowSpec = getCoverShadowSpec(card.coverShadow);
    if (shadowSpec.strength > 0) {
      ctx.save();
      ctx.shadowColor = `rgba(20, 18, 15, ${shadowSpec.alpha1})`;
      ctx.shadowBlur = shadowSpec.blur1 * scale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.fillStyle = stock.bgHex;
      ctx.beginPath();
      ctx.roundRect(originX + padX, coverY, coverSize, coverSize, coverRadiusPx);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.shadowColor = `rgba(20, 18, 15, ${shadowSpec.alpha2})`;
      ctx.shadowBlur = shadowSpec.blur2 * scale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = shadowSpec.offsetY2 * scale;
      ctx.fillStyle = stock.bgHex;
      ctx.beginPath();
      ctx.roundRect(originX + padX, coverY, coverSize, coverSize, coverRadiusPx);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(originX + padX, coverY, coverSize, coverSize, coverRadiusPx);
    ctx.clip();

    if (coverImg) {
      const iw = coverImg.naturalWidth || coverImg.width;
      const ih = coverImg.naturalHeight || coverImg.height;
      const minSide = Math.min(iw, ih);
      ctx.drawImage(
        coverImg,
        (iw - minSide) / 2,
        (ih - minSide) / 2,
        minSide,
        minSide,
        originX + padX,
        coverY,
        coverSize,
        coverSize
      );
    } else {
      ctx.fillStyle = "#E4DFD4";
      ctx.fillRect(originX + padX, coverY, coverSize, coverSize);
      ctx.fillStyle = "#5A554C";
      ctx.font = `600 ${10 * scale}px ${FONT_FAMILY}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        card.originalLabel || "CD ARCHIVAL",
        originX + padX + coverSize / 2,
        coverY + coverSize / 2
      );
    }

    ctx.restore();
  }

  // Title
  ctx.fillStyle = stock.inkHex;
  ctx.font = `700 ${titleSize}px ${titleFont}`;
  drawAlignedLinesBlock({
    ctx,
    lines: titleLines,
    x: originX + padX,
    startY: titleY,
    lineHeightPx: titleLineH,
    maxWidth: contentW,
    scale,
    fontSizePx: titleSize,
    align: titleAlign,
    baseLetterSpacingPx: titleSize * -0.02,
  });
  ctx.fillStyle = stock.ruleHex;
  ctx.fillRect(originX + padX, titleRuleY, contentW, 1.5 * scale);

  // Personnel & metadata
  ctx.fillStyle = stock.inkHex;
  const personnelFontSizePx = 8.5 * personnelScale * scale;
  ctx.font = `500 ${personnelFontSizePx}px ${personnelFont}`;
  const leftOffsetY = metaStartY + (metaContentH - leftH) / 2;
  drawAlignedLinesBlock({
    ctx,
    lines: personnelLines,
    x: originX + padX,
    startY: leftOffsetY,
    lineHeightPx: personnelLineH,
    maxWidth: leftColW,
    scale,
    fontSizePx: personnelFontSizePx,
    align: personnelAlign,
  });

  if (hasRightColumn) {
    const dividerX = originX + padX + dividerOffsetX;
    ctx.fillStyle = stock.ruleHex;
    ctx.fillRect(dividerX, metaStartY + 1 * scale, 1 * scale, Math.max(0, metaContentH - 2 * scale));

    let rY = metaStartY + (metaContentH - rightH) / 2;
    const metaSizePx = 8 * editionMetaScale * scale;
    const rightColStartX = dividerX + 1 * scale + 8 * scale;
    const rightColEdgeX = originX + faceW - padX;
    const availRightTextW = Math.max(16 * scale, rightColW - badgeIndent);

    const drawCdMetaBadgeBlock = (lines: MeasuredLine[], badgeChar: string) => {
      if (lines.length === 0) return;
      ctx.font = `500 ${metaSizePx}px ${editionMetaFont}`;
      const line0W = Math.min(
        availRightTextW,
        lines[0].domWidthPx > 0 ? lines[0].domWidthPx * scale : ctx.measureText(lines[0].text).width
      );
      const badgeCenterY = rY + rightLineH / 2;
      let textBoxX = rightColStartX + badgeIndent;
      let badgeCenterX = rightColStartX + badgeRadius;
      let textBoxW = availRightTextW;

      if (editionMetaAlign === "right") {
        badgeCenterX =
          lines.length > 1
            ? rightColStartX + badgeRadius
            : Math.max(
                rightColStartX + badgeRadius,
                rightColEdgeX - line0W - badgeGap - badgeRadius
              );
      } else if (editionMetaAlign === "center" && lines.length === 1) {
        const groupW = badgeIndent + line0W;
        const groupStartX = rightColStartX + Math.max(0, (rightColW - groupW) / 2);
        badgeCenterX = groupStartX + badgeRadius;
        textBoxX = groupStartX + badgeIndent;
        textBoxW = Math.max(1, line0W);
      }

      ctx.fillStyle = stock.inkHex;
      drawAlignedLinesBlock({
        ctx,
        lines,
        x: textBoxX,
        startY: rY,
        lineHeightPx: rightLineH,
        maxWidth: textBoxW,
        scale,
        fontSizePx: metaSizePx,
        align:
          editionMetaAlign === "center" && lines.length === 1
            ? "left"
            : editionMetaAlign,
      });

      drawBadgeChar(
        ctx,
        badgeChar,
        badgeCenterX,
        badgeCenterY,
        badgeRadius,
        stock.inkHex,
        stock.bgHex,
        scale * 0.86
      );
      rY += lines.length * rightLineH;
    };

    if (originalLines.length > 0) {
      drawCdMetaBadgeBlock(originalLines, "首");
      rY += 1.5 * scale;
    }

    if (reissueLines.length > 0) {
      drawCdMetaBadgeBlock(reissueLines, "再");
      rY += 1.5 * scale;
    }

    if (catalogLines.length > 0) {
      ctx.fillStyle = stock.inkHex;
      ctx.font = `500 ${metaSizePx}px ${editionMetaFont}`;
      drawAlignedLinesBlock({
        ctx,
        lines: catalogLines,
        x: rightColStartX,
        startY: rY,
        lineHeightPx: rightLineH,
        maxWidth: Math.max(16 * scale, rightColW),
        scale,
        fontSizePx: metaSizePx,
        align: editionMetaAlign === "justify" ? "left" : editionMetaAlign,
        baseLetterSpacingPx: metaSizePx * 0.01,
      });
    }
  }

  ctx.fillStyle = stock.ruleHex;
  ctx.fillRect(originX + padX, metaBottomRuleY, contentW, 1.5 * scale);

  // Clipped body in user-selected CD order & visibility with dynamic dividers
  ctx.save();
  ctx.beginPath();
  ctx.rect(
    originX + padX,
    metaBottomRuleY + 1.5 * scale,
    contentW,
    Math.max(0, maxContentBottom - (metaBottomRuleY + 1.5 * scale))
  );
  ctx.clip();

  const orderedModules = normalizeCdModuleOrder(card.cdModuleOrder, card.customTextModules);
  const visibleModules = orderedModules.filter((modId) => isCdModuleVisible(card, modId));

  let curY = y;
  visibleModules.forEach((modId: CardTextModuleId, idx: number) => {
    const showDividerBelow = idx < visibleModules.length - 1;

    switch (modId) {
      case "tagline": {
        curY += 3 * scale;
        const taglineFontSizePx = 8.5 * taglineScale * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${taglineFontSizePx}px ${taglineFont}`;
        curY = drawAlignedLinesBlock({
          ctx,
          lines: taglineLines,
          x: originX + padX,
          startY: curY,
          lineHeightPx: taglineLineH,
          maxWidth: contentW,
          scale,
          fontSizePx: taglineFontSizePx,
          align: taglineAlign,
        });
        curY += 3 * scale;
        break;
      }
      case "editionInfo": {
        const subH = 10 * editionInfoScale * scale;
        const subTotal = subH + 2.5 * scale;
        curY += 3 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${7.5 * editionInfoScale * scale}px ${editionInfoFont}`;
        setCtxLetterSpacing(ctx, 7.5 * editionInfoScale * 0.02 * scale);
        drawHeadingText(ctx, "版本信息", originX + padX, curY + subH / 2, contentW, editionInfoAlign);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const bodyFontSizePx = 7.2 * editionInfoScale * scale;
        ctx.font = `400 ${bodyFontSizePx}px ${editionInfoFont}`;
        curY = drawAlignedLinesBlock({
          ctx,
          lines: editionLines,
          x: originX + padX,
          startY: curY,
          lineHeightPx: editionLineH,
          maxWidth: contentW,
          scale,
          fontSizePx: bodyFontSizePx,
          align: editionInfoAlign,
        });
        curY += 3 * scale;
        break;
      }
      case "tracks": {
        const subH = 10 * tracksScale * scale;
        const subTotal = subH + 2.5 * scale;
        curY += 3 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${7.5 * tracksScale * scale}px ${tracksFont}`;
        setCtxLetterSpacing(ctx, 7.5 * tracksScale * 0.02 * scale);
        drawHeadingText(ctx, "曲目列表", originX + padX, curY + subH / 2, contentW, tracksAlign);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const cdTrackFontSizePx = 7 * tracksScale * scale;
        const cdTrackAlign = tracksAlign === "justify" ? "left" : tracksAlign;
        if (cdTrackMode === "by-disc") {
          const col2X = originX + padX + trackColW + 8 * scale;
          cdDiscGroupsWrapped.forEach((group, gIdx) => {
            if (group.discLabel) {
              ctx.save();
              ctx.globalAlpha = 0.7;
              ctx.font = `700 ${6.5 * tracksScale * scale}px ${tracksFont}`;
              setCtxLetterSpacing(ctx, 6.5 * tracksScale * 0.04 * scale);
              drawHeadingText(
                ctx,
                group.discLabel,
                originX + padX,
                curY + discHeaderLineH / 2,
                contentW,
                tracksAlign
              );
              setCtxLetterSpacing(ctx, 0);
              ctx.restore();
              curY += discHeaderLineH + 1.5 * scale;
            }
            ctx.font = `400 ${cdTrackFontSizePx}px ${tracksFont}`;
            if (isTwoColTracks) {
              for (let i = 0; i < group.wrappedTracks.length; i += 2) {
                const leftLines = group.wrappedTracks[i] ?? [];
                const rightLines = group.wrappedTracks[i + 1] ?? [];
                drawAlignedLinesBlock({
                  ctx,
                  lines: leftLines,
                  x: originX + padX,
                  startY: curY,
                  lineHeightPx: trackLineH,
                  maxWidth: trackColW,
                  scale,
                  fontSizePx: cdTrackFontSizePx,
                  align: cdTrackAlign,
                });
                if (rightLines.length > 0) {
                  drawAlignedLinesBlock({
                    ctx,
                    lines: rightLines,
                    x: col2X,
                    startY: curY,
                    lineHeightPx: trackLineH,
                    maxWidth: trackColW,
                    scale,
                    fontSizePx: cdTrackFontSizePx,
                    align: cdTrackAlign,
                  });
                }
                curY += Math.max(leftLines.length, rightLines.length) * trackLineH;
                if (i + 2 < group.wrappedTracks.length) curY += 1 * scale;
              }
            } else {
              group.wrappedTracks.forEach((lines, tIdx) => {
                curY = drawAlignedLinesBlock({
                  ctx,
                  lines,
                  x: originX + padX,
                  startY: curY,
                  lineHeightPx: trackLineH,
                  maxWidth: contentW,
                  scale,
                  fontSizePx: cdTrackFontSizePx,
                  align: cdTrackAlign,
                });
                if (tIdx < group.wrappedTracks.length - 1) curY += 1 * scale;
              });
            }
            if (gIdx < cdDiscGroupsWrapped.length - 1) curY += 5 * scale;
          });
        } else {
          ctx.font = `400 ${cdTrackFontSizePx}px ${tracksFont}`;
          if (isTwoColTracks) {
            const col2X = originX + padX + trackColW + 8 * scale;
            for (let i = 0; i < cdTrackWrapped.length; i += 2) {
              const leftLines = cdTrackWrapped[i] ?? [];
              const rightLines = cdTrackWrapped[i + 1] ?? [];
              drawAlignedLinesBlock({
                ctx,
                lines: leftLines,
                x: originX + padX,
                startY: curY,
                lineHeightPx: trackLineH,
                maxWidth: trackColW,
                scale,
                fontSizePx: cdTrackFontSizePx,
                align: cdTrackAlign,
              });
              drawAlignedLinesBlock({
                ctx,
                lines: rightLines,
                x: col2X,
                startY: curY,
                lineHeightPx: trackLineH,
                maxWidth: trackColW,
                scale,
                fontSizePx: cdTrackFontSizePx,
                align: cdTrackAlign,
              });
              curY += Math.max(leftLines.length, rightLines.length) * trackLineH;
              if (i + 2 < cdTrackWrapped.length) curY += 1 * scale;
            }
          } else {
            cdTrackWrapped.forEach((lines, tIdx) => {
              curY = drawAlignedLinesBlock({
                ctx,
                lines,
                x: originX + padX,
                startY: curY,
                lineHeightPx: trackLineH,
                maxWidth: contentW,
                scale,
                fontSizePx: cdTrackFontSizePx,
                align: cdTrackAlign,
              });
              if (tIdx < cdTrackWrapped.length - 1) curY += 1 * scale;
            });
          }
        }
        curY += 3 * scale;
        break;
      }
      case "awards": {
        const subH = 10 * awardsScale * scale;
        const subTotal = subH + 2.5 * scale;
        curY += 3 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${7.5 * awardsScale * scale}px ${awardsFont}`;
        setCtxLetterSpacing(ctx, 7.5 * awardsScale * 0.02 * scale);
        drawHeadingText(ctx, "奖项/评价", originX + padX, curY + subH / 2, contentW, awardsAlign);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const awardFontSizePx = 7 * awardsScale * scale;
        awardWrapped.forEach((lines, aIdx) => {
          ctx.font = `400 ${awardFontSizePx}px ${awardsFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: awardLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: awardFontSizePx,
            align: awardsAlign,
          });
          if (aIdx < awardWrapped.length - 1) curY += 2 * scale;
        });
        curY += 3 * scale;
        break;
      }
      case "characteristics": {
        const subH = 10 * characteristicsScale * scale;
        const subTotal = subH + 2.5 * scale;
        curY += 3 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${7.5 * characteristicsScale * scale}px ${characteristicsFont}`;
        setCtxLetterSpacing(ctx, 7.5 * characteristicsScale * 0.02 * scale);
        drawHeadingText(ctx, "音乐特性", originX + padX, curY + subH / 2, contentW, characteristicsAlign);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const charFontSizePx = 7 * characteristicsScale * scale;
        charWrapped.forEach((lines, cIdx) => {
          ctx.font = `400 ${charFontSizePx}px ${characteristicsFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: charLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: charFontSizePx,
            align: characteristicsAlign,
          });
          if (cIdx < charWrapped.length - 1) curY += 2 * scale;
        });
        curY += 3 * scale;
        break;
      }
      case "coverCredit": {
        curY += 3 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.globalAlpha = 0.9;
        const creditFontSizePx = 7 * coverCreditScale * scale;

        if (creditLines.length > 0) {
          ctx.font = `500 ${creditFontSizePx}px ${coverCreditFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines: creditLines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: noteLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: creditFontSizePx,
            align: coverCreditAlign,
          });
          curY += noteLines.length > 0 ? 2.5 * scale : 0;
        }

        if (noteLines.length > 0) {
          ctx.font = `400 ${creditFontSizePx}px ${coverCreditFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines: noteLines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: noteLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: creditFontSizePx,
            align: coverCreditAlign,
          });
        }
        ctx.globalAlpha = 1;
        curY += 3 * scale;
        break;
      }
      case "moreAlbums": {
        const subH = 10 * moreAlbumsScale * scale;
        const subTotal = subH + 2.5 * scale;
        curY += 3 * scale;
        ctx.fillStyle = stock.inkHex;
        ctx.font = `700 ${7.5 * moreAlbumsScale * scale}px ${moreAlbumsFont}`;
        setCtxLetterSpacing(ctx, 7.5 * moreAlbumsScale * 0.02 * scale);
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText("更多专辑", originX + padX, curY + subH / 2);
        setCtxLetterSpacing(ctx, 0);
        curY += subTotal;

        const gap = 4 * scale;
        const cellSize = (contentW - gap * 3) / 4;
        const radiusPct = resolveMoreAlbumsRadiusPct(card);
        const cellRadius = Math.min(cellSize / 2, cellSize * (radiusPct / 100));
        const displayAlbums = moreAlbums.slice(0, 8);
        const rows = Math.ceil(displayAlbums.length / 4);
        displayAlbums.forEach((albumUrl, aIdx) => {
          const col = aIdx % 4;
          const row = Math.floor(aIdx / 4);
          const cellX = originX + padX + col * (cellSize + gap);
          const cellY = curY + row * (cellSize + gap);
          const thumbImg = moreAlbumImageMap?.get(albumUrl.trim()) ?? null;

          ctx.save();
          ctx.beginPath();
          ctx.roundRect(cellX, cellY, cellSize, cellSize, cellRadius);
          ctx.clip();
          if (thumbImg) {
            const iw = thumbImg.naturalWidth || thumbImg.width;
            const ih = thumbImg.naturalHeight || thumbImg.height;
            const minSide = Math.min(iw, ih);
            ctx.drawImage(
              thumbImg,
              (iw - minSide) / 2,
              (ih - minSide) / 2,
              minSide,
              minSide,
              cellX,
              cellY,
              cellSize,
              cellSize
            );
          } else {
            ctx.fillStyle = "rgba(0,0,0,0.06)";
            ctx.fillRect(cellX, cellY, cellSize, cellSize);
          }
          ctx.restore();
        });
        if (rows > 0) {
          curY += rows * cellSize + Math.max(0, rows - 1) * gap;
        }
        curY += 3 * scale;
        break;
      }
      default: {
        if (!isCustomTextModuleId(modId)) break;
        const customMod = resolveCustomTextModule(card, modId);
        if (!customMod) break;
        const customTitle = customMod.title.trim();
        const customBody = customMod.content.trim();
        if (!customTitle && !customBody) break;

        const customFont = resolveModuleFontFamily(card, modId);
        const customScale = resolveModuleFontScale(card, modId);
        const customAlign = resolveModuleTextAlign(card, modId);

        curY += 3 * scale;
        ctx.fillStyle = stock.inkHex;

        if (customTitle) {
          const subH = 10 * customScale * scale;
          const subTotal = subH + (customBody ? 2.5 * scale : 0);
          ctx.font = `700 ${7.5 * customScale * scale}px ${customFont}`;
          setCtxLetterSpacing(ctx, 7.5 * customScale * 0.02 * scale);
          drawHeadingText(ctx, customTitle, originX + padX, curY + subH / 2, contentW, customAlign);
          setCtxLetterSpacing(ctx, 0);
          curY += subTotal;
        }

        if (customBody) {
          const customBodyFontSizePx = 7.2 * customScale * scale;
          const customBodyLineH = 10 * customScale * scale;
          const customLines = measureCardLines({
            mCtx,
            text: customBody,
            maxWidthScaled: contentW,
            scale,
            fontWeight: 400,
            fontSize1x: 7.2 * customScale,
            lineHeight1x: 10 * customScale,
            fontFamily: customFont,
            whiteSpace: "pre-line",
          });
          ctx.font = `400 ${customBodyFontSizePx}px ${customFont}`;
          curY = drawAlignedLinesBlock({
            ctx,
            lines: customLines,
            x: originX + padX,
            startY: curY,
            lineHeightPx: customBodyLineH,
            maxWidth: contentW,
            scale,
            fontSizePx: customBodyFontSizePx,
            align: customAlign,
          });
        }

        curY += 3 * scale;
        break;
      }
    }

    if (showDividerBelow) {
      ctx.fillStyle = stock.subtleRuleHex;
      ctx.fillRect(originX + padX, curY, contentW, 1 * scale);
      curY += 1 * scale;
    }
  });

  ctx.restore();
}

/**
 * Exports an exact A4 (210x297mm) lossless image/png matching the preview sheet,
 * supporting 1 or 2 cards in exact left-to-right order, unified card dimensions/fold line,
 * and global purchase-info toggle (never adds rulers).
 */
export async function exportA4SheetToLosslessPng(
  cards: VinylCardData[],
  options: {
    targetWidthPx?: number;
    orientation?: SheetOrientation;
    includePurchaseInfo?: boolean;
  } = {}
): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const { targetWidthPx = 3000, orientation = "portrait", includePurchaseInfo } = options;
  const sheetItems = cards.map((c, idx) => ({
    uid: `export-${idx}-${c.id}`,
    card: c,
    includePurchaseInfo: includePurchaseInfo ?? c.showPurchaseFlap !== false,
  }));

  const packResult = packCardsOnSheet(sheetItems, orientation);
  const pxPerMm = targetWidthPx / A4_WIDTH_MM;
  const sheetW = Math.round(packResult.sheetWidthMm * pxPerMm);
  const sheetH = Math.round(packResult.sheetHeightMm * pxPerMm);

  const canvas = document.createElement("canvas");
  canvas.width = sheetW;
  canvas.height = sheetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Failed to create 2D canvas context");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = 10;
  measureCanvas.height = 10;
  const mCtx = measureCanvas.getContext("2d");
  if (!mCtx) throw new Error("Canvas 2D context unavailable");

  // Clean A4 paper background
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, sheetW, sheetH);

  const [coverImages, moreAlbumImageMap] = await Promise.all([
    Promise.all(
      packResult.placements.map((p) => loadImage(resolveDisplayCoverUrl(p.card.coverUrl)))
    ),
    preloadMoreAlbumImages(packResult.placements.map((p) => p.card)),
  ]);

  packResult.placements.forEach((placed, index) => {
    const slotCard: VinylCardData = {
      ...placed.card,
      showPurchaseFlap: placed.includePurchaseInfo,
    };
    const cardW = placed.rawWidthMm * pxPerMm;
    const backH = placed.backHeightMm * pxPerMm;
    const spineH = placed.spineHeightMm * pxPerMm;
    const frontH = placed.frontHeightMm * pxPerMm;
    const totalCardH = placed.rawHeightMm * pxPerMm;
    const scale = cardW / placed.widthPxPreview;

    const stock = PAPER_STOCK_OPTIONS[slotCard.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];
    const coverImg = coverImages[index];
    const barColor =
      (slotCard.customBarColor ?? "").trim() || extractDominantColorFromImage(coverImg);

    const slotX = placed.xMm * pxPerMm;
    const slotY = placed.yMm * pxPerMm;

    ctx.save();
    if (placed.rotated) {
      ctx.translate(slotX + placed.widthMm * pxPerMm, slotY);
      ctx.rotate(Math.PI / 2);
    } else {
      ctx.translate(slotX, slotY);
    }

    ctx.fillStyle = stock.bgHex;
    ctx.fillRect(0, 0, cardW, totalCardH);

    if (placed.isCd) {
      if (placed.includePurchaseInfo) {
        renderCdBackSquareFace(ctx, slotCard, barColor, 0, 0, cardW, backH, scale, true);
        if (placed.isTrifold && spineH > 0) {
          renderSpineFace(
            ctx,
            slotCard,
            barColor,
            0,
            backH,
            cardW,
            spineH,
            placed.spineHeightMm,
            scale,
            false,
            true
          );
        }
        renderCdFrontBodyFace(
          ctx,
          mCtx,
          slotCard,
          coverImg,
          barColor,
          0,
          backH + spineH,
          cardW,
          frontH,
          scale,
          moreAlbumImageMap
        );
      } else {
        renderCdFrontBodyFace(
          ctx,
          mCtx,
          slotCard,
          coverImg,
          barColor,
          0,
          0,
          cardW,
          frontH,
          scale,
          moreAlbumImageMap
        );
      }
    } else {
      if (placed.includePurchaseInfo) {
        renderBackSquareFace(ctx, slotCard, barColor, 0, 0, cardW, backH, scale, true);
        if (placed.isTrifold && spineH > 0) {
          renderSpineFace(
            ctx,
            slotCard,
            barColor,
            0,
            backH,
            cardW,
            spineH,
            placed.spineHeightMm,
            scale,
            false,
            false
          );
        }
        renderFrontBodyFace(
          ctx,
          mCtx,
          slotCard,
          coverImg,
          barColor,
          0,
          backH + spineH,
          cardW,
          frontH,
          scale,
          moreAlbumImageMap
        );
      } else {
        renderFrontBodyFace(
          ctx,
          mCtx,
          slotCard,
          coverImg,
          barColor,
          0,
          0,
          cardW,
          frontH,
          scale,
          moreAlbumImageMap
        );
      }
    }

    // Subtle cutting trim border
    ctx.save();
    ctx.strokeStyle = "#CFC8BB";
    ctx.lineWidth = Math.max(1, 0.25 * pxPerMm);
    ctx.strokeRect(0, 0, cardW, totalCardH);
    ctx.restore();

    const hasCornerMarks = Boolean(slotCard.showCropMarks);
    const hasSpineFoldMarks = Boolean(
      placed.includePurchaseInfo && placed.isTrifold && spineH > 0
    );

    if (hasCornerMarks || hasSpineFoldMarks) {
      const len = 2.0 * pxPerMm;
      const gap = 0.9 * pxPerMm;
      ctx.save();
      ctx.strokeStyle = "#595959";
      ctx.lineWidth = Math.max(1, 0.25 * pxPerMm);

      if (hasCornerMarks) {
        const corners = [
          { x: 0, y: 0, dx: -1, dy: -1 },
          { x: cardW, y: 0, dx: 1, dy: -1 },
          { x: 0, y: totalCardH, dx: -1, dy: 1 },
          { x: cardW, y: totalCardH, dx: 1, dy: 1 },
        ];
        corners.forEach(({ x, y, dx, dy }) => {
          ctx.beginPath();
          ctx.moveTo(x + dx * gap, y);
          ctx.lineTo(x + dx * (gap + len), y);
          ctx.moveTo(x, y + dy * gap);
          ctx.lineTo(x, y + dy * (gap + len));
          ctx.stroke();
        });
      }

      if (hasSpineFoldMarks) {
        [backH, backH + spineH].forEach((foldY) => {
          ctx.beginPath();
          ctx.moveTo(-gap, foldY);
          ctx.lineTo(-gap - len, foldY);
          ctx.moveTo(cardW + gap, foldY);
          ctx.lineTo(cardW + gap + len, foldY);
          ctx.stroke();
        });
      }
      ctx.restore();
    }

    ctx.restore();
  });

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("PNG encoding failed"));
          return;
        }
        resolve(blob);
      },
      "image/png",
      1.0
    );
  });
}

/**
 * Exports a single card at its exact physical dimensions without any A4 white paper margins.
 */
export async function exportSingleCardBorderlessPng(
  card: VinylCardData,
  options: {
    targetWidthPx?: number;
    includePurchaseInfo?: boolean;
  } = {}
): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const { targetWidthPx = 3000, includePurchaseInfo } = options;
  const dims = getEffectiveCardDimensions(card);
  const showBack = includePurchaseInfo ?? card.showPurchaseFlap !== false;
  const spineMm = showBack && dims.isTrifold ? dims.spineHeightMm : 0;
  const totalHeightMm = showBack
    ? dims.backHeightMm + spineMm + dims.frontHeightMm
    : dims.frontHeightMm;

  const pxPerMm = targetWidthPx / A4_WIDTH_MM;
  const cardW = Math.round(dims.widthMm * pxPerMm);
  const totalCardH = Math.round(totalHeightMm * pxPerMm);
  const backH = dims.backHeightMm * pxPerMm;
  const spineH = spineMm * pxPerMm;
  const frontH = totalCardH - (showBack ? backH + spineH : 0);
  const scale = cardW / dims.widthPxPreview;

  const canvas = document.createElement("canvas");
  canvas.width = cardW;
  canvas.height = totalCardH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Failed to create 2D canvas context");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = 10;
  measureCanvas.height = 10;
  const mCtx = measureCanvas.getContext("2d");
  if (!mCtx) throw new Error("Canvas 2D context unavailable");

  const slotCard: VinylCardData = {
    ...card,
    showPurchaseFlap: showBack,
  };
  const stock = PAPER_STOCK_OPTIONS[slotCard.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];
  const [coverImg, moreAlbumImageMap] = await Promise.all([
    loadImage(resolveDisplayCoverUrl(slotCard.coverUrl)),
    preloadMoreAlbumImages([slotCard]),
  ]);
  const barColor =
    (slotCard.customBarColor ?? "").trim() || extractDominantColorFromImage(coverImg);

  ctx.fillStyle = stock.bgHex;
  ctx.fillRect(0, 0, cardW, totalCardH);

  if (dims.isCd) {
    if (showBack) {
      renderCdBackSquareFace(ctx, slotCard, barColor, 0, 0, cardW, backH, scale, true);
      if (dims.isTrifold && spineH > 0) {
        renderSpineFace(
          ctx,
          slotCard,
          barColor,
          0,
          backH,
          cardW,
          spineH,
          dims.spineHeightMm,
          scale,
          false,
          true
        );
      }
      renderCdFrontBodyFace(
        ctx,
        mCtx,
        slotCard,
        coverImg,
        barColor,
        0,
        backH + spineH,
        cardW,
        frontH,
        scale,
        moreAlbumImageMap
      );
    } else {
      renderCdFrontBodyFace(
        ctx,
        mCtx,
        slotCard,
        coverImg,
        barColor,
        0,
        0,
        cardW,
        frontH,
        scale,
        moreAlbumImageMap
      );
    }
  } else {
    if (showBack) {
      renderBackSquareFace(ctx, slotCard, barColor, 0, 0, cardW, backH, scale, true);
      if (dims.isTrifold && spineH > 0) {
        renderSpineFace(
          ctx,
          slotCard,
          barColor,
          0,
          backH,
          cardW,
          spineH,
          dims.spineHeightMm,
          scale,
          false,
          false
        );
      }
      renderFrontBodyFace(
        ctx,
        mCtx,
        slotCard,
        coverImg,
        barColor,
        0,
        backH + spineH,
        cardW,
        frontH,
        scale,
        moreAlbumImageMap
      );
    } else {
      renderFrontBodyFace(
        ctx,
        mCtx,
        slotCard,
        coverImg,
        barColor,
        0,
        0,
        cardW,
        frontH,
        scale,
        moreAlbumImageMap
      );
    }
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("PNG encoding failed"));
          return;
        }
        resolve(blob);
      },
      "image/png",
      1.0
    );
  });
}

export async function renderCardFacesToCanvases(
  card: VinylCardData,
  scale = 3
): Promise<{
  frontCanvas: HTMLCanvasElement;
  backCanvas: HTMLCanvasElement;
  spineCanvas?: HTMLCanvasElement;
  barColor: string;
}> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const dims = getEffectiveCardDimensions(card);
  const stock = PAPER_STOCK_OPTIONS[card.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];

  const [coverImg, moreAlbumImageMap] = await Promise.all([
    loadImage(resolveDisplayCoverUrl(card.coverUrl)),
    preloadMoreAlbumImages([card]),
  ]);
  const barColor =
    (card.customBarColor ?? "").trim() || extractDominantColorFromImage(coverImg);

  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = 10;
  measureCanvas.height = 10;
  const mCtx = measureCanvas.getContext("2d");
  if (!mCtx) throw new Error("Canvas 2D context unavailable");

  const faceW = Math.round(dims.widthPxPreview * scale);
  const frontH = Math.round(dims.frontHeightPxPreview * scale);
  const backH = Math.round(dims.backHeightPxPreview * scale);

  const frontCanvas = document.createElement("canvas");
  frontCanvas.width = faceW;
  frontCanvas.height = frontH;
  const fCtx = frontCanvas.getContext("2d");
  if (!fCtx) throw new Error("Front 2D context unavailable");
  fCtx.fillStyle = stock.bgHex;
  fCtx.fillRect(0, 0, faceW, frontH);

  const backCanvas = document.createElement("canvas");
  backCanvas.width = faceW;
  backCanvas.height = backH;
  const bCtx = backCanvas.getContext("2d");
  if (!bCtx) throw new Error("Back 2D context unavailable");
  bCtx.fillStyle = stock.bgHex;
  bCtx.fillRect(0, 0, faceW, backH);

  let spineCanvas: HTMLCanvasElement | undefined;
  if (dims.isTrifold && dims.spineHeightPxPreview > 0) {
    const spineH = Math.round(dims.spineHeightPxPreview * scale);
    spineCanvas = document.createElement("canvas");
    spineCanvas.width = faceW;
    spineCanvas.height = spineH;
    const sCtx = spineCanvas.getContext("2d");
    if (sCtx) {
      sCtx.fillStyle = stock.bgHex;
      sCtx.fillRect(0, 0, faceW, spineH);
      renderSpineFace(
        sCtx,
        card,
        barColor,
        0,
        0,
        faceW,
        spineH,
        dims.spineHeightMm,
        scale,
        false,
        dims.isCd
      );
    }
  }

  if (dims.isCd) {
    renderCdFrontBodyFace(
      fCtx,
      mCtx,
      card,
      coverImg,
      barColor,
      0,
      0,
      faceW,
      frontH,
      scale,
      moreAlbumImageMap
    );
    renderCdBackSquareFace(bCtx, card, barColor, 0, 0, faceW, backH, scale, false);
    return { frontCanvas, backCanvas, spineCanvas, barColor };
  }

  renderFrontBodyFace(
    fCtx,
    mCtx,
    card,
    coverImg,
    barColor,
    0,
    0,
    faceW,
    frontH,
    scale,
    moreAlbumImageMap
  );
  renderBackSquareFace(bCtx, card, barColor, 0, 0, faceW, backH, scale, false);

  return { frontCanvas, backCanvas, spineCanvas, barColor };
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
