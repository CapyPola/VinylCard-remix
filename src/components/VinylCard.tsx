import React, { useEffect, useState } from "react";
import { Disc3 } from "lucide-react";
import { Reorder } from "motion/react";
import {
  canSpineFitText,
  getCoverShadowSpec,
  getEffectiveCardDimensions,
  isCdModuleVisible,
  isLpModuleVisible,
  normalizeCdModuleOrder,
  normalizeLpModuleOrder,
  PAPER_STOCK_OPTIONS,
  PRINT_SIZE_OPTIONS,
  resolveCoverArtCreditDisplay,
  resolveCoverRadiusPct,
  resolveModuleFontFamily,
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
import { MoreAlbumsFluidGrid } from "./MoreAlbumsFluidGrid";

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
  const sizeSpec = PRINT_SIZE_OPTIONS[card.printSize] ?? PRINT_SIZE_OPTIONS["95x210"];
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

  const swapVisibleMoreAlbums = (
    field: "cdMoreAlbums" | "lpMoreAlbums",
    fromVisibleIdx: number,
    toVisibleIdx: number
  ) => {
    if (fromVisibleIdx === toVisibleIdx || !onChange) return;
    onChange((prev) => {
      const current = [...(prev[field] ?? [])];
      const nonEmptyIndices = current
        .map((u, idx) => (u.trim().length > 0 ? idx : -1))
        .filter((idx) => idx !== -1)
        .slice(0, 8);
      const realFrom = nonEmptyIndices[fromVisibleIdx];
      const realTo = nonEmptyIndices[toVisibleIdx];
      if (realFrom === undefined || realTo === undefined) return prev;
      const tmp = current[realFrom];
      current[realFrom] = current[realTo];
      current[realTo] = tmp;
      return {
        ...prev,
        [field]: current,
        updatedAt: Date.now(),
      };
    });
  };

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

  const awards = card.awardsAndReviews.filter((a) => a.trim().length > 0);
  const tracks = (card.tracklist ?? []).filter((t) => t.trim().length > 0);
  const characteristics = card.musicalCharacteristics.filter((p) => p.trim().length > 0);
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

  const getModuleFont = (moduleId: CardTextModuleId) =>
    resolveModuleFontFamily(card, moduleId);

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
    const backCustomFont = Boolean(
      card.moduleFonts?.backPurchase && card.moduleFonts.backPurchase !== "default"
    );
    return (
    <div
      className="flex w-full shrink-0 flex-col px-[18px]"
      style={{
        height: `${sizeSpec.backHeightPxPreview}px`,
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
          <div className="flex items-center justify-between text-[10.5px] leading-[14px] font-semibold tracking-[0.08em] opacity-55">
            <span>购入记录</span>
            <span>PURCHASE LOG</span>
          </div>

          <div
            className="mt-[10px] pb-[10px]"
            style={{ borderBottom: `1.5px solid ${stock.ruleHex}` }}
          >
            <div className="truncate text-[16px] leading-[19px] font-bold tracking-[-0.015em]">
              {card.title.trim() || "Untitled Album"}
            </div>
            <div className="mt-[4px] flex items-center justify-between gap-2 text-[11px] leading-[15px] font-medium opacity-70 tabular-nums">
              <div className="flex min-w-0 items-center">
                {backLeftLabel && <span className="truncate">{backLeftLabel}</span>}
                {backYearText && (
                  <span className="shrink-0 whitespace-pre">
                    {backLeftLabel ? `  · ${backYearText}` : backYearText}
                  </span>
                )}
              </div>
              {card.catalogNumber.trim() && (
                <span
                  className={`shrink-0 text-[10.5px] leading-[15px] ${
                    backCustomFont ? "" : "font-mono"
                  }`}
                >
                  {card.catalogNumber.trim()}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="my-auto space-y-[16px] py-[8px] tabular-nums">
          <div
            className="flex items-center justify-between gap-4 border-b border-dashed pb-[10px]"
            style={{ borderColor: stock.subtleRuleHex }}
          >
            <span className="shrink-0 text-[11.5px] leading-[16px] font-medium opacity-60">
              购买渠道
            </span>
            <span className="truncate text-right text-[16px] leading-[20px] font-semibold">
              {(card.purchaseChannel ?? "").trim() || "—"}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-4 border-b border-dashed pb-[10px]"
            style={{ borderColor: stock.subtleRuleHex }}
          >
            <span className="shrink-0 text-[11.5px] leading-[16px] font-medium opacity-60">
              购买时间
            </span>
            <span className="truncate text-right text-[16px] leading-[20px] font-semibold">
              {formatPurchaseDateDisplay(card.purchaseDate)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="shrink-0 text-[11.5px] leading-[16px] font-medium opacity-60">
              购入金额
            </span>
            <span className="truncate text-right text-[23px] leading-[25px] font-bold tracking-[-0.01em]">
              {formatPurchasePriceDisplay(card.purchasePrice)}
            </span>
          </div>
        </div>

        <div
          className="flex items-center justify-end pt-[10px] text-[9.5px] leading-[13px] opacity-50"
          style={{ borderTop: `1px solid ${stock.subtleRuleHex}` }}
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

    return (
    <div
      className="flex w-full shrink-0 flex-col px-[18px] pt-0 pb-[14px]"
      style={{
        height: `${sizeSpec.frontHeightPxPreview}px`,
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
          className="text-[20px] leading-[23px] font-bold tracking-[-0.015em]"
          style={{ color: stock.inkHex }}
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
          className="text-[20px] leading-[23px] font-bold tracking-[-0.02em] break-words"
          style={{ color: stock.inkHex }}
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
          className={`min-w-0 flex-1 pr-[12px] text-[10px] leading-[14px] font-medium break-words self-center ${
            personnelProps.className ?? ""
          }`}
          style={{ color: stock.inkHex, fontFamily: getModuleFont("personnel") }}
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
              className={`min-w-0 flex-1 pl-[12px] flex flex-col justify-center text-right text-[9.5px] leading-[13px] font-medium tabular-nums self-center ${
                editionMetaProps.className ?? ""
              }`}
              style={{ color: stock.inkHex, fontFamily: getModuleFont("editionMeta") }}
            >
              {hasOriginalMeta && (
                <div className="flex items-center justify-end gap-[4px] text-right whitespace-nowrap overflow-hidden">
                  <span
                    className="inline-flex items-center justify-center rounded-full shrink-0"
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
                  <span className="truncate">{originalParts.join(" / ")}</span>
                </div>
              )}

              {hasReissueMeta && (
                <div className="mt-[2px] flex items-center justify-end gap-[4px] text-right whitespace-nowrap overflow-hidden">
                  <span
                    className="inline-flex items-center justify-center rounded-full shrink-0"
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
                  <span className="truncate">{reissueParts.join(" / ")}</span>
                </div>
              )}

              {card.catalogNumber.trim() && (
                <div className="mt-[2px] tracking-[0.01em] tabular-nums truncate">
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
                      className={`py-[4.5px] text-[10.5px] leading-[14px] font-bold break-words ${
                        taglineProps.className ?? ""
                      }`}
                      style={{
                        color: stock.inkHex,
                        fontFamily: getModuleFont("tagline"),
                      }}
                    >
                      {card.tagline.trim()}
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
                        className="mb-[4px] text-[9px] leading-[12px] font-bold tracking-[0.02em]"
                        style={{ color: stock.inkHex }}
                      >
                        版本信息
                      </div>
                      <p
                        className="text-[8.2px] leading-[11.5px] whitespace-pre-line break-words"
                        style={{ color: stock.inkHex }}
                      >
                        {card.editionInfo.trim()}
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
                        className="mb-[4px] text-[9px] leading-[12px] font-bold tracking-[0.02em]"
                        style={{ color: stock.inkHex }}
                      >
                        奖项/评价
                      </div>
                      <ul className="space-y-[3px] text-[8.2px] leading-[11.5px]">
                        {awards.map((item, idx) => (
                          <li key={idx} className="flex items-start">
                            <span className="w-[9px] shrink-0 font-bold">·</span>
                            <span className="min-w-0 flex-1 break-words">
                              {item.trim().replace(/^[·•\-]\s*/, "")}
                            </span>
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
                        className="mb-[4px] text-[9px] leading-[12px] font-bold tracking-[0.02em]"
                        style={{ color: stock.inkHex }}
                      >
                        曲目列表
                      </div>
                      <ul
                        className={`text-[8px] leading-[11px] tabular-nums ${
                          tracks.length >= 6
                            ? "grid grid-cols-2 gap-x-[12px] gap-y-[1px]"
                            : "space-y-[1px]"
                        }`}
                      >
                        {tracks.map((track, idx) => (
                          <li key={idx} className="break-words">
                            {track}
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
                      className={`py-[4px] ${characteristicsProps.className ?? ""}`}
                      style={{ fontFamily: getModuleFont("characteristics") }}
                    >
                      <div
                        className="mb-[4px] text-[9px] leading-[12px] font-bold tracking-[0.02em]"
                        style={{ color: stock.inkHex }}
                      >
                        音乐特性
                      </div>
                      <ul className="space-y-[3px] text-[8.2px] leading-[11.5px]">
                        {characteristics.map((para, idx) => (
                          <li key={idx} className="flex items-start">
                            <span className="w-[9px] shrink-0 font-bold">·</span>
                            <span className="min-w-0 flex-1 whitespace-pre-line break-words">
                              {para.trim().replace(/^[·•\-]\s*/, "")}
                            </span>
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
                      className={`py-[4px] text-[8px] leading-[11px] opacity-90 ${
                        coverCreditProps.className ?? ""
                      }`}
                      style={{ fontFamily: getModuleFont("coverCredit") }}
                    >
                      {resolvedCredit && (
                        <div className="mb-[4px] font-medium whitespace-pre-wrap break-words">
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
                        className="mb-[4px] text-[9px] leading-[12px] font-bold tracking-[0.02em]"
                        style={{ color: stock.inkHex }}
                      >
                        更多专辑
                      </div>
                      {canReorderLpModules ? (
                        <MoreAlbumsFluidGrid
                          albums={displayAlbums}
                          mode="preview"
                          radiusPct={moreAlbumsRadiusPct}
                          gridGapClass="gap-[6px]"
                          onSwap={(fromIdx, toIdx) =>
                            swapVisibleMoreAlbums("lpMoreAlbums", fromIdx, toIdx)
                          }
                        />
                      ) : (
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
                                    className="h-full w-full object-cover select-none"
                                    referrerPolicy="no-referrer"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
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
    const backCustomFont = Boolean(
      card.moduleFonts?.backPurchase && card.moduleFonts.backPurchase !== "default"
    );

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
            <div className="flex items-center justify-between text-[8px] leading-[11px] font-semibold tracking-[0.08em] opacity-55">
              <span>购入记录 / 更多专辑</span>
              <span>PURCHASE LOG</span>
            </div>

            <div
              className="mt-[5px] pb-[5px]"
              style={{ borderBottom: `1.5px solid ${stock.ruleHex}` }}
            >
              <div className="truncate text-[12px] leading-[14.5px] font-bold tracking-[-0.015em]">
                {card.title.trim() || "Untitled Album"}
              </div>
              <div className="mt-[2px] flex items-center justify-between gap-1.5 text-[8.5px] leading-[11px] font-medium opacity-70 tabular-nums">
                <div className="flex min-w-0 items-center">
                  {backLeftLabel && <span className="truncate">{backLeftLabel}</span>}
                  {backYearText && (
                    <span className="shrink-0 whitespace-pre">
                      {backLeftLabel ? ` · ${backYearText}` : backYearText}
                    </span>
                  )}
                </div>
                {card.catalogNumber.trim() && (
                  <span
                    className={`shrink-0 text-[8px] leading-[11px] ${
                      backCustomFont ? "" : "font-mono"
                    }`}
                  >
                    {card.catalogNumber.trim()}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="my-auto space-y-[8px] py-[4px] tabular-nums">
            <div
              className="flex items-center justify-between gap-2 border-b border-dashed pb-[6px]"
              style={{ borderColor: stock.subtleRuleHex }}
            >
              <span className="shrink-0 text-[8.5px] leading-[12px] font-medium opacity-60">
                购买渠道
              </span>
              <span className="truncate text-right text-[11.5px] leading-[14px] font-semibold">
                {(card.purchaseChannel ?? "").trim() || "—"}
              </span>
            </div>

            <div
              className="flex items-center justify-between gap-2 border-b border-dashed pb-[6px]"
              style={{ borderColor: stock.subtleRuleHex }}
            >
              <span className="shrink-0 text-[8.5px] leading-[12px] font-medium opacity-60">
                购买时间
              </span>
              <span className="truncate text-right text-[11.5px] leading-[14px] font-semibold">
                {formatPurchaseDateDisplay(card.purchaseDate)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-[8.5px] leading-[12px] font-medium opacity-60">
                购入金额
              </span>
              <span className="truncate text-right text-[16px] leading-[18px] font-bold tracking-[-0.01em]">
                {formatPurchasePriceDisplay(card.purchasePrice)}
              </span>
            </div>
          </div>

          <div
            className="flex items-center justify-end pt-[5px] text-[7.5px] leading-[10px] opacity-50"
            style={{ borderTop: `1px solid ${stock.subtleRuleHex}` }}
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
            className={`w-full max-w-full truncate text-center font-bold tracking-[0.01em] ${
              isCompactCd ? "text-[8px] leading-[10px]" : "text-[9.5px] leading-[12px]"
            }`}
          >
            {(card.title.trim() || (isCompactCd ? "CD Album" : "LP Album")) +
              (subParts ? ` · ${subParts}` : "")}
          </div>
        ) : (
          <div className="flex w-full max-w-full flex-col items-center justify-center text-center">
            <div
              className={`w-full truncate text-center font-bold tracking-[-0.01em] ${
                isCompactCd
                  ? "text-[9px] leading-[11.5px]"
                  : "text-[11px] leading-[14px]"
              }`}
            >
              {card.title.trim() || (isCompactCd ? "CD Album" : "LP Album")}
            </div>
            {subParts && (
              <div
                className={`mt-[1px] w-full truncate text-center font-medium opacity-65 tabular-nums ${
                  isCompactCd
                    ? "text-[7.5px] leading-[9.5px]"
                    : "text-[9px] leading-[11.5px]"
                }`}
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
                className={`py-[3px] text-[8.5px] leading-[11.5px] font-bold break-words ${
                  taglineProps.className ?? ""
                }`}
                style={{ color: stock.inkHex, fontFamily: getModuleFont("tagline") }}
              >
                {card.tagline.trim()}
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
                  className="mb-[2.5px] text-[7.5px] leading-[10px] font-bold tracking-[0.02em]"
                  style={{ color: stock.inkHex }}
                >
                  版本信息
                </div>
                <p
                  className="text-[7.2px] leading-[10px] whitespace-pre-line break-words"
                  style={{ color: stock.inkHex }}
                >
                  {card.editionInfo.trim()}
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
                  className="mb-[2.5px] text-[7.5px] leading-[10px] font-bold tracking-[0.02em]"
                  style={{ color: stock.inkHex }}
                >
                  曲目列表
                </div>
                <ul
                  className={`text-[7px] leading-[9.5px] tabular-nums ${
                    tracks.length >= 4
                      ? "grid grid-cols-2 gap-x-[8px] gap-y-[1px]"
                      : "space-y-[1px]"
                  }`}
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
                  className="mb-[2px] text-[7.5px] leading-[10px] font-bold tracking-[0.02em]"
                  style={{ color: stock.inkHex }}
                >
                  奖项/评价
                </div>
                <ul className="space-y-[2px] text-[7px] leading-[9.5px]">
                  {awards.map((item, idx) => (
                    <li key={idx} className="flex items-start">
                      <span className="w-[7px] shrink-0 font-bold">·</span>
                      <span className="min-w-0 flex-1 break-words">
                        {item.trim().replace(/^[·•\-]\s*/, "")}
                      </span>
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
                  className="mb-[2px] text-[7.5px] leading-[10px] font-bold tracking-[0.02em]"
                  style={{ color: stock.inkHex }}
                >
                  音乐特性
                </div>
                <ul className="space-y-[2px] text-[7px] leading-[9.5px]">
                  {characteristics.map((para, idx) => (
                    <li key={idx} className="flex items-start">
                      <span className="w-[7px] shrink-0 font-bold">·</span>
                      <span className="min-w-0 flex-1 whitespace-pre-line break-words">
                        {para.trim().replace(/^[·•\-]\s*/, "")}
                      </span>
                    </li>
                  ))}
                </ul>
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
                  className="mb-[2.5px] text-[7.5px] leading-[10px] font-bold tracking-[0.02em]"
                  style={{ color: stock.inkHex }}
                >
                  更多专辑
                </div>
                {canReorderCdModules ? (
                  <MoreAlbumsFluidGrid
                    albums={displayAlbums}
                    mode="preview"
                    radiusPct={moreAlbumsRadiusPct}
                    gridGapClass="gap-1"
                    onSwap={(fromIdx, toIdx) =>
                      swapVisibleMoreAlbums("cdMoreAlbums", fromIdx, toIdx)
                    }
                  />
                ) : (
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
                              className="h-full w-full object-cover select-none"
                              referrerPolicy="no-referrer"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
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
            className="text-[13.5px] leading-[16px] font-bold tracking-[-0.015em]"
            style={{ color: stock.inkHex }}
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
            className="text-[15px] leading-[17.5px] font-bold tracking-[-0.02em] break-words"
            style={{ color: stock.inkHex }}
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
            className={`min-w-0 flex-1 pr-[8px] text-[8.5px] leading-[11.5px] font-medium break-words self-center ${
              personnelProps.className ?? ""
            }`}
            style={{ color: stock.inkHex, fontFamily: getModuleFont("personnel") }}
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
                className={`min-w-0 flex-1 pl-[8px] flex flex-col justify-center text-right text-[8px] leading-[10.5px] font-medium tabular-nums self-center ${
                  editionMetaProps.className ?? ""
                }`}
                style={{ color: stock.inkHex, fontFamily: getModuleFont("editionMeta") }}
              >
                {hasOriginalMeta && (
                  <div className="flex items-center justify-end gap-[3px] text-right whitespace-nowrap overflow-hidden">
                    <span
                      className="inline-flex items-center justify-center rounded-full shrink-0"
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
                    <span className="truncate">{originalParts.join(" / ")}</span>
                  </div>
                )}

                {hasReissueMeta && (
                  <div className="mt-[1.5px] flex items-center justify-end gap-[3px] text-right whitespace-nowrap overflow-hidden">
                    <span
                      className="inline-flex items-center justify-center rounded-full shrink-0"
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
                    <span className="truncate">{reissueParts.join(" / ")}</span>
                  </div>
                )}

                {card.catalogNumber.trim() && (
                  <div className="mt-[1.5px] tracking-[0.01em] tabular-nums truncate">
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
                  className="cursor-grab active:cursor-grabbing rounded p-0.5 transition-colors"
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
