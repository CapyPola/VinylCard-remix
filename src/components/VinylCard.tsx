import React, { useEffect, useState } from "react";
import { Disc3 } from "lucide-react";
import {
  getCoverShadowSpec,
  PAPER_STOCK_OPTIONS,
  PRINT_SIZE_OPTIONS,
  resolveCoverArtCreditDisplay,
  resolveModuleFontFamily,
  type CardTextModuleId,
  type VinylCardData,
} from "../types/card";
import {
  getCachedCoverColor,
  resolveCoverDominantColor,
} from "../utils/coverColor";

export type VinylCardViewMode = "unfolded" | "front" | "back";

interface VinylCardProps {
  card: VinylCardData;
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
  const shadowSpec = getCoverShadowSpec(card.coverShadow);
  const imgSrc = resolveDisplayCoverUrl(card.coverUrl);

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
  const totalHeightMm =
    viewMode === "back"
      ? sizeSpec.backHeightMm
      : isUnfoldedWithFlap
        ? sizeSpec.backHeightMm + sizeSpec.frontHeightMm
        : sizeSpec.frontHeightMm;
  const totalHeightPx =
    viewMode === "back"
      ? sizeSpec.backHeightPxPreview
      : isUnfoldedWithFlap
        ? sizeSpec.backHeightPxPreview + sizeSpec.frontHeightPxPreview
        : sizeSpec.frontHeightPxPreview;

  const cssPxPerMm = 96 / 25.4;
  const printScale = (sizeSpec.widthMm * cssPxPerMm) / sizeSpec.widthPxPreview;

  const cardStyle: React.CSSProperties = {
    backgroundColor: stock.bgHex,
    color: stock.inkHex,
    fontFamily: "var(--font-card)",
    width: `${sizeSpec.widthPxPreview}px`,
    height: `${totalHeightPx}px`,
  };

  const backArtistText = formatBackArtistDisplay(card.personnel);
  const backYearText = card.originalYear.trim();
  const backLeftLabel = backArtistText || (backYearText ? "" : "Archival Sleeve");

  const getModuleFont = (moduleId: CardTextModuleId) =>
    resolveModuleFontFamily(card, moduleId);

  const getModuleInteractiveProps = (moduleId: CardTextModuleId) => {
    if (!onSelectModule || printMode) {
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
      {/* Top 15px Half of the 30px Color Bar (meets the front 15px half at the fold crease) */}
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
        {/* Header & Album Reference */}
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

        {/* Main Purchase Details */}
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

        {/* Clean Bottom Genre / Archive Anchor */}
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
      {/* Top 15px Half of the 30px Color Bar */}
      <div
        className="h-[15px] w-full shrink-0 transition-colors duration-200"
        style={{ backgroundColor: effectiveBarColor }}
      />

      {/* Top Genre / Style Header */}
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

      {/* Square 1:1 Album Cover Art with stepless 4-sided shadow */}
      <div
        className="relative aspect-square w-full shrink-0 bg-[#ECE8DF]"
        style={{ boxShadow: shadowSpec.cssBoxShadow }}
      >
        <div className="h-full w-full overflow-hidden">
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

      {/* Album Title */}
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

      {/* Two-column Personnel & Edition Metadata */}
      <div className="flex shrink-0 items-center py-[4px]">
        {/* Left: Personnel */}
        <div
          {...personnelProps}
          className={`${
            hasRightColumn ? "w-[56%] pr-[12px]" : "w-full"
          } text-[10px] leading-[14px] font-medium break-words self-center ${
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
            {/* Center vertical divider */}
            <div
              className="w-px self-stretch my-[1px] shrink-0"
              style={{ backgroundColor: stock.ruleHex }}
            />

            {/* Right: Edition & Catalog info */}
            <div
              {...editionMetaProps}
              className={`min-w-0 flex-1 pl-[12px] flex flex-col justify-center text-right text-[9.5px] leading-[13px] font-medium tabular-nums self-center ${
                editionMetaProps.className ?? ""
              }`}
              style={{ color: stock.inkHex, fontFamily: getModuleFont("editionMeta") }}
            >
              {hasOriginalMeta && (
                <div className="flex items-center justify-end gap-[4px] text-right break-words">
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
                  <span className="break-words">{originalParts.join(" / ")}</span>
                </div>
              )}

              {hasReissueMeta && (
                <div className="mt-[2px] flex items-center justify-end gap-[4px] text-right break-words">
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
                  <span className="break-words">{reissueParts.join(" / ")}</span>
                </div>
              )}

              {card.catalogNumber.trim() && (
                <div className="mt-[2px] tracking-[0.01em] tabular-nums break-words">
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

      {/* Body Sections */}
      <div className="flex-1 overflow-hidden">
        {card.tagline.trim() && (
          <>
            <div
              {...taglineProps}
              className={`py-[4.5px] text-[10.5px] leading-[14px] font-bold break-words ${
                taglineProps.className ?? ""
              }`}
              style={{ color: stock.inkHex, fontFamily: getModuleFont("tagline") }}
            >
              {card.tagline.trim()}
            </div>
            <div
              className="h-px w-full"
              style={{ backgroundColor: stock.subtleRuleHex }}
            />
          </>
        )}

        {card.editionInfo.trim() && (
          <>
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
            <div
              className="h-px w-full"
              style={{ backgroundColor: stock.subtleRuleHex }}
            />
          </>
        )}

        {awards.length > 0 && (
          <>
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
            <div
              className="h-px w-full"
              style={{ backgroundColor: stock.subtleRuleHex }}
            />
          </>
        )}

        {tracks.length > 0 && (
          <>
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
            {(characteristics.length > 0 || hasCoverNote) && (
              <div
                className="h-px w-full"
                style={{ backgroundColor: stock.subtleRuleHex }}
              />
            )}
          </>
        )}

        {characteristics.length > 0 && (
          <>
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
            {hasCoverNote && (
              <div
                className="h-px w-full"
                style={{ backgroundColor: stock.subtleRuleHex }}
              />
            )}
          </>
        )}

        {hasCoverNote && (
          <div
            {...coverCreditProps}
            className={`pt-[4px] text-[8px] leading-[11px] opacity-90 ${
              coverCreditProps.className ?? ""
            }`}
            style={{ fontFamily: getModuleFont("coverCredit") }}
          >
            {resolvedCredit && (
              <div className="mb-[4px] font-medium whitespace-pre-wrap break-words">
                {resolvedCredit.startsWith("*") ? resolvedCredit : `*${resolvedCredit}`}
              </div>
            )}
            {card.coverArtNote.trim() && (
              <p className="whitespace-pre-line break-words">{card.coverArtNote.trim()}</p>
            )}
          </div>
        )}
      </div>
    </div>
    );
  };

  const innerCard = (
    <div
      className={`relative print-card-frame select-none [&_*]:select-none ${
        !printMode ? className : ""
      }`}
      style={cardStyle}
    >
      {/* Optional physical print crop marks (outside overflow-hidden so they stay visible) */}
      {card.showCropMarks && (
        <div className="pointer-events-none absolute -inset-2.5 z-10">
          <span className="absolute top-0 left-2.5 h-2.5 w-px bg-neutral-500" />
          <span className="absolute top-2.5 left-0 h-px w-2.5 bg-neutral-500" />
          <span className="absolute top-0 right-2.5 h-2.5 w-px bg-neutral-500" />
          <span className="absolute top-2.5 right-0 h-px w-2.5 bg-neutral-500" />
          <span className="absolute bottom-0 left-2.5 h-2.5 w-px bg-neutral-500" />
          <span className="absolute bottom-2.5 left-0 h-px w-2.5 bg-neutral-500" />
          <span className="absolute bottom-0 right-2.5 h-2.5 w-px bg-neutral-500" />
          <span className="absolute bottom-2.5 right-0 h-px w-2.5 bg-neutral-500" />
        </div>
      )}

      <div className="h-full w-full overflow-hidden">
        {viewMode === "back" && renderBackSquareInner()}
        {viewMode === "front" && renderFrontBodyInner()}

        {viewMode === "unfolded" && (
          <div className="relative flex h-full flex-col">
            {showFlap && (
              <div className="rotate-180">{renderBackSquareInner()}</div>
            )}
            {renderFrontBodyInner()}
          </div>
        )}
      </div>
    </div>
  );

  if (printMode) {
    return (
      <div
        className={`relative shrink-0 print-card-frame ${className}`}
        style={{
          width: `${sizeSpec.widthMm}mm`,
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
