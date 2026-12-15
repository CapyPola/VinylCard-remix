const colorCache = new Map<string, string>();
const DEFAULT_BAR_COLOR = "#C8C1B4";

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

/**
 * Extracts a representative dominant color from an already-loaded HTMLImageElement.
 * Favors mid-tone chromatic pixels when available; falls back to average gray for monochrome art.
 */
export function extractDominantColorFromImage(img: HTMLImageElement | null): string {
  if (!img) return DEFAULT_BAR_COLOR;

  try {
    const size = 32;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return DEFAULT_BAR_COLOR;

    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    interface Bucket {
      weight: number;
      rSum: number;
      gSum: number;
      bSum: number;
    }

    const buckets = new Map<string, Bucket>();
    let totalR = 0;
    let totalG = 0;
    let totalB = 0;
    let totalCount = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      totalR += r;
      totalG += g;
      totalB += b;
      totalCount += 1;

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const lum = (max + min) / 2;
      const sat = max === min ? 0 : (max - min) / (lum > 127 ? 510 - max - min : max + min);

      // Skip extreme near-white paper borders and pitch-black corners in weighted buckets
      if (lum > 240 || lum < 14) continue;

      const qR = r >> 4;
      const qG = g >> 4;
      const qB = b >> 4;
      const key = `${qR},${qG},${qB}`;

      const weight = 1 + sat * 3.2;
      const existing = buckets.get(key);
      if (existing) {
        existing.weight += weight;
        existing.rSum += r * weight;
        existing.gSum += g * weight;
        existing.bSum += b * weight;
      } else {
        buckets.set(key, {
          weight,
          rSum: r * weight,
          gSum: g * weight,
          bSum: b * weight,
        });
      }
    }

    let best: Bucket | null = null;
    for (const bucket of buckets.values()) {
      if (!best || bucket.weight > best.weight) {
        best = bucket;
      }
    }

    if (best && best.weight > 0) {
      return rgbToHex(
        best.rSum / best.weight,
        best.gSum / best.weight,
        best.bSum / best.weight
      );
    }

    if (totalCount > 0) {
      return rgbToHex(totalR / totalCount, totalG / totalCount, totalB / totalCount);
    }
  } catch {
    // Ignore CORS taint or canvas extraction issues
  }

  return DEFAULT_BAR_COLOR;
}

export function getCachedCoverColor(url: string): string | undefined {
  return colorCache.get(url);
}

export async function resolveCoverDominantColor(displayUrl: string): Promise<string> {
  if (!displayUrl) return DEFAULT_BAR_COLOR;
  const cached = colorCache.get(displayUrl);
  if (cached) return cached;

  return new Promise((resolve) => {
    let triedProxy = false;
    const attempt = (targetUrl: string) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const hex = extractDominantColorFromImage(img);
        colorCache.set(displayUrl, hex);
        resolve(hex);
      };
      img.onerror = () => {
        if (!triedProxy && /^https?:\/\//i.test(targetUrl)) {
          triedProxy = true;
          attempt(`/api/image-proxy?url=${encodeURIComponent(targetUrl)}`);
          return;
        }
        resolve(DEFAULT_BAR_COLOR);
      };
      img.src = targetUrl;
    };
    attempt(displayUrl);
  });
}
