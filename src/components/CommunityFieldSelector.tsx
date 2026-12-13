import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, ExternalLink, Layers } from "lucide-react";
import type { CommunityCardEntry } from "../data/communityCards";
import {
  resolveUserTitleTier,
  type CommunitySupplementCategory,
  type CommunitySupplementEntry,
  type UserProfile,
  type UserTitleTier,
} from "../types/user";
import { formatUploadDateTime } from "../utils/userLibraryStore";
import { resolveAuthorUserProfile } from "../utils/userSession";
import { UserAvatarSquare } from "./UserAvatarSquare";
import { UserTitleBadge } from "./UserTitleBadge";

interface CandidateEntry {
  id: string;
  content: string;
  authorId?: string;
  authorName: string;
  authorTitleTier?: UserTitleTier;
  createdAt: number;
  isOriginal: boolean;
}

export interface CommunityFieldSelectorProps {
  sourceEntry: CommunityCardEntry;
  category: CommunitySupplementCategory;
  categoryLabel: string;
  supplements: CommunitySupplementEntry[];
  currentText: string;
  onChangeText: (nextText: string) => void;
  currentUser?: UserProfile | null;
  onOpenCommunityDetail?: (entryId: string) => void;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const CommunityFieldSelector: React.FC<CommunityFieldSelectorProps> = ({
  sourceEntry,
  category,
  categoryLabel,
  supplements,
  currentText,
  onChangeText,
  currentUser,
  onOpenCommunityDetail,
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openAbove: boolean;
  } | null>(null);

  const candidates = useMemo<CandidateEntry[]>(() => {
    const list: CandidateEntry[] = [];
    const seen = new Set<string>();

    const pushCandidate = (cand: CandidateEntry) => {
      const clean = cand.content.trim();
      if (!clean) return;
      const dedupeKey = clean;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      list.push({ ...cand, content: clean });
    };

    if (category === "tagline") {
      pushCandidate({
        id: `orig-${sourceEntry.id}-tagline`,
        content: sourceEntry.card.tagline,
        authorId: sourceEntry.authorId,
        authorName: sourceEntry.authorName,
        authorTitleTier: sourceEntry.authorTitleTier,
        createdAt: sourceEntry.publishedAt,
        isOriginal: true,
      });
    } else if (category === "editionInfo") {
      pushCandidate({
        id: `orig-${sourceEntry.id}-editionInfo`,
        content: sourceEntry.card.editionInfo,
        authorId: sourceEntry.authorId,
        authorName: sourceEntry.authorName,
        authorTitleTier: sourceEntry.authorTitleTier,
        createdAt: sourceEntry.publishedAt,
        isOriginal: true,
      });
    } else if (category === "awards") {
      (sourceEntry.card.awardsAndReviews ?? [])
        .flatMap((raw) => raw.split(/\r?\n/))
        .forEach((raw, idx) => {
          pushCandidate({
            id: `orig-${sourceEntry.id}-awards-${idx}`,
            content: raw,
            authorId: sourceEntry.authorId,
            authorName: sourceEntry.authorName,
            authorTitleTier: sourceEntry.authorTitleTier,
            createdAt: sourceEntry.publishedAt,
            isOriginal: true,
          });
        });
    } else if (category === "characteristics") {
      (sourceEntry.card.musicalCharacteristics ?? [])
        .flatMap((raw) => raw.split(/\r?\n/))
        .forEach((raw, idx) => {
          pushCandidate({
            id: `orig-${sourceEntry.id}-chars-${idx}`,
            content: raw,
            authorId: sourceEntry.authorId,
            authorName: sourceEntry.authorName,
            authorTitleTier: sourceEntry.authorTitleTier,
            createdAt: sourceEntry.publishedAt,
            isOriginal: true,
          });
        });
    }

    supplements
      .filter((s) => s.category === category && s.content.trim())
      .forEach((s) => {
        pushCandidate({
          id: s.id,
          content: s.content,
          authorId: s.authorId,
          authorName: s.authorName,
          authorTitleTier: s.authorTitleTier,
          createdAt: s.createdAt,
          isOriginal: false,
        });
      });

    return list;
  }, [sourceEntry, category, supplements]);

  const isLineCategory = category === "awards" || category === "characteristics";

  const isContentPresent = (content: string): boolean => {
    const normalizedText = currentText.replace(/\r\n/g, "\n");
    const clean = content.replace(/\r\n/g, "\n").trim();
    if (!clean || !normalizedText.trim()) return false;
    if (isLineCategory) {
      return normalizedText.split("\n").some((line) => line.trim() === clean);
    }
    const separator = category === "editionInfo" ? /\n{2,}/ : /\n+/;
    const blocks = normalizedText
      .split(separator)
      .map((b) => b.trim())
      .filter(Boolean);
    return blocks.includes(clean) || normalizedText.includes(clean);
  };

  const selectedSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of candidates) {
      if (isContentPresent(c.content)) {
        set.add(c.content);
      }
    }
    return set;
  }, [candidates, currentText]);

  const hasCustomOrEditedText = useMemo(() => {
    const normalized = currentText.replace(/\r\n/g, "\n").trim();
    if (!normalized) return false;
    if (isLineCategory) {
      const candidateSet = new Set(candidates.map((c) => c.content));
      return normalized
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .some((l) => !candidateSet.has(l));
    }
    let remainder = normalized;
    for (const c of candidates) {
      if (selectedSet.has(c.content)) {
        remainder = remainder.replace(c.content, "").trim();
      }
    }
    return remainder.length > 0;
  }, [currentText, candidates, selectedSet, isLineCategory]);

  const selectedCount = candidates.filter((c) => selectedSet.has(c.content)).length;
  const communitySupplementCount = candidates.filter((c) => !c.isOriginal).length;

  const updateMenuPosition = () => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;
    const width = Math.min(Math.max(rect.width, 290), vw - margin * 2);
    const left = Math.max(margin, Math.min(rect.left, vw - width - margin));
    const spaceBelow = vh - rect.bottom - margin - 6;
    const spaceAbove = rect.top - margin - 6;
    const openAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
    const availSpace = openAbove ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(160, Math.min(340, availSpace));
    const top = openAbove ? rect.top - 6 : rect.bottom + 6;
    setMenuPos({ top, left, width, maxHeight, openAbove });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleReposition = () => updateMenuPosition();

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open]);

  const removeCandidateFromText = (text: string, content: string): string => {
    const normalized = text.replace(/\r\n/g, "\n");
    if (isLineCategory) {
      return normalized
        .split("\n")
        .filter((line) => line.trim() !== content)
        .join("\n")
        .replace(/^\n+|\n+$/g, "");
    }
    const regex = new RegExp(`(?:^|\\n+)${escapeRegExp(content)}(?:\\n+|$)`, "g");
    return normalized
      .replace(regex, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  };

  const appendCandidateToText = (text: string, content: string): string => {
    const trimmed = text.replace(/\r\n/g, "\n").trim();
    if (!trimmed) return content;
    const sep = category === "editionInfo" ? "\n\n" : "\n";
    return `${trimmed}${sep}${content}`;
  };

  const handleToggleCandidate = (cand: CandidateEntry) => {
    if (selectedSet.has(cand.content)) {
      onChangeText(removeCandidateFromText(currentText, cand.content));
    } else {
      onChangeText(appendCandidateToText(currentText, cand.content));
    }
  };

  const handleSelectAll = () => {
    let next = currentText;
    for (const cand of candidates) {
      if (!selectedSet.has(cand.content)) {
        next = appendCandidateToText(next, cand.content);
      }
    }
    onChangeText(next);
  };

  const handleClearAll = () => {
    let next = currentText;
    for (const cand of candidates) {
      if (selectedSet.has(cand.content)) {
        next = removeCandidateFromText(next, cand.content);
      }
    }
    onChangeText(next);
  };

  if (candidates.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-black/[0.1] px-3 py-1.5 text-[11px] text-[#6E6E73] dark:border-white/[0.12] dark:text-[#98989D]">
        <span>社区暂无「{categoryLabel}」可选词条，可直接在下方填写自定义内容</span>
        {onOpenCommunityDetail && (
          <button
            type="button"
            onClick={() => onOpenCommunityDetail(sourceEntry.id)}
            className="inline-flex items-center gap-1 font-medium text-[#007AFF] hover:underline dark:text-[#0A84FF]"
          >
            <span>去社区补充</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className={`am-glass-input flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left transition-colors ${
          open ? "!border-black/[0.18] !bg-black/[0.085] dark:!border-white/[0.24] dark:!bg-white/[0.13]" : ""
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Layers className="h-3.5 w-3.5 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
          <span className="truncate text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
            社区{categoryLabel}词条
          </span>
          <span className="shrink-0 rounded-md bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-[#6E6E73] tabular-nums dark:bg-white/[0.1] dark:text-[#AEAEB2]">
            已选 {selectedCount}/{candidates.length}
            {communitySupplementCount > 0 ? ` · +${communitySupplementCount}` : ""}
          </span>
          {hasCustomOrEditedText && (
            <span className="hidden shrink-0 rounded-md bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 sm:inline-flex dark:bg-emerald-500/20 dark:text-emerald-300">
              含自定义
            </span>
          )}
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#6E6E73] transition-transform duration-200 dark:text-[#98989D] ${
            open ? "rotate-180 text-[#007AFF] dark:text-[#0A84FF]" : ""
          }`}
        />
      </button>

      {onOpenCommunityDetail && (
        <button
          type="button"
          title="前往社区详情页补充或查看全部词条"
          onClick={() => onOpenCommunityDetail(sourceEntry.id)}
          className="am-glass-btn inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-[#007AFF] whitespace-nowrap dark:text-[#64D2FF]"
        >
          <span>补充词条</span>
          <ExternalLink className="h-3 w-3" />
        </button>
      )}

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && menuPos && (
              <motion.div
                ref={dropdownRef}
                role="listbox"
                aria-multiselectable="true"
                initial={{
                  opacity: 0,
                  scale: 0.96,
                  y: menuPos.openAbove ? 6 : -6,
                }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  scale: 0.97,
                  y: menuPos.openAbove ? 4 : -4,
                  transition: { duration: 0.14, ease: "easeOut" },
                }}
                transition={{ type: "spring", stiffness: 460, damping: 32, mass: 0.6 }}
                style={{
                  position: "fixed",
                  top: menuPos.top,
                  left: menuPos.left,
                  width: menuPos.width,
                  transform: menuPos.openAbove ? "translateY(-100%)" : undefined,
                  zIndex: 9990,
                }}
                className="am-glass-dropdown flex flex-col overflow-hidden rounded-2xl p-2 shadow-2xl backdrop-blur-[60px] backdrop-saturate-[220%]"
              >
                <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] px-2 pt-1 pb-2 dark:border-white/[0.08]">
                  <span className="truncate text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                    勾选后自动填入下方输入框，可自行编辑与调整顺序
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {selectedCount < candidates.length && (
                      <button
                        type="button"
                        onClick={handleSelectAll}
                        className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#007AFF] hover:bg-[#007AFF]/10 dark:text-[#0A84FF] dark:hover:bg-[#0A84FF]/15"
                      >
                        全选
                      </button>
                    )}
                    {selectedCount > 0 && (
                      <button
                        type="button"
                        onClick={handleClearAll}
                        className="rounded-md px-1.5 py-0.5 text-[10.5px] font-medium text-[#6E6E73] hover:bg-black/5 dark:text-[#98989D] dark:hover:bg-white/10"
                      >
                        清空
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="rounded-md bg-black/[0.06] px-2 py-0.5 text-[10.5px] font-semibold text-[#1D1D1F] hover:bg-black/[0.1] dark:bg-white/[0.12] dark:text-[#F5F5F7] dark:hover:bg-white/[0.2]"
                    >
                      完成
                    </button>
                  </div>
                </div>

                <div
                  className="mt-1.5 space-y-1 overflow-y-auto pr-0.5"
                  style={{ maxHeight: `${menuPos.maxHeight}px` }}
                >
                  {candidates.map((cand) => {
                    const selected = selectedSet.has(cand.content);
                    const liveAuthor = resolveAuthorUserProfile({
                      userId: cand.authorId,
                      authorName: cand.authorName,
                      titleTier: cand.authorTitleTier,
                      currentUser,
                    });
                    const tier = resolveUserTitleTier({
                      role: liveAuthor.role,
                      titleTier: liveAuthor.titleTier ?? cand.authorTitleTier,
                      authorId: liveAuthor.id,
                      authorName: liveAuthor.nickname || cand.authorName,
                    });

                    return (
                      <div
                        key={cand.id}
                        role="option"
                        aria-selected={selected}
                        tabIndex={0}
                        onClick={() => handleToggleCandidate(cand)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleToggleCandidate(cand);
                          }
                        }}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 transition-colors ${
                          selected
                            ? "bg-[#007AFF]/[0.09] dark:bg-[#0A84FF]/[0.16]"
                            : "hover:bg-black/[0.045] dark:hover:bg-white/[0.07]"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                            selected
                              ? "border-[#007AFF] bg-[#007AFF] text-white dark:border-[#0A84FF] dark:bg-[#0A84FF]"
                              : "border-black/20 bg-white/80 dark:border-white/25 dark:bg-white/10"
                          }`}
                        >
                          {selected && <Check className="h-3 w-3 stroke-[2.6]" />}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                cand.isOriginal
                                  ? "bg-black/[0.07] text-[#3A3A3C] dark:bg-white/[0.12] dark:text-[#E5E5EA]"
                                  : "bg-[#007AFF]/14 text-[#007AFF] dark:bg-[#0A84FF]/22 dark:text-[#64D2FF]"
                              }`}
                            >
                              {cand.isOriginal ? "原作者词条" : "社区补充"}
                            </span>
                            <UserAvatarSquare
                              user={liveAuthor}
                              size="sm"
                              className="h-3.5 w-3.5 rounded-[3px]"
                            />
                            <span className="truncate text-[11px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {liveAuthor.nickname || cand.authorName}
                            </span>
                            <UserTitleBadge tier={tier} size="xs" />
                            <span className="ml-auto text-[10px] text-[#86868B] tabular-nums dark:text-[#636366]">
                              {formatUploadDateTime(cand.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed whitespace-pre-line break-words text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {cand.content}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
