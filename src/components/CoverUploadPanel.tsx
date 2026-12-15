import React, { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Link2, Loader2, Trash2, Upload } from "lucide-react";
import {
  formatBytes,
  processCoverUploadFile,
  tryUploadMediaToServer,
} from "../utils/imageProcessor";
import { handleCoverImageError, resolveCoverWithFallback } from "./VinylCard";

interface CoverUploadPanelProps {
  currentCoverUrl: string;
  onSelectCover: (url: string) => void;
  compact?: boolean;
}

export const CoverUploadPanel: React.FC<CoverUploadPanelProps> = ({
  currentCoverUrl,
  onSelectCover,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [resolvingUrl, setResolvingUrl] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "warning" | "info";
    text: string;
  } | null>(null);

  const isKnownStreamingHost = (rawUrl: string): boolean => {
    try {
      const host = new URL(rawUrl).hostname.toLowerCase();
      return [
        "music.apple.com",
        "itunes.apple.com",
        "apple.co",
        "open.spotify.com",
        "spotify.link",
        "spoti.fi",
        "deezer.com",
        "deezer.page.link",
        "musicbrainz.org",
        "discogs.com",
        "bandcamp.com",
        "tidal.com",
        "qobuz.com",
        "soundcloud.com",
        "music.163.com",
        "y.qq.com",
      ].some((domain) => host.includes(domain));
    } catch {
      return false;
    }
  };

  const testBrowserImageLoad = (url: string): Promise<boolean> =>
    new Promise((resolve) => {
      const img = new Image();
      img.referrerPolicy = "no-referrer";
      const timer = window.setTimeout(() => {
        img.src = "";
        resolve(false);
      }, 8000);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve(true);
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(false);
      };
      img.src = url;
    });

  const handleFile = async (file: File) => {
    setError(null);
    setNotice(null);
    setProcessing(true);
    try {
      const processed = await processCoverUploadFile(file);
      const uploadedUrl = await tryUploadMediaToServer("covers", processed.dataUrl);
      const finalUrl = uploadedUrl || processed.dataUrl;
      onSelectCover(finalUrl);

      if (processed.warnedOver3Mb) {
        setNotice({
          tone: "warning",
          text: `原图 ${formatBytes(processed.originalBytes)} 已超过 3 MB，系统已自动压缩至 ${formatBytes(processed.finalBytes)}（1.5 MB 以内），以兼顾画质与加载速度。`,
        });
      } else if (processed.compressed) {
        setNotice({
          tone: "info",
          text: `原图 ${formatBytes(processed.originalBytes)} 超过 1.5 MB，已自动压缩至 ${formatBytes(processed.finalBytes)}。`,
        });
      } else {
        setNotice({
          tone: "info",
          text: `原图 ${formatBytes(processed.originalBytes)}（未超过 1.5 MB），已无损保留原图${
            uploadedUrl ? (/^https?:\/\//i.test(uploadedUrl) ? "并上传至云端存储" : "并存入服务器") : ""
          }。`,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "请选择 JPG、PNG、WebP 或 GIF 格式的图片文件"
      );
    } finally {
      setProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleApplyUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed || resolvingUrl || processing) return;

    if (trimmed.startsWith("data:image/") || trimmed.startsWith("/uploads/")) {
      setError(null);
      setNotice({
        tone: "info",
        text: "已应用封面图片。",
      });
      onSelectCover(trimmed);
      return;
    }

    const extracted = trimmed.match(/https?:\/\/[^\s"'<>]+/i)?.[0] ?? trimmed;
    if (!/^https?:\/\//i.test(extracted)) {
      setError("请输入以 http:// 或 https:// 开头的图片直链或流媒体专辑链接");
      return;
    }

    if (/\.(png|jpe?g|webp|avif|gif|bmp)(\?.*)?$/i.test(extracted)) {
      setError(null);
      setNotice({
        tone: "info",
        text: "已直接保存网络图片直链，不占用服务器图片存储空间。",
      });
      onSelectCover(extracted);
      return;
    }

    setError(null);
    setNotice(null);
    setResolvingUrl(true);
    try {
      const resp = await fetch("/api/resolve-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: extracted }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        source?: string;
        title?: string;
        coverUrl?: string;
        error?: string;
      };

      if (resp.ok && data.coverUrl) {
        onSelectCover(data.coverUrl);
        setNotice({
          tone: "info",
          text:
            data.source === "image"
              ? "已直接保存网络图片直链，不占用服务器图片存储空间。"
              : `已从《${data.title || "流媒体专辑"}》提取并应用封面，不占用服务器图片存储空间。`,
        });
        return;
      }

      if (!isKnownStreamingHost(extracted)) {
        const directOk = await testBrowserImageLoad(extracted);
        if (directOk) {
          onSelectCover(extracted);
          setNotice({
            tone: "info",
            text: "已直接保存网络图片直链，不占用服务器图片存储空间。",
          });
          return;
        }
      }

      setError(
        data.error ||
          "未能从该链接获取到专辑封面，请确认链接有效或改用网络图片直链"
      );
    } catch {
      if (!isKnownStreamingHost(extracted)) {
        const directOk = await testBrowserImageLoad(extracted);
        if (directOk) {
          onSelectCover(extracted);
          setNotice({
            tone: "info",
            text: "已直接保存网络图片直链，不占用服务器图片存储空间。",
          });
          return;
        }
      }
      setError("链接解析请求失败，请检查网络或链接有效性");
    } finally {
      setResolvingUrl(false);
    }
  };

  return (
    <div className={compact ? "space-y-3.5" : "space-y-6"}>
      {/* Local Upload Dropzone */}
      <div>
        <div className={`flex items-baseline justify-between gap-2 ${compact ? "mb-1.5" : "mb-2"}`}>
          <span
            className={
              compact
                ? "text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                : "text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
            }
          >
            本地上传唱片封面
          </span>
          <span className={compact ? "text-[11px] text-[#6E6E73] dark:text-[#98989D]" : "text-xs text-[#6E6E73] dark:text-[#98989D]"}>
            自动居中裁切为 1:1 方形封套
          </span>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-black/[0.08] bg-black/[0.04] text-center transition-all hover:border-black/[0.18] hover:bg-black/[0.06] dark:border-white/[0.1] dark:bg-white/[0.07] dark:hover:border-white/[0.22] dark:hover:bg-white/[0.1] ${
            compact ? "px-4 py-3.5" : "px-6 py-6"
          } ${
            isDragging
              ? "!border-[#1D1D1F]/45 !bg-black/[0.08] ring-4 ring-black/10 dark:!border-white/45 dark:!bg-white/[0.14] dark:ring-white/15"
              : ""
          }`}
        >
          <div
            className={`flex items-center justify-center rounded-full bg-black/[0.06] text-[#1D1D1F] dark:bg-white/[0.12] dark:text-[#F5F5F7] ${
              compact ? "mb-2 h-8 w-8" : "mb-2.5 h-10 w-10"
            }`}
          >
            {processing ? (
              <Loader2 className={`${compact ? "h-4 w-4" : "h-5 w-5"} animate-spin`} />
            ) : (
              <Upload className={compact ? "h-4 w-4" : "h-5 w-5"} />
            )}
          </div>
          <div
            className={`font-medium text-[#1D1D1F] dark:text-[#F5F5F7] ${
              compact ? "text-xs" : "text-sm"
            }`}
          >
            {processing ? "正在处理封面图片…" : "拖拽封面图片到此，或点击选择文件"}
          </div>
          <div
            className={`text-[#6E6E73] dark:text-[#98989D] ${
              compact ? "mt-0.5 text-[11px]" : "mt-1 text-xs"
            }`}
          >
            ≤ 1.5 MB 保留原图，超出会自动压缩（超过 3 MB 会提醒）；流媒体/直链仅存链接
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
            }}
          />
        </div>
      </div>

      {/* Paste Direct Image URL or Streaming Album Link */}
      <div>
        <div className={`flex items-baseline justify-between gap-2 ${compact ? "mb-1.5" : "mb-2"}`}>
          <span
            className={
              compact
                ? "text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                : "text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
            }
          >
            网络图片直链 / 流媒体专辑链接
          </span>
          <span className={compact ? "text-[11px] text-[#6E6E73] dark:text-[#98989D]" : "text-xs text-[#6E6E73] dark:text-[#98989D]"}>
            自动提取平台封面或代理直链
          </span>
        </div>
        <form onSubmit={handleApplyUrl} className="am-glass-input-group w-full">
          <div className="relative flex min-w-0 flex-1 items-center">
            <Link2
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D] ${
                compact ? "left-3 h-3.5 w-3.5" : "left-3.5 h-4 w-4"
              }`}
            />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="粘贴图片直链或 Apple Music / Spotify 等专辑链接"
              className={`h-full w-full min-w-0 border-0 bg-transparent text-[#1D1D1F] outline-none placeholder:text-[#86868B] dark:text-[#F5F5F7] dark:placeholder:text-[#636366] ${
                compact ? "pr-3 pl-8 text-xs" : "pr-3.5 pl-9 text-xs"
              }`}
            />
          </div>
          <button
            type="submit"
            disabled={!urlInput.trim() || resolvingUrl || processing}
            className="am-glass-input-group-btn shrink-0 gap-1.5 px-3.5 text-xs font-semibold disabled:opacity-45 whitespace-nowrap"
          >
            {resolvingUrl && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{resolvingUrl ? "解析中..." : "应用封面"}</span>
          </button>
        </form>
      </div>

      {notice && (
        <div
          className={
            notice.tone === "warning"
              ? "flex items-start gap-2 rounded-xl border border-[#FF9F0A]/35 bg-[#FF9F0A]/12 px-3.5 py-2 text-xs text-[#8A4F00] dark:border-[#FFD60A]/30 dark:bg-[#FFD60A]/10 dark:text-[#FFD60A]"
              : "flex items-start gap-2 rounded-xl border border-black/[0.08] bg-black/[0.04] px-3.5 py-2 text-xs text-[#3A3A3C] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#D1D1D6]"
          }
        >
          {notice.tone === "warning" ? (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <span className="leading-relaxed">{notice.text}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs text-red-700 dark:border-red-400/25 dark:bg-red-500/15 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Current Cover Preview & Clear */}
      {currentCoverUrl && (
        <div
          className={
            compact
              ? "flex items-center justify-between gap-3 rounded-xl bg-black/[0.035] p-2.5 dark:bg-white/[0.05]"
              : "border-t border-black/[0.06] pt-5 dark:border-white/[0.08]"
          }
        >
          {compact ? (
            <>
              <div className="flex min-w-0 items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-black/10 bg-[#F2F2F7] shadow-sm dark:border-white/15 dark:bg-[#2C2C2E]">
                  <img
                    src={resolveCoverWithFallback(currentCoverUrl)}
                    alt="当前封面预览"
                    referrerPolicy="no-referrer"
                    onError={handleCoverImageError}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                    当前封面预览
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                    {currentCoverUrl.startsWith("data:")
                      ? "本地上传图片"
                      : currentCoverUrl}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectCover("")}
                className="am-glass-btn inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>清除封面</span>
              </button>
            </>
          ) : (
            <>
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">当前封面预览</span>
                <button
                  type="button"
                  onClick={() => onSelectCover("")}
                  className="am-glass-btn inline-flex h-9 items-center gap-1 rounded-full px-3.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>清除当前封面</span>
                </button>
              </div>
              <div className="h-32 w-32 overflow-hidden rounded-xl border border-black/10 bg-[#F2F2F7] shadow-md dark:border-white/15 dark:bg-[#2C2C2E]">
                <img
                  src={resolveCoverWithFallback(currentCoverUrl)}
                  alt="当前封面预览"
                  referrerPolicy="no-referrer"
                  onError={handleCoverImageError}
                  className="h-full w-full object-cover"
                />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
