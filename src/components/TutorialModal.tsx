import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, type Variants } from "motion/react";
import {
  ArrowRight,
  ChevronRight,
  Compass,
  Disc3,
  FileText,
  MousePointerClick,
  Printer,
  Sparkles,
  X,
} from "lucide-react";
import type { ReleaseUpdateEntry } from "../utils/dbApiClient";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
  onStartTour: () => void;
  onMinimizeHint?: () => void;
  latestRelease?: ReleaseUpdateEntry | null;
  releases?: ReleaseUpdateEntry[];
}

interface MinimizeDelta {
  dx: number;
  dy: number;
}

const FALLBACK_RELEASE: ReleaseUpdateEntry = {
  id: "rel-default",
  version: "v2.4.0",
  title: "排版一致性与社区体验升级",
  summary: "导出与预览排版 1:1 严格对齐、新增文字对齐方式与版式导出体验优化。",
  contentMd: [
    "### 本次版本更新内容",
    "- **预览与导出 1:1 对齐**：优化换行测量与标点避头尾排版，桌面端、手机端及导出图片与 PDF 保持一致。",
    "- **文字对齐工具栏**：各文字模块支持靠左、居中、靠右与两端对齐切换。",
    "- **社区与后台升级**：移除预设社区示例卡片、去重管理员审核通知计数，并新增版本更新文档发布能力。",
  ].join("\n"),
  authorId: "",
  authorName: "CapyPola",
  publishedAt: Date.now(),
  updatedAt: Date.now(),
};

const VISUAL_FLOW_PILLARS = [
  {
    step: "1",
    icon: Disc3,
    badge: "定调 · 录入",
    title: "选 LP / CD · 链接秒填",
    summary: "切换制式，贴入流媒体链接自动抓取封面、曲目与版次。",
  },
  {
    step: "2",
    icon: MousePointerClick,
    badge: "视觉 · 交互",
    title: "点字改字体 · 拖拽排顺序",
    summary: "预览区直接点按文本换字体，拖动排序与微调圆角、投影。",
  },
  {
    step: "3",
    icon: Printer,
    badge: "3D · 导出",
    title: "立体折脊 · A4 一键出图",
    summary: "切 3D 实体检视对折/三折效果，导出无损 PNG 与可编辑 PDF。",
  },
];

function formatReleaseDate(ts?: number): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function computeBrandMinimizeDelta(): MinimizeDelta {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { dx: -360, dy: -260 };
  }
  const anchors = document.querySelectorAll<HTMLElement>(
    '[data-brand-anchor="tutorial"]'
  );
  for (const el of anchors) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return {
        dx: rect.left + rect.width / 2 - window.innerWidth / 2,
        dy: rect.top + rect.height / 2 - window.innerHeight / 2,
      };
    }
  }
  return {
    dx: -Math.round(window.innerWidth * 0.4),
    dy: -Math.round(window.innerHeight * 0.42),
  };
}

const dialogVariants: Variants = {
  hidden: {
    opacity: 0,
    scale: 0.94,
    x: 0,
    y: 10,
  },
  visible: {
    opacity: 1,
    scale: 1,
    x: 0,
    y: 0,
    transition: {
      duration: 0.24,
      ease: [0.16, 1, 0.3, 1],
    },
  },
  exit: (delta: MinimizeDelta) => ({
    opacity: 0,
    scale: 0.08,
    x: delta.dx,
    y: delta.dy,
    transition: {
      duration: 0.44,
      ease: [0.32, 0.72, 0, 1],
    },
  }),
};

export const TutorialModal: React.FC<TutorialModalProps> = ({
  open,
  onClose,
  onStartTour,
  onMinimizeHint,
  latestRelease,
  releases = [],
}) => {
  const [minimizeDelta, setMinimizeDelta] = useState<MinimizeDelta>(() =>
    computeBrandMinimizeDelta()
  );
  const [releaseModalOpen, setReleaseModalOpen] = useState(false);
  const [selectedReleaseId, setSelectedReleaseId] = useState<string>("");

  const releaseList = useMemo<ReleaseUpdateEntry[]>(() => {
    if (releases.length > 0) return releases;
    if (latestRelease) return [latestRelease];
    return [FALLBACK_RELEASE];
  }, [releases, latestRelease]);

  const activeLatest = latestRelease ?? releaseList[0] ?? FALLBACK_RELEASE;
  const activeDetailRelease = useMemo(() => {
    if (!selectedReleaseId) return activeLatest;
    return (
      releaseList.find((item) => item.id === selectedReleaseId) ?? activeLatest
    );
  }, [releaseList, selectedReleaseId, activeLatest]);

  useLayoutEffect(() => {
    if (!open) return;
    const syncDelta = () => setMinimizeDelta(computeBrandMinimizeDelta());
    syncDelta();
    window.addEventListener("resize", syncDelta);
    return () => window.removeEventListener("resize", syncDelta);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setReleaseModalOpen(false);
      setSelectedReleaseId("");
    }
  }, [open]);

  const handleCloseWithMinimize = () => {
    setReleaseModalOpen(false);
    setMinimizeDelta(computeBrandMinimizeDelta());
    onMinimizeHint?.();
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (releaseModalOpen) {
          setReleaseModalOpen(false);
          return;
        }
        setMinimizeDelta(computeBrandMinimizeDelta());
        onMinimizeHint?.();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, releaseModalOpen, onClose, onMinimizeHint]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence custom={minimizeDelta}>
      {open && (
        <React.Fragment key="tutorial-modal-portal">
          <motion.div
            key="tutorial-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            onClick={handleCloseWithMinimize}
            className="fixed inset-0 z-[95] bg-black/18 dark:bg-black/45"
          />
          <div className="pointer-events-none fixed inset-0 z-[96] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              key="tutorial-dialog"
              custom={minimizeDelta}
              variants={dialogVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="欢迎来到VinylCard唱片社区"
              style={{
                transformOrigin: "center center",
                backdropFilter: "blur(60px) saturate(220%)",
                WebkitBackdropFilter: "blur(60px) saturate(220%)",
              }}
              className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto flex max-h-[88vh] w-full max-w-[660px] flex-col overflow-hidden rounded-3xl"
            >
              {/* Header */}
              <div className="flex shrink-0 items-center justify-between gap-4 border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.1]">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src="https://bu.dusays.com/2025/12/28/695147de20c81.jpg"
                    alt="VinylCard"
                    className="h-9 w-9 shrink-0 rounded-xl object-cover ring-1 ring-black/10 dark:ring-white/15"
                  />
                  <div className="min-w-0">
                    <h2
                      style={{ fontFamily: "var(--font-display)" }}
                      className="truncate text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
                    >
                      欢迎来到VinylCard唱片社区
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-[#6E6E73] dark:text-[#98989D]">
                      三步制作实体黑胶 / CD 收藏卡，支持实时交互与 3D 检视
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="关闭操作教程弹窗"
                  onClick={handleCloseWithMinimize}
                  className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Visual Workflow Overview + Interactive Tour Callout */}
              <div className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-6 py-5">
                {/* Clickable Release Notes Summary Tag */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedReleaseId(activeLatest.id);
                    setReleaseModalOpen(true);
                  }}
                  className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-black/[0.03] px-4 py-3 text-left transition-all hover:border-black/[0.14] hover:bg-black/[0.05] dark:border-white/[0.1] dark:bg-white/[0.045] dark:hover:border-white/[0.18] dark:hover:bg-white/[0.075]"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#64D2FF]" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          版本更新说明
                        </span>
                        <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#007AFF] tabular-nums dark:bg-[#0A84FF]/20 dark:text-[#64D2FF]">
                          {activeLatest.version}
                        </span>
                        {activeLatest.title && (
                          <span className="truncate text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {activeLatest.title}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                        {activeLatest.summary ||
                          "点击查看当前版本完整更新日志与功能说明。"}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-black/[0.05] px-2.5 py-1 text-[11px] font-medium text-[#3A3A3C] transition-colors group-hover:bg-black/[0.09] dark:bg-white/[0.08] dark:text-[#D1D1D6] dark:group-hover:bg-white/[0.14]">
                    <span>详情</span>
                    <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </button>

                {/* Primary Interactive Guided Tour Banner */}
                <div className="relative overflow-hidden rounded-2xl border border-black/[0.08] bg-white/55 p-4 dark:border-white/[0.12] dark:bg-white/[0.06]">
                  <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>第一次使用？试试交互式实景新手导航</span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                        高亮框选每个功能区域，配合指示箭头手把手带你认识界面、按钮与快捷操作。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartTour();
                      }}
                      className="am-glass-btn-contrast inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold whitespace-nowrap"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      <span>进入新手导航</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 3-Step Visual Workflow Cards (Connected Flow) */}
                <div>
                  <div className="mb-2.5 flex items-center justify-between text-[11px] font-semibold tracking-wider text-[#6E6E73] uppercase dark:text-[#98989D]">
                    <span>核心创作流程</span>
                    <span>全自动本地缓存 · 随时保存</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {VISUAL_FLOW_PILLARS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.step}
                          className="relative flex flex-col justify-between rounded-2xl border border-black/[0.07] bg-white/42 p-3.5 dark:border-white/[0.09] dark:bg-white/[0.04]"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]">
                                <Icon className="h-4 w-4" />
                              </div>
                              <span className="font-mono text-[10.5px] font-semibold text-[#6E6E73] dark:text-[#98989D]">
                                {item.badge}
                              </span>
                            </div>
                            <div className="mt-3 text-[13px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {item.title}
                            </div>
                            <p className="mt-1 text-[11.5px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                              {item.summary}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Gesture / Shortcut Chips */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-2.5 text-[11.5px] text-[#3A3A3C] dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#D1D1D6]">
                    <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      点选改字体：
                    </span>
                    直接点击预览卡片上的任意文字模块即可单独更换字体。
                  </div>
                  <div className="rounded-xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-2.5 text-[11.5px] text-[#3A3A3C] dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#D1D1D6]">
                    <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      拖拽调顺序：
                    </span>
                    预览区正面的正文模块支持直接上下拖拽重新排序。
                  </div>
                </div>
              </div>

              {/* Footer Copyright, Version & Action */}
              <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 border-t border-black/[0.08] px-6 py-3.5 dark:border-white/[0.1]">
                <div className="text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                  <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                    © 2026 CapyPola
                  </span>
                  <span className="mx-1.5 opacity-50">·</span>
                  <span>版本号：{activeLatest.version}</span>
                </div>

                <div className="flex flex-col items-end gap-1.5 text-right">
                  <button
                    type="button"
                    onClick={handleCloseWithMinimize}
                    className="am-glass-btn inline-flex h-8 items-center rounded-full px-4 text-xs font-medium"
                  >
                    直接开始制作
                  </button>
                  <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                    收起后可随时点击左上角「VinylCard」标题再次查看本指南
                  </span>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Release Update Markdown Details Modal */}
          <AnimatePresence>
            {releaseModalOpen && (
              <React.Fragment key="tutorial-release-detail-portal">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  onClick={() => setReleaseModalOpen(false)}
                  className="fixed inset-0 z-[105] bg-black/28 dark:bg-black/55"
                />
                <div className="pointer-events-none fixed inset-0 z-[106] flex items-center justify-center p-4 sm:p-6">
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
                    className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto flex max-h-[84vh] w-full max-w-[600px] flex-col overflow-hidden rounded-3xl"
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
                        onClick={() => setReleaseModalOpen(false)}
                        className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {releaseList.length > 1 && (
                      <div className="vc-db-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-black/[0.06] px-5 py-2.5 dark:border-white/[0.08]">
                        {releaseList.map((rel) => {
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

                    <div className="vc-db-scrollbar flex-1 overflow-y-auto px-5 py-4">
                      {activeDetailRelease.summary && (
                        <div className="mb-4 rounded-2xl border border-black/[0.06] bg-black/[0.025] px-4 py-2.5 text-xs leading-relaxed text-[#3A3A3C] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#D1D1D6]">
                          {activeDetailRelease.summary}
                        </div>
                      )}
                      <MarkdownRenderer content={activeDetailRelease.contentMd} />
                    </div>

                    <div className="flex shrink-0 items-center justify-end border-t border-black/[0.08] px-5 py-3 dark:border-white/[0.1]">
                      <button
                        type="button"
                        onClick={() => setReleaseModalOpen(false)}
                        className="am-glass-btn-contrast rounded-full px-4 py-1.5 text-xs font-semibold"
                      >
                        我知道了
                      </button>
                    </div>
                  </motion.div>
                </div>
              </React.Fragment>
            )}
          </AnimatePresence>
        </React.Fragment>
      )}
    </AnimatePresence>,
    document.body
  );
};

