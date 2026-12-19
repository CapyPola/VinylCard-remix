import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import type { ReleaseUpdateEntry } from "../utils/dbApiClient";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface ReleaseUpdateModalProps {
  open: boolean;
  onClose: () => void;
  releases: ReleaseUpdateEntry[];
  initialReleaseId?: string;
  zIndexBase?: number;
}

function formatReleaseDate(ts?: number): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export const ReleaseUpdateModal: React.FC<ReleaseUpdateModalProps> = ({
  open,
  onClose,
  releases,
  initialReleaseId = "",
  zIndexBase = 105,
}) => {
  const [selectedReleaseId, setSelectedReleaseId] = useState(initialReleaseId);

  useEffect(() => {
    if (open) {
      setSelectedReleaseId(initialReleaseId);
    }
  }, [open, initialReleaseId]);

  const activeDetailRelease = useMemo(() => {
    if (releases.length === 0) return null;
    if (!selectedReleaseId) return releases[0];
    return releases.find((item) => item.id === selectedReleaseId) ?? releases[0];
  }, [releases, selectedReleaseId]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && activeDetailRelease && (
        <React.Fragment key="release-update-detail-portal">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={onClose}
            style={{ zIndex: zIndexBase }}
            className="fixed inset-0 bg-black/28 dark:bg-black/55"
          />
          <div
            style={{ zIndex: zIndexBase + 1 }}
            className="pointer-events-none fixed inset-0 flex items-center justify-center p-4 sm:p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="版本更新详情"
              style={{
                backdropFilter: "blur(60px) saturate(220%)",
                WebkitBackdropFilter: "blur(60px) saturate(220%)",
              }}
              className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto flex max-h-[84vh] w-full max-w-[640px] flex-col overflow-hidden rounded-3xl"
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.08] px-5 py-3.5 dark:border-white/[0.1]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#007AFF] tabular-nums dark:bg-[#0A84FF]/20 dark:text-[#64D2FF]">
                      {activeDetailRelease.version}
                    </span>
                    <h3 className="truncate text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {activeDetailRelease.title || "版本更新说明"}
                    </h3>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                    发布时间：{formatReleaseDate(activeDetailRelease.publishedAt) || "近期"}
                    {activeDetailRelease.authorName
                      ? ` · 发布者 ${activeDetailRelease.authorName}`
                      : ""}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="关闭更新详情"
                  onClick={onClose}
                  className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {releases.length > 1 && (
                <div className="vc-thumb-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-black/[0.06] px-5 py-2.5 dark:border-white/[0.08]">
                  {releases.map((rel) => {
                    const active = rel.id === activeDetailRelease.id;
                    return (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => setSelectedReleaseId(rel.id)}
                        className={`shrink-0 rounded-full px-3 py-1 font-mono text-[11px] font-semibold transition-colors ${
                          active
                            ? "bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]"
                            : "bg-black/[0.05] text-[#6E6E73] hover:bg-black/[0.09] hover:text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#98989D] dark:hover:bg-white/[0.14] dark:hover:text-[#F5F5F7]"
                        }`}
                      >
                        {rel.version}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="vc-thumb-scrollbar flex-1 overflow-y-auto px-5 py-4">
                {activeDetailRelease.summary && (
                  <div className="mb-4 whitespace-pre-wrap break-words rounded-2xl border border-black/[0.06] bg-black/[0.025] px-4 py-2.5 text-xs leading-relaxed text-[#3A3A3C] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#D1D1D6]">
                    {activeDetailRelease.summary}
                  </div>
                )}
                <MarkdownRenderer content={activeDetailRelease.contentMd} />
              </div>

              <div className="flex shrink-0 items-center justify-end border-t border-black/[0.08] px-5 py-3 dark:border-white/[0.1]">
                <button
                  type="button"
                  onClick={onClose}
                  className="am-glass-btn-contrast rounded-full px-4 py-1.5 text-xs font-semibold"
                >
                  我知道了
                </button>
              </div>
            </motion.div>
          </div>
        </React.Fragment>
      )}
    </AnimatePresence>,
    document.body
  );
};
