import React, { useRef, useState } from "react";
import {
  Disc3,
  Download,
  FilePlus2,
  FolderOpen,
  Trash2,
  Upload,
} from "lucide-react";
import { type VinylCardData } from "../types/card";
import { resolveDisplayCoverUrl } from "./VinylCard";

interface SavedArchivePanelProps {
  savedCards: VinylCardData[];
  activeCardId: string;
  onLoadCard: (card: VinylCardData) => void;
  onDeleteCard: (id: string) => void;
  onLoadPreset: (preset: "adventure" | "blank") => void;
  onExportSingleCard: (card: VinylCardData) => void;
  onExportLibrary: () => void;
  onImportArchiveFile: (file: File) => void;
}

export const SavedArchivePanel: React.FC<SavedArchivePanelProps> = ({
  savedCards,
  activeCardId,
  onLoadCard,
  onDeleteCard,
  onLoadPreset,
  onExportSingleCard,
  onExportLibrary,
  onImportArchiveFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [filterCategory, setFilterCategory] = useState<"all" | "lp" | "cd">("all");

  const filteredCards = savedCards.filter((c) => {
    const fmt = c.cardFormat ?? "lp";
    if (filterCategory === "lp") return fmt === "lp";
    if (filterCategory === "cd") return fmt === "cd";
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Curated Starter Presets */}
      <div>
        <h3 className="mb-2.5 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
          快速模板与示例卡片
        </h3>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onLoadPreset("adventure")}
            className="am-glass-btn rounded-2xl px-3.5 py-3 text-left"
          >
            <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              ADVENTURE
            </div>
            <div className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
              菊池桃子 · City Pop / VAP INC.
            </div>
          </button>

          <button
            type="button"
            onClick={() => onLoadPreset("blank")}
            className="am-glass-btn flex items-center gap-2 rounded-2xl border-dashed border-black/15 px-3.5 py-3 text-left dark:border-white/15"
          >
            <FilePlus2 className="h-4 w-4 shrink-0 text-[#1D1D1F] dark:text-[#F5F5F7]" />
            <div>
              <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                空白档案卡
              </div>
              <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">从零手动录入</div>
            </div>
          </button>
        </div>
      </div>

      {/* Saved Local Archive */}
      <div className="border-t border-black/[0.06] pt-5 dark:border-white/[0.08]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              本机缓存档案库（{savedCards.length}）
            </h3>
            <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
              自动存储在本机浏览器缓存中，支持分类筛选与导入导出
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.sleevenote.json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportArchiveFile(file);
                  e.target.value = "";
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>导入档案文件</span>
            </button>
            <button
              type="button"
              disabled={savedCards.length === 0}
              onClick={onExportLibrary}
              className="am-glass-btn-contrast inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium disabled:opacity-45 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>导出全部档案</span>
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="mb-4 flex items-center gap-1.5 border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => setFilterCategory("all")}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              filterCategory === "all"
                ? "bg-[#1D1D1F] text-white dark:bg-white dark:text-black"
                : "am-glass-btn text-[#6E6E73] dark:text-[#98989D]"
            }`}
          >
            全部 ({savedCards.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterCategory("lp")}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              filterCategory === "lp"
                ? "bg-[#1D1D1F] text-white dark:bg-white dark:text-black"
                : "am-glass-btn text-[#6E6E73] dark:text-[#98989D]"
            }`}
          >
            黑胶 LP ({savedCards.filter((c) => (c.cardFormat ?? "lp") === "lp").length})
          </button>
          <button
            type="button"
            onClick={() => setFilterCategory("cd")}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              filterCategory === "cd"
                ? "bg-[#1D1D1F] text-white dark:bg-white dark:text-black"
                : "am-glass-btn text-[#6E6E73] dark:text-[#98989D]"
            }`}
          >
            CD 迷你卡 ({savedCards.filter((c) => c.cardFormat === "cd").length})
          </button>
        </div>

        {filteredCards.length === 0 ? (
          <div className="am-glass-card rounded-2xl border-dashed border-black/15 py-10 text-center text-sm text-[#6E6E73] dark:border-white/15 dark:text-[#98989D]">
            当前分类下暂无已保存的唱片卡片。
          </div>
        ) : (
          <div className="divide-y divide-black/[0.06] border-t border-black/[0.06] dark:divide-white/[0.08] dark:border-white/[0.08]">
            {filteredCards.map((c) => {
              const isCurrent = c.id === activeCardId;
              const isCd = c.cardFormat === "cd";
              const metaLine = [
                c.genre,
                c.originalLabel,
                c.originalYear,
                c.catalogNumber,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <div
                  key={c.id}
                  className={`flex items-center gap-3 py-3 transition-colors ${
                    isCurrent
                      ? "-mx-2.5 rounded-2xl bg-black/[0.06] px-2.5 dark:bg-white/[0.1]"
                      : ""
                  }`}
                >
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[#F2F2F7] shadow-2xs dark:border-white/12 dark:bg-[#2C2C2E]">
                    {c.coverUrl ? (
                      <img
                        src={resolveDisplayCoverUrl(c.coverUrl)}
                        alt={c.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#86868B] dark:text-[#636366]">
                        <Disc3 className="h-5 w-5" />
                      </div>
                    )}
                    <span className="absolute bottom-1 right-1 rounded-[4px] bg-black/60 px-1 py-0.5 text-[8px] font-bold text-white uppercase backdrop-blur-xs">
                      {isCd ? "CD" : "LP"}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {c.title || "未命名专辑"}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      {metaLine || "无元数据"}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onLoadCard(c)}
                      className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>编辑</span>
                    </button>
                    <button
                      type="button"
                      title="导出文字与封面档案文件"
                      onClick={() => onExportSingleCard(c)}
                      className="am-glass-btn inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>导出</span>
                    </button>
                    <button
                      type="button"
                      aria-label="删除档案"
                      onClick={() => onDeleteCard(c.id)}
                      className="am-glass-btn rounded-full p-1.5 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
