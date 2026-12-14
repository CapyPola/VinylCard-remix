import React, { useRef, useState } from "react";
import { Link2, Trash2, Upload } from "lucide-react";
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

  const handleFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("请选择 PNG、JPG 或 WebP 格式的图片文件");
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (result) {
        onSelectCover(result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handleApplyUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setError("请输入以 http:// 或 https:// 开头的完整图片链接");
      return;
    }
    setError(null);
    onSelectCover(trimmed);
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
            <Upload className={compact ? "h-4 w-4" : "h-5 w-5"} />
          </div>
          <div
            className={`font-medium text-[#1D1D1F] dark:text-[#F5F5F7] ${
              compact ? "text-xs" : "text-sm"
            }`}
          >
            拖拽封面图片到此，或点击选择文件
          </div>
          <div
            className={`text-[#6E6E73] dark:text-[#98989D] ${
              compact ? "mt-0.5 text-[11px]" : "mt-1 text-xs"
            }`}
          >
            支持 JPG / PNG / WebP，保留原图清晰度用于无损导出
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
          />
        </div>
      </div>

      {/* Paste Direct Image URL */}
      <div>
        <div className={`flex items-baseline justify-between gap-2 ${compact ? "mb-1.5" : "mb-2"}`}>
          <span
            className={
              compact
                ? "text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                : "text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
            }
          >
            指定网络图片直链
          </span>
          <span className={compact ? "text-[11px] text-[#6E6E73] dark:text-[#98989D]" : "text-xs text-[#6E6E73] dark:text-[#98989D]"}>
            服务端代理跨域，确保无损导出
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
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/album-cover.jpg"
              className={`h-full w-full min-w-0 border-0 bg-transparent text-[#1D1D1F] outline-none placeholder:text-[#86868B] dark:text-[#F5F5F7] dark:placeholder:text-[#636366] ${
                compact ? "pr-3 pl-8 text-xs" : "pr-3.5 pl-9 text-xs"
              }`}
            />
          </div>
          <button
            type="submit"
            disabled={!urlInput.trim()}
            className="am-glass-input-group-btn shrink-0 px-3.5 text-xs font-semibold disabled:opacity-45 whitespace-nowrap"
          >
            应用图片
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/10 px-3.5 py-2 text-xs text-[#995C00] dark:border-[#FFD60A]/25 dark:bg-[#FFD60A]/10 dark:text-[#FFD60A]">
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
