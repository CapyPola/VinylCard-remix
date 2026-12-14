export const COVER_NO_COMPRESS_MAX_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
export const COVER_WARN_MIN_BYTES = 3 * 1024 * 1024; // 3 MB
export const MORE_ALBUMS_MAX_DIMENSION = 800; // 800 x 800 px
export const AVATAR_OUTPUT_SIZE = 256; // 256 x 256 px

export const ALLOWED_RASTER_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export interface ProcessedCoverResult {
  dataUrl: string;
  originalBytes: number;
  finalBytes: number;
  compressed: boolean;
  warnedOver3Mb: boolean;
  mimeType: string;
  uploadedUrl?: string;
}

export interface ProcessedImageResult {
  dataUrl: string;
  originalBytes: number;
  finalBytes: number;
  compressed: boolean;
  mimeType: string;
  uploadedUrl?: string;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx < 0) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("读取图片失败"));
      }
    };
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("图片解码失败，请确认文件未损坏"));
    img.src = dataUrl;
  });
}

function canvasToBestDataUrl(
  canvas: HTMLCanvasElement,
  quality: number
): { dataUrl: string; mimeType: string } {
  const webp = canvas.toDataURL("image/webp", quality);
  if (webp.startsWith("data:image/webp")) {
    return { dataUrl: webp, mimeType: "image/webp" };
  }
  const jpeg = canvas.toDataURL("image/jpeg", quality);
  return { dataUrl: jpeg, mimeType: "image/jpeg" };
}

function validateRasterImageFile(file: File): void {
  const mime = (file.type || "").toLowerCase();
  if (!ALLOWED_RASTER_MIME_TYPES.has(mime)) {
    throw new Error("仅支持 JPG、PNG、WebP 或 GIF 位图文件（不支持 SVG 等格式）");
  }
}

/**
 * Album cover tiered compression:
 * - <= 1.5 MB: keep original untouched (no compression, lossless)
 * - > 1.5 MB: automatically compress to <= 1.5 MB
 * - > 3.0 MB: flag warnedOver3Mb = true so UI alerts the user
 */
export async function processCoverUploadFile(
  file: File
): Promise<ProcessedCoverResult> {
  validateRasterImageFile(file);
  const originalBytes = file.size;
  const warnedOver3Mb = originalBytes > COVER_WARN_MIN_BYTES;
  const rawDataUrl = await readFileAsDataUrl(file);

  if (originalBytes <= COVER_NO_COMPRESS_MAX_BYTES) {
    return {
      dataUrl: rawDataUrl,
      originalBytes,
      finalBytes: originalBytes,
      compressed: false,
      warnedOver3Mb: false,
      mimeType: file.type.toLowerCase(),
    };
  }

  const img = await loadImageFromDataUrl(rawDataUrl);
  const naturalW = img.naturalWidth || img.width || 1;
  const naturalH = img.naturalHeight || img.height || 1;

  const targetMaxBytes = COVER_NO_COMPRESS_MAX_BYTES;
  const dimensionSteps = [
    Math.max(naturalW, naturalH),
    2400,
    2000,
    1600,
    1400,
    1200,
  ].filter((dim, idx, arr) => dim <= Math.max(naturalW, naturalH) && arr.indexOf(dim) === idx);
  if (dimensionSteps.length === 0) dimensionSteps.push(Math.max(naturalW, naturalH));

  const qualitySteps = [0.92, 0.86, 0.8, 0.74, 0.68, 0.62, 0.56];

  let bestUrl = rawDataUrl;
  let bestBytes = estimateDataUrlBytes(rawDataUrl);
  let bestMime = file.type.toLowerCase();

  for (const maxSide of dimensionSteps) {
    const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
    const drawW = Math.max(1, Math.round(naturalW * scale));
    const drawH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = drawW;
    canvas.height = drawH;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, drawW, drawH);

    for (const q of qualitySteps) {
      const candidate = canvasToBestDataUrl(canvas, q);
      const sizeBytes = estimateDataUrlBytes(candidate.dataUrl);
      if (sizeBytes < bestBytes) {
        bestUrl = candidate.dataUrl;
        bestBytes = sizeBytes;
        bestMime = candidate.mimeType;
      }
      if (sizeBytes <= targetMaxBytes) {
        return {
          dataUrl: candidate.dataUrl,
          originalBytes,
          finalBytes: sizeBytes,
          compressed: true,
          warnedOver3Mb,
          mimeType: candidate.mimeType,
        };
      }
    }
  }

  return {
    dataUrl: bestUrl,
    originalBytes,
    finalBytes: bestBytes,
    compressed: true,
    warnedOver3Mb,
    mimeType: bestMime,
  };
}

/**
 * More Albums grid local uploads:
 * Always center-cropped / resized to at most 800 x 800 px WebP (JPEG fallback).
 */
export async function processMoreAlbumUploadFile(
  file: File
): Promise<ProcessedImageResult> {
  validateRasterImageFile(file);
  const originalBytes = file.size;
  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageFromDataUrl(rawDataUrl);

  const naturalW = img.naturalWidth || img.width || 1;
  const naturalH = img.naturalHeight || img.height || 1;
  const srcSide = Math.min(naturalW, naturalH);
  const sx = Math.floor((naturalW - srcSide) / 2);
  const sy = Math.floor((naturalH - srcSide) / 2);
  const outSide = Math.min(MORE_ALBUMS_MAX_DIMENSION, srcSide);

  const canvas = document.createElement("canvas");
  canvas.width = outSide;
  canvas.height = outSide;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("无法创建图片画布");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, srcSide, srcSide, 0, 0, outSide, outSide);

  const out = canvasToBestDataUrl(canvas, 0.82);
  return {
    dataUrl: out.dataUrl,
    originalBytes,
    finalBytes: estimateDataUrlBytes(out.dataUrl),
    compressed: true,
    mimeType: out.mimeType,
  };
}

/**
 * Export cropped avatar canvas as 256 x 256 WebP (JPEG fallback).
 */
export function exportAvatarCanvasToWebp(
  canvas: HTMLCanvasElement,
  quality = 0.85
): string {
  return canvasToBestDataUrl(canvas, quality).dataUrl;
}

/**
 * Upload processed raster image to SQLite backend disk storage when signed into the server.
 * Silently returns null if unauthenticated/offline so local editing continues seamlessly.
 */
export async function tryUploadMediaToServer(
  category: "covers" | "more-albums" | "avatars",
  dataUrl: string
): Promise<string | null> {
  if (!dataUrl.startsWith("data:image/")) return null;
  try {
    const res = await fetch("/api/db/media/upload", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "fetch",
      },
      body: JSON.stringify({ category, dataUrl }),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as { ok?: boolean; url?: string };
    return payload.ok && typeof payload.url === "string" ? payload.url : null;
  } catch {
    return null;
  }
}
