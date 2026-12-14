import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, RotateCcw, X, ZoomIn } from "lucide-react";
import {
  exportAvatarCanvasToWebp,
  tryUploadMediaToServer,
} from "../utils/imageProcessor";

interface AvatarCropModalProps {
  open: boolean;
  imageSrc: string;
  onClose: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

const CROP_STAGE_SIZE = 272;
const OUTPUT_SIZE = 256;

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  open,
  imageSrc,
  onClose,
  onConfirm,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: 1,
    h: 1,
  });
  const [imageReady, setImageReady] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const baseScale =
    naturalSize.w > 0 && naturalSize.h > 0
      ? Math.max(CROP_STAGE_SIZE / naturalSize.w, CROP_STAGE_SIZE / naturalSize.h)
      : 1;

  const effectiveScale = baseScale * zoom;
  const renderedW = naturalSize.w * effectiveScale;
  const renderedH = naturalSize.h * effectiveScale;

  const clampOffset = (
    nextX: number,
    nextY: number,
    scaleMultiplier = zoom
  ): { x: number; y: number } => {
    const s = baseScale * scaleMultiplier;
    const w = naturalSize.w * s;
    const h = naturalSize.h * s;
    const maxX = Math.max(0, (w - CROP_STAGE_SIZE) / 2);
    const maxY = Math.max(0, (h - CROP_STAGE_SIZE) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nextX)),
      y: Math.max(-maxY, Math.min(maxY, nextY)),
    };
  };

  useEffect(() => {
    if (!open || !imageSrc) {
      setImageReady(false);
      return;
    }
    setImageReady(false);
    setZoom(1);
    setOffset({ x: 0, y: 0 });

    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setNaturalSize({
        w: img.naturalWidth || img.width || 1,
        h: img.naturalHeight || img.height || 1,
      });
      setImageReady(true);
    };
    img.src = imageSrc;
  }, [open, imageSrc]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((prevZoom) => {
        const nextZoom = Math.min(3, Math.max(1, prevZoom - e.deltaY * 0.0018));
        setOffset((cur) => clampOffset(cur.x, cur.y, nextZoom));
        return Number(nextZoom.toFixed(3));
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [open, baseScale, naturalSize]);

  const handleConfirmCrop = async () => {
    const img = imgRef.current;
    if (!img || !imageReady) return;

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const ratio = OUTPUT_SIZE / CROP_STAGE_SIZE;
    const drawW = renderedW * ratio;
    const drawH = renderedH * ratio;
    const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
    const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    const dataUrl = exportAvatarCanvasToWebp(canvas, 0.85);
    const uploadedUrl = await tryUploadMediaToServer("avatars", dataUrl);
    onConfirm(uploadedUrl || dataUrl);
  };

  if (typeof document === "undefined") return null;

  const zoomPct = Math.round(((zoom - 1) / 2) * 100);

  return createPortal(
    <AnimatePresence>
      {open && (
        <React.Fragment key="avatar-crop-portal">
          <motion.div
            key="avatar-crop-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={onClose}
            className="fixed inset-0 z-[105] bg-black/25 dark:bg-black/55"
          />
          <div className="pointer-events-none fixed inset-0 z-[106] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              key="avatar-crop-dialog"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="裁切个人头像"
              style={{
                backdropFilter: "blur(60px) saturate(220%)",
                WebkitBackdropFilter: "blur(60px) saturate(220%)",
              }}
              className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto flex w-full max-w-[400px] flex-col overflow-hidden rounded-3xl"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-3 border-b border-black/[0.08] px-5 py-3.5 dark:border-white/[0.1]">
                <div>
                  <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    编辑个人头像
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                    拖动图片调整位置，缩放裁切为方形头像
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="取消头像裁切"
                  onClick={onClose}
                  className="am-glass-btn flex h-8 w-8 items-center justify-center rounded-full"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Crop Stage */}
              <div className="flex flex-col items-center gap-4 px-5 py-5">
                <div
                  ref={stageRef}
                  onPointerDown={(e) => {
                    if (!imageReady || e.button !== 0) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragRef.current = {
                      active: true,
                      startX: e.clientX,
                      startY: e.clientY,
                      originX: offset.x,
                      originY: offset.y,
                    };
                    setIsDragging(true);
                  }}
                  onPointerMove={(e) => {
                    const st = dragRef.current;
                    if (!st || !st.active) return;
                    const next = clampOffset(
                      st.originX + (e.clientX - st.startX),
                      st.originY + (e.clientY - st.startY)
                    );
                    setOffset(next);
                  }}
                  onPointerUp={() => {
                    dragRef.current = null;
                    setIsDragging(false);
                  }}
                  onPointerCancel={() => {
                    dragRef.current = null;
                    setIsDragging(false);
                  }}
                  style={{
                    width: `${CROP_STAGE_SIZE}px`,
                    height: `${CROP_STAGE_SIZE}px`,
                  }}
                  className={`relative overflow-hidden rounded-2xl border border-black/15 bg-[#E5E0D6] select-none touch-none dark:border-white/20 dark:bg-[#242426] ${
                    isDragging ? "cursor-grabbing" : "cursor-grab"
                  }`}
                >
                  {imageReady && imageSrc && (
                    <img
                      src={imageSrc}
                      alt="头像裁切预览"
                      draggable={false}
                      style={{
                        width: `${renderedW}px`,
                        height: `${renderedH}px`,
                        maxWidth: "none",
                        maxHeight: "none",
                        transform: `translate3d(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px), 0)`,
                      }}
                      className="pointer-events-none absolute top-1/2 left-1/2 select-none"
                    />
                  )}

                  {/* Subtle rule-of-thirds guide grid */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                  >
                    <span className="absolute top-1/3 right-0 left-0 h-px bg-white/30" />
                    <span className="absolute top-2/3 right-0 left-0 h-px bg-white/30" />
                    <span className="absolute top-0 bottom-0 left-1/3 w-px bg-white/30" />
                    <span className="absolute top-0 bottom-0 left-2/3 w-px bg-white/30" />
                    <span className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/35" />
                  </div>
                </div>

                {/* Zoom Controls */}
                <div className="flex w-full items-center gap-3 px-1">
                  <ZoomIn className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]" />
                  <input
                    type="range"
                    aria-label="缩放头像图片"
                    min={1}
                    max={3}
                    step={0.02}
                    value={zoom}
                    onChange={(e) => {
                      const nextZoom = Number(e.target.value);
                      setZoom(nextZoom);
                      setOffset((cur) => clampOffset(cur.x, cur.y, nextZoom));
                    }}
                    style={{ "--range-pct": `${zoomPct}%` } as React.CSSProperties}
                    className="flex-1"
                  />
                  <span className="w-10 shrink-0 text-right font-mono text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                    {zoom.toFixed(1)}×
                  </span>
                  <button
                    type="button"
                    title="重置位置与缩放"
                    onClick={() => {
                      setZoom(1);
                      setOffset({ x: 0, y: 0 });
                    }}
                    className="am-glass-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-2 border-t border-black/[0.08] px-5 py-3.5 dark:border-white/[0.1]">
                <button
                  type="button"
                  onClick={onClose}
                  className="am-glass-btn rounded-full px-4 py-1.5 text-xs font-medium"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={!imageReady}
                  onClick={handleConfirmCrop}
                  className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-45"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>确认裁切</span>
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
