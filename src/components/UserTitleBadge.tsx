import React from "react";
import type { UserTitleTier } from "../types/user";

interface UserTitleBadgeProps {
  tier: UserTitleTier;
  size?: "xs" | "sm";
  surface?: "auto" | "dark";
  className?: string;
}

export const UserTitleBadge: React.FC<UserTitleBadgeProps> = ({
  tier,
  size = "xs",
  surface = "auto",
  className = "",
}) => {
  const padClass =
    size === "sm"
      ? "px-1.5 py-[2.5px] text-[10.5px]"
      : "px-1.5 py-[1.5px] text-[9.5px]";

  if (tier === "admin") {
    return (
      <span
        className={`vc-title-admin-border inline-flex shrink-0 items-center rounded-[6px] p-[1.25px] leading-none select-none ${className}`}
      >
        <span
          className={`inline-flex items-center rounded-[4.75px] font-semibold leading-none tracking-tight whitespace-nowrap ${padClass} ${
            surface === "dark"
              ? "bg-[#16161A] text-white"
              : "bg-[#F5F5F7] text-[#1D1D1F] dark:bg-[#1E1E22] dark:text-[#F5F5F7]"
          }`}
        >
          管理员
        </span>
      </span>
    );
  }

  if (tier === "test") {
    return (
      <span
        className={`inline-flex shrink-0 items-center rounded-[6px] border font-semibold leading-none tracking-tight whitespace-nowrap select-none ${padClass} ${
          surface === "dark"
            ? "border-[#FF9F0A] bg-[#FF9F0A]/18 text-[#FFB340]"
            : "border-[#FF9500] bg-[#FF9500]/10 text-[#B85D00] dark:border-[#FF9F0A] dark:bg-[#FF9F0A]/14 dark:text-[#FFB340]"
        } ${className}`}
      >
        测试账户
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-[6px] border font-semibold leading-none tracking-tight whitespace-nowrap select-none ${padClass} ${
        surface === "dark"
          ? "border-[#3898FF] bg-[#0A84FF]/20 text-[#75C5FF]"
          : "border-[#007AFF] bg-[#007AFF]/10 text-[#005FCC] dark:border-[#0A84FF] dark:bg-[#0A84FF]/14 dark:text-[#5AC8FA]"
      } ${className}`}
    >
      普通用户
    </span>
  );
};
