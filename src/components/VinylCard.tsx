import React, { useEffect, useState } from "react";
import { Disc3 } from "lucide-react";
import { Reorder } from "motion/react";
import {
  canSpineFitText,
  getCoverShadowSpec,
  getEffectiveCardDimensions,
  groupTracksByVinylSide,
  isCdModuleVisible,
  isLpModuleVisible,
  normalizeCdModuleOrder,
  normalizeLpModuleOrder,
  PAPER_STOCK_OPTIONS,
  resolveCoverArtCreditDisplay,
  resolveCoverRadiusPct,
  resolveEffectiveAwards,
  resolveEffectiveCharacteristics,
  resolveEffectiveEditionInfo,
  resolveEffectiveTagline,
  resolveLpTrackColumns,
  resolveLpTrackDisplayMode,
  resolveMetaColumnWidths,
  resolveModuleFontFamily,
  resolveModuleFontScale,
  resolveMoreAlbumsRadiusPct,
  resolveShowSpineText,
  resolveSpineDisplayMode,
  resolveSpineTextColor,
  type CardTextModuleId,
  type VinylCardData,
} from "../types/card";
import {
  getCachedCoverColor,
  resolveCoverDominantColor,
} from "../utils/coverColor";

export type VinylCardViewMode = "unfolded" | "front" | "back" | "spine";

interface VinylCardProps {
  card: VinylCardData;
  onChange?: (updater: (prev: VinylCardData) => VinylCardData) => void;
  viewMode?: VinylCardViewMode;
  forcePurchaseFlap?: boolean;
  printMode?: boolean;
  disableSelectionAndDrag?: boolean;
  selectedModule?: CardTextModuleId | null;
  onSelectModule?: (moduleId: CardTextModuleId) => void;
  className?: string;
}

export function resolveDisplayCoverUrl(url: string): string {
  if (!url) return "";
  if (
    url.startsWith("data:") ||
    url.startsWith("blob:") ||
    url.startsWith("/")
  ) {
    return url;
  }
  return `/api/image-proxy?url=${encodeURIComponent(url)}`;
}

export function formatPurchaseDateDisplay(raw?: string): string {
  const val = (raw ?? "").trim();
  if (!val) return "—";
  const parts = val.split(/[-/.\s]+/).filter(Boolean);
  if (parts.length === 3) {
    return `${parts[0]} / ${parts[1].padStart(2, "0")} / ${parts[2].padStart(2, "0")}`;
  }
  return val;
}

export function formatPurchasePriceDisplay(raw?: string): string {
  const val = (raw ?? "").trim();
  if (!val) return "—";
  const stripped = val.replace(/^[¥￥\s]+/, "");
  return stripped ? `¥ ${stripped}` : "—";
}

export function formatBackArtistDisplay(personnel?: string): string {
  return (personnel ?? "").trim().replace(/\s*\n+\s*/g, " / ");
}

export const VinylCard: React.FC<VinylCardProps> = ({
  card,
  onChange,
  viewMode = "unfolded",
  forcePurchaseFlap,
  printMode = false,
  disableSelectionAndDrag = false,
  selectedModule = null,
  onSelectModule,
  className = "",
}) => {
  const stock = PAPER_STOCK_OPTIONS[card.paperStock] ?? PAPER_STOCK_OPTIONS["crisp-white"];
  const dims = getEffectiveCardDimensions(card);
  const shadowSpec = getCoverShadowSpec(card.coverShadow);
  const imgSrc = resolveDisplayCoverUrl(card.coverUrl);
  const moreAlbumsRadiusPct = resolveMoreAlbumsRadiusPct(card);
  const coverRadiusPct = resolveCoverRadiusPct(card);
  const cdMoreAlbums = (card.cdMoreAlbums ?? []).filter((u) => u.trim().length > 0);
  const lpMoreAlbums = (card.lpMoreAlbums ?? []).filter((u) => u.trim().length > 0);
  const cdModules = normalizeCdModuleOrder(card.cdModuleOrder);
  const visibleCdModules = cdModules.filter((modId) => isCdModuleVisible(card, modId));
  const lpModules = normalizeLpModuleOrder(card.lpModuleOrder);
  const visibleLpModules = lpModules.filter((modId) => isLpModuleVisible(card, modId));

  const [autoBarColor, setAutoBarColor] = useState<string>(() =>
    imgSrc ? getCachedCoverColor(imgSrc) ?? "#C8C1B4" : "#C8C1B4"
  );

  useEffect(() => {
    let active = true;
    if (!imgSrc) {
      setAutoBarColor("#C8C1B4");
      return;
    }
    const cached = getCachedCoverColor(imgSrc);
    if (cached) {
      setAutoBarColor(cached);
    }
    resolveCoverDominantColor(imgSrc).then((hex) => {
      if (active) setAutoBarColor(hex);
    });
    return () => {
      active = false;
    };
  }, [imgSrc]);

  const effectiveBarColor = (card.customBarColor ?? "").trim() || autoBarColor;

  const hasOriginalMeta = Boolean(
    card.originalLabel.trim() ||
      card.originalYear.trim() ||
      (card.originalRegion ?? "").trim()
  );
  const hasReissueMeta = Boolean(
    card.reissueLabel.trim() || card.reissueYear.trim() || card.reissueRegion.trim()
  );
  const hasRightColumn = hasOriginalMeta || hasReissueMeta || Boolean(card.catalogNumber.trim());

  const originalParts = [
    card.originalLabel.trim(),
    card.originalYear.trim(),
    (card.originalRegion ?? "").trim(),
  ].filter(Boolean);
  const reissueParts = [
    card.reissueLabel.trim(),
    card.reissueYear.trim(),
    card.reissueRegion.trim(),
  ].filter(Boolean);

  const effectiveTagline = resolveEffectiveTagline(card);
  const effectiveEditionInfo = resolveEffectiveEditionInfo(card);
  const awards = resolveEffectiveAwards(card);
  const tracks = (card.tracklist ?? []).filter((t) => t.trim().length > 0);
  const characteristics = resolveEffectiveCharacteristics(card);
  const resolvedCredit = resolveCoverArtCreditDisplay(card);
  const hasCoverNote = Boolean(resolvedCredit || card.coverArtNote.trim());
  const showFlap = forcePurchaseFlap ?? (card.showPurchaseFlap !== false);

  const isUnfoldedWithFlap = viewMode === "unfolded" && showFlap;
  const activeSpineMm = isUnfoldedWithFlap && dims.isTrifold ? dims.spineHeightMm : 0;
  const activeSpinePx = isUnfoldedWithFlap && dims.isTrifold ? dims.spineHeightPxPreview : 0;

  const totalHeightMm =
    viewMode === "back"
      ? dims.backHeightMm
      : viewMode === "spine"
        ? dims.spineHeightMm
        : isUnfoldedWithFlap
          ? dims.backHeightMm + activeSpineMm + dims.frontHeightMm
          : dims.frontHeightMm;
  const totalHeightPx =
    viewMode === "back"
      ? dims.backHeightPxPreview
      : viewMode === "spine"
        ? dims.spineHeightPxPreview
        : isUnfoldedWithFlap
          ? dims.backHeightPxPreview + activeSpinePx + dims.frontHeightPxPreview
          : dims.frontHeightPxPreview;

  const cssPxPerMm = 96 / 25.4;
  const printScale = (dims.widthMm * cssPxPerMm) / dims.widthPxPreview;

  const cardStyle: React.CSSProperties = {
    backgroundColor: stock.bgHex,
    color: stock.inkHex,
    fontFamily: "var(--font-card)",
    width: `${dims.widthPxPreview}px`,
    height: `${totalHeightPx}px`,
  };

  const backArtistText = formatBackArtistDisplay(card.personnel);
  const backYearText = card.originalYear.trim();
  const backLeftLabel = backArtistText || (backYearText ? "" : "Archival Sleeve");
  const metaCols = resolveMetaColumnWidths(card);

  const getModuleFont = (moduleId: CardTextModuleId) =>
    resolveModuleFontFamily(card, moduleId);
  const getModuleScale = (moduleId: CardTextModuleId) =>
    resolveModuleFontScale(card, moduleId);

  const getModuleInteractiveProps = (moduleId: CardTextModuleId) => {
    if (!onSelectModule || printMode || disableSelectionAndDrag) {
      return {};
    }
    const isSelected = selectedModule === moduleId;
    return {
      "data-card-module": moduleId,
      role: "button" as const,
      tabIndex: 0,
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        onSelectModule(moduleId);
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onSelectModule(moduleId);
        }
      },
      className: `cursor-pointer rounded-[2px] transition-all ${
        isSelected
          ? "outline outline-[1.5px] outline-offset-1 outline-[#1D1D1F]/80 bg-black/[0.035]"
          : "hover:outline hover:outline-1 hover:outline-dashed hover:outline-offset-1 hover:outline-black/30"
      }`,
    };
  };

  const renderBackSquareInner = () => {
    const backProps = getModuleInteractiveProps("backPurchase");
    const backFont = getModuleFont("backPurchase");
    const backScale = getModuleScale("backPurchase");
    const backCustomFont = Boolean(
      card.moduleFonts?.backPurchase && card.moduleFonts.backPurchase !== "default"
    );
    const gradeVal = (card.recordGrade ?? "").trim();
    const hasGrade = gradeVal.length > 0;
    const backSubtitleText = backLeftLabel
      ? backYearText
        ? `${backLeftLabel}  · ${backYearText}`
        : backLeftLabel
      : backYearText;

    return (
    <div
      className="flex w-full shrink-0 flex-col px-[18px]"
      style={{
        height: `${dims.backHeightPxPreview}px`,
        fontFamily: backFont,
      }}
    >
      <div
        className="h-[15px] w-full shrink-0 transition-colors duration-200"
        style={{ backgroundColor: effectiveBarColor }}
      />

      <div
        {...backProps}
        className={`flex flex-1 flex-col justify-between pt-[18px] pb-[20px] ${
          backProps.className ?? ""
        }`}
      >
        <div>
          <div
            className="flex items-center justify-between font-semibold tracking-[0.08em] opacity-55"
            style={{
              fontSize: `${10.5 * backScale}px`,
              lineHeight: `${14 * backScale}px`,
            }}
          >
            <span>购入记录</span>
            <span>PURCHASE LOG</span>
          </div>

          <div
            className="mt-[10px] pb-[10px]"
            style={{ borderBottom: `1.5px solid ${stock.ruleHex}` }}
          >
            <div
              className="font-bold tracking-[-0.015em] break-words"
              style={{
                fontSize: `${16 * backScale}px`,
                lineHeight: `${19 * backScale}px`,
              }}
            >
              {card.title.trim() || "Untitled Album"}
            </div>
            <div
              className="mt-[4px] flex items-start justify-between gap-2 font-medium opacity-70 tabular-nums"
              style={{
                fontSize: `${11 * backScale}px`,
                lineHeight: `${15 * backScale}px`,
              }}
            >
              <div className="min-w-0 flex-1 whitespace-normal break-words">
                {backSubtitleText}
              </div>
              {card.catalogNumber.trim() && (
                <span
                  className={`shrink-0 ${backCustomFont ? "" : "font-mono"}`}
                  style={{
                    fontSize: `${10.5 * backScale}px`,
                    lineHeight: `${15 * backScale}px`,
                  }}
                >
                  {card.catalogNumber.trim()}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className={`my-auto py-[8px] tabular-nums ${hasGrade ? "space-y-[11px]" : "space-y-[16px]"}`}>
          <div
            className={`flex items-center justify-between gap-4 border-b border-dashed ${
              hasGrade ? "pb-[8px]" : "pb-[10px]"
            }`}
            style={{ borderColor: stock.subtleRuleHex }}
          >
            <span
              className="shrink-0 font-medium opacity-60"
              style={{
                fontSize: `${11.5 * backScale}px`,
                lineHeight: `${16 * backScale}px`,
              }}
            >
              购买渠道
            </span>
            <span
              className="truncate text-right font-semibold"
              style={{
                fontSize: `${16 * backScale}px`,
                lineHeight: `${20 * backScale}px`,
              }}
            >
              {(card.purchaseChannel ?? "").trim() || "—"}
            </span>
          </div>

          <div
            className={`flex items-center justify-between gap-4 border-b border-dashed ${
              hasGrade ? "pb-[8px]" : "pb-[10px]"
            }`}
            style={{ borderColor: stock.subtleRuleHex }}
          >
            <span
              className="shrink-0 font-medium opacity-60"
              style={{
                fontSize: `${11.5 * backScale}px`,
                lineHeight: `${16 * backScale}px`,
              }}
            >
              购买时间
            </span>
            <span
              className="truncate text-right font-semibold"
              style={{
                fontSize: `${16 * backScale}px`,
                lineHeight: `${20 * backScale}px`,
              }}
            >
              {formatPurchaseDateDisplay(card.purchaseDate)}
            </span>
          </div>

          {hasGrade && (
            <div
              className="flex items-center justify-between gap-4 border-b border-dashed pb-[8px]"
              style={{ borderColor: stock.subtleRuleHex }}
            >
              <span
                className="shrink-0 font-medium opacity-60"
                style={{
                  fontSize: `${11.5 * backScale}px`,
                  lineHeight: `${16 * backScale}px`,
                }}
              >
                唱片成色
              </span>
              <span
                className="truncate text-right font-semibold tracking-[0.02em]"
                style={{
                  fontSize: `${16 * backScale}px`,
                  lineHeight: `${20 * backScale}px`,
                }}
              >
                {gradeVal}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-4">
            <span
              className="shrink-0 font-medium opacity-60"
              style={{
                fontSize: `${11.5 * backScale}px`,
                lineHeight: `${16 * backScale}px`,
              }}
            >
              购入金额
            </span>
            <span
              className="truncate text-right font-bold tracking-[-0.01em]"
              style={{
                fontSize: `${23 * backScale}px`,
                lineHeight: `${25 * backScale}px`,
              }}
            >
              {formatPurchasePriceDisplay(card.purchasePrice)}
            </span>
          </div>
        </div>

        <div
          className="flex items-center justify-end pt-[10px] opacity-50"
          style={{
            borderTop: `1px solid ${stock.subtleRuleHex}`,
            fontSize: `${9.5 * backScale}px`,
            lineHeight: `${13 * backScale}px`,
          }}
        >
          <span className="truncate">{card.genre.trim() || "Archive"}</span>
        </div>
      </div>
    </div>
    );
  };

  const renderFrontBodyInner = () => {
    const genreProps = getModuleInteractiveProps("genre");
    const titleProps = getModuleInteractiveProps("title");
    const personnelProps = getModuleInteractiveProps("personnel");
    const editionMetaProps = getModuleInteractiveProps("editionMeta");
    const taglineProps = getModuleInteractiveProps("tagline");
    const editionInfoProps = getModuleInteractiveProps("editionInfo");
    const awardsProps = getModuleInteractiveProps("awards");
    const tracksProps = getModuleInteractiveProps("tracks");
    const characteristicsProps = getModuleInteractiveProps("characteristics");
    const coverCreditProps = getModuleInteractiveProps("coverCredit");

    const genreScale = getModuleScale("genre");
    const titleScale = getModuleScale("title");
    const personnelScale = getModuleScale("personnel");
    const editionMetaScale = getModuleScale("editionMeta");
    const taglineScale = getModuleScale("tagline");
    const editionInfoScale = getModuleScale("editionInfo");
    const awardsScale = getModuleScale("awards");
    const tracksScale = getModuleScale("tracks");
    const characteristicsScale = getModuleScale("characteristics");
    const coverCreditScale = getModuleScale("coverCredit");
    const moreAlbumsScale = getModuleScale("moreAlbums");

    const lpTrackDisplayMode = resolveLpTrackDisplayMode(card);
    const lpTrackCols = resolveLpTrackColumns(card, tracks.length);
    const lpSideGroups =
      lpTrackDisplayMode === "by-side" ? groupTracksByVinylSide(tracks) : [];

    return (
    <div
      className="flex w-full shrink-0 flex-col px-[18px] pt-0 pb-[14px]"
      style={{
        height: `${dims.frontHeightPxPreview}px`,
      }}
    >
      <div
        className="h-[15px] w-full shrink-0 transition-colors duration-200"
        style={{ backgroundColor: effectiveBarColor }}
      />

      <div
        {...genreProps}
        className={`mt-[5px] mb-[10px] shrink-0 text-right ${genreProps.className ?? ""}`}
        style={{ fontFamily: getModuleFont("genre") }}
      >
        <div
          className="font-bold tracking-[-0.015em]"
          style={{
            color: stock.inkHex,
            fontSize: `${20 * genreScale}px`,
            lineHeight: `${23 * genreScale}px`,
          }}
        >
          {card.genre.trim() || "Genre / Style"}
        </div>
      </div>

      {card.showLpCover !== false && (
        <div
          className="relative aspect-square w-full shrink-0"
          style={{
            boxShadow: shadowSpec.cssBoxShadow,
            borderRadius: `${coverRadiusPct}%`,
            backgroundColor: imgSrc ? "transparent" : "#ECE8DF",
          }}
        >
          <div
            className="h-full w-full overflow-hidden"
            style={{ borderRadius: `${coverRadiusPct}%` }}
          >
            {imgSrc ? (
              <img
                src={imgSrc}
                alt={`${card.title} album cover`}
                referrerPolicy="no-referrer"
                draggable={false}
                className="pointer-events-none block h-full w-full object-cover object-center select-none"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-[#E4DFD4] px-6 text-center text-[#5A554C]">
                <Disc3 className="mb-3 h-10 w-10 stroke-[1.25] opacity-60" />
                <div className="text-xs font-semibold tracking-wider uppercase opacity-75">
                  {card.originalLabel || "Archival Sleeve"}
                </div>
                <div className="mt-1 text-[10.5px] opacity-60">
                  上传图片或解析链接以载入唱片封面
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div
        {...titleProps}
        className={`mt-[8px] shrink-0 ${titleProps.className ?? ""}`}
        style={{ fontFamily: getModuleFont("title") }}
      >
        <h2
          className="font-bold tracking-[-0.02em] break-words"
          style={{
            color: stock.inkHex,
            fontSize: `${20 * titleScale}px`,
            lineHeight: `${23 * titleScale}px`,
          }}
        >
          {card.title.trim() || "Untitled Album"}
        </h2>
      </div>

      <div
        className="mt-[4px] h-[1.5px] w-full shrink-0"
        style={{ backgroundColor: stock.ruleHex }}
      />

      <div className="flex shrink-0 items-center justify-between py-[4px]">
        <div
          {...personnelProps}
          className={`min-w-0 shrink-0 font-medium break-words self-center ${
            hasRightColumn ? "pr-[12px]" : ""
          } ${personnelProps.className ?? ""}`}
          style={{
            width: hasRightColumn ? `${metaCols.leftPct}%` : "100%",
            color: stock.inkHex,
            fontFamily: getModuleFont("personnel"),
            fontSize: `${10 * personnelScale}px`,
            lineHeight: `${14 * personnelScale}px`,
          }}
        >
          <div className="whitespace-pre-line break-words">
            {card.personnel.trim() || "—"}
          </div>
        </div>

        {hasRightColumn && (
          <>
            <div
              className="w-px self-stretch my-[1px] shrink-0"
              style={{ backgroundColor: stock.ruleHex }}
            />
            <div
              {...editionMetaProps}
              className={`min-w-0 shrink-0 pl-[12px] flex flex-col justify-center text-right font-medium tabular-nums self-center ${
                editionMetaProps.className ?? ""
              }`}
              style={{
                width: `calc(${metaCols.rightPct}% - 1px)`,
                color: stock.inkHex,
                fontFamily: getModuleFont("editionMeta"),
                fontSize: `${9.5 * editionMetaScale}px`,
                lineHeight: `${13 * editionMetaScale}px`,
              }}
            >
              {hasOriginalMeta && (
                <div className="flex items-start justify-end gap-[4px] text-right">
                  <span
                    className="mt-[0.5px] inline-flex items-center justify-center rounded-full shrink-0"
                    style={{
                      width: "12px",
                      height: "12px",
                      backgroundColor: stock.inkHex,
                      color: stock.bgHex,
                      fontSize: "7.5px",
                      fontWeight: 700,
                      lineHeight: 1,
                      textAlign: "center",
                    }}
                  >
                    首
                  </span>
                  <span className="min-w-0 whitespace-normal break-words">
                    {originalParts.join(" / ")}
                  </span>
                </div>
              )}

              {hasReissueMeta && (
                <div className="mt-[2px] flex items-start justify-end gap-[4px] text-right">
                  <span
                    className="mt-[0.5px] inline-flex items-center justify-center rounded-full shrink-0"
                    style={{
                      width: "12px",
                      height: "12px",
                      backgroundColor: stock.inkHex,
                      color: stock.bgHex,
                      fontSize: "7.5px",
                      fontWeight: 700,
                      lineHeight: 1,
                      textAlign: "center",
                    }}
                  >
                    再
                  </span>
                  <span className="min-w-0 whitespace-normal break-words">
                    {reissueParts.join(" / ")}
                  </span>
                </div>
              )}

              {card.catalogNumber.trim() && (
                <div className="mt-[2px] tracking-[0.01em] tabular-nums whitespace-normal break-words">
                  {card.catalogNumber.trim()}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <div
        className="h-[1.5px] w-full shrink-0"
        style={{ backgroundColor: stock.ruleHex }}
      />

      <div className="flex-1 overflow-hidden">
        {(() => {
          const canReorderLpModules =
            !disableSelectionAndDrag && !printMode && Boolean(onChange);

          const handleVisibleLpReorder = (nextVisible: CardTextModuleId[]) => {
            if (!canReorderLpModules) return;
            const visibleSet = new Set(visibleLpModules);
            let visIdx = 0;
            const mergedOrder = lpModules.map((id) =>
              visibleSet.has(id) ? (nextVisible[visIdx++] ?? id) : id
            );
            onChange?.((prev) => ({
              ...prev,
              lpModuleOrder: mergedOrder,
              updatedAt: Date.now(),
            }));
          };

          const renderLpModuleBlock = (
            modId: CardTextModuleId,
            showDividerBelow: boolean
          ) => {
            const dividerEl = showDividerBelow ? (
              <div
                className="h-px w-full"
                style={{ backgroundColor: stock.subtleRuleHex }}
              />
            ) : null;

            switch (modId) {
              case "tagline":
                return (
                  <div key="tagline">
                    <div
                      {...taglineProps}
                      className={`py-[4.5px] font-bold whitespace-pre-line break-words ${
                        taglineProps.className ?? ""
                      }`}
                      style={{
                        color: stock.inkHex,
                        fontFamily: getModuleFont("tagline"),
                        fontSize: `${10.5 * taglineScale}px`,
                        lineHeight: `${14 * taglineScale}px`,
                      }}
                    >
                      {effectiveTagline}
                    </div>
                    {dividerEl}
                  </div>
                );
              case "editionInfo":
                return (
                  <div key="editionInfo">
                    <div
                      {...editionInfoProps}
                      className={`py-[4px] ${editionInfoProps.className ?? ""}`}
                      style={{ fontFamily: getModuleFont("editionInfo") }}
                    >
                      <div
                        className="mb-[4px] font-bold tracking-[0.02em]"
                        style={{
                          color: stock.inkHex,
                          fontSize: `${9 * editionInfoScale}px`,
                          lineHeight: `${12 * editionInfoScale}px`,
                        }}
                      >
                        版本信息
                      </div>
                      <p
                        className="whitespace-pre-line break-words"
                        style={{
                          color: stock.inkHex,
                          fontSize: `${8.2 * editionInfoScale}px`,
                          lineHeight: `${11.5 * editionInfoScale}px`,
                        }}
                      >
                        {effectiveEditionInfo}
                      </p>
                    </div>
                    {dividerEl}
                  </div>
                );
              case "awards":
                return (
                  <div key="awards">
                    <div
                      {...awardsProps}
                      className={`py-[4px] ${awardsProps.className ?? ""}`}
                      style={{ fontFamily: getModuleFont("awards") }}
                    >
                      <div
                        className="mb-[4px] font-bold tracking-[0.02em]"
                        style={{
                          color: stock.inkHex,
                          fontSize: `${9 * awardsScale}px`,
                          lineHeight: `${12 * awardsScale}px`,
                        }}
                      >
                        奖项/评价
                      </div>
                      <ul
                        className="space-y-[3px]"
                        style={{
                          fontSize: `${8.2 * awardsScale}px`,
                          lineHeight: `${11.5 * awardsScale}px`,
                        }}
                      >
                        {awards.map((item, idx) => (
                          <li key={idx} className="whitespace-pre-line break-words">
                            {item.trim()}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {dividerEl}
                  </div>
                );
              case "tracks":
                return (
                  <div key="tracks">
                    <div
                      {...tracksProps}
                      className={`py-[4px] ${tracksProps.className ?? ""}`}
                      style={{ fontFamily: getModuleFont("tracks") }}
                    >
                      <div
                        className="mb-[4px] font-bold tracking-[0.02em]"
                        style={{
                          color: stock.inkHex,
                          fontSize: `${9 * tracksScale}px`,
                          lineHeight: `${12 * tracksScale}px`,
                        }}
                      >
                        曲目列表
                      </div>
                      {lpTrackDisplayMode === "by-side" ? (
                        <div
                          className={`tabular-nums ${
                            lpTrackCols === 2
                              ? "grid grid-cols-2 gap-x-[12px] gap-y-[6px]"
                              : "space-y-[5px]"
                          }`}
                          style={{
                            fontSize: `${8 * tracksScale}px`,
                            lineHeight: `${11 * tracksScale}px`,
                          }}
                        >
                          {lpSideGroups.map((group, gIdx) => (
                            <div key={group.sideLabel || `side-${gIdx}`} className="min-w-0">
                              {group.sideLabel && (
                                <div
                                  className="mb-[1.5px] font-bold tracking-[0.04em] opacity-70"
                                  style={{
                                    fontSize: `${7.5 * tracksScale}px`,
                                    lineHeight: `${10 * tracksScale}px`,
                                  }}
                                >
                                  {group.sideLabel}
                                </div>
                              )}
                              <ul className="space-y-[1px]">
                                {group.tracks.map((track, tIdx) => (
                                  <li key={tIdx} className="whitespace-normal break-words">
                                    {track}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <ul
                          className={`tabular-nums ${
                            lpTrackCols === 2
                              ? "grid grid-cols-2 gap-x-[12px] gap-y-[1px]"
                              : "space-y-[1px]"
                          }`}
                          style={{
                            fontSize: `${8 * tracksScale}px`,
                            lineHeight: `${11 * tracksScale}px`,
                          }}
                        >
                          {tracks.map((track, idx) => (
                            <li key={idx} className="whitespace-normal break-words">
                              {track}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {dividerEl}
                  </div>
                );
              case "characteristics":
                return (
                  <div key="characteristics">
                    <div
                      {...characteristicsProps}
                      className={`py-[4px] ${characteristicsProps.className ?? ""}`}
                      style={{ fontFamily: getModuleFont("characteristics") }}
                    >
                      <div
                        className="mb-[4px] font-bold tracking-[0.02em]"
                        style={{
                          color: stock.inkHex,
                          fontSize: `${9 * characteristicsScale}px`,
                          lineHeight: `${12 * characteristicsScale}px`,
                        }}
                      >
                        音乐特性
                      </div>
                      <ul
                        className="space-y-[3px]"
                        style={{
                          fontSize: `${8.2 * characteristicsScale}px`,
                          lineHeight: `${11.5 * characteristicsScale}px`,
                        }}
                      >
                        {characteristics.map((para, idx) => (
                          <li key={idx} className="whitespace-pre-line break-words">
                            {para.trim()}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {dividerEl}
                  </div>
                );
              case "coverCredit":
                return (
                  <div key="coverCredit">
                    <div
                      {...coverCreditProps}
                      className={`py-[4px] opacity-90 ${
                        coverCreditProps.className ?? ""
                      }`}
                      style={{
                        fontFamily: getModuleFont("coverCredit"),
                        fontSize: `${8 * coverCreditScale}px`,
                        lineHeight: `${11 * coverCreditScale}px`,
                      }}
                    >
                      {resolvedCredit && (
                        <div
                          className={`${
                            card.coverArtNote.trim() ? "mb-[4px]" : ""
                          } font-medium whitespace-pre-wrap break-words`}
                        >
                          {resolvedCredit.startsWith("*")
                            ? resolvedCredit
                            : `*${resolvedCredit}`}
                        </div>
                      )}
                      {card.coverArtNote.trim() && (
                        <p className="whitespace-pre-line break-words">
                          {card.coverArtNote.trim()}
                        </p>
                      )}
                    </div>
                    {dividerEl}
                  </div>
                );
              case "moreAlbums": {
                const moreAlbumsProps = getModuleInteractiveProps("moreAlbums");
                const displayAlbums = lpMoreAlbums.slice(0, 8);
                return (
                  <div key="moreAlbums">
                    <div
                      {...moreAlbumsProps}
                      className={`py-[4px] ${moreAlbumsProps.className ?? ""}`}
                      style={{ fontFamily: getModuleFont("moreAlbums") }}
                    >
                      <div
                        className="mb-[4px] font-bold tracking-[0.02em]"
                        style={{
                          color: stock.inkHex,
                          fontSize: `${9 * moreAlbumsScale}px`,
                          lineHeight: `${12 * moreAlbumsScale}px`,
                        }}
                      >
                        更多专辑
                      </div>
                      <div className="grid grid-cols-4 gap-[6px]">
                        {displayAlbums.map((albumUrl, idx) => {
                          const thumb = resolveDisplayCoverUrl(albumUrl);
                          return (
                            <div
                              key={idx}
                              style={{ borderRadius: `${moreAlbumsRadiusPct}%` }}
                              className="aspect-square overflow-hidden border border-black/10 bg-black/5"
                            >
                              {thumb && (
                                <img
                                  src={thumb}
                                  alt={`Other album ${idx + 1}`}
                                  draggable={false}
                                  className="pointer-events-none h-full w-full object-cover select-none"
                                  referrerPolicy="no-referrer"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    {dividerEl}
                  </div>
                );
              }
              default:
                return null;
            }
          };

          if (canReorderLpModules) {
            return (
              <Reorder.Group
                axis="y"
                values={visibleLpModules}
                onReorder={handleVisibleLpReorder}
                className="flex flex-col space-y-0"
              >
                {visibleLpModules.map((modId, idx) => (
                  <Reorder.Item
                    key={modId}
                    value={modId}
                    whileHover={{ scale: 1.003 }}
                    whileTap={{ scale: 0.99, backgroundColor: "rgba(0,0,0,0.025)" }}
                    transition={{ type: "spring", stiffness: 260, damping: 34 }}
                    className="cursor-grab active:cursor-grabbing rounded transition-colors"
                  >
                    {renderLpModuleBlock(modId, idx < visibleLpModules.length - 1)}
                  </Reorder.Item>
                ))}
              </Reorder.Group>
            );
          }

          return (
            <div className="flex flex-col space-y-0">
              {visibleLpModules.map((modId, idx) => (
                <div key={modId}>
                  {renderLpModuleBlock(modId, idx < visibleLpModules.length - 1)}
                </div>
              ))}
            </div>
          );
        })()}
      </div>
    </div>
    );
  };

  const renderCdBackSquareInner = () => {
    const backProps = getModuleInteractiveProps("backPurchase");
    const backFont = getModuleFont("backPurchase");
    const backScale = getModuleScale("backPurchase");
    const backCustomFont = Boolean(
      card.moduleFonts?.backPurchase && card.moduleFonts.backPurchase !== "default"
    );
    const gradeVal = (card.recordGrade ?? "").trim();
    const hasGrade = gradeVal.length > 0;
    const backSubtitleText = backLeftLabel
      ? backYearText
        ? `${backLeftLabel} · ${backYearText}`
        : backLeftLabel
      : backYearText;

    return (
      <div
        className="flex w-full shrink-0 flex-col px-[12px]"
        style={{
          height: `${dims.backHeightPxPreview}px`,
          fontFamily: backFont,
        }}
      >
        <div
          className="h-[10px] w-full shrink-0 transition-colors duration-200"
          style={{ backgroundColor: effectiveBarColor }}
        />

        <div
          {...backProps}
          className={`flex flex-1 flex-col justify-between pt-[10px] pb-[11px] ${
            backProps.className ?? ""
          }`}
        >
          <div>
            <div
              className="flex items-center justify-between font-semibold tracking-[0.08em] opacity-55"
              style={{
                fontSize: `${8 * backScale}px`,
                lineHeight: `${11 * backScale}px`,
              }}
            >
              <span>购入记录 / 更多专辑</span>
              <span>PURCHASE LOG</span>
            </div>

            <div
              className="mt-[5px] pb-[5px]"
              style={{ borderBottom: `1.5px solid ${stock.ruleHex}` }}
            >
              <div
                className="font-bold tracking-[-0.015em] break-words"
                style={{
                  fontSize: `${12 * backScale}px`,
                  lineHeight: `${14.5 * backScale}px`,
                }}
              >
                {card.title.trim() || "Untitled Album"}
              </div>
              <div
                className="mt-[2px] flex items-start justify-between gap-1.5 font-medium opacity-70 tabular-nums"
                style={{
                  fontSize: `${8.5 * backScale}px`,
                  lineHeight: `${11 * backScale}px`,
                }}
              >
                <div className="min-w-0 flex-1 whitespace-normal break-words">
                  {backSubtitleText}
                </div>
                {card.catalogNumber.trim() && (
                  <span
                    className={`shrink-0 ${backCustomFont ? "" : "font-mono"}`}
                    style={{
                      fontSize: `${8 * backScale}px`,
                      lineHeight: `${11 * backScale}px`,
                    }}
                  >
                    {card.catalogNumber.trim()}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div
            className={`my-auto py-[4px] tabular-nums ${
              hasGrade ? "space-y-[5px]" : "space-y-[8px]"
            }`}
          >
            <div
              className={`flex items-center justify-between gap-2 border-b border-dashed ${
                hasGrade ? "pb-[4px]" : "pb-[6px]"
              }`}
              style={{ borderColor: stock.subtleRuleHex }}
            >
              <span
                className="shrink-0 font-medium opacity-60"
                style={{
                  fontSize: `${8.5 * backScale}px`,
                  lineHeight: `${12 * backScale}px`,
                }}
              >
                购买渠道
              </span>
              <span
                className="truncate text-right font-semibold"
                style={{
                  fontSize: `${11.5 * backScale}px`,
                  lineHeight: `${14 * backScale}px`,
                }}
              >
                {(card.purchaseChannel ?? "").trim() || "—"}
              </span>
            </div>

            <div
              className={`flex items-center justify-between gap-2 border-b border-dashed ${
                hasGrade ? "pb-[4px]" : "pb-[6px]"
              }`}
              style={{ borderColor: stock.subtleRuleHex }}
            >
              <span
                className="shrink-0 font-medium opacity-60"
                style={{
                  fontSize: `${8.5 * backScale}px`,
                  lineHeight: `${12 * backScale}px`,
                }}
              >
                购买时间
              </span>
              <span
                className="truncate text-right font-semibold"
                style={{
                  fontSize: `${11.5 * backScale}px`,
                  lineHeight: `${14 * backScale}px`,
                }}
              >
                {formatPurchaseDateDisplay(card.purchaseDate)}
              </span>
            </div>

            {hasGrade && (
              <div
                className="flex items-center justify-between gap-2 border-b border-dashed pb-[4px]"
                style={{ borderColor: stock.subtleRuleHex }}
              >
                <span
                  className="shrink-0 font-medium opacity-60"
                  style={{
                    fontSize: `${8.5 * backScale}px`,
                    lineHeight: `${12 * backScale}px`,
                  }}
                >
                  唱片成色
                </span>
                <span
                  className="truncate text-right font-semibold tracking-[0.02em]"
                  style={{
                    fontSize: `${11.5 * backScale}px`,
                    lineHeight: `${14 * backScale}px`,
                  }}
                >
                  {gradeVal}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span
                className="shrink-0 font-medium opacity-60"
                style={{
                  fontSize: `${8.5 * backScale}px`,
                  lineHeight: `${12 * backScale}px`,
                }}
              >
                购入金额
              </span>
              <span
                className="truncate text-right font-bold tracking-[-0.01em]"
                style={{
                  fontSize: `${16 * backScale}px`,
                  lineHeight: `${18 * backScale}px`,
                }}
              >
                {formatPurchasePriceDisplay(card.purchasePrice)}
              </span>
            </div>
          </div>

          <div
            className="flex items-center justify-end pt-[5px] opacity-50"
            style={{
              borderTop: `1px solid ${stock.subtleRuleHex}`,
              fontSize: `${7.5 * backScale}px`,
              lineHeight: `${10 * backScale}px`,
            }}
          >
            <span className="truncate">{card.genre.trim() || "CD Archive"}</span>
          </div>
        </div>
      </div>
    );
  };

  const renderSpineInner = (isCompactCd: boolean) => {
    if (!dims.isTrifold || dims.spineHeightPxPreview <= 0) return null;
    const compactSpine = dims.spineHeightMm < 8;
    const cat = card.catalogNumber.trim();
    const artist = formatBackArtistDisplay(card.personnel);
    const subParts = [artist, cat].filter(Boolean).join(" · ");
    const displayMode = resolveSpineDisplayMode(card);
    const showText =
      resolveShowSpineText(card) &&
      canSpineFitText(dims.spineHeightPxPreview, isCompactCd);
    const spineTextHex =
      resolveSpineTextColor(card) === "white" ? "#FFFFFF" : stock.inkHex;
    const spineProps = getModuleInteractiveProps("spine");
    const spineFont = getModuleFont("spine");
    const spineScale = getModuleScale("spine");

    const textBlock = showText ? (
      <div
        {...spineProps}
        className={`flex min-w-0 flex-col items-center justify-center ${
          displayMode === "solid" ? "w-full" : "flex-1 px-2"
        } text-center ${spineProps.className ?? ""}`}
        style={{ color: spineTextHex, fontFamily: spineFont }}
      >
        {compactSpine ? (
          <div
            className="w-full max-w-full truncate text-center font-bold tracking-[0.01em]"
            style={{
              fontSize: `${(isCompactCd ? 8 : 9.5) * spineScale}px`,
              lineHeight: `${(isCompactCd ? 10 : 12) * spineScale}px`,
            }}
          >
            {(card.title.trim() || (isCompactCd ? "CD Album" : "LP Album")) +
              (subParts ? ` · ${subParts}` : "")}
          </div>
        ) : (
          <div className="flex w-full max-w-full flex-col items-center justify-center text-center">
            <div
              className="w-full truncate text-center font-bold tracking-[-0.01em]"
              style={{
                fontSize: `${(isCompactCd ? 9 : 11) * spineScale}px`,
                lineHeight: `${(isCompactCd ? 11.5 : 14) * spineScale}px`,
              }}
            >
              {card.title.trim() || (isCompactCd ? "CD Album" : "LP Album")}
            </div>
            {subParts && (
              <div
                className="mt-[1px] w-full truncate text-center font-medium opacity-65 tabular-nums"
                style={{
                  fontSize: `${(isCompactCd ? 7.5 : 9) * spineScale}px`,
                  lineHeight: `${(isCompactCd ? 9.5 : 11.5) * spineScale}px`,
                }}
              >
                {subParts}
              </div>
            )}
          </div>
        )}
      </div>
    ) : null;

    if (displayMode === "solid") {
      return (
        <div
          className={`relative flex w-full shrink-0 items-center ${
            isCompactCd ? "px-[12px]" : "px-[18px]"
          }`}
          style={{
            height: `${dims.spineHeightPxPreview}px`,
          }}
        >
          <div
            className="flex h-full w-full items-center justify-center px-2 transition-colors duration-200"
            style={{ backgroundColor: effectiveBarColor }}
          >
            {textBlock}
          </div>
        </div>
      );
    }

    return (
      <div
        className={`relative flex w-full shrink-0 items-center justify-between ${
          isCompactCd ? "px-[12px]" : "px-[18px]"
        }`}
        style={{
          height: `${dims.spineHeightPxPreview}px`,
        }}
      >
        <div
          className={`h-[55%] shrink-0 rounded-full ${isCompactCd ? "w-[3px]" : "w-[4px]"}`}
          style={{ backgroundColor: effectiveBarColor }}
        />

        {textBlock}

        <div
          className={`h-[55%] shrink-0 rounded-full ${isCompactCd ? "w-[3px]" : "w-[4px]"}`}
          style={{ backgroundColor: effectiveBarColor }}
        />
      </div>
    );
  };

  const renderCdFrontInner = () => {
    const genreProps = getModuleInteractiveProps("genre");
    const titleProps = getModuleInteractiveProps("title");
    const personnelProps = getModuleInteractiveProps("personnel");
    const editionMetaProps = getModuleInteractiveProps("editionMeta");
    const taglineProps = getModuleInteractiveProps("tagline");
    const editionInfoProps = getModuleInteractiveProps("editionInfo");
    const tracksProps = getModuleInteractiveProps("tracks");
    const awardsProps = getModuleInteractiveProps("awards");
    const characteristicsProps = getModuleInteractiveProps("characteristics");
    const coverCreditProps = getModuleInteractiveProps("coverCredit");

    const genreScale = getModuleScale("genre");
    const titleScale = getModuleScale("title");
    const personnelScale = getModuleScale("personnel");
    const editionMetaScale = getModuleScale("editionMeta");
    const taglineScale = getModuleScale("tagline");
    const editionInfoScale = getModuleScale("editionInfo");
    const tracksScale = getModuleScale("tracks");
    const awardsScale = getModuleScale("awards");
    const characteristicsScale = getModuleScale("characteristics");
    const coverCreditScale = getModuleScale("coverCredit");
    const moreAlbumsScale = getModuleScale("moreAlbums");

    const canReorderCdModules = !disableSelectionAndDrag && !printMode && Boolean(onChange);

    const handleVisibleReorder = (nextVisible: CardTextModuleId[]) => {
      if (!canReorderCdModules) return;
      const visibleSet = new Set(visibleCdModules);
      let visIdx = 0;
      const mergedOrder = cdModules.map((id) =>
        visibleSet.has(id) ? (nextVisible[visIdx++] ?? id) : id
      );
      onChange?.((prev) => ({
        ...prev,
        cdModuleOrder: mergedOrder,
        updatedAt: Date.now(),
      }));
    };

    const renderCdModuleBlock = (modId: CardTextModuleId, showDividerBelow: boolean) => {
      const dividerEl = showDividerBelow ? (
        <div className="h-px w-full" style={{ backgroundColor: stock.subtleRuleHex }} />
      ) : null;

      switch (modId) {
        case "tagline":
          return (
            <div key="tagline">
              <div
                {...taglineProps}
                className={`py-[3px] font-bold whitespace-pre-line break-words ${
                  taglineProps.className ?? ""
                }`}
                style={{
                  color: stock.inkHex,
                  fontFamily: getModuleFont("tagline"),
                  fontSize: `${8.5 * taglineScale}px`,
                  lineHeight: `${11.5 * taglineScale}px`,
                }}
              >
                {effectiveTagline}
              </div>
              {dividerEl}
            </div>
          );
        case "editionInfo":
          return (
            <div key="editionInfo">
              <div
                {...editionInfoProps}
                className={`py-[3px] ${editionInfoProps.className ?? ""}`}
                style={{ fontFamily: getModuleFont("editionInfo") }}
              >
                <div
                  className="mb-[2.5px] font-bold tracking-[0.02em]"
                  style={{
                    color: stock.inkHex,
                    fontSize: `${7.5 * editionInfoScale}px`,
                    lineHeight: `${10 * editionInfoScale}px`,
                  }}
                >
                  版本信息
                </div>
                <p
                  className="whitespace-pre-line break-words"
                  style={{
                    color: stock.inkHex,
                    fontSize: `${7.2 * editionInfoScale}px`,
                    lineHeight: `${10 * editionInfoScale}px`,
                  }}
                >
                  {effectiveEditionInfo}
                </p>
              </div>
              {dividerEl}
            </div>
          );
        case "tracks":
          return (
            <div key="tracks">
              <div
                {...tracksProps}
                className={`py-[3px] ${tracksProps.className ?? ""}`}
                style={{ fontFamily: getModuleFont("tracks") }}
              >
                <div
                  className="mb-[2.5px] font-bold tracking-[0.02em]"
                  style={{
                    color: stock.inkHex,
                    fontSize: `${7.5 * tracksScale}px`,
                    lineHeight: `${10 * tracksScale}px`,
                  }}
                >
                  曲目列表
                </div>
                <ul
                  className={`tabular-nums ${
                    tracks.length >= 4
                      ? "grid grid-cols-2 gap-x-[8px] gap-y-[1px]"
                      : "space-y-[1px]"
                  }`}
                  style={{
                    fontSize: `${7 * tracksScale}px`,
                    lineHeight: `${9.5 * tracksScale}px`,
                  }}
                >
                  {tracks.map((track, idx) => (
                    <li key={idx} className="truncate">
                      {track}
                    </li>
                  ))}
                </ul>
              </div>
              {dividerEl}
            </div>
          );
        case "awards":
          return (
            <div key="awards">
              <div
                {...awardsProps}
                className={`py-[3px] ${awardsProps.className ?? ""}`}
                style={{ fontFamily: getModuleFont("awards") }}
              >
                <div
                  className="mb-[2.5px] font-bold tracking-[0.02em]"
                  style={{
                    color: stock.inkHex,
                    fontSize: `${7.5 * awardsScale}px`,
                    lineHeight: `${10 * awardsScale}px`,
                  }}
                >
                  奖项/评价
                </div>
                <ul
                  className="space-y-[2px]"
                  style={{
                    fontSize: `${7 * awardsScale}px`,
                    lineHeight: `${9.5 * awardsScale}px`,
                  }}
                >
                  {awards.map((item, idx) => (
                    <li key={idx} className="whitespace-pre-line break-words">
                      {item.trim()}
                    </li>
                  ))}
                </ul>
              </div>
              {dividerEl}
            </div>
          );
        case "characteristics":
          return (
            <div key="characteristics">
              <div
                {...characteristicsProps}
                className={`py-[3px] ${characteristicsProps.className ?? ""}`}
                style={{ fontFamily: getModuleFont("characteristics") }}
              >
                <div
                  className="mb-[2.5px] font-bold tracking-[0.02em]"
                  style={{
                    color: stock.inkHex,
                    fontSize: `${7.5 * characteristicsScale}px`,
                    lineHeight: `${10 * characteristicsScale}px`,
                  }}
                >
                  音乐特性
                </div>
                <ul
                  className="space-y-[2px]"
                  style={{
                    fontSize: `${7 * characteristicsScale}px`,
                    lineHeight: `${9.5 * characteristicsScale}px`,
                  }}
                >
                  {characteristics.map((para, idx) => (
                    <li key={idx} className="whitespace-pre-line break-words">
                      {para.trim()}
                    </li>
                  ))}
                </ul>
              </div>
              {dividerEl}
            </div>
          );
        case "coverCredit":
          return (
            <div key="coverCredit">
              <div
                {...coverCreditProps}
                className={`py-[3px] opacity-90 ${
                  coverCreditProps.className ?? ""
                }`}
                style={{
                  fontFamily: getModuleFont("coverCredit"),
                  fontSize: `${7 * coverCreditScale}px`,
                  lineHeight: `${9.5 * coverCreditScale}px`,
                }}
              >
                {resolvedCredit && (
                  <div
                    className={`${
                      card.coverArtNote.trim() ? "mb-[2.5px]" : ""
                    } font-medium whitespace-pre-wrap break-words`}
                  >
                    {resolvedCredit.startsWith("*")
                      ? resolvedCredit
                      : `*${resolvedCredit}`}
                  </div>
                )}
                {card.coverArtNote.trim() && (
                  <p className="whitespace-pre-line break-words">
                    {card.coverArtNote.trim()}
                  </p>
                )}
              </div>
              {dividerEl}
            </div>
          );
        case "moreAlbums": {
          const moreAlbumsProps = getModuleInteractiveProps("moreAlbums");
          const displayAlbums = cdMoreAlbums.slice(0, 8);
          return (
            <div key="moreAlbums">
              <div
                {...moreAlbumsProps}
                className={`py-[3px] ${moreAlbumsProps.className ?? ""}`}
                style={{ fontFamily: getModuleFont("moreAlbums") }}
              >
                <div
                  className="mb-[2.5px] font-bold tracking-[0.02em]"
                  style={{
                    color: stock.inkHex,
                    fontSize: `${7.5 * moreAlbumsScale}px`,
                    lineHeight: `${10 * moreAlbumsScale}px`,
                  }}
                >
                  更多专辑
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {displayAlbums.map((albumUrl, idx) => {
                    const thumb = resolveDisplayCoverUrl(albumUrl);
                    return (
                      <div
                        key={idx}
                        style={{ borderRadius: `${moreAlbumsRadiusPct}%` }}
                        className="aspect-square overflow-hidden border border-black/10 bg-black/5"
                      >
                        {thumb && (
                          <img
                            src={thumb}
                            alt={`Other album ${idx + 1}`}
                            draggable={false}
                            className="pointer-events-none h-full w-full object-cover select-none"
                            referrerPolicy="no-referrer"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              {dividerEl}
            </div>
          );
        }
        default:
          return null;
      }
    };

    return (
      <div
        className="flex w-full shrink-0 flex-col px-[12px] pt-0 pb-[10px]"
        style={{
          height: `${dims.frontHeightPxPreview}px`,
        }}
      >
        <div
          className="h-[10px] w-full shrink-0 transition-colors duration-200"
          style={{ backgroundColor: effectiveBarColor }}
        />

        <div
          {...genreProps}
          className={`mt-[4px] mb-[6px] shrink-0 text-right ${genreProps.className ?? ""}`}
          style={{ fontFamily: getModuleFont("genre") }}
        >
          <div
            className="font-bold tracking-[-0.015em]"
            style={{
              color: stock.inkHex,
              fontSize: `${13.5 * genreScale}px`,
              lineHeight: `${16 * genreScale}px`,
            }}
          >
            {card.genre.trim() || "Genre / Style"}
          </div>
        </div>

        {card.showCdCover !== false && (
          <div
            className="relative aspect-square w-full shrink-0"
            style={{
              boxShadow: shadowSpec.cssBoxShadow,
              borderRadius: `${coverRadiusPct}%`,
              backgroundColor: imgSrc ? "transparent" : "#ECE8DF",
            }}
          >
            <div
              className="h-full w-full overflow-hidden"
              style={{ borderRadius: `${coverRadiusPct}%` }}
            >
              {imgSrc ? (
                <img
                  src={imgSrc}
                  alt={`${card.title} album cover`}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="pointer-events-none block h-full w-full object-cover object-center select-none"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-[#E4DFD4] px-4 text-center text-[#5A554C]">
                  <Disc3 className="mb-2 h-7 w-7 stroke-[1.25] opacity-60" />
                  <div className="text-[10px] font-semibold tracking-wider uppercase opacity-75">
                    {card.originalLabel || "CD Archival"}
                  </div>
                  <div className="mt-0.5 text-[8.5px] opacity-60">载入封面图片</div>
                </div>
              )}
            </div>
          </div>
        )}

        <div
          {...titleProps}
          className={`mt-[6px] shrink-0 ${titleProps.className ?? ""}`}
          style={{ fontFamily: getModuleFont("title") }}
        >
          <h2
            className="font-bold tracking-[-0.02em] break-words"
            style={{
              color: stock.inkHex,
              fontSize: `${15 * titleScale}px`,
              lineHeight: `${17.5 * titleScale}px`,
            }}
          >
            {card.title.trim() || "Untitled Album"}
          </h2>
        </div>

        <div
          className="mt-[3px] h-[1.5px] w-full shrink-0"
          style={{ backgroundColor: stock.ruleHex }}
        />

        <div className="flex shrink-0 items-center justify-between py-[3px]">
          <div
            {...personnelProps}
            className={`min-w-0 shrink-0 font-medium break-words self-center ${
              hasRightColumn ? "pr-[8px]" : ""
            } ${personnelProps.className ?? ""}`}
            style={{
              width: hasRightColumn ? `${metaCols.leftPct}%` : "100%",
              color: stock.inkHex,
              fontFamily: getModuleFont("personnel"),
              fontSize: `${8.5 * personnelScale}px`,
              lineHeight: `${11.5 * personnelScale}px`,
            }}
          >
            <div className="whitespace-pre-line break-words">
              {card.personnel.trim() || "—"}
            </div>
          </div>

          {hasRightColumn && (
            <>
              <div
                className="w-px self-stretch my-[1px] shrink-0"
                style={{ backgroundColor: stock.ruleHex }}
              />
              <div
                {...editionMetaProps}
                className={`min-w-0 shrink-0 pl-[8px] flex flex-col justify-center text-right font-medium tabular-nums self-center ${
                  editionMetaProps.className ?? ""
                }`}
                style={{
                  width: `calc(${metaCols.rightPct}% - 1px)`,
                  color: stock.inkHex,
                  fontFamily: getModuleFont("editionMeta"),
                  fontSize: `${8 * editionMetaScale}px`,
                  lineHeight: `${10.5 * editionMetaScale}px`,
                }}
              >
                {hasOriginalMeta && (
                  <div className="flex items-start justify-end gap-[3px] text-right">
                    <span
                      className="mt-[0.5px] inline-flex items-center justify-center rounded-full shrink-0"
                      style={{
                        width: "10px",
                        height: "10px",
                        backgroundColor: stock.inkHex,
                        color: stock.bgHex,
                        fontSize: "6.5px",
                        fontWeight: 700,
                        lineHeight: 1,
                        textAlign: "center",
                      }}
                    >
                      首
                    </span>
                    <span className="min-w-0 whitespace-normal break-words">
                      {originalParts.join(" / ")}
                    </span>
                  </div>
                )}

                {hasReissueMeta && (
                  <div className="mt-[1.5px] flex items-start justify-end gap-[3px] text-right">
                    <span
                      className="mt-[0.5px] inline-flex items-center justify-center rounded-full shrink-0"
                      style={{
                        width: "10px",
                        height: "10px",
                        backgroundColor: stock.inkHex,
                        color: stock.bgHex,
                        fontSize: "6.5px",
                        fontWeight: 700,
                        lineHeight: 1,
                        textAlign: "center",
                      }}
                    >
                      再
                    </span>
                    <span className="min-w-0 whitespace-normal break-words">
                      {reissueParts.join(" / ")}
                    </span>
                  </div>
                )}

                {card.catalogNumber.trim() && (
                  <div className="mt-[1.5px] tracking-[0.01em] tabular-nums whitespace-normal break-words">
                    {card.catalogNumber.trim()}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div
          className="h-[1.5px] w-full shrink-0"
          style={{ backgroundColor: stock.ruleHex }}
        />

        <div className="flex-1 overflow-hidden">
          {canReorderCdModules ? (
            <Reorder.Group
              axis="y"
              values={visibleCdModules}
              onReorder={handleVisibleReorder}
              className="flex flex-col space-y-0"
            >
              {visibleCdModules.map((modId, idx) => (
                <Reorder.Item
                  key={modId}
                  value={modId}
                  whileHover={{ scale: 1.005 }}
                  whileTap={{ scale: 0.985, backgroundColor: "rgba(0,0,0,0.03)" }}
                  transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  className="cursor-grab active:cursor-grabbing rounded transition-colors"
                >
                  {renderCdModuleBlock(modId, idx < visibleCdModules.length - 1)}
                </Reorder.Item>
              ))}
            </Reorder.Group>
          ) : (
            <div className="flex flex-col space-y-0">
              {visibleCdModules.map((modId, idx) => (
                <div key={modId}>
                  {renderCdModuleBlock(modId, idx < visibleCdModules.length - 1)}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const isCd = dims.isCd;

  const innerCard = (
    <div
      className={`relative print-card-frame select-none [&_*]:select-none ${
        !printMode ? className : ""
      }`}
      style={cardStyle}
    >
      {(card.showCropMarks || (isUnfoldedWithFlap && dims.isTrifold)) && (
        <div className="pointer-events-none absolute -inset-2.5 z-10">
          {card.showCropMarks && (
            <>
              <span className="absolute top-0 left-2.5 h-2.5 w-px bg-neutral-500" />
              <span className="absolute top-2.5 left-0 h-px w-2.5 bg-neutral-500" />
              <span className="absolute top-0 right-2.5 h-2.5 w-px bg-neutral-500" />
              <span className="absolute top-2.5 right-0 h-px w-2.5 bg-neutral-500" />
              <span className="absolute bottom-0 left-2.5 h-2.5 w-px bg-neutral-500" />
              <span className="absolute bottom-2.5 left-0 h-px w-2.5 bg-neutral-500" />
              <span className="absolute bottom-0 right-2.5 h-2.5 w-px bg-neutral-500" />
              <span className="absolute bottom-2.5 right-0 h-px w-2.5 bg-neutral-500" />
            </>
          )}
          {isUnfoldedWithFlap && dims.isTrifold && (
            <>
              <span
                className="absolute left-0 h-px w-2 bg-neutral-500"
                style={{ top: `${10 + dims.backHeightPxPreview}px` }}
              />
              <span
                className="absolute right-0 h-px w-2 bg-neutral-500"
                style={{ top: `${10 + dims.backHeightPxPreview}px` }}
              />
              <span
                className="absolute left-0 h-px w-2 bg-neutral-500"
                style={{ top: `${10 + dims.backHeightPxPreview + dims.spineHeightPxPreview}px` }}
              />
              <span
                className="absolute right-0 h-px w-2 bg-neutral-500"
                style={{ top: `${10 + dims.backHeightPxPreview + dims.spineHeightPxPreview}px` }}
              />
            </>
          )}
        </div>
      )}

      <div className="h-full w-full overflow-hidden">
        {isCd ? (
          <>
            {viewMode === "back" && renderCdBackSquareInner()}
            {viewMode === "spine" && renderSpineInner(true)}
            {viewMode === "front" && renderCdFrontInner()}

            {viewMode === "unfolded" && (
              <div className="relative flex h-full flex-col">
                {showFlap && (
                  <div className="rotate-180">{renderCdBackSquareInner()}</div>
                )}
                {showFlap && dims.isTrifold && renderSpineInner(true)}
                {renderCdFrontInner()}
              </div>
            )}
          </>
        ) : (
          <>
            {viewMode === "back" && renderBackSquareInner()}
            {viewMode === "spine" && renderSpineInner(false)}
            {viewMode === "front" && renderFrontBodyInner()}

            {viewMode === "unfolded" && (
              <div className="relative flex h-full flex-col">
                {showFlap && (
                  <div className="rotate-180">{renderBackSquareInner()}</div>
                )}
                {showFlap && dims.isTrifold && renderSpineInner(false)}
                {renderFrontBodyInner()}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );

  if (printMode) {
    return (
      <div
        className={`relative shrink-0 print-card-frame ${className}`}
        style={{
          width: `${dims.widthMm}mm`,
          height: `${totalHeightMm}mm`,
          outline: "0.25mm solid #CFC8BB",
        }}
      >
        <div
          style={{
            transform: `scale(${printScale})`,
            transformOrigin: "top left",
          }}
        >
          {innerCard}
        </div>
      </div>
    );
  }

  return innerCard;
};
