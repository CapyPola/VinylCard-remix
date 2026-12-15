import { createRequire } from "node:module";
import type COS from "cos-nodejs-sdk-v5";

const require = createRequire(import.meta.url);
const CosConstructor = require("cos-nodejs-sdk-v5") as typeof COS;

export interface CosRuntimeConfig {
  secretId: string;
  secretKey: string;
  bucket: string;
  region: string;
  publicDomain: string;
  keyPrefix: string;
}

let cachedClient: COS | null = null;
let cachedSignature = "";

function normalizePublicDomain(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function normalizeKeyPrefix(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim().replace(/^\/+|\/+$/g, "");
  return trimmed || "uploads";
}

export function getCosConfig(): CosRuntimeConfig {
  return {
    secretId: (process.env.COS_SECRET_ID || "").trim(),
    secretKey: (process.env.COS_SECRET_KEY || "").trim(),
    bucket: (process.env.COS_BUCKET || "").trim(),
    region: (process.env.COS_REGION || "").trim(),
    publicDomain: normalizePublicDomain(process.env.COS_PUBLIC_DOMAIN || ""),
    keyPrefix: normalizeKeyPrefix(process.env.COS_KEY_PREFIX),
  };
}

export function isCosConfigured(): boolean {
  const cfg = getCosConfig();
  return Boolean(cfg.secretId && cfg.secretKey && cfg.bucket && cfg.region);
}

export function getCosPublicBaseUrl(): string {
  const cfg = getCosConfig();
  if (!cfg.secretId || !cfg.secretKey || !cfg.bucket || !cfg.region) {
    return "";
  }
  if (cfg.publicDomain) return cfg.publicDomain;
  return `https://${cfg.bucket}.cos.${cfg.region}.myqcloud.com`;
}

function getCosClient(cfg: CosRuntimeConfig): COS {
  const sig = `${cfg.secretId}:${cfg.secretKey}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }
  cachedClient = new CosConstructor({
    SecretId: cfg.secretId,
    SecretKey: cfg.secretKey,
    Timeout: 25000,
  });
  cachedSignature = sig;
  return cachedClient;
}

export function buildCosObjectKey(category: string, filename: string): string {
  const cfg = getCosConfig();
  const safeCat = category.replace(/^\/+|\/+$/g, "");
  const safeName = filename.replace(/^\/+/, "");
  return `${cfg.keyPrefix}/${safeCat}/${safeName}`;
}

export function buildCosPublicUrl(objectKey: string): string {
  const baseUrl = getCosPublicBaseUrl();
  const cleanKey = objectKey.replace(/^\/+/, "");
  return baseUrl ? `${baseUrl}/${cleanKey}` : `/${cleanKey}`;
}

export async function uploadBufferToCos(params: {
  category: string;
  filename: string;
  buffer: Buffer;
  mimeType: string;
}): Promise<{ url: string; objectKey: string }> {
  const cfg = getCosConfig();
  if (!cfg.secretId || !cfg.secretKey || !cfg.bucket || !cfg.region) {
    throw new Error("COS 环境变量未完整配置");
  }
  const client = getCosClient(cfg);
  const objectKey = buildCosObjectKey(params.category, params.filename);

  await client.putObject({
    Bucket: cfg.bucket,
    Region: cfg.region,
    Key: objectKey,
    Body: params.buffer,
    ContentLength: params.buffer.length,
    ContentType: params.mimeType,
    CacheControl: "public, max-age=31536000, immutable",
  });

  return {
    url: buildCosPublicUrl(objectKey),
    objectKey,
  };
}

export function extractCosObjectKeyFromUrl(publicUrl: string): string | null {
  const trimmed = (publicUrl || "").trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return null;
  const cfg = getCosConfig();
  if (!cfg.bucket || !cfg.region) return null;

  try {
    const parsed = new URL(trimmed);
    const defaultHost = `${cfg.bucket}.cos.${cfg.region}.myqcloud.com`.toLowerCase();
    const customHost = cfg.publicDomain ? new URL(cfg.publicDomain).host.toLowerCase() : "";
    const targetHost = parsed.host.toLowerCase();

    if (targetHost === defaultHost || (customHost && targetHost === customHost)) {
      const key = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
      return key || null;
    }
  } catch {
    return null;
  }
  return null;
}

export async function deleteObjectFromCos(objectKeyOrUrl: string): Promise<boolean> {
  const cfg = getCosConfig();
  if (!cfg.secretId || !cfg.secretKey || !cfg.bucket || !cfg.region) {
    return false;
  }
  const key = /^https?:\/\//i.test(objectKeyOrUrl)
    ? extractCosObjectKeyFromUrl(objectKeyOrUrl)
    : objectKeyOrUrl.replace(/^\/+/, "");
  if (!key) return false;

  try {
    const client = getCosClient(cfg);
    await client.deleteObject({
      Bucket: cfg.bucket,
      Region: cfg.region,
      Key: key,
    });
    return true;
  } catch (err) {
    console.warn("[COS] deleteObject failed:", err instanceof Error ? err.message : err);
    return false;
  }
}
