import React, { useEffect, useState } from "react";
import { User } from "lucide-react";
import type { UserProfile } from "../types/user";
import { resolveDisplayCoverUrl } from "./VinylCard";

interface UserAvatarSquareProps {
  user: UserProfile | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarSquareProps["size"]>, string> = {
  sm: "h-6 w-6 rounded-[7px] text-[11px]",
  md: "h-9 w-9 rounded-[10px] text-sm",
  lg: "h-14 w-14 rounded-2xl text-lg",
  xl: "h-20 w-20 rounded-[20px] text-2xl",
};

const ICON_CLASSES: Record<NonNullable<UserAvatarSquareProps["size"]>, string> = {
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
  lg: "h-6 w-6",
  xl: "h-8 w-8",
};

export const UserAvatarSquare: React.FC<UserAvatarSquareProps> = ({
  user,
  size = "sm",
  className = "",
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [user?.avatarUrl]);

  const avatarSrc = user?.avatarUrl ? resolveDisplayCoverUrl(user.avatarUrl) : "";
  const showImage = Boolean(user && avatarSrc && !imgError);
  const initialChar = (
    user?.nickname?.trim() ||
    user?.username?.trim() ||
    "U"
  )
    .slice(0, 1)
    .toUpperCase();

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ring-1 ring-black/10 dark:ring-white/15 ${
        SIZE_CLASSES[size]
      } ${
        !user
          ? "bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.1] dark:text-[#AEAEB2]"
          : showImage
            ? "bg-[#E5E0D6] dark:bg-[#2C2C2E]"
            : "bg-[#1D1D1F] font-semibold text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]"
      } ${className}`}
    >
      {!user ? (
        <User className={ICON_CLASSES[size]} />
      ) : showImage ? (
        <img
          src={avatarSrc}
          alt={user.nickname || user.username}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover select-none"
        />
      ) : (
        <span className="select-none">{initialChar}</span>
      )}
    </span>
  );
};
