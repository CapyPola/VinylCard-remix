import adventureArchive from "../data/adventurePreset.json";

export type PaperStock = "crisp-white" | "warm-alabaster" | "vintage-cream";
export type PrintSize = "95x210" | "100x215" | "a5";
export type CoverShadowStyle = "none" | "soft" | "deep";

export type CardTextModuleId =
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
  | "backPurchase";

export type CardFontPresetId =
  | "default"
  | "serif"
  | "editorial"
  | "system-sans"
  | "mono";

export const CARD_TEXT_MODULE_LABELS: Record<CardTextModuleId, string> = {
  genre: "顶部流派",
  title: "专辑标题",
  personnel: "艺人 / 阵容",
  editionMeta: "版次与编号",
  tagline: "加粗导语",
  editionInfo: "版本信息",
  awards: "奖项 / 评价",
  tracks: "曲目列表",
  characteristics: "音乐特性",
  coverCredit: "封面注释",
  backPurchase: "背面购入记录",
};

export const CARD_FONT_OPTIONS: Array<{
  value: CardFontPresetId;
  label: string;
  description: string;
  fontFamily: string;
}> = [
  {
    value: "default",
    label: "默认黑体 (Plus Jakarta / 思源黑体)",
    description: "现代清晰唱片档案标准排版",
    fontFamily: '"Plus Jakarta Sans", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
  },
  {
    value: "serif",
    label: "典藏宋体 (Fraunces / 思源宋体)",
    description: "温润典雅的人文衬线书卷气质",
    fontFamily: '"Fraunces", "Noto Serif SC", "Songti SC", "SimSun", Georgia, serif',
  },
  {
    value: "editorial",
    label: "杂志展示衬线 (Playfair / 宋体)",
    description: "高对比古典唱片内页杂志风格",
    fontFamily: '"Playfair Display", "Noto Serif SC", "Songti SC", Georgia, serif',
  },
  {
    value: "system-sans",
    label: "极简无衬线 (SF Pro / 苹方)",
    description: "原生系统紧凑中性几何黑体",
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", sans-serif',
  },
  {
    value: "mono",
    label: "等宽档案体 (JetBrains Mono)",
    description: "适合编目编号、日期与曲目对齐",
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
  showPurchaseFlap: boolean;
  tagline: string;
  editionInfo: string;
  awardsAndReviews: string[];
  tracklist: string[];
  musicalCharacteristics: string[];
  coverArtCredit: string;
  coverArtIllustration?: string;
  coverArtPhotography?: string;
  coverArtDesign?: string;
  coverArtNote: string;
  moduleFonts?: Partial<Record<CardTextModuleId, CardFontPresetId>>;
  paperStock: PaperStock;
  printSize: PrintSize;
  cardFormat?: "lp" | "cd";
  cdSpineThickness?: number;
  coverShadow: number | CoverShadowStyle;
  showCropMarks: boolean;
  updatedAt: number;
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
};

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
  moduleFonts: (rawAdventure.moduleFonts ?? {}) as Partial<
    Record<CardTextModuleId, CardFontPresetId>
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
  coverShadow: 0,
  showCropMarks: false,
  updatedAt: Date.now(),
};
