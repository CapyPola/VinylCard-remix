import React, { useRef, useState } from "react";
import { Link2, Trash2, Upload } from "lucide-react";
import { resolveDisplayCoverUrl } from "./VinylCard";

interface CoverUploadPanelProps {
  currentCoverUrl: string;
  onSelectCover: (url: string) => void;
}

export const CoverUploadPanel: React.FC<CoverUploadPanelProps> = ({
  currentCoverUrl,
  onSelectCover,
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
    <div className="space-y-6">
      {/* Local Upload Dropzone */}
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">本地上传唱片封面</h3>
          <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">自动居中裁切为 1:1 方形封套</span>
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
          className={`am-glass-card flex cursor-pointer flex-col items-center justify-center rounded-2xl border-dashed px-6 py-8 text-center transition-all ${
            isDragging
              ? "border-[#1D1D1F]/45 bg-black/[0.05] ring-4 ring-black/10 dark:border-white/45 dark:bg-white/10 dark:ring-white/15"
              : "border-black/15 hover:border-black/35 hover:bg-white/65 dark:border-white/15 dark:hover:border-white/35 dark:hover:bg-white/10"
          }`}
        >
          <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.06] text-[#1D1D1F] dark:bg-white/[0.12] dark:text-[#F5F5F7]">
            <Upload className="h-5 w-5" />
          </div>
          <div className="text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
            拖拽封面图片到此，或点击选择文件
          </div>
          <div className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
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
      <div className="border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">指定网络图片直链</h3>
          <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">服务端代理跨域，确保无损导出</span>
        </div>
        <form onSubmit={handleApplyUrl} className="flex gap-2">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D]" />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/album-cover.jpg"
              className="am-glass-input w-full rounded-xl py-2 pr-3.5 pl-9 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
            />
          </div>
          <button
            type="submit"
            disabled={!urlInput.trim()}
            className="am-glass-btn-contrast shrink-0 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-45 whitespace-nowrap"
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
        <div className="border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">当前封面预览</span>
            <button
              type="button"
              onClick={() => onSelectCover("")}
              className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>清除当前封面</span>
            </button>
          </div>
          <div className="h-32 w-32 overflow-hidden rounded-xl border border-black/10 bg-[#F2F2F7] shadow-md dark:border-white/15 dark:bg-[#2C2C2E]">
            <img
              src={resolveDisplayCoverUrl(currentCoverUrl)}
              alt="Current cover preview"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      )}
    </div>
  );
};
