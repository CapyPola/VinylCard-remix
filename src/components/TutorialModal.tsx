import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Compass,
  Disc3,
  MousePointerClick,
  Printer,
  Sparkles,
  X,
} from "lucide-react";

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
  onStartTour: () => void;
}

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

export const TutorialModal: React.FC<TutorialModalProps> = ({
  open,
  onClose,
  onStartTour,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <React.Fragment key="tutorial-modal-portal">
          <motion.div
            key="tutorial-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={onClose}
            className="fixed inset-0 z-[95] bg-black/18 dark:bg-black/45"
          />
          <div className="pointer-events-none fixed inset-0 z-[96] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              key="tutorial-dialog"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="VinylCard 操作指南与新手引导"
              style={{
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
                      欢迎来到 VinylCard 档案工坊
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-[#6E6E73] dark:text-[#98989D]">
                      三步制作实体黑胶 / CD 收藏卡，支持实时交互与 3D 检视
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="关闭操作教程弹窗"
                  onClick={onClose}
                  className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Visual Workflow Overview + Interactive Tour Callout */}
              <div className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-6 py-5">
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

              {/* Footer Copyright & Action */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-black/[0.08] px-6 py-3.5 dark:border-white/[0.1]">
                <div className="text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                  <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                    © 2026 CapyPola
                  </span>
                  <span className="mx-1.5 opacity-50">·</span>
                  <span>作者 / 设计者：CapyPola</span>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="am-glass-btn inline-flex h-8 items-center rounded-full px-4 text-xs font-medium"
                >
                  直接开始制作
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
