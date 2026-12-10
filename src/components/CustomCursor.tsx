import React, { useEffect, useState } from "react";
import { motion } from "motion/react";

export const CustomCursor: React.FC = () => {
  const [pos, setPos] = useState({ x: -100, y: -100 });
  const [isPressed, setIsPressed] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(pointer: coarse)").matches
    ) {
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      setPos({ x: e.clientX, y: e.clientY });
      if (!isVisible) setIsVisible(true);
    };

    const onMouseDown = () => setIsPressed(true);
    const onMouseUp = () => setIsPressed(false);
    const onMouseLeave = () => setIsVisible(false);

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    document.addEventListener("mouseleave", onMouseLeave);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [isVisible]);

  if (!isVisible) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden no-print">
      {/* Outer subtle white glowing aura */}
      <motion.div
        className="absolute h-7 w-7 rounded-full bg-white/25 blur-[4px] dark:bg-white/20 shadow-[0_0_12px_rgba(255,255,255,0.45)]"
        style={{
          left: pos.x - 14,
          top: pos.y - 14,
        }}
        animate={{
          scale: isPressed ? 1.3 : 1.0,
          opacity: isPressed ? 0.8 : 0.5,
        }}
        transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
      />
      {/* Inner frosted glass luminous dot */}
      <motion.div
        className="absolute h-3.5 w-3.5 rounded-full bg-white/70 backdrop-blur-md border border-white/80 shadow-[0_2px_8px_rgba(0,0,0,0.15)] dark:bg-white/50 dark:border-white/40 dark:shadow-[0_2px_10px_rgba(0,0,0,0.4)]"
        style={{
          left: pos.x - 7,
          top: pos.y - 7,
        }}
        animate={{
          scale: isPressed ? 1.25 : 1.0,
          opacity: isPressed ? 0.95 : 0.85,
        }}
        transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
      />
    </div>
  );
};
