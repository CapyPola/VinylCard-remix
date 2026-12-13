import React from "react";
import { motion } from "motion/react";

interface GlassSwitchProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  ariaLabel?: string;
  interactive?: boolean;
}

/**
 * Pixel-locked 40x24 toggle switch with a 16x16 knob and 4px uniform margins.
 * Because 40, 24, 16, and 4 are all multiples of 4px, every edge renders on
 * exact integer physical pixels at 100%, 125%, 150%, 175%, and 200% scaling.
 */
export const GlassSwitchKnobTrack: React.FC<{ checked: boolean }> = ({ checked }) => (
  <span
    aria-hidden="true"
    className={`relative inline-flex h-[24px] w-[40px] shrink-0 items-center rounded-full p-[4px] transition-colors duration-200 ${
      checked
        ? "bg-[#1D1D1F] dark:bg-[#F5F5F7]"
        : "bg-black/[0.16] dark:bg-white/[0.2]"
    }`}
  >
    <motion.span
      initial={false}
      animate={{ x: checked ? 16 : 0 }}
      transition={{ type: "spring", stiffness: 520, damping: 32, mass: 0.58 }}
      className={`block h-[16px] w-[16px] shrink-0 rounded-full shadow-[0_1px_2.5px_rgba(0,0,0,0.2)] ${
        checked
          ? "bg-white dark:bg-[#1D1D1F]"
          : "bg-white dark:bg-[#E5E5EA]"
      }`}
    />
  </span>
);

export const GlassSwitch: React.FC<GlassSwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  interactive = true,
}) => {
  if (!interactive) {
    return <GlassSwitchKnobTrack checked={checked} />;
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange?.(!checked)}
      className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 focus:outline-none"
    >
      <GlassSwitchKnobTrack checked={checked} />
    </button>
  );
};
