import React from "react";
import { motion } from "motion/react";

interface GlassSwitchProps {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  ariaLabel?: string;
  interactive?: boolean;
}

/**
 * Uniform 42x24 toggle switch with 18x18 center circle positioned at exact 3px margins
 * on top, bottom, left (off), and right (on).
 */
export const GlassSwitchKnobTrack: React.FC<{ checked: boolean }> = ({ checked }) => (
  <span
    aria-hidden="true"
    className={`relative inline-block h-[24px] w-[42px] shrink-0 rounded-full transition-colors duration-200 ${
      checked
        ? "bg-[#1D1D1F] dark:bg-[#F5F5F7]"
        : "bg-black/[0.16] dark:bg-white/[0.2]"
    }`}
  >
    <motion.span
      initial={false}
      animate={{ x: checked ? 18 : 0 }}
      transition={{ type: "spring", stiffness: 520, damping: 32, mass: 0.58 }}
      className={`absolute top-[3px] left-[3px] block h-[18px] w-[18px] rounded-full shadow-[0_1px_2.5px_rgba(0,0,0,0.2)] ${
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
