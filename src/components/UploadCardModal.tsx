import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  Check,
  Disc3,
  FilePlus2,
  FolderSync,
  Search,
  Send,
  Upload,
  X,
} from "lucide-react";
import {
  normalizeCatalogNumber,
  type CommunityCardEntry,
} from "../data/communityCards";
import type { VinylCardData } from "../types/card";
import type { UserProfile } from "../types/user";
import { formatBackArtistDisplay, resolveDisplayCoverUrl } from "./VinylCard";

interface UploadCardModalProps {
  open: boolean;
  user: UserProfile;
  creations: VinylCardData[];
  communityEntries: CommunityCardEntry[];
  uploadedSourceIds: Set<string>;
  initialSelectedCardId?: string | null;
  localSyncableCount: number;
  onSyncLocalToCreations: () => void;
  onCreateBlank: () => void;
  onClose: () => void;
  onConfirmUpload: (
    card: VinylCardData,
    duplicateMatch: CommunityCardEntry | null
  ) => void;
}

export const UploadCardModal: React.FC<UploadCardModalProps> = ({
  open,
  user,
  creations,
  communityEntries,
  uploadedSourceIds,
  initialSelectedCardId,
  localSyncableCount,
  onSyncLocalToCreations,
  onCreateBlank,
  onClose,
  onConfirmUpload,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<CommunityCardEntry[] | null>(
    null
  );

  useEffect(() => {
    if (!open) {
      setDuplicateMatches(null);
      return;
    }
    setSearchQuery("");
    setDuplicateMatches(null);
    if (
      initialSelectedCardId &&
      creations.some((c) => c.id === initialSelectedCardId)
    ) {
      setSelectedId(initialSelectedCardId);
    } else {
      setSelectedId(creations[0]?.id ?? null);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (duplicateMatches) {
          setDuplicateMatches(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, initialSelectedCardId, creations, onClose]);

  const communityCatalogMap = useMemo(() => {
    const map = new Map<string, CommunityCardEntry[]>();
    communityEntries.forEach((entry) => {
      const key = normalizeCatalogNumber(entry.card.catalogNumber);
      if (!key) return;
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    });
    return map;
  }, [communityEntries]);

  const filteredCreations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return creations;
    return creations.filter((c) => {
      const hay = [
        c.title,
        formatBackArtistDisplay(c.personnel),
        c.genre,
        c.originalLabel,
        c.originalYear,
        c.catalogNumber,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [creations, searchQuery]);

  const selectedCard = useMemo(
    () => creations.find((c) => c.id === selectedId) ?? null,
    [creations, selectedId]
  );

  if (typeof document === "undefined") return null;

  const authorNickname = user.nickname || user.username;

  const handlePrimaryUploadClick = () => {
    if (!selectedCard) return;
    const normCatalog = normalizeCatalogNumber(selectedCard.catalogNumber);
    if (normCatalog) {
      const matches = communityCatalogMap.get(normCatalog) ?? [];
      if (matches.length > 0) {
        setDuplicateMatches(matches);
        return;
      }
    }
    onConfirmUpload(selectedCard, null);
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <React.Fragment key="upload-card-modal-portal">
          <motion.div
            key="upload-card-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={onClose}
            className="fixed inset-0 z-[95] bg-black/22 dark:bg-black/50"
          />
          <div className="pointer-events-none fixed inset-0 z-[96] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              key="upload-card-dialog"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="选择我的制作卡片上传至社区"
              style={{
                backdropFilter: "blur(60px) saturate(220%)",
                WebkitBackdropFilter: "blur(60px) saturate(220%)",
              }}
              className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto relative flex max-h-[86vh] w-full max-w-[620px] flex-col overflow-hidden rounded-3xl"
            >
              {/* Header */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.1]">
                <div className="min-w-0">
                  <h2
                    style={{ fontFamily: "var(--font-display)" }}
                    className="truncate text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
                  >
                    {duplicateMatches
                      ? "确认上传重复唱片编号卡片"
                      : "上传卡片至卡片社区"}
                  </h2>
                  <p className="mt-0.5 truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                    {duplicateMatches
                      ? "该卡片的专辑编号与社区已有唱片重合，继续提交将发送至管理员审核"
                      : `署名：${authorNickname} · 提交后需管理员审核通过方可上线 · 不同步购买信息`}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="关闭上传窗口"
                  onClick={onClose}
                  className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Body */}
              {duplicateMatches && selectedCard ? (
                <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-6 py-5 space-y-4">
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 dark:border-amber-400/25 dark:bg-amber-400/10">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div className="min-w-0 space-y-1.5 text-xs leading-relaxed text-[#1D1D1F] dark:text-[#F5F5F7]">
                        <div className="font-semibold">
                          检测到社区库中已存在相同的唱片编号：
                          <span className="ml-1 font-mono">
                            {selectedCard.catalogNumber}
                          </span>
                        </div>
                        <p className="text-[#3A3A3C] dark:text-[#D1D1D6]">
                          为避免社区档案重复收录，继续上传将会把本卡片信息发送至管理员账户进行人工核验；审核通过后方可在「卡片社区」上线显示，审核期间可在「我的上传」查看实时状态。
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                      社区库中重合的唱片档案（共 {duplicateMatches.length} 条）
                    </div>
                    <div className="space-y-2">
                      {duplicateMatches.slice(0, 4).map((m) => {
                        const mCover = m.card.coverUrl
                          ? resolveDisplayCoverUrl(m.card.coverUrl)
                          : "";
                        return (
                          <div
                            key={m.id}
                            className="flex items-center gap-3 rounded-2xl border border-black/[0.08] bg-black/[0.03] p-3 dark:border-white/[0.1] dark:bg-white/[0.04]"
                          >
                            <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[#EAE6DC] dark:border-white/12 dark:bg-[#2C2C2E]">
                              {mCover ? (
                                <img
                                  src={mCover}
                                  alt={m.card.title}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-[#86868B] dark:text-[#636366]">
                                  <Disc3 className="h-4 w-4" />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                {m.card.title || "未命名专辑"}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                                {[
                                  m.card.cardFormat === "cd" ? "CD" : "LP",
                                  formatBackArtistDisplay(m.card.personnel),
                                  m.card.catalogNumber,
                                  `上传者 ${m.authorName}`,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-6 py-4 space-y-4">
                  {creations.length > 0 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#98989D]" />
                      <input
                        type="text"
                        aria-label="搜索我的制作卡片"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="搜索我的制作专辑名、艺人、流派或唱片编号..."
                        className="am-glass-input w-full rounded-xl py-2 pr-8 pl-9 text-xs placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          aria-label="清空搜索"
                          onClick={() => setSearchQuery("")}
                          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1 text-[#86868B] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {creations.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/15 px-6 py-12 text-center dark:border-white/15">
                      <Disc3 className="mb-3 h-8 w-8 text-[#86868B] opacity-70 dark:text-[#636366]" />
                      <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        「我的制作」中暂无可上传的卡片
                      </div>
                      <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                        在编辑区保存卡片或导入卡片文件到「我的制作」后，即可在此挑选并署名发布至卡片社区
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        {localSyncableCount > 0 && (
                          <button
                            type="button"
                            onClick={onSyncLocalToCreations}
                            className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap"
                          >
                            <FolderSync className="h-3.5 w-3.5" />
                            <span>从本地档案同步 ({localSyncableCount})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onCreateBlank();
                          }}
                          className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          <FilePlus2 className="h-3.5 w-3.5" />
                          <span>去制作新卡片</span>
                        </button>
                      </div>
                    </div>
                  ) : filteredCreations.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-black/15 py-10 text-center text-xs text-[#6E6E73] dark:border-white/15 dark:text-[#98989D]">
                      未找到匹配的制作卡片
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {filteredCreations.map((c) => {
                        const isSelected = c.id === selectedId;
                        const isCd = c.cardFormat === "cd";
                        const coverSrc = c.coverUrl
                          ? resolveDisplayCoverUrl(c.coverUrl)
                          : "";
                        const artist =
                          formatBackArtistDisplay(c.personnel) || "未知艺人";
                        const alreadyUploaded = uploadedSourceIds.has(c.id);
                        const normCat = normalizeCatalogNumber(c.catalogNumber);
                        const hasCatalogDup = Boolean(
                          normCat && communityCatalogMap.has(normCat)
                        );
                        const metaParts = [
                          isCd ? "CD" : "LP",
                          artist,
                          c.originalYear,
                          c.catalogNumber,
                          alreadyUploaded ? "已上传过" : "",
                          hasCatalogDup ? "社区已有相同编号" : "",
                        ].filter(Boolean);

                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedId(c.id)}
                            className={`flex w-full items-center gap-3.5 rounded-2xl border p-3 text-left transition-all ${
                              isSelected
                                ? "border-[#1D1D1F]/45 bg-black/[0.06] dark:border-white/45 dark:bg-white/[0.11]"
                                : "border-black/[0.07] bg-black/[0.02] hover:bg-black/[0.045] dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
                            }`}
                          >
                            <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[#EAE6DC] dark:border-white/12 dark:bg-[#2C2C2E]">
                              {coverSrc ? (
                                <img
                                  src={coverSrc}
                                  alt={c.title}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-[#86868B] dark:text-[#636366]">
                                  <Disc3 className="h-5 w-5" />
                                </div>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                {c.title || "未命名专辑"}
                              </div>
                              <div className="mt-0.5 truncate text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                                {metaParts.join(" · ")}
                              </div>
                            </div>

                            <div
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                                isSelected
                                  ? "border-[#1D1D1F] bg-[#1D1D1F] text-white dark:border-white dark:bg-white dark:text-[#1D1D1F]"
                                  : "border-black/20 dark:border-white/25"
                              }`}
                            >
                              {isSelected && <Check className="h-3 w-3" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Footer */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-black/[0.08] px-6 py-3.5 dark:border-white/[0.1]">
                <div className="min-w-0 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  {duplicateMatches && selectedCard ? (
                    <span className="block truncate">
                      确认后将发送至管理员账户审核 · 署名：{authorNickname}
                    </span>
                  ) : selectedCard ? (
                    <span className="block truncate">
                      即将以「{authorNickname}」署名提交《
                      {selectedCard.title || "未命名专辑"}》至管理员审核
                    </span>
                  ) : (
                    <span>请选择一张「我的制作」卡片</span>
                  )}
                </div>

                {duplicateMatches && selectedCard ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDuplicateMatches(null)}
                      className="am-glass-btn rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap"
                    >
                      返回重选
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onConfirmUpload(selectedCard, duplicateMatches[0])
                      }
                      className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>确认提交审核</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="am-glass-btn rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={!selectedCard}
                      onClick={handlePrimaryUploadClick}
                      className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap disabled:opacity-40"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>提交审核</span>
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        </React.Fragment>
      )}
    </AnimatePresence>,
    document.body
  );
};
