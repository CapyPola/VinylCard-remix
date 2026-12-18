import {
  clampLpSpineThicknessMm,
  normalizeCdModuleOrder,
  normalizeLpModuleOrder,
  parseLegacyCoverArtCredit,
  resolveCoverRadiusPct,
  resolveCoverShadowStrength,
  resolveMoreAlbumsRadiusPct,
  resolveShowSpineText,
  resolveSpineDisplayMode,
  resolveSpineTextColor,
  sanitizeCustomTextModules,
  type CardTextAlign,
  type CardTextModuleId,
  type VinylCardData,
} from "../types/card";
import { resolveDisplayCoverUrl } from "../components/VinylCard";

export interface SleeveNoteCardArchiveFile {
  format: "sleevenote-archive";
  version: 1;
  exportedAt: string;
  mode: "single" | "library";
  card?: VinylCardData;
  cards?: VinylCardData[];
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to read image data"));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("FileReader error"));
    reader.readAsDataURL(blob);
  });
}

async function resolvePortableCoverUrl(coverUrl: string): Promise<string> {
  const trimmed = (coverUrl ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("data:")) return trimmed;

  try {
    const fetchUrl = trimmed.startsWith("blob:")
      ? trimmed
      : resolveDisplayCoverUrl(trimmed);
    let resp: Response | null = null;
    try {
      resp = await fetch(fetchUrl);
    } catch {
      resp = null;
    }
    if ((!resp || !resp.ok) && /^https?:\/\//i.test(fetchUrl)) {
      resp = await fetch(`/api/image-proxy?url=${encodeURIComponent(fetchUrl)}`);
    }
    if (resp && resp.ok) {
      const contentType = resp.headers.get("content-type") || "";
      if (contentType.startsWith("image/") || trimmed.startsWith("blob:")) {
        const blob = await resp.blob();
        if (blob.size > 0 && blob.size <= 12 * 1024 * 1024) {
          return await blobToDataUrl(blob);
        }
      }
    }
  } catch {
    // Fallback to keeping original URL when offline or unreachable
  }

  return trimmed.startsWith("blob:") ? "" : trimmed;
}

export async function buildSingleCardArchiveBlob(
  card: VinylCardData
): Promise<Blob> {
  const portableCoverUrl = await resolvePortableCoverUrl(card.coverUrl);
  const payload: SleeveNoteCardArchiveFile = {
    format: "sleevenote-archive",
    version: 1,
    exportedAt: new Date().toISOString(),
    mode: "single",
    card: {
      ...card,
      coverUrl: portableCoverUrl,
    },
  };
  return new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
}

export async function buildLibraryArchiveBlob(
  cards: VinylCardData[]
): Promise<Blob> {
  const portableCards = await Promise.all(
    cards.map(async (c) => ({
      ...c,
      coverUrl: await resolvePortableCoverUrl(c.coverUrl),
    }))
  );
  const payload: SleeveNoteCardArchiveFile = {
    format: "sleevenote-archive",
    version: 1,
    exportedAt: new Date().toISOString(),
    mode: "library",
    cards: portableCards,
  };
  return new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8",
  });
}

function sanitizeImportedCard(raw: Partial<VinylCardData>): VinylCardData {
  const parsedCredit = parseLegacyCoverArtCredit(raw.coverArtCredit);
  const hasStructuredCredit =
    raw.coverArtIllustration !== undefined ||
    raw.coverArtPhotography !== undefined ||
    raw.coverArtDesign !== undefined;

  return {
    id:
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim()
        : `imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    genre: typeof raw.genre === "string" ? raw.genre : "Genre / Style",
    title: typeof raw.title === "string" ? raw.title : "Untitled Album",
    coverUrl: typeof raw.coverUrl === "string" ? raw.coverUrl : "",
    customBarColor: typeof raw.customBarColor === "string" ? raw.customBarColor : "",
    personnel: typeof raw.personnel === "string" ? raw.personnel : "",
    originalLabel: typeof raw.originalLabel === "string" ? raw.originalLabel : "",
    originalYear: typeof raw.originalYear === "string" ? raw.originalYear : "",
    originalRegion:
      typeof raw.originalRegion === "string" ? raw.originalRegion : "JP",
    reissueLabel: typeof raw.reissueLabel === "string" ? raw.reissueLabel : "",
    reissueYear: typeof raw.reissueYear === "string" ? raw.reissueYear : "",
    reissueRegion: typeof raw.reissueRegion === "string" ? raw.reissueRegion : "",
    catalogNumber: typeof raw.catalogNumber === "string" ? raw.catalogNumber : "",
    purchaseChannel:
      typeof raw.purchaseChannel === "string" ? raw.purchaseChannel : "",
    purchaseDate: typeof raw.purchaseDate === "string" ? raw.purchaseDate : "",
    purchasePrice: typeof raw.purchasePrice === "string" ? raw.purchasePrice : "",
    recordGrade: typeof raw.recordGrade === "string" ? raw.recordGrade : "",
    showPurchaseFlap: raw.showPurchaseFlap ?? true,
    tagline: typeof raw.tagline === "string" ? raw.tagline : "",
    editionInfo: typeof raw.editionInfo === "string" ? raw.editionInfo : "",
    awardsAndReviews: Array.isArray(raw.awardsAndReviews)
      ? raw.awardsAndReviews.map(String)
      : [],
    tracklist: Array.isArray(raw.tracklist) ? raw.tracklist.map(String) : [],
    lpTrackDisplayMode: raw.lpTrackDisplayMode === "sequential" ? "sequential" : "by-side",
    lpTrackColumns:
      raw.lpTrackColumns === 1 || raw.lpTrackColumns === 2
        ? raw.lpTrackColumns
        : undefined,
    cdTrackDisplayMode: raw.cdTrackDisplayMode === "by-disc" ? "by-disc" : "sequential",
    cdTrackColumns:
      raw.cdTrackColumns === 1 || raw.cdTrackColumns === 2
        ? raw.cdTrackColumns
        : undefined,
    musicalCharacteristics: Array.isArray(raw.musicalCharacteristics)
      ? raw.musicalCharacteristics.map(String)
      : [],
    coverArtCredit:
      typeof raw.coverArtCredit === "string" ? raw.coverArtCredit : "",
    coverArtIllustration: hasStructuredCredit
      ? raw.coverArtIllustration ?? ""
      : parsedCredit.matched
        ? parsedCredit.illustration
        : "",
    coverArtPhotography: hasStructuredCredit
      ? raw.coverArtPhotography ?? ""
      : parsedCredit.matched
        ? parsedCredit.photography
        : "",
    coverArtDesign: hasStructuredCredit
      ? raw.coverArtDesign ?? ""
      : parsedCredit.matched
        ? parsedCredit.design
        : (raw.coverArtCredit ?? "").replace(/^\*/, "").trim(),
    coverArtNote: typeof raw.coverArtNote === "string" ? raw.coverArtNote : "",
    paperStock:
      raw.paperStock === "warm-alabaster" || raw.paperStock === "vintage-cream"
        ? raw.paperStock
        : "crisp-white",
    printSize:
      raw.printSize === "100x215" ||
      raw.printSize === "a5" ||
      raw.printSize === "custom"
        ? raw.printSize
        : "95x210",
    cardFormat: raw.cardFormat === "cd" ? "cd" : "lp",
    cdPrintSize:
      raw.cdPrintSize === "cd-50x124" ||
      raw.cdPrintSize === "cd-54x124" ||
      raw.cdPrintSize === "cd-60x124" ||
      raw.cdPrintSize === "cd-54x114" ||
      raw.cdPrintSize === "cd-50x110" ||
      raw.cdPrintSize === "cd-60x118" ||
      raw.cdPrintSize === "custom"
        ? raw.cdPrintSize
        : "cd-50x124",
    customLpWidthMm:
      typeof raw.customLpWidthMm === "number" && Number.isFinite(raw.customLpWidthMm)
        ? raw.customLpWidthMm
        : undefined,
    customLpFrontHeightMm:
      typeof raw.customLpFrontHeightMm === "number" && Number.isFinite(raw.customLpFrontHeightMm)
        ? raw.customLpFrontHeightMm
        : undefined,
    customCdWidthMm:
      typeof raw.customCdWidthMm === "number" && Number.isFinite(raw.customCdWidthMm)
        ? raw.customCdWidthMm
        : undefined,
    customCdFrontHeightMm:
      typeof raw.customCdFrontHeightMm === "number" && Number.isFinite(raw.customCdFrontHeightMm)
        ? raw.customCdFrontHeightMm
        : undefined,
    cdFoldMode: "trifold",
    cdSpineThickness:
      typeof raw.cdSpineThickness === "number" && Number.isFinite(raw.cdSpineThickness)
        ? Math.max(4, Math.min(28, raw.cdSpineThickness))
        : 10,
    lpSpineThickness: clampLpSpineThicknessMm(raw.lpSpineThickness),
    spineDisplayMode: resolveSpineDisplayMode(raw),
    showSpineText: resolveShowSpineText(raw),
    spineTextColor: resolveSpineTextColor(raw),
    showCdCover: raw.showCdCover ?? true,
    showLpCover: raw.showLpCover ?? true,
    coverRadius: resolveCoverRadiusPct(raw),
    ...((): Partial<VinylCardData> => {
      const customTextModules = sanitizeCustomTextModules(raw.customTextModules);
      return {
        customTextModules,
        cdModuleOrder: normalizeCdModuleOrder(
          raw.cdModuleOrder as CardTextModuleId[] | undefined,
          customTextModules
        ),
        cdHiddenModules: Array.isArray(raw.cdHiddenModules)
          ? (raw.cdHiddenModules as CardTextModuleId[])
          : [],
        cdMoreAlbums: Array.isArray(raw.cdMoreAlbums) ? raw.cdMoreAlbums.map(String) : [],
        lpModuleOrder: normalizeLpModuleOrder(
          raw.lpModuleOrder as CardTextModuleId[] | undefined,
          customTextModules
        ),
        lpHiddenModules: Array.isArray(raw.lpHiddenModules)
          ? (raw.lpHiddenModules as CardTextModuleId[])
          : [],
        lpMoreAlbums: Array.isArray(raw.lpMoreAlbums) ? raw.lpMoreAlbums.map(String) : [],
      };
    })(),
    moreAlbumsRadius: resolveMoreAlbumsRadiusPct(raw),
    moduleFonts:
      raw.moduleFonts && typeof raw.moduleFonts === "object"
        ? raw.moduleFonts
        : {},
    moduleFontSizes:
      raw.moduleFontSizes && typeof raw.moduleFontSizes === "object"
        ? raw.moduleFontSizes
        : {},
    moduleTextAligns:
      raw.moduleTextAligns && typeof raw.moduleTextAligns === "object"
        ? Object.fromEntries(
            Object.entries(raw.moduleTextAligns).filter(
              ([, v]) => v === "left" || v === "center" || v === "right" || v === "justify"
            )
          ) as Partial<Record<CardTextModuleId, CardTextAlign>>
        : {},
    coverShadow: resolveCoverShadowStrength(raw.coverShadow),
    showCropMarks: Boolean(raw.showCropMarks),
    updatedAt: Date.now(),
  };
}

export function parseImportedArchiveJson(jsonText: string): {
  cards: VinylCardData[];
  mode: "single" | "library";
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("档案文件格式无效，请选择正确的 JSON 档案文件");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("档案文件内容为空或格式不正确");
  }

  const obj = parsed as Partial<SleeveNoteCardArchiveFile> & Partial<VinylCardData>;

  if (obj.format === "sleevenote-archive") {
    if (obj.mode === "library" && Array.isArray(obj.cards) && obj.cards.length > 0) {
      return {
        mode: "library",
        cards: obj.cards.map((c) => sanitizeImportedCard(c)),
      };
    }
    if (obj.card && typeof obj.card === "object") {
      return {
        mode: "single",
        cards: [sanitizeImportedCard(obj.card)],
      };
    }
    if (Array.isArray(obj.cards) && obj.cards.length > 0) {
      return {
        mode: obj.cards.length > 1 ? "library" : "single",
        cards: obj.cards.map((c) => sanitizeImportedCard(c)),
      };
    }
  }

  // Fallback: raw array of cards or raw single VinylCardData JSON
  if (Array.isArray(parsed)) {
    const valid = parsed.filter((x) => x && typeof x === "object") as Partial<VinylCardData>[];
    if (valid.length === 0) throw new Error("未在文件中找到有效的卡片数据");
    return {
      mode: valid.length > 1 ? "library" : "single",
      cards: valid.map(sanitizeImportedCard),
    };
  }

  if ("title" in obj || "personnel" in obj || "tracklist" in obj || "coverUrl" in obj) {
    return {
      mode: "single",
      cards: [sanitizeImportedCard(obj)],
    };
  }

  throw new Error("未能识别该档案文件格式，请确认由 SleeveNote 导出");
}
