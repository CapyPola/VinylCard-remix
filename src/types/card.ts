import adventureArchive from "../data/adventurePreset.json";

export type PaperStock = "crisp-white" | "warm-alabaster" | "vintage-cream";
export type PrintSize = "95x210" | "100x215" | "a5" | "custom";
export type CdPrintSize =
  | "cd-50x124"
  | "cd-54x124"
  | "cd-60x124"
  | "cd-54x114"
  | "cd-50x110"
  | "cd-60x118"
  | "custom";
export type CdFoldMode = "trifold" | "bifold";
export type CoverShadowStyle = "none" | "soft" | "deep";
export type SpineDisplayMode = "classic" | "solid";
export type SpineTextColor = "ink" | "white";
export type LpTrackDisplayMode = "sequential" | "by-side";
export type CdTrackDisplayMode = "sequential" | "by-disc";

export const LP_RECORD_GRADE_OPTIONS: Array<{
  value: string;
  label: string;
}> = [
  { value: "M", label: "Mint（M，全新/完美）" },
  { value: "NM", label: "Near Mint（NM 或 M-，近乎完美）" },
  { value: "VG+", label: "Very Good Plus（VG+，极佳）" },
  { value: "VG", label: "Very Good（VG，良好）" },
  { value: "G+", label: "Good Plus（G+，尚可）" },
  { value: "G", label: "Good（G，一般）" },
];

export const CD_RECORD_GRADE_OPTIONS: Array<{
  value: string;
  label: string;
}> = LP_RECORD_GRADE_OPTIONS;

export const MODULE_FONT_SIZE_OPTIONS: Array<{
  value: number;
  label: string;
}> = [
  { value: 100, label: "12px (默认)" },
  { value: 108, label: "13px" },
  { value: 117, label: "14px" },
  { value: 125, label: "15px" },
  { value: 133, label: "16px" },
  { value: 150, label: "18px" },
  { value: 167, label: "20px" },
  { value: 183, label: "22px" },
  { value: 200, label: "24px" },
];

export type CustomTextModuleId = `custom:${string}`;

export type BuiltinCardTextModuleId =
  | "genre"
  | "title"
  | "personnel"
  | "editionMeta"
  | "tagline"
  | "editionInfo"
  | "awards"
  | "tracks"
  | "characteristics"
  | "coverCredit"
  | "backPurchase"
  | "moreAlbums"
  | "spine";

export type CardTextModuleId = BuiltinCardTextModuleId | CustomTextModuleId;

export interface CustomTextModule {
  id: CustomTextModuleId;
  title: string;
  content: string;
}

export function isCustomTextModuleId(modId: string): modId is CustomTextModuleId {
  return typeof modId === "string" && modId.startsWith("custom:");
}

export type CardFontPresetId =
  | "default"
  | "serif"
  | "editorial"
  | "system-sans"
  | "zh-kaiti"
  | "zh-xiaowei"
  | "zh-mashanzheng"
  | "zh-zhimangxing"
  | "ja-noto-sans"
  | "ja-noto-serif"
  | "ja-shippori-mincho"
  | "ja-zen-kaku"
  | "ja-klee-one"
  | "ja-hiragino-mincho"
  | "en-jakarta"
  | "en-inter"
  | "en-fraunces"
  | "en-playfair"
  | "en-cormorant"
  | "en-space-grotesk"
  | "en-dm-serif"
  | "en-helvetica"
  | "mono";

export const CARD_TEXT_MODULE_LABELS: Record<BuiltinCardTextModuleId, string> = {
  genre: "顶部流派",
  title: "专辑标题",
  personnel: "艺人 / 阵容",
  editionMeta: "版次与编号",
  tagline: "一语定调",
  editionInfo: "版本信息",
  awards: "奖项 / 评价",
  tracks: "曲目列表",
  characteristics: "音乐特性",
  coverCredit: "封面美学",
  backPurchase: "背面购入记录",
  moreAlbums: "更多专辑",
  spine: "顶脊文字",
};

export function sanitizeCustomTextModules(raw: unknown): CustomTextModule[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: CustomTextModule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawId = typeof obj.id === "string" ? obj.id.trim() : "";
    if (!rawId) continue;
    const id: CustomTextModuleId = isCustomTextModuleId(rawId)
      ? rawId
      : `custom:${rawId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push({
      id,
      title: typeof obj.title === "string" ? obj.title : "",
      content: typeof obj.content === "string" ? obj.content : "",
    });
  }
  return result;
}

export function resolveCustomTextModule(
  card: Pick<VinylCardData, "customTextModules">,
  modId: CardTextModuleId
): CustomTextModule | undefined {
  if (!isCustomTextModuleId(modId)) return undefined;
  return (card.customTextModules ?? []).find((m) => m.id === modId);
}

export function getCardTextModuleLabel(
  card: Pick<VinylCardData, "customTextModules">,
  modId: CardTextModuleId
): string {
  if (isCustomTextModuleId(modId)) {
    const found = resolveCustomTextModule(card, modId);
    const title = (found?.title ?? "").trim();
    return title || "自定义文本模块";
  }
  return CARD_TEXT_MODULE_LABELS[modId] ?? modId;
}

export const CARD_FONT_OPTIONS: Array<{
  value: CardFontPresetId;
  label: string;
  group: "中文字体" | "日文字体" | "英文字体";
  fontFamily: string;
}> = [
  // 中文字体
  {
    value: "default",
    label: "思源黑体",
    group: "中文字体",
    fontFamily: '"Noto Sans SC", "Plus Jakarta Sans", "PingFang SC", "Microsoft YaHei", sans-serif',
  },
  {
    value: "serif",
    label: "思源宋体",
    group: "中文字体",
    fontFamily: '"Noto Serif SC", "Fraunces", "Songti SC", "SimSun", Georgia, serif',
  },
  {
    value: "editorial",
    label: "宋体",
    group: "中文字体",
    fontFamily: '"Songti SC", "STSong", "SimSun", "Noto Serif SC", Georgia, serif',
  },
  {
    value: "system-sans",
    label: "苹方",
    group: "中文字体",
    fontFamily: '"PingFang SC", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Hiragino Sans GB", sans-serif',
  },
  {
    value: "zh-kaiti",
    label: "楷体",
    group: "中文字体",
    fontFamily: '"Kaiti SC", "STKaiti", "KaiTi", "Klee One", serif',
  },
  {
    value: "zh-xiaowei",
    label: "站酷小薇体",
    group: "中文字体",
    fontFamily: '"ZCOOL XiaoWei", "Noto Serif SC", serif',
  },
  {
    value: "zh-mashanzheng",
    label: "马善政楷书",
    group: "中文字体",
    fontFamily: '"Ma Shan Zheng", "Kaiti SC", "STKaiti", serif',
  },
  {
    value: "zh-zhimangxing",
    label: "钟齐志莽行书",
    group: "中文字体",
    fontFamily: '"Zhi Mang Xing", "Kaiti SC", "STKaiti", cursive',
  },
  // 日文字体
  {
    value: "ja-noto-sans",
    label: "Noto Sans JP",
    group: "日文字体",
    fontFamily: '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif',
  },
  {
    value: "ja-noto-serif",
    label: "Noto Serif JP",
    group: "日文字体",
    fontFamily: '"Noto Serif JP", "Hiragino Mincho ProN", "Yu Mincho", serif',
  },
  {
    value: "ja-shippori-mincho",
    label: "Shippori Mincho",
    group: "日文字体",
    fontFamily: '"Shippori Mincho", "Noto Serif JP", "Hiragino Mincho ProN", serif',
  },
  {
    value: "ja-zen-kaku",
    label: "Zen Kaku Gothic New",
    group: "日文字体",
    fontFamily: '"Zen Kaku Gothic New", "Noto Sans JP", "Hiragino Kaku Gothic ProN", sans-serif',
  },
  {
    value: "ja-klee-one",
    label: "Klee One",
    group: "日文字体",
    fontFamily: '"Klee One", "Noto Serif JP", "Hiragino Mincho ProN", serif',
  },
  {
    value: "ja-hiragino-mincho",
    label: "ヒラギノ明朝",
    group: "日文字体",
    fontFamily: '"Hiragino Mincho ProN", "Hiragino Mincho Pro", "Yu Mincho", "Noto Serif JP", serif',
  },
  // 英文字体
  {
    value: "en-jakarta",
    label: "Plus Jakarta Sans",
    group: "英文字体",
    fontFamily: '"Plus Jakarta Sans", "Noto Sans SC", sans-serif',
  },
  {
    value: "en-inter",
    label: "Inter",
    group: "英文字体",
    fontFamily: '"Inter", "Noto Sans SC", sans-serif',
  },
  {
    value: "en-fraunces",
    label: "Fraunces",
    group: "英文字体",
    fontFamily: '"Fraunces", "Noto Serif SC", Georgia, serif',
  },
  {
    value: "en-playfair",
    label: "Playfair Display",
    group: "英文字体",
    fontFamily: '"Playfair Display", "Noto Serif SC", Georgia, serif',
  },
  {
    value: "en-cormorant",
    label: "Cormorant Garamond",
    group: "英文字体",
    fontFamily: '"Cormorant Garamond", "Noto Serif SC", Georgia, serif',
  },
  {
    value: "en-space-grotesk",
    label: "Space Grotesk",
    group: "英文字体",
    fontFamily: '"Space Grotesk", "Noto Sans SC", sans-serif',
  },
  {
    value: "en-dm-serif",
    label: "DM Serif Display",
    group: "英文字体",
    fontFamily: '"DM Serif Display", "Noto Serif SC", Georgia, serif',
  },
  {
    value: "en-helvetica",
    label: "Helvetica Neue",
    group: "英文字体",
    fontFamily: '"Helvetica Neue", Helvetica, Arial, "PingFang SC", "Noto Sans SC", sans-serif',
  },
  {
    value: "mono",
    label: "JetBrains Mono",
    group: "英文字体",
    fontFamily: '"JetBrains Mono", "Noto Sans SC", ui-monospace, SFMono-Regular, monospace',
  },
];

export function resolveModuleFontFamily(
  card: Pick<VinylCardData, "moduleFonts">,
  moduleId: CardTextModuleId
): string {
  const presetId = card.moduleFonts?.[moduleId] ?? "default";
  const matched = CARD_FONT_OPTIONS.find((opt) => opt.value === presetId);
  return matched?.fontFamily ?? CARD_FONT_OPTIONS[0].fontFamily;
}

export function resolveModuleFontScale(
  card: Pick<VinylCardData, "moduleFontSizes">,
  moduleId: CardTextModuleId
): number {
  const raw = card.moduleFontSizes?.[moduleId];
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 1;
  return Math.max(1, Math.min(2, raw / 100));
}

export type CardTextAlign = "left" | "center" | "right" | "justify";

export const CARD_TEXT_ALIGN_OPTIONS: Array<{
  value: CardTextAlign;
  label: string;
}> = [
  { value: "left", label: "靠左对齐" },
  { value: "center", label: "居中对齐" },
  { value: "right", label: "靠右对齐" },
  { value: "justify", label: "两端对齐" },
];

export function supportsModuleTextAlign(moduleId: CardTextModuleId): boolean {
  return moduleId !== "moreAlbums" && moduleId !== "backPurchase";
}

export function getDefaultModuleTextAlign(moduleId: CardTextModuleId): CardTextAlign {
  if (moduleId === "genre" || moduleId === "editionMeta") return "right";
  if (moduleId === "spine") return "center";
  if (moduleId === "tracks" || moduleId === "moreAlbums") return "left";
  return "justify";
}

export function resolveModuleTextAlign(
  card: Pick<VinylCardData, "moduleTextAligns">,
  moduleId: CardTextModuleId
): CardTextAlign {
  const raw = card.moduleTextAligns?.[moduleId];
  if (raw === "left" || raw === "center" || raw === "right" || raw === "justify") {
    if (moduleId === "spine" && raw === "justify") return "center";
    return raw;
  }
  return getDefaultModuleTextAlign(moduleId);
}

function estimateWeightedMetaLength(text: string): number {
  let weight = 0;
  for (const ch of text) {
    weight += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1.75 : 1;
  }
  return weight;
}

export function resolveMetaColumnWidths(
  card: Pick<
    VinylCardData,
    | "cardFormat"
    | "personnel"
    | "originalLabel"
    | "originalYear"
    | "originalRegion"
    | "reissueLabel"
    | "reissueYear"
    | "reissueRegion"
    | "catalogNumber"
  >
): { leftRatio: number; rightRatio: number; leftPct: number; rightPct: number } {
  const isCd = card.cardFormat === "cd";
  const originalLine = [
    (card.originalLabel ?? "").trim(),
    (card.originalYear ?? "").trim(),
    (card.originalRegion ?? "").trim(),
  ]
    .filter(Boolean)
    .join(" / ");
  const reissueLine = [
    (card.reissueLabel ?? "").trim(),
    (card.reissueYear ?? "").trim(),
    (card.reissueRegion ?? "").trim(),
  ]
    .filter(Boolean)
    .join(" / ");
  const catalog = (card.catalogNumber ?? "").trim();

  const rightWeight = Math.max(
    originalLine ? estimateWeightedMetaLength(originalLine) + 3 : 0,
    reissueLine ? estimateWeightedMetaLength(reissueLine) + 3 : 0,
    catalog ? estimateWeightedMetaLength(catalog) : 0
  );

  const baseLeft = isCd ? 0.5 : 0.56;
  const threshold = isCd ? 13 : 18;
  const minLeft = isCd ? 0.34 : 0.36;

  let leftRatio = baseLeft;
  if (rightWeight > threshold) {
    leftRatio = Math.max(minLeft, baseLeft - (rightWeight - threshold) * 0.011);
  }

  // If personnel is also multi-line/very long while right side fits comfortably, avoid over-squeezing left
  const personnelLines = (card.personnel ?? "").split(/\r?\n/);
  const maxLeftWeight = Math.max(0, ...personnelLines.map(estimateWeightedMetaLength));
  if (maxLeftWeight > 28 && rightWeight <= 22) {
    leftRatio = Math.max(leftRatio, isCd ? 0.44 : 0.48);
  }

  const leftPct = Number((leftRatio * 100).toFixed(2));
  const rightPct = Number((100 - leftPct).toFixed(2));
  return { leftRatio, rightRatio: 1 - leftRatio, leftPct, rightPct };
}

export function resolveLpTrackDisplayMode(
  card: Pick<VinylCardData, "lpTrackDisplayMode">
): LpTrackDisplayMode {
  return card.lpTrackDisplayMode === "sequential" ? "sequential" : "by-side";
}

export function resolveLpTrackColumns(
  card: Pick<VinylCardData, "lpTrackColumns">,
  _trackCount?: number
): 1 | 2 {
  return card.lpTrackColumns === 1 ? 1 : 2;
}

export function resolveCdTrackDisplayMode(
  card: Pick<VinylCardData, "cdTrackDisplayMode">
): CdTrackDisplayMode {
  return card.cdTrackDisplayMode === "by-disc" ? "by-disc" : "sequential";
}

export function resolveCdTrackColumns(
  card: Pick<VinylCardData, "cdTrackColumns">
): 1 | 2 {
  return card.cdTrackColumns === 1 ? 1 : 2;
}

export interface VinylSideGroup {
  sideLabel: string;
  tracks: string[];
}

export function groupTracksByVinylSide(tracks: string[]): VinylSideGroup[] {
  const cleanTracks = tracks.filter((t) => t.trim().length > 0);
  if (cleanTracks.length === 0) return [];

  const sidePattern =
    /^(?:SIDE\s+([A-F])\b|([A-F])\s*[-:.]?\s*\d+(?:[.\s:\-]|$)|([A-F])\s*面)/i;
  const groups: VinylSideGroup[] = [];
  let hasAnyMarker = false;

  for (const track of cleanTracks) {
    const trimmed = track.trim();
    const match = trimmed.match(sidePattern);
    const letter = (match?.[1] || match?.[2] || match?.[3] || "").toUpperCase();
    if (letter) {
      hasAnyMarker = true;
      const sideLabel = `SIDE ${letter}`;
      const existing = groups.find((g) => g.sideLabel === sideLabel);
      if (existing) {
        existing.tracks.push(track);
      } else {
        groups.push({ sideLabel, tracks: [track] });
      }
    } else if (groups.length > 0) {
      groups[groups.length - 1].tracks.push(track);
    } else {
      groups.push({ sideLabel: "", tracks: [track] });
    }
  }

  if (!hasAnyMarker) {
    return [{ sideLabel: "", tracks: cleanTracks }];
  }
  return groups;
}

export interface CdDiscGroup {
  discLabel: string;
  tracks: string[];
}

export function groupTracksByCdDisc(tracks: string[]): CdDiscGroup[] {
  const cleanTracks = tracks.filter((t) => t.trim().length > 0);
  if (cleanTracks.length === 0) return [];

  const standaloneHeaderPattern =
    /^(?:DISC\s*(\d+)|CD\s*(\d+)|碟\s*(\d+)|第\s*(\d+)\s*碟)\s*[:：\-—.]*$/i;
  const prefixedTrackPattern =
    /^(?:(?:DISC|CD)\s*(\d+)\s*[-:：.]\s*\S+|D(\d+)\s*[-:：.]\s*\d+|(\d+)\s*-\s*\d{1,2}(?:[.\s:：\-]|$))/i;

  const groups: CdDiscGroup[] = [];
  let hasAnyMarker = false;

  const getOrCreateGroup = (discNum: string) => {
    const parsedNum = Number(discNum);
    const discLabel = `DISC ${Number.isFinite(parsedNum) && parsedNum > 0 ? parsedNum : discNum}`;
    let existing = groups.find((g) => g.discLabel === discLabel);
    if (!existing) {
      existing = { discLabel, tracks: [] };
      groups.push(existing);
    }
    return existing;
  };

  for (const track of cleanTracks) {
    const trimmed = track.trim();
    const headerMatch = trimmed.match(standaloneHeaderPattern);
    if (headerMatch) {
      const discNum =
        headerMatch[1] || headerMatch[2] || headerMatch[3] || headerMatch[4] || "";
      if (discNum) {
        hasAnyMarker = true;
        getOrCreateGroup(discNum);
        continue;
      }
    }

    const prefixMatch = trimmed.match(prefixedTrackPattern);
    const prefixNum = prefixMatch?.[1] || prefixMatch?.[2] || prefixMatch?.[3] || "";
    if (prefixNum) {
      hasAnyMarker = true;
      getOrCreateGroup(prefixNum).tracks.push(track);
    } else if (groups.length > 0) {
      groups[groups.length - 1].tracks.push(track);
    } else {
      groups.push({ discLabel: "", tracks: [track] });
    }
  }

  const nonEmptyGroups = groups.filter((g) => g.tracks.length > 0);
  if (!hasAnyMarker) {
    return [{ discLabel: "", tracks: cleanTracks }];
  }
  return nonEmptyGroups;
}

export interface CdDiscEditorBucket {
  discNumber: number;
  lines: string[];
}

const CD_STANDALONE_HEADER_RE =
  /^(?:DISC\s*(\d+)|CD\s*(\d+)|碟\s*(\d+)|第\s*(\d+)\s*碟)\s*[:：\-—.]*$/i;
const CD_PREFIXED_TRACK_RE =
  /^(?:(?:DISC|CD)\s*(\d+)\s*[-:：.]\s*\S+|D(\d+)\s*[-:：.]\s*\d+|(\d+)\s*-\s*\d{1,2}(?:[.\s:：\-]|$))/i;

export function isCdStandaloneDiscHeader(line: string): boolean {
  return CD_STANDALONE_HEADER_RE.test(line.trim());
}

export function parseCdDiscEditorBuckets(tracklist: string[]): CdDiscEditorBucket[] {
  const list = Array.isArray(tracklist) ? tracklist : [];
  const hasStandalone = list.some((t) => CD_STANDALONE_HEADER_RE.test(t.trim()));

  if (hasStandalone) {
    const buckets: CdDiscEditorBucket[] = [];
    for (const line of list) {
      const trimmed = line.trim();
      if (CD_STANDALONE_HEADER_RE.test(trimmed)) {
        buckets.push({ discNumber: buckets.length + 1, lines: [] });
      } else if (buckets.length > 0) {
        buckets[buckets.length - 1].lines.push(line);
      } else if (trimmed.length > 0) {
        buckets.push({ discNumber: 1, lines: [line] });
      }
    }
    return buckets.length > 0 ? buckets : [{ discNumber: 1, lines: [] }];
  }

  const hasPrefixed = list.some((t) => CD_PREFIXED_TRACK_RE.test(t.trim()));
  if (hasPrefixed) {
    const byNum = new Map<number, string[]>();
    const order: number[] = [];
    for (const line of list) {
      const trimmed = line.trim();
      const m = trimmed.match(CD_PREFIXED_TRACK_RE);
      const rawNum = m?.[1] || m?.[2] || m?.[3] || "";
      const num = rawNum ? Number(rawNum) : order[order.length - 1] ?? 1;
      const discNum = Number.isFinite(num) && num > 0 ? num : 1;
      if (!byNum.has(discNum)) {
        byNum.set(discNum, []);
        order.push(discNum);
      }
      byNum.get(discNum)!.push(line);
    }
    if (order.length > 0) {
      return order.map((n, idx) => ({
        discNumber: idx + 1,
        lines: byNum.get(n) ?? [],
      }));
    }
  }

  return [{ discNumber: 1, lines: [...list] }];
}

export function serializeCdDiscEditorBuckets(buckets: CdDiscEditorBucket[]): string[] {
  if (buckets.length <= 1) {
    return buckets[0]?.lines ?? [];
  }
  const out: string[] = [];
  buckets.forEach((b, idx) => {
    out.push(`Disc ${idx + 1}`, ...b.lines);
  });
  return out;
}

export interface VinylCardData {
  id: string;
  genre: string;
  title: string;
  coverUrl: string;
  customBarColor?: string;
  personnel: string;
  originalLabel: string;
  originalYear: string;
  originalRegion: string;
  reissueLabel: string;
  reissueYear: string;
  reissueRegion: string;
  catalogNumber: string;
  purchaseChannel: string;
  purchaseDate: string;
  purchasePrice: string;
  recordGrade?: string;
  showPurchaseFlap: boolean;
  tagline: string;
  editionInfo: string;
  awardsAndReviews: string[];
  tracklist: string[];
  lpTrackDisplayMode?: LpTrackDisplayMode;
  lpTrackColumns?: 1 | 2;
  cdTrackDisplayMode?: CdTrackDisplayMode;
  cdTrackColumns?: 1 | 2;
  musicalCharacteristics: string[];
  coverArtCredit: string;
  coverArtIllustration?: string;
  coverArtPhotography?: string;
  coverArtDesign?: string;
  coverArtNote: string;
  moduleFonts?: Partial<Record<CardTextModuleId, CardFontPresetId>>;
  moduleFontSizes?: Partial<Record<CardTextModuleId, number>>;
  moduleTextAligns?: Partial<Record<CardTextModuleId, CardTextAlign>>;
  paperStock: PaperStock;
  printSize: PrintSize;
  cardFormat?: "lp" | "cd";
  cdPrintSize?: CdPrintSize;
  customLpWidthMm?: number;
  customLpFrontHeightMm?: number;
  customCdWidthMm?: number;
  customCdFrontHeightMm?: number;
  cdFoldMode?: CdFoldMode;
  cdSpineThickness?: number;
  lpSpineThickness?: number;
  spineDisplayMode?: SpineDisplayMode;
  showSpineText?: boolean;
  spineTextColor?: SpineTextColor;
  showCdCover?: boolean;
  showLpCover?: boolean;
  coverRadius?: number;
  cdModuleOrder?: CardTextModuleId[];
  cdHiddenModules?: CardTextModuleId[];
  cdMoreAlbums?: string[];
  lpModuleOrder?: CardTextModuleId[];
  lpHiddenModules?: CardTextModuleId[];
  lpMoreAlbums?: string[];
  moreAlbumsRadius?: number;
  customTextModules?: CustomTextModule[];
  coverShadow: number | CoverShadowStyle;
  showCropMarks: boolean;
  communitySourceId?: string;
  communityFieldSelections?: Partial<Record<CommunityFieldCategory, string[]>>;
  updatedAt: number;
}

export type CommunityFieldCategory =
  | "tagline"
  | "editionInfo"
  | "awards"
  | "characteristics";

export function resolveEffectiveTagline(
  card: Pick<VinylCardData, "tagline" | "communityFieldSelections">
): string {
  const selected = (card.communityFieldSelections?.tagline ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  const custom = (card.tagline ?? "").trim();
  const parts = custom ? [...selected, custom] : selected;
  return parts.join("\n");
}

export function resolveEffectiveEditionInfo(
  card: Pick<VinylCardData, "editionInfo" | "communityFieldSelections">
): string {
  const selected = (card.communityFieldSelections?.editionInfo ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  const custom = (card.editionInfo ?? "").trim();
  const parts = custom ? [...selected, custom] : selected;
  return parts.join("\n\n");
}

export function resolveEffectiveAwards(
  card: Pick<VinylCardData, "awardsAndReviews" | "communityFieldSelections">
): string[] {
  const selected = (card.communityFieldSelections?.awards ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  const custom = (card.awardsAndReviews ?? [])
    .flatMap((item) => item.split(/\r?\n/))
    .map((s) => s.trim())
    .filter(Boolean);
  return [...selected, ...custom];
}

export function resolveEffectiveCharacteristics(
  card: Pick<VinylCardData, "musicalCharacteristics" | "communityFieldSelections">
): string[] {
  const selected = (card.communityFieldSelections?.characteristics ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  const custom = (card.musicalCharacteristics ?? [])
    .flatMap((item) => item.split(/\r?\n/))
    .map((s) => s.trim())
    .filter(Boolean);
  return [...selected, ...custom];
}

export const DEFAULT_CD_MODULE_ORDER: CardTextModuleId[] = [
  "tagline",
  "editionInfo",
  "tracks",
  "awards",
  "characteristics",
  "coverCredit",
  "moreAlbums",
];

export function normalizeCdModuleOrder(
  order?: CardTextModuleId[],
  customModules?: CustomTextModule[]
): CardTextModuleId[] {
  const validBuiltins = new Set<CardTextModuleId>(DEFAULT_CD_MODULE_ORDER);
  const customIds = Array.isArray(customModules)
    ? customModules.map((m) => m.id)
    : undefined;
  const validCustomSet = customIds ? new Set<CardTextModuleId>(customIds) : null;
  const result: CardTextModuleId[] = [];
  if (Array.isArray(order)) {
    for (const id of order) {
      const isValidCustom = isCustomTextModuleId(id)
        ? validCustomSet === null || validCustomSet.has(id)
        : false;
      if ((validBuiltins.has(id) || isValidCustom) && !result.includes(id)) {
        result.push(id);
      }
    }
  }
  for (const id of DEFAULT_CD_MODULE_ORDER) {
    if (!result.includes(id)) {
      if (id === "coverCredit" && result.includes("moreAlbums")) {
        result.splice(result.indexOf("moreAlbums"), 0, id);
      } else {
        result.push(id);
      }
    }
  }
  if (customIds) {
    for (const cid of customIds) {
      if (!result.includes(cid)) {
        result.push(cid);
      }
    }
  }
  return result;
}

export function cdModuleHasContent(
  card: Pick<
    VinylCardData,
    | "tagline"
    | "editionInfo"
    | "tracklist"
    | "awardsAndReviews"
    | "musicalCharacteristics"
    | "coverArtCredit"
    | "coverArtIllustration"
    | "coverArtPhotography"
    | "coverArtDesign"
    | "coverArtNote"
    | "cdMoreAlbums"
    | "communityFieldSelections"
    | "customTextModules"
  >,
  modId: CardTextModuleId
): boolean {
  if (isCustomTextModuleId(modId)) {
    const customMod = resolveCustomTextModule(card, modId);
    return Boolean(
      customMod &&
        (customMod.title.trim().length > 0 || customMod.content.trim().length > 0)
    );
  }
  switch (modId) {
    case "tagline":
      return resolveEffectiveTagline(card).length > 0;
    case "editionInfo":
      return resolveEffectiveEditionInfo(card).length > 0;
    case "tracks":
      return (card.tracklist ?? []).some((t) => t.trim().length > 0);
    case "awards":
      return resolveEffectiveAwards(card).length > 0;
    case "characteristics":
      return resolveEffectiveCharacteristics(card).length > 0;
    case "coverCredit":
      return Boolean(
        resolveCoverArtCreditDisplay(card) || (card.coverArtNote ?? "").trim().length > 0
      );
    case "moreAlbums":
      return (card.cdMoreAlbums ?? []).some((u) => u.trim().length > 0);
    default:
      return false;
  }
}

export function isCdModuleVisible(
  card: Pick<
    VinylCardData,
    | "tagline"
    | "editionInfo"
    | "tracklist"
    | "awardsAndReviews"
    | "musicalCharacteristics"
    | "coverArtCredit"
    | "coverArtIllustration"
    | "coverArtPhotography"
    | "coverArtDesign"
    | "coverArtNote"
    | "cdMoreAlbums"
    | "cdHiddenModules"
    | "communityFieldSelections"
    | "customTextModules"
  >,
  modId: CardTextModuleId
): boolean {
  if (!cdModuleHasContent(card, modId)) return false;
  return !(card.cdHiddenModules ?? []).includes(modId);
}

export const DEFAULT_LP_MODULE_ORDER: CardTextModuleId[] = [
  "tagline",
  "editionInfo",
  "awards",
  "tracks",
  "characteristics",
  "coverCredit",
  "moreAlbums",
];

export function normalizeLpModuleOrder(
  order?: CardTextModuleId[],
  customModules?: CustomTextModule[]
): CardTextModuleId[] {
  const validBuiltins = new Set<CardTextModuleId>(DEFAULT_LP_MODULE_ORDER);
  const customIds = Array.isArray(customModules)
    ? customModules.map((m) => m.id)
    : undefined;
  const validCustomSet = customIds ? new Set<CardTextModuleId>(customIds) : null;
  const result: CardTextModuleId[] = [];
  if (Array.isArray(order)) {
    for (const id of order) {
      const isValidCustom = isCustomTextModuleId(id)
        ? validCustomSet === null || validCustomSet.has(id)
        : false;
      if ((validBuiltins.has(id) || isValidCustom) && !result.includes(id)) {
        result.push(id);
      }
    }
  }
  for (const id of DEFAULT_LP_MODULE_ORDER) {
    if (!result.includes(id)) {
      result.push(id);
    }
  }
  if (customIds) {
    for (const cid of customIds) {
      if (!result.includes(cid)) {
        result.push(cid);
      }
    }
  }
  return result;
}

export function lpModuleHasContent(
  card: Pick<
    VinylCardData,
    | "tagline"
    | "editionInfo"
    | "awardsAndReviews"
    | "tracklist"
    | "musicalCharacteristics"
    | "coverArtCredit"
    | "coverArtIllustration"
    | "coverArtPhotography"
    | "coverArtDesign"
    | "coverArtNote"
    | "lpMoreAlbums"
    | "communityFieldSelections"
    | "customTextModules"
  >,
  modId: CardTextModuleId
): boolean {
  if (isCustomTextModuleId(modId)) {
    const customMod = resolveCustomTextModule(card, modId);
    return Boolean(
      customMod &&
        (customMod.title.trim().length > 0 || customMod.content.trim().length > 0)
    );
  }
  switch (modId) {
    case "tagline":
      return resolveEffectiveTagline(card).length > 0;
    case "editionInfo":
      return resolveEffectiveEditionInfo(card).length > 0;
    case "awards":
      return resolveEffectiveAwards(card).length > 0;
    case "tracks":
      return (card.tracklist ?? []).some((t) => t.trim().length > 0);
    case "characteristics":
      return resolveEffectiveCharacteristics(card).length > 0;
    case "coverCredit":
      return Boolean(
        resolveCoverArtCreditDisplay(card) || (card.coverArtNote ?? "").trim().length > 0
      );
    case "moreAlbums":
      return (card.lpMoreAlbums ?? []).some((u) => u.trim().length > 0);
    default:
      return false;
  }
}

export function isLpModuleVisible(
  card: Pick<
    VinylCardData,
    | "tagline"
    | "editionInfo"
    | "awardsAndReviews"
    | "tracklist"
    | "musicalCharacteristics"
    | "coverArtCredit"
    | "coverArtIllustration"
    | "coverArtPhotography"
    | "coverArtDesign"
    | "coverArtNote"
    | "lpMoreAlbums"
    | "lpHiddenModules"
    | "communityFieldSelections"
    | "customTextModules"
  >,
  modId: CardTextModuleId
): boolean {
  if (!lpModuleHasContent(card, modId)) return false;
  return !(card.lpHiddenModules ?? []).includes(modId);
}

export const DEFAULT_MORE_ALBUMS_RADIUS_PCT = 6;
export const DEFAULT_COVER_RADIUS_PCT = 0;

export function resolveMoreAlbumsRadiusPct(
  card: Pick<VinylCardData, "moreAlbumsRadius">
): number {
  const raw = card.moreAlbumsRadius;
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return DEFAULT_MORE_ALBUMS_RADIUS_PCT;
  }
  return Math.max(0, Math.min(50, Math.round(raw)));
}

export function resolveCoverRadiusPct(
  card: Pick<VinylCardData, "coverRadius">
): number {
  const raw = card.coverRadius;
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return DEFAULT_COVER_RADIUS_PCT;
  }
  return Math.max(0, Math.min(50, Math.round(raw)));
}

export function resolveSpineDisplayMode(
  card: Pick<VinylCardData, "spineDisplayMode">
): SpineDisplayMode {
  return card.spineDisplayMode === "solid" ? "solid" : "classic";
}

export function resolveShowSpineText(
  card: Pick<VinylCardData, "showSpineText">
): boolean {
  return card.showSpineText !== false;
}

export function resolveSpineTextColor(
  card: Pick<VinylCardData, "spineTextColor">
): SpineTextColor {
  return card.spineTextColor === "white" ? "white" : "ink";
}

export function canSpineFitText(
  spineHeightPxPreview: number,
  isCompactCd: boolean
): boolean {
  return spineHeightPxPreview >= (isCompactCd ? 14 : 16);
}

export const PAPER_STOCK_OPTIONS: Record<
  PaperStock,
  { label: string; bgHex: string; inkHex: string; ruleHex: string; subtleRuleHex: string }
> = {
  "crisp-white": {
    label: "典藏纯白",
    bgHex: "#FFFFFF",
    inkHex: "#141414",
    ruleHex: "#141414",
    subtleRuleHex: "#A8A59E",
  },
  "warm-alabaster": {
    label: "暖白道林纸",
    bgHex: "#FAF8F3",
    inkHex: "#161513",
    ruleHex: "#1C1A17",
    subtleRuleHex: "#B5AFA4",
  },
  "vintage-cream": {
    label: "复古棉纸",
    bgHex: "#F3EDE0",
    inkHex: "#1A1815",
    ruleHex: "#1E1B16",
    subtleRuleHex: "#ABA292",
  },
};

export const A4_MAX_HEIGHT_MM = 297;
export const A4_MIN_MARGIN_MM = 5; // 0.5 cm
export const MAX_CARD_TOTAL_HEIGHT_MM = A4_MAX_HEIGHT_MM - A4_MIN_MARGIN_MM; // 292 mm

export const LP_CUSTOM_SIZE_BOUNDS = {
  minWidthMm: 55,
  maxWidthMm: 130,
  minFrontHeightMm: 110,
  defaultWidthMm: 80,
  defaultFrontHeightMm: 188,
} as const;

export const CD_CUSTOM_SIZE_BOUNDS = {
  minWidthMm: 40,
  maxWidthMm: 105,
  minFrontHeightMm: 85,
  defaultWidthMm: 50,
  defaultFrontHeightMm: 124,
} as const;

export function clampCustomCardDimensions(
  isCd: boolean,
  rawWidthMm: number | undefined,
  rawFrontHeightMm: number | undefined,
  spineHeightMm: number
): { widthMm: number; frontHeightMm: number; backHeightMm: number } {
  const bounds = isCd ? CD_CUSTOM_SIZE_BOUNDS : LP_CUSTOM_SIZE_BOUNDS;
  const safeSpine = Math.max(0, Number.isFinite(spineHeightMm) ? spineHeightMm : 0);
  const maxAllowedWidth = Math.min(
    bounds.maxWidthMm,
    Math.max(
      bounds.minWidthMm,
      MAX_CARD_TOTAL_HEIGHT_MM - safeSpine - bounds.minFrontHeightMm
    )
  );
  const wRaw =
    typeof rawWidthMm === "number" && Number.isFinite(rawWidthMm)
      ? rawWidthMm
      : bounds.defaultWidthMm;
  const widthMm = Math.max(
    bounds.minWidthMm,
    Math.min(maxAllowedWidth, Math.round(wRaw * 2) / 2)
  );
  const backHeightMm = widthMm;
  const maxAllowedFront = Math.max(
    bounds.minFrontHeightMm,
    MAX_CARD_TOTAL_HEIGHT_MM - safeSpine - backHeightMm
  );
  const hRaw =
    typeof rawFrontHeightMm === "number" && Number.isFinite(rawFrontHeightMm)
      ? rawFrontHeightMm
      : bounds.defaultFrontHeightMm;
  const frontHeightMm = Math.max(
    bounds.minFrontHeightMm,
    Math.min(maxAllowedFront, Math.round(hRaw * 2) / 2)
  );
  return { widthMm, frontHeightMm, backHeightMm };
}

export const PRINT_SIZE_OPTIONS: Record<
  PrintSize,
  {
    label: string;
    widthMm: number;
    frontHeightMm: number;
    backHeightMm: number;
    fixedHeightMm: number;
    widthPxPreview: number;
    frontHeightPxPreview: number;
    backHeightPxPreview: number;
    heightPxPreview: number;
  }
> = {
  "95x210": {
    label: "80 × 188 mm（标准典藏 · 一体展开 8.0×26.8 cm）",
    widthMm: 80,
    frontHeightMm: 188,
    backHeightMm: 80,
    fixedHeightMm: 188,
    widthPxPreview: 384,
    frontHeightPxPreview: 902,
    backHeightPxPreview: 384,
    heightPxPreview: 902,
  },
  "100x215": {
    label: "75 × 193 mm（窄版书签 · 一体展开 7.5×26.8 cm）",
    widthMm: 75,
    frontHeightMm: 193,
    backHeightMm: 75,
    fixedHeightMm: 193,
    widthPxPreview: 360,
    frontHeightPxPreview: 926,
    backHeightPxPreview: 360,
    heightPxPreview: 926,
  },
  a5: {
    label: "84 × 184 mm（加宽侧标 · 一体展开 8.4×26.8 cm）",
    widthMm: 84,
    frontHeightMm: 184,
    backHeightMm: 84,
    fixedHeightMm: 184,
    widthPxPreview: 403,
    frontHeightPxPreview: 883,
    backHeightPxPreview: 403,
    heightPxPreview: 883,
  },
  custom: {
    label: "自定义尺寸（自由设置主卡宽高 · 适配 A4）",
    widthMm: 80,
    frontHeightMm: 188,
    backHeightMm: 80,
    fixedHeightMm: 188,
    widthPxPreview: 384,
    frontHeightPxPreview: 902,
    backHeightPxPreview: 384,
    heightPxPreview: 902,
  },
};

export const CD_PRINT_SIZE_OPTIONS: Record<
  CdPrintSize,
  {
    label: string;
    widthMm: number;
    frontHeightMm: number;
    backHeightMm: number;
    widthPxPreview: number;
    frontHeightPxPreview: number;
    backHeightPxPreview: number;
  }
> = {
  "cd-50x124": {
    label: "50 × 124 mm（标准 CD 书签卡 · 默认推荐）",
    widthMm: 50,
    frontHeightMm: 124,
    backHeightMm: 50,
    widthPxPreview: 240,
    frontHeightPxPreview: 595,
    backHeightPxPreview: 240,
  },
  "cd-54x124": {
    label: "54 × 124 mm（加高标准 CD 书签卡）",
    widthMm: 54,
    frontHeightMm: 124,
    backHeightMm: 54,
    widthPxPreview: 259,
    frontHeightPxPreview: 595,
    backHeightPxPreview: 259,
  },
  "cd-60x124": {
    label: "60 × 124 mm（宽幅高版 CD 典藏卡）",
    widthMm: 60,
    frontHeightMm: 124,
    backHeightMm: 60,
    widthPxPreview: 288,
    frontHeightPxPreview: 595,
    backHeightPxPreview: 288,
  },
  "cd-54x114": {
    label: "54 × 114 mm（紧凑 CD 迷你卡 · 适配胶盒封面）",
    widthMm: 54,
    frontHeightMm: 114,
    backHeightMm: 54,
    widthPxPreview: 259,
    frontHeightPxPreview: 547,
    backHeightPxPreview: 259,
  },
  "cd-50x110": {
    label: "50 × 110 mm（纤巧书签 CD 卡 · 窄幅精简）",
    widthMm: 50,
    frontHeightMm: 110,
    backHeightMm: 50,
    widthPxPreview: 240,
    frontHeightPxPreview: 528,
    backHeightPxPreview: 240,
  },
  "cd-60x118": {
    label: "60 × 118 mm（加宽 CD 典藏卡 · 可容更多曲目）",
    widthMm: 60,
    frontHeightMm: 118,
    backHeightMm: 60,
    widthPxPreview: 288,
    frontHeightPxPreview: 566,
    backHeightPxPreview: 288,
  },
  custom: {
    label: "自定义尺寸（自由设置主卡宽高 · 适配 A4）",
    widthMm: 50,
    frontHeightMm: 124,
    backHeightMm: 50,
    widthPxPreview: 240,
    frontHeightPxPreview: 595,
    backHeightPxPreview: 240,
  },
};

export const CD_SPINE_PRESETS: Array<{
  thicknessMm: number;
  label: string;
  desc: string;
}> = [
  { thicknessMm: 5, label: "5 mm", desc: "纤薄单碟盒" },
  { thicknessMm: 7, label: "7 mm", desc: "纸质薄卡套" },
  { thicknessMm: 10, label: "10 mm", desc: "标准透明胶盒" },
  { thicknessMm: 12, label: "12 mm", desc: "厚装 DigiPak" },
  { thicknessMm: 24, label: "24 mm", desc: "双碟厚盒" },
];

export const LP_SPINE_PRESETS: Array<{
  thicknessMm: number;
  label: string;
  desc: string;
}> = [
  { thicknessMm: 0, label: "0 mm", desc: "标准单碟对折" },
  { thicknessMm: 5, label: "5 mm", desc: "双碟薄外盒" },
  { thicknessMm: 10, label: "10 mm", desc: "三碟装厚盒" },
  { thicknessMm: 14, label: "14 mm", desc: "四碟套装盒" },
  { thicknessMm: 19, label: "19 mm", desc: "豪华多碟盒" },
];

export function resolveCdSpineThicknessMm(card: Pick<VinylCardData, "cardFormat" | "cdSpineThickness">): number {
  if (card.cardFormat !== "cd") return 0;
  const raw = Number(card.cdSpineThickness ?? 10);
  if (!Number.isFinite(raw)) return 10;
  return Math.max(4, Math.min(28, Math.round(raw * 2) / 2));
}

export function clampLpSpineThicknessMm(val?: number): number {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return 0;
  return Math.max(0, Math.min(19, Math.round(val * 2) / 2));
}

export function resolveLpSpineThicknessMm(
  card: Pick<VinylCardData, "cardFormat" | "lpSpineThickness">
): number {
  if (card.cardFormat === "cd") return 0;
  return clampLpSpineThicknessMm(card.lpSpineThickness);
}

export function getEffectiveCardDimensions(card: VinylCardData): {
  isCd: boolean;
  isTrifold: boolean;
  widthMm: number;
  frontHeightMm: number;
  backHeightMm: number;
  spineHeightMm: number;
  widthPxPreview: number;
  frontHeightPxPreview: number;
  backHeightPxPreview: number;
  spineHeightPxPreview: number;
} {
  if (card.cardFormat === "cd") {
    const spineHeightMm = resolveCdSpineThicknessMm(card);
    const isTrifold = spineHeightMm > 0;
    const spineHeightPxPreview = Math.round(spineHeightMm * 4.8);
    if (card.cdPrintSize === "custom") {
      const customDims = clampCustomCardDimensions(
        true,
        card.customCdWidthMm,
        card.customCdFrontHeightMm,
        spineHeightMm
      );
      return {
        isCd: true,
        isTrifold,
        widthMm: customDims.widthMm,
        frontHeightMm: customDims.frontHeightMm,
        backHeightMm: customDims.backHeightMm,
        spineHeightMm,
        widthPxPreview: Math.round(customDims.widthMm * 4.8),
        frontHeightPxPreview: Math.round(customDims.frontHeightMm * 4.8),
        backHeightPxPreview: Math.round(customDims.backHeightMm * 4.8),
        spineHeightPxPreview,
      };
    }
    const cdSpec =
      CD_PRINT_SIZE_OPTIONS[card.cdPrintSize ?? "cd-50x124"] ??
      CD_PRINT_SIZE_OPTIONS["cd-50x124"];
    return {
      isCd: true,
      isTrifold,
      widthMm: cdSpec.widthMm,
      frontHeightMm: cdSpec.frontHeightMm,
      backHeightMm: cdSpec.backHeightMm,
      spineHeightMm,
      widthPxPreview: cdSpec.widthPxPreview,
      frontHeightPxPreview: cdSpec.frontHeightPxPreview,
      backHeightPxPreview: cdSpec.backHeightPxPreview,
      spineHeightPxPreview,
    };
  }

  const spineHeightMm = resolveLpSpineThicknessMm(card);
  const isTrifold = spineHeightMm > 0;
  const spineHeightPxPreview = Math.round(spineHeightMm * 4.8);
  if (card.printSize === "custom") {
    const customDims = clampCustomCardDimensions(
      false,
      card.customLpWidthMm,
      card.customLpFrontHeightMm,
      spineHeightMm
    );
    return {
      isCd: false,
      isTrifold,
      widthMm: customDims.widthMm,
      frontHeightMm: customDims.frontHeightMm,
      backHeightMm: customDims.backHeightMm,
      spineHeightMm,
      widthPxPreview: Math.round(customDims.widthMm * 4.8),
      frontHeightPxPreview: Math.round(customDims.frontHeightMm * 4.8),
      backHeightPxPreview: Math.round(customDims.backHeightMm * 4.8),
      spineHeightPxPreview,
    };
  }
  const lpSpec = PRINT_SIZE_OPTIONS[card.printSize] ?? PRINT_SIZE_OPTIONS["95x210"];
  return {
    isCd: false,
    isTrifold,
    widthMm: lpSpec.widthMm,
    frontHeightMm: lpSpec.frontHeightMm,
    backHeightMm: lpSpec.backHeightMm,
    spineHeightMm,
    widthPxPreview: lpSpec.widthPxPreview,
    frontHeightPxPreview: lpSpec.frontHeightPxPreview,
    backHeightPxPreview: lpSpec.backHeightPxPreview,
    spineHeightPxPreview,
  };
}

export function resolveCoverShadowStrength(val?: number | CoverShadowStyle): number {
  if (typeof val === "number" && Number.isFinite(val)) {
    return Math.max(0, Math.min(100, Math.round(val)));
  }
  if (val === "soft") return 45;
  if (val === "deep") return 85;
  return 0;
}

export function getCoverShadowSpec(val?: number | CoverShadowStyle): {
  strength: number;
  cssBoxShadow: string;
  blur1: number;
  alpha1: number;
  offsetY2: number;
  blur2: number;
  alpha2: number;
} {
  const strength = resolveCoverShadowStrength(val);
  if (strength <= 0) {
    return {
      strength: 0,
      cssBoxShadow: "none",
      blur1: 0,
      alpha1: 0,
      offsetY2: 0,
      blur2: 0,
      alpha2: 0,
    };
  }
  const t = strength / 100;
  const blur1 = Number((4 + t * 22).toFixed(2));
  const alpha1 = Number((0.08 + t * 0.34).toFixed(3));
  const offsetY2 = Number((1 + t * 7).toFixed(2));
  const blur2 = Number((2 + t * 16).toFixed(2));
  const alpha2 = Number((0.05 + t * 0.24).toFixed(3));
  return {
    strength,
    cssBoxShadow: `0 0 ${blur1}px rgba(20, 18, 15, ${alpha1}), 0 ${offsetY2}px ${blur2}px rgba(20, 18, 15, ${alpha2})`,
    blur1,
    alpha1,
    offsetY2,
    blur2,
    alpha2,
  };
}

export function formatCoverArtCreditParts(fields: {
  illustration?: string;
  photography?: string;
  design?: string;
}): string {
  const parts: string[] = [];
  if (fields.illustration?.trim()) {
    parts.push(`封面绘画: ${fields.illustration.trim()}`);
  }
  if (fields.photography?.trim()) {
    parts.push(`封面摄影: ${fields.photography.trim()}`);
  }
  if (fields.design?.trim()) {
    parts.push(`封面设计: ${fields.design.trim()}`);
  }
  return parts.join("   ");
}

export function parseLegacyCoverArtCredit(raw?: string): {
  illustration: string;
  photography: string;
  design: string;
  matched: boolean;
} {
  const text = (raw ?? "").trim().replace(/^\*/, "");
  if (!text) {
    return { illustration: "", photography: "", design: "", matched: false };
  }
  const illuMatch = text.match(/封面绘画[:：]\s*([\s\S]*?)(?=\s{2,}(?:封面摄影|封面设计|摄制监修)[:：]|$)/);
  const photoMatch = text.match(/(?:封面摄影|摄制监修)[:：]\s*([\s\S]*?)(?=\s{2,}(?:封面绘画|封面设计)[:：]|$)/);
  const designMatch = text.match(/封面设计[:：]\s*([\s\S]*?)(?=\s{2,}(?:封面绘画|封面摄影|摄制监修)[:：]|$)/);
  const matched = Boolean(illuMatch || photoMatch || designMatch);
  return {
    illustration: illuMatch?.[1]?.trim() ?? "",
    photography: photoMatch?.[1]?.trim() ?? "",
    design: designMatch?.[1]?.trim() ?? "",
    matched,
  };
}

export function resolveCoverArtCreditDisplay(
  card: Pick<
    VinylCardData,
    | "coverArtCredit"
    | "coverArtIllustration"
    | "coverArtPhotography"
    | "coverArtDesign"
  >
): string {
  const hasStructured =
    card.coverArtIllustration !== undefined ||
    card.coverArtPhotography !== undefined ||
    card.coverArtDesign !== undefined;
  if (hasStructured) {
    const formatted = formatCoverArtCreditParts({
      illustration: card.coverArtIllustration,
      photography: card.coverArtPhotography,
      design: card.coverArtDesign,
    });
    if (formatted) return formatted;
    if (
      (card.coverArtIllustration ?? "") === "" &&
      (card.coverArtPhotography ?? "") === "" &&
      (card.coverArtDesign ?? "") === ""
    ) {
      return "";
    }
  }
  return (card.coverArtCredit ?? "").trim();
}

const rawAdventure = adventureArchive.card as VinylCardData;

export const ADVENTURE_PRESET: VinylCardData = {
  ...rawAdventure,
  id: "preset-adventure",
  paperStock: rawAdventure.paperStock as PaperStock,
  printSize: rawAdventure.printSize as PrintSize,
  cardFormat: "lp",
  cdSpineThickness: 10,
  lpSpineThickness: 0,
  spineDisplayMode: "classic",
  showSpineText: true,
  spineTextColor: "ink",
  showLpCover: true,
  coverRadius: DEFAULT_COVER_RADIUS_PCT,
  moduleFonts: (rawAdventure.moduleFonts ?? {}) as Partial<
    Record<CardTextModuleId, CardFontPresetId>
  >,
  moduleTextAligns: (rawAdventure.moduleTextAligns ?? {}) as Partial<
    Record<CardTextModuleId, CardTextAlign>
  >,
};

export const BLANK_CARD: VinylCardData = {
  id: "custom-blank",
  genre: "Genre / Style",
  title: "Album Title",
  coverUrl: "",
  customBarColor: "",
  personnel: "Artist / Musician 1 / Musician 2",
  originalLabel: "Original Label",
  originalYear: "1970",
  originalRegion: "JP",
  reissueLabel: "",
  reissueYear: "",
  reissueRegion: "",
  catalogNumber: "CAT-001",
  purchaseChannel: "",
  purchaseDate: "",
  purchasePrice: "",
  showPurchaseFlap: true,
  tagline: "用一句话概括这张唱片最具代表性的听感与历史地位。",
  editionInfo: "在此填写唱片的压片版本、母带重刻工艺或装帧特点。",
  awardsAndReviews: ["媒体或榜单评价: 评分与简短引语"],
  tracklist: ["A1. 曲目名称", "A2. 曲目名称"],
  lpTrackDisplayMode: "by-side",
  lpTrackColumns: 2,
  musicalCharacteristics: [
    "在此撰写专辑的创作背景、录音阵容及曲风特点。",
  ],
  coverArtIllustration: "",
  coverArtPhotography: "摄影师",
  coverArtDesign: "设计师",
  coverArtCredit: "封面摄影: 摄影师   封面设计: 设计师",
  coverArtNote: "在此记录专辑封面视觉概念或背后的艺术故事。",
  paperStock: "crisp-white",
  printSize: "95x210",
  cardFormat: "lp",
  cdSpineThickness: 10,
  lpSpineThickness: 0,
  spineDisplayMode: "classic",
  showSpineText: true,
  spineTextColor: "ink",
  showLpCover: true,
  coverRadius: DEFAULT_COVER_RADIUS_PCT,
  lpModuleOrder: [...DEFAULT_LP_MODULE_ORDER],
  lpHiddenModules: [],
  lpMoreAlbums: [],
  customTextModules: [],
  moreAlbumsRadius: DEFAULT_MORE_ALBUMS_RADIUS_PCT,
  coverShadow: 0,
  showCropMarks: false,
  updatedAt: Date.now(),
};

export const BLANK_CD_CARD: VinylCardData = {
  id: "custom-cd-blank",
  genre: "Genre / Style",
  title: "CD Album Title",
  coverUrl: "",
  customBarColor: "",
  personnel: "Artist / Performer",
  originalLabel: "Label",
  originalYear: "2001",
  originalRegion: "JP",
  reissueLabel: "",
  reissueYear: "",
  reissueRegion: "",
  catalogNumber: "CD-001",
  purchaseChannel: "",
  purchaseDate: "",
  purchasePrice: "",
  showPurchaseFlap: true,
  tagline: "",
  editionInfo: "首版 CD ·  jewel case 装帧",
  awardsAndReviews: [],
  tracklist: ["1. Track One", "2. Track Two", "3. Track Three", "4. Track Four"],
  cdTrackDisplayMode: "sequential",
  cdTrackColumns: 2,
  musicalCharacteristics: [],
  coverArtIllustration: "",
  coverArtPhotography: "",
  coverArtDesign: "",
  coverArtCredit: "",
  coverArtNote: "",
  paperStock: "crisp-white",
  printSize: "95x210",
  cardFormat: "cd",
  cdPrintSize: "cd-50x124",
  cdFoldMode: "trifold",
  cdSpineThickness: 10,
  lpSpineThickness: 0,
  spineDisplayMode: "classic",
  showSpineText: true,
  spineTextColor: "ink",
  showCdCover: true,
  showLpCover: true,
  coverRadius: DEFAULT_COVER_RADIUS_PCT,
  cdModuleOrder: [
    "tagline",
    "editionInfo",
    "tracks",
    "awards",
    "characteristics",
    "coverCredit",
    "moreAlbums",
  ],
  cdHiddenModules: [],
  cdMoreAlbums: [],
  customTextModules: [],
  moreAlbumsRadius: DEFAULT_MORE_ALBUMS_RADIUS_PCT,
  coverShadow: 0,
  showCropMarks: false,
  updatedAt: Date.now(),
};

function filterOutCustomRecordKeys<T>(
  record?: Partial<Record<CardTextModuleId, T>>
): Partial<Record<CardTextModuleId, T>> | undefined {
  if (!record || typeof record !== "object") return record;
  const cleaned: Partial<Record<CardTextModuleId, T>> = {};
  for (const [k, v] of Object.entries(record)) {
    if (!isCustomTextModuleId(k)) {
      cleaned[k as BuiltinCardTextModuleId] = v as T;
    }
  }
  return cleaned;
}

/**
 * Strips per-user private fields (purchase details, condition grade & custom text modules)
 * and heavy image arrays (more albums) before storing or displaying a card in
 * the shared community gallery or moderation queue.
 */
export function stripCardForCommunity(card: VinylCardData): VinylCardData {
  return {
    ...card,
    purchaseChannel: "",
    purchaseDate: "",
    purchasePrice: "",
    recordGrade: "",
    cdMoreAlbums: [],
    lpMoreAlbums: [],
    customTextModules: undefined,
    cdModuleOrder: card.cdModuleOrder
      ? card.cdModuleOrder.filter((id) => !isCustomTextModuleId(id))
      : card.cdModuleOrder,
    lpModuleOrder: card.lpModuleOrder
      ? card.lpModuleOrder.filter((id) => !isCustomTextModuleId(id))
      : card.lpModuleOrder,
    cdHiddenModules: card.cdHiddenModules
      ? card.cdHiddenModules.filter((id) => !isCustomTextModuleId(id))
      : card.cdHiddenModules,
    lpHiddenModules: card.lpHiddenModules
      ? card.lpHiddenModules.filter((id) => !isCustomTextModuleId(id))
      : card.lpHiddenModules,
    moduleFonts: filterOutCustomRecordKeys(card.moduleFonts),
    moduleFontSizes: filterOutCustomRecordKeys(card.moduleFontSizes),
    moduleTextAligns: filterOutCustomRecordKeys(card.moduleTextAligns),
    communityFieldSelections: undefined,
    communitySourceId: undefined,
  };
}

