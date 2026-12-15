import crypto from "node:crypto";

const WECOM_API_BASE = "https://qyapi.weixin.qq.com/cgi-bin";
const WECOM_REQUEST_TIMEOUT_MS = 8000;
const TOKEN_REFRESH_MARGIN_MS = 180_000; // refresh 3 min before expiry

export interface WeComRuntimeConfig {
  corpId: string;
  agentId: number;
  secret: string;
  toUser: string;
}

export interface WeComSafeStatus {
  configured: boolean;
  toUser: string;
  missingFields: string[];
}

interface TokenCacheEntry {
  token: string;
  expiresAt: number;
  signature: string;
}

let cachedToken: TokenCacheEntry | null = null;
let inFlightTokenPromise: Promise<string> | null = null;
let inFlightTokenSignature = "";

export function getWeComConfig(): WeComRuntimeConfig | null {
  const corpId = (process.env.WECOM_CORP_ID || "").trim();
  const rawAgentId = (process.env.WECOM_AGENT_ID || "").trim();
  const secret = (process.env.WECOM_SECRET || "").trim();
  const toUser = (process.env.WECOM_TO_USER || "").trim() || "@all";
  const agentId = Number(rawAgentId);

  if (!corpId || !secret || !rawAgentId || !Number.isInteger(agentId) || agentId <= 0) {
    return null;
  }

  return { corpId, agentId, secret, toUser };
}

export function isWeComConfigured(): boolean {
  return getWeComConfig() !== null;
}

export function getWeComSafeStatus(): WeComSafeStatus {
  const corpId = (process.env.WECOM_CORP_ID || "").trim();
  const rawAgentId = (process.env.WECOM_AGENT_ID || "").trim();
  const secret = (process.env.WECOM_SECRET || "").trim();
  const toUser = (process.env.WECOM_TO_USER || "").trim() || "@all";
  const agentId = Number(rawAgentId);

  const missingFields: string[] = [];
  if (!corpId) missingFields.push("WECOM_CORP_ID");
  if (!rawAgentId || !Number.isInteger(agentId) || agentId <= 0) {
    missingFields.push("WECOM_AGENT_ID");
  }
  if (!secret) missingFields.push("WECOM_SECRET");

  return {
    configured: missingFields.length === 0,
    toUser,
    missingFields,
  };
}

function getConfigSignature(cfg: WeComRuntimeConfig): string {
  return crypto
    .createHash("sha256")
    .update(`${cfg.corpId}:${cfg.agentId}:${cfg.secret}`)
    .digest("hex");
}

function formatWeComError(errcode: number | undefined, errmsg: string | undefined): string {
  const code = Number(errcode ?? -1);
  const raw = String(errmsg || "未知错误").replace(/\s+/g, " ").trim();
  if (code === 60020) {
    return "企业微信返回 60020：当前服务器出口 IP 未加入该自建应用的「企业可信 IP」白名单";
  }
  if (code === 40013) {
    return "企业微信返回 40013：WECOM_CORP_ID 无效";
  }
  if (code === 40001 || code === 40014) {
    return "企业微信返回凭证错误：请核对 WECOM_SECRET 是否与自建应用一致";
  }
  if (code === 301002 || code === 40056) {
    return `企业微信返回 ${code}：WECOM_AGENT_ID 无效或无权操作该应用`;
  }
  if (code === 81013 || code === 60111) {
    return `企业微信返回 ${code}：接收人 WECOM_TO_USER 账号不存在或不在应用可见范围内`;
  }
  return `企业微信接口错误 (${code})：${raw}`;
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WECOM_REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function getAccessToken(cfg: WeComRuntimeConfig, forceRefresh = false): Promise<string> {
  const sig = getConfigSignature(cfg);
  const now = Date.now();

  if (
    !forceRefresh &&
    cachedToken &&
    cachedToken.signature === sig &&
    cachedToken.expiresAt - TOKEN_REFRESH_MARGIN_MS > now
  ) {
    return cachedToken.token;
  }

  if (!forceRefresh && inFlightTokenPromise && inFlightTokenSignature === sig) {
    return inFlightTokenPromise;
  }

  const runFetch = async (): Promise<string> => {
    const tokenUrl = `${WECOM_API_BASE}/gettoken?corpid=${encodeURIComponent(
      cfg.corpId
    )}&corpsecret=${encodeURIComponent(cfg.secret)}`;
    const data = await fetchJsonWithTimeout(tokenUrl, { method: "GET" });
    const errcode = Number(data.errcode ?? -1);
    const accessToken = typeof data.access_token === "string" ? data.access_token.trim() : "";
    const expiresInSec = Math.max(300, Number(data.expires_in ?? 7200) || 7200);

    if (errcode !== 0 || !accessToken) {
      throw new Error(formatWeComError(errcode, String(data.errmsg || "")));
    }

    cachedToken = {
      token: accessToken,
      expiresAt: Date.now() + expiresInSec * 1000,
      signature: sig,
    };
    return accessToken;
  };

  inFlightTokenSignature = sig;
  inFlightTokenPromise = runFetch().finally(() => {
    inFlightTokenPromise = null;
    inFlightTokenSignature = "";
  });

  return inFlightTokenPromise;
}

function sanitizeLineText(raw: string, maxLen: number): string {
  const cleaned = String(raw || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}

function formatChinaTimestamp(ts: number): string {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString();
  }
}

export async function sendWeComTextMessage(content: string): Promise<{ sent: boolean; reason?: string }> {
  const cfg = getWeComConfig();
  if (!cfg) {
    return { sent: false, reason: "未配置企业微信环境变量" };
  }

  const normalizedContent = content.trim().slice(0, 1800);
  if (!normalizedContent) {
    return { sent: false, reason: "通知正文为空" };
  }

  const sendOnce = async (forceRefresh: boolean): Promise<Record<string, unknown>> => {
    const token = await getAccessToken(cfg, forceRefresh);
    const sendUrl = `${WECOM_API_BASE}/message/send?access_token=${encodeURIComponent(token)}`;
    return fetchJsonWithTimeout(sendUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        touser: cfg.toUser,
        msgtype: "text",
        agentid: cfg.agentId,
        text: {
          content: normalizedContent,
        },
        safe: 0,
      }),
    });
  };

  let resp = await sendOnce(false);
  let errcode = Number(resp.errcode ?? -1);

  // Retry once with a fresh token if WeCom reports expired/invalid token
  if (errcode === 40014 || errcode === 42001 || errcode === 41001) {
    cachedToken = null;
    resp = await sendOnce(true);
    errcode = Number(resp.errcode ?? -1);
  }

  if (errcode !== 0) {
    throw new Error(formatWeComError(errcode, String(resp.errmsg || "")));
  }

  return { sent: true };
}

export async function sendWeComReviewNotification(params: {
  entryId: string;
  albumTitle: string;
  artist: string;
  cardFormat: "lp" | "cd";
  catalogNumber: string;
  authorNickname: string;
  hasDuplicate: boolean;
  dupCatalog: string | null;
  submittedAt: number;
  siteUrl?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  if (!isWeComConfigured()) {
    return { sent: false, reason: "未配置企业微信环境变量" };
  }

  const album = sanitizeLineText(params.albumTitle, 80) || "未命名专辑";
  const artist = sanitizeLineText(params.artist, 60) || "未填写";
  const formatLabel = params.cardFormat === "cd" ? "CD 三折卡" : "LP 黑胶长卡";
  const catalog = sanitizeLineText(params.catalogNumber, 40) || "未填写";
  const author = sanitizeLineText(params.authorNickname, 40) || "社区用户";
  const timeText = formatChinaTimestamp(params.submittedAt);

  const lines = [
    "【VinylCard 社区审核提醒】",
    "有新投稿卡片等待管理员审核",
    "",
    `专辑名称：《${album}》`,
    `艺人/主创：${artist}`,
    `卡片制式：${formatLabel}`,
    `唱片编号：${catalog}`,
    `投稿用户：${author}`,
    `提交时间：${timeText}`,
  ];

  if (params.hasDuplicate) {
    lines.push(
      `⚠️ 编号重复提醒：与社区已有编号 ${sanitizeLineText(params.dupCatalog || catalog, 40)} 重合，请重点核验`
    );
  }

  const cleanUrl = (params.siteUrl || "").trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(cleanUrl)) {
    lines.push("", `前往审核：${cleanUrl}`);
  }

  return sendWeComTextMessage(lines.join("\n"));
}

export async function sendWeComTestNotification(params: {
  adminName: string;
  siteUrl?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const safeAdmin = sanitizeLineText(params.adminName, 40) || "管理员";
  const timeText = formatChinaTimestamp(Date.now());
  const lines = [
    "【VinylCard 企业微信通知测试】",
    `触发管理员：${safeAdmin}`,
    `测试时间：${timeText}`,
    "状态：服务端已成功连通企业微信自建应用，后续用户投稿卡片审核提醒将即时推送至此。",
  ];

  const cleanUrl = (params.siteUrl || "").trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(cleanUrl)) {
    lines.push("", `站点地址：${cleanUrl}`);
  }

  return sendWeComTextMessage(lines.join("\n"));
}
