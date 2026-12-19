import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code2,
  Disc,
  Disc3,
  Download,
  Eye,
  FileJson,
  FileText,
  FolderOpen,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MailOpen,
  Pencil,
  PenLine,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import {
  normalizeCatalogNumber,
  type CommunityCardEntry,
} from "../data/communityCards";
import {
  getEffectiveCardDimensions,
  PAPER_STOCK_OPTIONS,
  type PaperStock,
  type VinylCardData,
} from "../types/card";
import {
  resolveUserTitleTier,
  type SystemNotificationMessage,
  type UserProfile,
} from "../types/user";
import {
  dedupeNotifications,
  formatUploadDateTime,
} from "../utils/userLibraryStore";
import {
  createAdminRelease,
  deleteAdminRelease,
  fetchAdminWeComStatus,
  fetchReleases,
  sendAdminWeComTest,
  updateAdminRelease,
  updateDbPassword,
  updateDbProfile,
  type ReleaseUpdateEntry,
  type WeComAdminStatus,
} from "../utils/dbApiClient";
import {
  validateEmailFormat,
  validateNicknameFormat,
  validatePasswordFormat,
} from "../utils/userSession";
import { AppleGlassSelect } from "./AppleGlassSelect";
import { AvatarCropModal } from "./AvatarCropModal";
import { DatabaseAdminPanel } from "./DatabaseAdminPanel";
import { FluidSegmentedControl } from "./FluidSegmentedControl";
import { GlassSwitch } from "./GlassSwitch";
import { GlassTextarea } from "./GlassTextarea";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { UserAvatarSquare } from "./UserAvatarSquare";
import { UserTitleBadge } from "./UserTitleBadge";
import {
  DEFAULT_COVER_PLACEHOLDER_URL,
  formatBackArtistDisplay,
  handleCoverImageError,
  resolveDisplayCoverUrl,
  VinylCard,
} from "./VinylCard";

type UserCenterSection =
  | "profile"
  | "notifications"
  | "preferences"
  | "security"
  | "cards"
  | "moderation"
  | "releases"
  | "database";

interface UserCenterPanelProps {
  user: UserProfile;
  savedCards: VinylCardData[];
  reviewEntries?: CommunityCardEntry[];
  communityLibrary?: CommunityCardEntry[];
  notifications?: SystemNotificationMessage[];
  onMarkNotificationRead?: (id: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onDeleteNotification?: (id: string) => void;
  onExportSingleCard?: (card: VinylCardData) => void;
  onApproveUpload?: (entryId: string, note?: string) => void;
  onRejectUpload?: (entryId: string, note: string) => void;
  onUserChange: (nextUser: UserProfile | null) => void;
  onLogout: () => void;
  onOpenArchive: () => void;
  onLoadCard: (card: VinylCardData) => void;
  onExportLibrary: () => void;
  onShowNotice: (type: "info" | "error" | "success", message: string) => void;
  onReleaseUpdated?: () => void;
}

const ADMIN_REVIEW_PRESETS: Array<{
  group: "approve" | "reject";
  groupLabel: string;
  items: string[];
}> = [
  {
    group: "approve",
    groupLabel: "审核通过预设回复",
    items: [
      "版本信息清晰，确认为不同发行版次，审核通过并上线。",
      "曲目、厂牌与年代资料完整准确，符合社区收录标准，予以通过。",
      "核对编号差异无误，卡片排版规范，已批准公开展示。",
    ],
  },
  {
    group: "reject",
    groupLabel: "审核驳回预设回复",
    items: [
      "唱片编号与社区已有卡片完全一致，且版次信息无明显差异，暂不重复收录。",
      "专辑名称、艺人或厂牌等核心元数据填写不完整，请补充后重新提交。",
      "唱片编号或发行年份存在明显误填，请核对实体信息并在编辑器修改后重传。",
      "封面图片模糊、缺失或与专辑信息不符，请更换清晰封面后再次投稿。",
    ],
  },
];

interface ReviewNoteInputWithPresetsProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
}

const ReviewNoteInputWithPresets: React.FC<ReviewNoteInputWithPresetsProps> = ({
  value,
  onChange,
  placeholder = "填写审核备注或驳回原因（可选）",
}) => {
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    placeAbove: boolean;
  } | null>(null);

  const updateMenuPosition = () => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < 250 && rect.top > spaceBelow;
    const maxW = Math.max(240, window.innerWidth - 24);
    const desiredW = Math.min(maxW, Math.max(rect.width, 340));
    const clampedLeft = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - desiredW - 12)
    );
    setMenuPos({
      left: clampedLeft,
      width: desiredW,
      top: placeAbove ? undefined : rect.bottom + 6,
      bottom: placeAbove ? window.innerHeight - rect.top + 6 : undefined,
      placeAbove,
    });
  };

  useEffect(() => {
    if (!open) return;
    updateMenuPosition();
    const handleViewportChange = () => updateMenuPosition();
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        (anchorRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={anchorRef} className="relative min-w-0 flex-1">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="am-glass-input w-full rounded-xl py-1.5 pr-8 pl-3 text-xs placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
      />
      <button
        type="button"
        aria-label={open ? "收起预设回复语" : "展开预设回复语"}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setOpen((prev) => !prev);
          inputRef.current?.focus();
        }}
        className="absolute top-1/2 right-1.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-[#6E6E73] transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:bg-white/[0.1] dark:hover:text-[#F5F5F7]"
      >
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && menuPos && (
              <motion.div
                ref={menuRef}
                initial={{ opacity: 0, scale: 0.97, y: menuPos.placeAbove ? 4 : -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: menuPos.placeAbove ? 4 : -4 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  position: "fixed",
                  left: `${menuPos.left}px`,
                  width: `${menuPos.width}px`,
                  top: menuPos.top !== undefined ? `${menuPos.top}px` : undefined,
                  bottom:
                    menuPos.bottom !== undefined ? `${menuPos.bottom}px` : undefined,
                  zIndex: 9990,
                  backdropFilter: "blur(60px) saturate(220%)",
                  WebkitBackdropFilter: "blur(60px) saturate(220%)",
                }}
                className="am-glass-dropdown no-scrollbar max-h-[270px] overflow-y-auto rounded-2xl p-2 shadow-xl backdrop-blur-[60px] backdrop-saturate-[220%]"
              >
                <div className="space-y-2.5">
                  {ADMIN_REVIEW_PRESETS.map((section) => (
                    <div key={section.group}>
                      <div
                        className={`flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] font-semibold ${
                          section.group === "approve"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-red-700 dark:text-red-400"
                        }`}
                      >
                        {section.group === "approve" ? (
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                        ) : (
                          <XCircle className="h-3 w-3 shrink-0" />
                        )}
                        <span>{section.groupLabel}</span>
                      </div>
                      <div className="space-y-0.5">
                        {section.items.map((preset) => {
                          const isActive = value.trim() === preset;
                          return (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                onChange(preset);
                                setOpen(false);
                              }}
                              className={`flex w-full items-start gap-2 rounded-xl px-2.5 py-1.5 text-left text-[11.5px] leading-snug transition-colors ${
                                isActive
                                  ? "bg-black/[0.08] font-medium text-[#1D1D1F] dark:bg-white/[0.14] dark:text-white"
                                  : "text-[#1D1D1F] hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                              }`}
                            >
                              <span className="flex-1 break-words">{preset}</span>
                              {isActive && (
                                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};

function formatDateLabel(ts: number): string {
  if (!ts) return "—";
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const UserCenterPanel: React.FC<UserCenterPanelProps> = ({
  user,
  savedCards,
  reviewEntries = [],
  communityLibrary = [],
  notifications = [],
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onDeleteNotification,
  onExportSingleCard,
  onApproveUpload,
  onRejectUpload,
  onUserChange,
  onLogout,
  onOpenArchive,
  onLoadCard,
  onExportLibrary,
  onShowNotice,
  onReleaseUpdated,
}) => {
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const isAdmin = user.role === "admin";

  const pendingReviews = useMemo(
    () =>
      reviewEntries.filter((e) => (e.reviewStatus ?? "approved") === "pending"),
    [reviewEntries]
  );

  const dedupedNotifications = useMemo(
    () => dedupeNotifications(notifications, user),
    [notifications, user]
  );

  const sortedNotifications = useMemo(
    () => [...dedupedNotifications].sort((a, b) => b.createdAt - a.createdAt),
    [dedupedNotifications]
  );
  const unreadNotificationCount = useMemo(
    () => sortedNotifications.filter((n) => !n.read).length,
    [sortedNotifications]
  );
  const adminReviewMailCount = useMemo(
    () =>
      sortedNotifications.filter((n) => n.type === "admin_review_request").length,
    [sortedNotifications]
  );

  const [activeSection, setActiveSection] = useState<UserCenterSection>(() => {
    if (
      isAdmin &&
      (dedupeNotifications(notifications, user).some((n) => !n.read) ||
        reviewEntries.some((e) => (e.reviewStatus ?? "approved") === "pending"))
    ) {
      return "notifications";
    }
    return "profile";
  });
  const [mailFilter, setMailFilter] = useState<"all" | "unread" | "review">(() =>
    isAdmin ? "review" : "all"
  );
  const [selectedMailId, setSelectedMailId] = useState<string | null>(null);
  const [pinnedUnreadMailId, setPinnedUnreadMailId] = useState<string | null>(null);
  const [mailCardSide, setMailCardSide] = useState<"front" | "back">("front");
  const [showRawArchiveJson, setShowRawArchiveJson] = useState(false);

  const [moderationFilter, setModerationFilter] = useState<"pending" | "all">(
    "pending"
  );
  const [reviewNotesDraft, setReviewNotesDraft] = useState<Record<string, string>>(
    {}
  );
  const [inspectEntry, setInspectEntry] = useState<CommunityCardEntry | null>(
    null
  );
  const [inspectSide, setInspectSide] = useState<"front" | "back">("front");

  const [nicknameDraft, setNicknameDraft] = useState(user.nickname);
  const [emailDraft, setEmailDraft] = useState(user.email);
  const [bioDraft, setBioDraft] = useState(user.bio);
  const [avatarUrlDraft, setAvatarUrlDraft] = useState(user.avatarUrl);

  // Avatar crop modal state
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [pendingCropSrc, setPendingCropSrc] = useState("");

  // Password form state
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmNewPw, setConfirmNewPw] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);

  // Admin Release Update Markdown CMS state
  const releaseTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [releasesList, setReleasesList] = useState<ReleaseUpdateEntry[]>([]);
  const [releasesLoading, setReleasesLoading] = useState(false);
  const [releaseBusy, setReleaseBusy] = useState(false);
  const [editingReleaseId, setEditingReleaseId] = useState<string | null>(null);
  const [releaseVersion, setReleaseVersion] = useState("");
  const [releaseTitle, setReleaseTitle] = useState("");
  const [releaseSummary, setReleaseSummary] = useState("");
  const [releaseContentMd, setReleaseContentMd] = useState("");
  const [releaseEditorMode, setReleaseEditorMode] = useState<"edit" | "preview">("edit");
  const [pendingDeleteReleaseId, setPendingDeleteReleaseId] = useState<string | null>(null);
  const [weComStatus, setWeComStatus] = useState<WeComAdminStatus | null>(null);
  const [weComTesting, setWeComTesting] = useState(false);

  const loadAdminReleases = async () => {
    setReleasesLoading(true);
    try {
      const res = await fetchReleases();
      setReleasesList(res.releases || []);
    } catch (err) {
      onShowNotice(
        "error",
        err instanceof Error ? err.message : "读取版本更新记录失败"
      );
    } finally {
      setReleasesLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin && activeSection === "releases") {
      void loadAdminReleases();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, activeSection]);

  useEffect(() => {
    if (!isAdmin || activeSection !== "moderation") return;
    let cancelled = false;
    fetchAdminWeComStatus()
      .then((res) => {
        if (!cancelled) setWeComStatus(res.status);
      })
      .catch(() => {
        // ignore silent status fetch errors
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, activeSection]);

  const handleTestWeComPush = async () => {
    if (weComTesting) return;
    setWeComTesting(true);
    try {
      const res = await sendAdminWeComTest();
      onShowNotice("success", res.message || "测试通知已推送至企业微信");
    } catch (err) {
      onShowNotice(
        "error",
        err instanceof Error ? err.message : "企业微信通知推送失败"
      );
    } finally {
      setWeComTesting(false);
    }
  };

  const resetReleaseForm = () => {
    setEditingReleaseId(null);
    setReleaseVersion("");
    setReleaseTitle("");
    setReleaseSummary("");
    setReleaseContentMd("");
    setReleaseEditorMode("edit");
  };

  const handleEditRelease = (item: ReleaseUpdateEntry) => {
    setEditingReleaseId(item.id);
    setReleaseVersion(item.version);
    setReleaseTitle(item.title);
    setReleaseSummary(item.summary);
    setReleaseContentMd(item.contentMd);
    setReleaseEditorMode("edit");
  };

  const handleSubmitRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    const version = releaseVersion.trim();
    const title = releaseTitle.trim();
    const summary = releaseSummary.trim();
    const contentMd = releaseContentMd.replace(/\r\n?/g, "\n");
    if (!version || !title || !contentMd.trim()) {
      onShowNotice("error", "请填写版本号、更新标题与 Markdown 更新内容");
      return;
    }
    setReleaseBusy(true);
    try {
      if (editingReleaseId) {
        await updateAdminRelease(editingReleaseId, {
          version,
          title,
          summary,
          contentMd,
        });
        onShowNotice("success", `版本 ${version} 更新说明已保存并同步`);
      } else {
        await createAdminRelease({
          version,
          title,
          summary,
          contentMd,
        });
        onShowNotice("success", `已发布新版本 ${version} 更新说明，全站用户立即可见`);
      }
      resetReleaseForm();
      await loadAdminReleases();
      onReleaseUpdated?.();
    } catch (err) {
      onShowNotice("error", err instanceof Error ? err.message : "保存版本更新失败");
    } finally {
      setReleaseBusy(false);
    }
  };

  const handleConfirmDeleteRelease = async (id: string) => {
    setReleaseBusy(true);
    try {
      await deleteAdminRelease(id);
      if (editingReleaseId === id) {
        resetReleaseForm();
      }
      setPendingDeleteReleaseId(null);
      await loadAdminReleases();
      onReleaseUpdated?.();
      onShowNotice("info", "已删除该条版本更新记录");
    } catch (err) {
      onShowNotice("error", err instanceof Error ? err.message : "删除版本更新失败");
    } finally {
      setReleaseBusy(false);
    }
  };

  useEffect(() => {
    setNicknameDraft(user.nickname ?? "");
    setEmailDraft(user.email ?? "");
    setBioDraft(user.bio ?? "");
    setAvatarUrlDraft(user.avatarUrl ?? "");
    if (
      !isAdmin &&
      (activeSection === "moderation" ||
        activeSection === "releases" ||
        activeSection === "database")
    ) {
      setActiveSection("profile");
    }
    if (!isAdmin && mailFilter === "review") {
      setMailFilter("all");
    }
  }, [user, isAdmin, activeSection, mailFilter]);

  const filteredNotifications = useMemo(() => {
    if (mailFilter === "review" && isAdmin) {
      return sortedNotifications.filter(
        (n) => n.type === "admin_review_request"
      );
    }
    if (mailFilter === "unread") {
      return sortedNotifications.filter(
        (n) => !n.read || (pinnedUnreadMailId !== null && n.id === pinnedUnreadMailId)
      );
    }
    return sortedNotifications;
  }, [sortedNotifications, mailFilter, isAdmin, pinnedUnreadMailId]);

  useEffect(() => {
    if (activeSection !== "notifications" || mailFilter !== "unread") {
      setPinnedUnreadMailId(null);
    }
  }, [activeSection, mailFilter]);

  useEffect(() => {
    if (activeSection !== "notifications") return;
    if (filteredNotifications.length === 0) {
      setSelectedMailId(null);
      return;
    }
    if (
      !selectedMailId ||
      !filteredNotifications.some((m) => m.id === selectedMailId)
    ) {
      const first = filteredNotifications[0];
      setSelectedMailId(first.id);
      if (mailFilter !== "unread" && !first.read) {
        onMarkNotificationRead?.(first.id);
      }
    }
  }, [activeSection, filteredNotifications, selectedMailId, mailFilter, onMarkNotificationRead]);

  const selectedMail = useMemo(
    () =>
      filteredNotifications.find((m) => m.id === selectedMailId) ??
      filteredNotifications[0] ??
      null,
    [filteredNotifications, selectedMailId]
  );

  const handleSelectMail = (msg: SystemNotificationMessage) => {
    setSelectedMailId(msg.id);
    setMailCardSide("front");
    setShowRawArchiveJson(false);
    if (mailFilter === "unread" && !msg.read) {
      setPinnedUnreadMailId(msg.id);
    }
    if (!msg.read) {
      onMarkNotificationRead?.(msg.id);
    }
  };

  const lpCount = savedCards.filter((c) => (c.cardFormat ?? "lp") === "lp").length;
  const cdCount = savedCards.filter((c) => c.cardFormat === "cd").length;

  const isProfileDirty =
    nicknameDraft !== (user.nickname ?? "") ||
    emailDraft !== (user.email ?? "") ||
    bioDraft !== (user.bio ?? "") ||
    avatarUrlDraft !== (user.avatarUrl ?? "");

  const handleAvatarFileSelected = (file: File) => {
    const reader = new FileReader();
    reader.onerror = () => {
      onShowNotice("error", "读取头像图片文件失败");
    };
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) {
        onShowNotice("error", "无法解析该图片内容");
        return;
      }
      setPendingCropSrc(result);
      setCropModalOpen(true);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNickname = nicknameDraft.trim();
    const cleanEmail = emailDraft.trim().toLowerCase();

    const nickErr = validateNicknameFormat(cleanNickname);
    if (nickErr) {
      onShowNotice("error", nickErr);
      return;
    }
    const emailErr = validateEmailFormat(cleanEmail);
    if (emailErr) {
      onShowNotice("error", emailErr);
      return;
    }
    try {
      const res = await updateDbProfile({
        nickname: cleanNickname,
        email: cleanEmail,
        bio: bioDraft.trim(),
        avatarUrl: avatarUrlDraft.trim(),
      });
      onUserChange(res.user);
      onShowNotice("success", "个人资料已保存并同步至数据库");
    } catch (err) {
      onShowNotice("error", err instanceof Error ? err.message : "保存个人资料失败");
    }
  };

  const handleUpdatePreferences = async (
    patch: Partial<UserProfile["preferences"]>
  ) => {
    try {
      const res = await updateDbProfile({
        preferences: {
          ...user.preferences,
          ...patch,
        },
      });
      onUserChange(res.user);
      onShowNotice("success", "偏好设置已保存并同步至数据库");
    } catch (err) {
      onShowNotice("error", err instanceof Error ? err.message : "保存偏好设置失败");
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    const pwErr = validatePasswordFormat(newPw);
    if (pwErr) {
      setPwError(pwErr);
      return;
    }
    if (newPw !== confirmNewPw) {
      setPwError("两次输入的新密码不一致");
      return;
    }
    try {
      await updateDbPassword({
        currentPassword: currentPw,
        newPassword: newPw,
      });
      setCurrentPw("");
      setNewPw("");
      setConfirmNewPw("");
      onShowNotice("success", "登录密码已更新");
    } catch (err) {
      setPwError(err instanceof Error ? err.message : "密码修改失败");
    }
  };

  const draftAvatarSrc = avatarUrlDraft ? resolveDisplayCoverUrl(avatarUrlDraft) : "";

  return (
    <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden lg:h-full">
      <div
        aria-hidden="true"
        className="am-editor-pane pointer-events-none absolute inset-0 z-0"
      />
      <div className="no-scrollbar relative z-10 min-w-0 flex-1 overflow-y-auto px-4 pt-5 pb-20 sm:px-6 sm:pt-6 lg:px-9 lg:pt-7 lg:pb-20">
        <div className="mx-auto w-full max-w-[1160px] min-w-0 space-y-5 sm:space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-black/[0.07] pb-4 dark:border-white/[0.08]">
            <div>
              <h1
                style={{ fontFamily: "var(--font-display)" }}
                className="text-2xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                用户中心
              </h1>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>退出登录</span>
            </button>
          </div>

          <div className="space-y-6">
            {/* Profile Summary Banner */}
            <div className="am-glass-card rounded-3xl p-4 sm:p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-4">
                  <UserAvatarSquare user={user} size="xl" />

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {user.nickname || user.username}
                      </h2>
                      <UserTitleBadge tier={resolveUserTitleTier(user)} size="sm" />
                      <span className="font-mono text-xs text-[#6E6E73] dark:text-[#98989D]">
                        @{user.username}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                      <span>{user.email || "未绑定邮箱"}</span>
                      <span aria-hidden="true">·</span>
                      <span>加入于 {formatDateLabel(user.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>最近登录 {formatDateLabel(user.lastLoginAt)}</span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                      {user.bio?.trim()
                        ? user.bio
                        : "这个人很神秘，什么都没有留下"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-5 border-t border-black/[0.06] pt-4 text-left tabular-nums sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6 dark:border-white/[0.08]">
                  <div>
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      档案总数
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {savedCards.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      黑胶 LP
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {lpCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      CD 卡片
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {cdCount}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {isAdmin &&
              pendingReviews.length > 0 &&
              activeSection !== "notifications" &&
              activeSection !== "moderation" && (
                <div className="am-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-3.5 dark:border-amber-400/25 dark:bg-amber-400/10">
                  <div className="flex min-w-0 items-center gap-2.5 text-xs text-[#1D1D1F] dark:text-[#F5F5F7]">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="truncate font-medium">
                      管理员通知：收到 {pendingReviews.length} 封用户卡片审核邮件等待处理
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMailFilter("review");
                      setActiveSection("notifications");
                    }}
                    className="am-glass-btn-contrast inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>查看审核邮件</span>
                  </button>
                </div>
              )}

            {/* Sub-navigation (Dropdown on Mobile, Segmented Control on Desktop) */}
            <div className="sm:hidden">
              <AppleGlassSelect<UserCenterSection>
                ariaLabel="用户中心功能分区"
                size="sm"
                value={activeSection}
                onChange={setActiveSection}
                options={[
                  ...(isAdmin
                    ? [
                        {
                          value: "notifications" as const,
                          label:
                            unreadNotificationCount > 0
                              ? `通知信息 (${unreadNotificationCount > 99 ? "99+" : unreadNotificationCount})`
                              : "通知信息",
                        },
                        {
                          value: "moderation" as const,
                          label:
                            pendingReviews.length > 0
                              ? `上传审核 (${pendingReviews.length})`
                              : "上传审核",
                        },
                        { value: "profile" as const, label: "个人资料" },
                      ]
                    : [
                        { value: "profile" as const, label: "个人资料" },
                        {
                          value: "notifications" as const,
                          label:
                            unreadNotificationCount > 0
                              ? `通知信息 (${unreadNotificationCount > 99 ? "99+" : unreadNotificationCount})`
                              : "通知信息",
                        },
                      ]),
                  { value: "preferences", label: "创作偏好" },
                  { value: "security", label: "账号安全" },
                  { value: "cards", label: `我的近期卡片 (${savedCards.length})` },
                  ...(isAdmin
                    ? [
                        { value: "releases" as const, label: "版本更新" },
                        { value: "database" as const, label: "数据库管理" },
                      ]
                    : []),
                ]}
                className="w-full"
              />
            </div>

            <div className="no-scrollbar hidden max-w-full overflow-x-auto pb-0.5 sm:block">
              <div className="inline-flex min-w-max items-center">
              <FluidSegmentedControl<UserCenterSection>
                ariaLabel="用户中心功能分区"
                size="md"
                shape="rounded"
                layout="auto"
                value={activeSection}
                onChange={setActiveSection}
                options={[
                  ...(isAdmin
                    ? [
                        {
                          value: "notifications" as const,
                          label: (
                            <span className="inline-flex items-center gap-1.5">
                              <span>通知信息</span>
                              {unreadNotificationCount > 0 && (
                                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF3B30] px-1 text-[10px] font-bold leading-none text-white tabular-nums dark:bg-[#FF453A]">
                                  {unreadNotificationCount > 99
                                    ? "99+"
                                    : unreadNotificationCount}
                                </span>
                              )}
                            </span>
                          ),
                        },
                        {
                          value: "moderation" as const,
                          label:
                            pendingReviews.length > 0
                              ? `上传审核 (${pendingReviews.length})`
                              : "上传审核",
                        },
                        { value: "profile" as const, label: "个人资料" },
                      ]
                    : [
                        { value: "profile" as const, label: "个人资料" },
                        {
                          value: "notifications" as const,
                          label: (
                            <span className="inline-flex items-center gap-1.5">
                              <span>通知信息</span>
                              {unreadNotificationCount > 0 && (
                                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF3B30] px-1 text-[10px] font-bold leading-none text-white tabular-nums dark:bg-[#FF453A]">
                                  {unreadNotificationCount > 99
                                    ? "99+"
                                    : unreadNotificationCount}
                                </span>
                              )}
                            </span>
                          ),
                        },
                      ]),
                  { value: "preferences", label: "创作偏好" },
                  { value: "security", label: "账号安全" },
                  { value: "cards", label: `我的近期卡片 (${savedCards.length})` },
                  ...(isAdmin
                    ? [
                        { value: "releases" as const, label: "版本更新" },
                        { value: "database" as const, label: "数据库管理" },
                      ]
                    : []),
                ]}
              />
              </div>
            </div>

            {/* Section Body */}
            {activeSection === "notifications" && (() => {
              const renderMailIcon = (msg: SystemNotificationMessage) => {
                if (msg.type === "welcome") {
                  return <Sparkles className="h-4 w-4 text-[#007AFF] dark:text-[#0A84FF]" />;
                }
                if (msg.type === "upload_pending_notice") {
                  return <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
                }
                if (msg.type === "upload_approved") {
                  return <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />;
                }
                if (msg.type === "upload_rejected") {
                  return <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />;
                }
                return <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
              };

              const linkedEntry = selectedMail?.relatedEntryId
                ? reviewEntries.find((e) => e.id === selectedMail.relatedEntryId)
                : undefined;
              const detailCard = linkedEntry?.card ?? selectedMail?.relatedCardSnapshot;
              const liveStatus = linkedEntry?.reviewStatus;
              const detailNormCat = normalizeCatalogNumber(
                selectedMail?.duplicateCatalogNumber || detailCard?.catalogNumber
              );
              const matchedExisting =
                detailNormCat && detailCard
                  ? communityLibrary.find(
                      (lib) =>
                        lib.id !== linkedEntry?.id &&
                        normalizeCatalogNumber(lib.card.catalogNumber) === detailNormCat
                    )
                  : undefined;
              const sanitizeJsonPreviewValue = (val: unknown): unknown => {
                if (typeof val === "string") {
                  if (val.startsWith("data:") && val.length > 160) {
                    const approxKb = Math.max(
                      1,
                      Math.round((val.length * 0.75) / 1024)
                    );
                    const header = val.slice(0, 40);
                    return `${header}... [内嵌图片数据约 ${approxKb} KB]`;
                  }
                  return val;
                }
                if (Array.isArray(val)) {
                  return val.map(sanitizeJsonPreviewValue);
                }
                if (val && typeof val === "object") {
                  return Object.fromEntries(
                    Object.entries(val as Record<string, unknown>).map(
                      ([k, v]) => [k, sanitizeJsonPreviewValue(v)]
                    )
                  );
                }
                return val;
              };
              const fullArchivePayload = detailCard
                ? JSON.stringify({
                    format: "sleevenote-archive",
                    version: 1,
                    mode: "single",
                    card: detailCard,
                  })
                : "";
              const previewArchivePayload = detailCard
                ? JSON.stringify(
                    {
                      format: "sleevenote-archive",
                      version: 1,
                      mode: "single",
                      card: sanitizeJsonPreviewValue(detailCard),
                    },
                    null,
                    2
                  )
                : "";
              const rawArchiveKb = fullArchivePayload
                ? Math.max(1, Math.round(new Blob([fullArchivePayload]).size / 1024))
                : 0;

              return (
                <div className="am-glass-card min-w-0 overflow-hidden rounded-3xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Mail className="h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {isAdmin ? "管理员收件箱与审核邮件" : "系统通知与邮件信箱"}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                          {isAdmin
                            ? "查收用户提交的社区审核邮件，查看完整卡片信息、档案文件并可进入编辑器仔细核验"
                            : "查看账号欢迎邮件、管理员审核提醒及审核结果通知"}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <FluidSegmentedControl<"all" | "unread" | "review">
                        ariaLabel="筛选通知邮件"
                        size="sm"
                        shape="rounded"
                        layout="auto"
                        value={mailFilter}
                        onChange={(nextFilter) => {
                          setMailFilter(nextFilter);
                          setPinnedUnreadMailId(null);
                          setSelectedMailId(null);
                        }}
                        options={
                          isAdmin
                            ? [
                                {
                                  value: "review",
                                  label: `用户审核邮件 (${adminReviewMailCount})`,
                                },
                                {
                                  value: "all",
                                  label: `全部通知 (${sortedNotifications.length})`,
                                },
                                {
                                  value: "unread",
                                  label: (
                                    <span className="inline-flex items-center gap-1.5">
                                      <span>未读</span>
                                      {unreadNotificationCount > 0 ? (
                                        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF3B30] px-1 text-[10px] font-bold leading-none text-white tabular-nums dark:bg-[#FF453A]">
                                          {unreadNotificationCount > 99
                                            ? "99+"
                                            : unreadNotificationCount}
                                        </span>
                                      ) : (
                                        <span className="opacity-70">(0)</span>
                                      )}
                                    </span>
                                  ),
                                },
                              ]
                            : [
                                {
                                  value: "all",
                                  label: `全部邮件 (${sortedNotifications.length})`,
                                },
                                {
                                  value: "unread",
                                  label: (
                                    <span className="inline-flex items-center gap-1.5">
                                      <span>未读</span>
                                      {unreadNotificationCount > 0 ? (
                                        <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF3B30] px-1 text-[10px] font-bold leading-none text-white tabular-nums dark:bg-[#FF453A]">
                                          {unreadNotificationCount > 99
                                            ? "99+"
                                            : unreadNotificationCount}
                                        </span>
                                      ) : (
                                        <span className="opacity-70">(0)</span>
                                      )}
                                    </span>
                                  ),
                                },
                              ]
                        }
                      />

                      {unreadNotificationCount > 0 && (
                        <button
                          type="button"
                          onClick={() => onMarkAllNotificationsRead?.()}
                          className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          <span>全部标为已读</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {filteredNotifications.length === 0 ? (
                    <div className="mt-4 rounded-2xl border border-dashed border-black/15 py-14 text-center dark:border-white/15">
                      <MailOpen className="mx-auto mb-2.5 h-7 w-7 text-[#86868B] opacity-70 dark:text-[#636366]" />
                      <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {mailFilter === "unread"
                          ? "当前没有未读邮件"
                          : mailFilter === "review"
                            ? "当前暂无用户审核邮件"
                            : "通知信箱为空"}
                      </div>
                      <p className="mt-1 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                        {isAdmin
                          ? "当用户提交卡片上传社区申请时，审核邮件会发送至此处"
                          : "注册欢迎信、上传审核提醒与审核结果邮件都会保存在这里"}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-4 grid min-w-0 grid-cols-1 gap-5 border-t border-black/[0.06] pt-4 lg:grid-cols-[300px_minmax(0,1fr)] dark:border-white/[0.08]">
                      {/* Left Mail List */}
                      <div className="no-scrollbar max-h-[620px] min-w-0 space-y-1.5 overflow-y-auto p-0.5">
                        {filteredNotifications.map((msg) => {
                          const isSelected = selectedMail?.id === msg.id;
                          const entryForRow = msg.relatedEntryId
                            ? reviewEntries.find((e) => e.id === msg.relatedEntryId)
                            : undefined;
                          const rowStatus = entryForRow?.reviewStatus;
                          return (
                            <button
                              key={msg.id}
                              type="button"
                              onClick={() => handleSelectMail(msg)}
                              className={`w-full rounded-2xl border p-3 text-left transition-colors ${
                                isSelected
                                  ? "border-black/[0.14] bg-black/[0.06] dark:border-white/[0.2] dark:bg-white/[0.09]"
                                  : "border-transparent bg-black/[0.02] hover:bg-black/[0.045] dark:bg-white/[0.025] dark:hover:bg-white/[0.06]"
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                <div className="mt-0.5 flex shrink-0 items-center gap-1.5">
                                  {!msg.read ? (
                                    <span
                                      aria-label="未读"
                                      className="h-2 w-2 rounded-full bg-[#FF3B30] dark:bg-[#FF453A]"
                                    />
                                  ) : (
                                    <span className="h-2 w-2" aria-hidden="true" />
                                  )}
                                  {renderMailIcon(msg)}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">
                                      {msg.senderName}
                                    </span>
                                    <span className="shrink-0 text-[10.5px] text-[#86868B] tabular-nums dark:text-[#636366]">
                                      {formatUploadDateTime(msg.createdAt)}
                                    </span>
                                  </div>
                                  <div
                                    className={`mt-0.5 truncate text-xs ${
                                      msg.read
                                        ? "font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
                                        : "font-bold text-[#1D1D1F] dark:text-white"
                                    }`}
                                  >
                                    {msg.subject}
                                  </div>
                                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                                    {msg.previewText}
                                  </p>
                                  {msg.type === "admin_review_request" && rowStatus && (
                                    <div className="mt-1.5 text-[10.5px] font-semibold">
                                      {rowStatus === "pending" && (
                                        <span className="text-amber-700 dark:text-amber-400">
                                          待审核
                                        </span>
                                      )}
                                      {rowStatus === "approved" && (
                                        <span className="text-emerald-700 dark:text-emerald-400">
                                          已通过上线
                                        </span>
                                      )}
                                      {rowStatus === "rejected" && (
                                        <span className="text-red-700 dark:text-red-400">
                                          已驳回
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Right Mail Detail View (flat layout inside outer card, zero redundant nested boxes) */}
                      {selectedMail && (
                        <div className="min-w-0 space-y-5 lg:border-l lg:border-black/[0.06] lg:pl-6 dark:lg:border-white/[0.08]">
                          {/* Email Header */}
                          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.06] pb-4 dark:border-white/[0.08]">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2">
                                {renderMailIcon(selectedMail)}
                                <h4 className="min-w-0 break-words text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {selectedMail.subject}
                                </h4>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                                <span>发件方：{selectedMail.senderName}</span>
                                <span>
                                  时间：{formatUploadDateTime(selectedMail.createdAt)}
                                </span>
                                {selectedMail.applicantName && (
                                  <span>投稿用户：{selectedMail.applicantName}</span>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              title="删除此邮件"
                              onClick={() => onDeleteNotification?.(selectedMail.id)}
                              className="am-glass-btn inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-[#6E6E73] hover:text-red-600 dark:text-[#98989D] dark:hover:text-red-400 whitespace-nowrap"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>删除邮件</span>
                            </button>
                          </div>

                          {/* Email Body */}
                          <div className="break-words whitespace-pre-line text-xs leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                            {selectedMail.body}
                          </div>

                          {(selectedMail.reviewNote || linkedEntry?.reviewNote) && (() => {
                            const isApprovedNote =
                              selectedMail.type === "upload_approved" ||
                              liveStatus === "approved";
                            return (
                              <div
                                className={`rounded-xl px-3.5 py-2.5 text-xs ${
                                  isApprovedNote
                                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                    : "bg-red-500/10 text-red-700 dark:text-red-300"
                                }`}
                              >
                                <span className="font-semibold">
                                  {isApprovedNote ? "管理员审核备注：" : "审核驳回说明："}
                                </span>
                                {linkedEntry?.reviewNote || selectedMail.reviewNote}
                              </div>
                            );
                          })()}

                          {/* Attached Card Details */}
                          {detailCard && (
                            <div className="min-w-0 space-y-4 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                              {/* Action Toolbar */}
                              <div className="flex flex-wrap items-center justify-between gap-2.5">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                    {isAdmin ? "完整投稿卡片信息与档案文件" : "关联唱片卡片"}
                                  </span>
                                  {liveStatus && (
                                    <span
                                      className={`text-[11px] font-semibold ${
                                        liveStatus === "approved"
                                          ? "text-emerald-700 dark:text-emerald-400"
                                          : liveStatus === "pending"
                                            ? "text-amber-700 dark:text-amber-400"
                                            : "text-red-700 dark:text-red-400"
                                      }`}
                                    >
                                      {liveStatus === "approved"
                                        ? "· 已通过并上线"
                                        : liveStatus === "pending"
                                          ? "· 待审核"
                                          : "· 已驳回"}
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onLoadCard(detailCard)}
                                    className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                                  >
                                    <PenLine className="h-3.5 w-3.5" />
                                    <span>
                                      {isAdmin ? "进入编辑器仔细查看" : "在编辑器中打开"}
                                    </span>
                                  </button>

                                  {isAdmin && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => onExportSingleCard?.(detailCard)}
                                        className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                        <span>导出档案文件</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setShowRawArchiveJson((v) => !v)
                                        }
                                        className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                                      >
                                        <Code2 className="h-3.5 w-3.5" />
                                        <span>
                                          {showRawArchiveJson
                                            ? "收起档案 JSON"
                                            : "查看档案 JSON"}
                                        </span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              {isAdmin ? (
                                <>
                                  {/* Conflict Comparison Strip */}
                                  {matchedExisting && (
                                    <div className="rounded-xl bg-amber-500/[0.09] px-3.5 py-3 dark:bg-amber-400/[0.1]">
                                      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                                        <AlertTriangle className="h-4 w-4 shrink-0" />
                                        <span className="truncate">
                                          社区重复唱片编号对比：{matchedExisting.card.catalogNumber}
                                        </span>
                                      </div>
                                      <div className="mt-2 flex items-center gap-3 min-w-0">
                                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#EAE6DC] dark:bg-[#2C2C2E]">
                                          <img
                                            src={
                                              matchedExisting.card.coverUrl
                                                ? resolveDisplayCoverUrl(
                                                    matchedExisting.card.coverUrl
                                                  ) || DEFAULT_COVER_PLACEHOLDER_URL
                                                : DEFAULT_COVER_PLACEHOLDER_URL
                                            }
                                            alt={matchedExisting.card.title || "默认唱片封面"}
                                            referrerPolicy="no-referrer"
                                            onError={handleCoverImageError}
                                            className="h-full w-full object-cover"
                                          />
                                        </div>
                                        <div className="min-w-0 flex-1 text-xs">
                                          <div className="truncate font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                            社区已有：{matchedExisting.card.title}
                                          </div>
                                          <div className="mt-0.5 truncate text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                                            {[
                                              formatBackArtistDisplay(
                                                matchedExisting.card.personnel
                                              ),
                                              matchedExisting.card.originalLabel,
                                              matchedExisting.card.originalYear,
                                              matchedExisting.authorName,
                                            ]
                                              .filter(Boolean)
                                              .join(" · ")}
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  {/* Live Card Preview + Flat Metadata Breakdown */}
                                  <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[236px_minmax(0,1fr)]">
                                    {/* Visual Front/Back Card Preview (no extra wrapper border) */}
                                    <div className="flex min-w-0 flex-col items-center gap-3 pt-1">
                                      <FluidSegmentedControl<"front" | "back">
                                        ariaLabel="切换卡片正背面预览"
                                        size="sm"
                                        shape="rounded"
                                        layout="auto"
                                        value={mailCardSide}
                                        onChange={setMailCardSide}
                                        options={[
                                          { value: "front", label: "正面" },
                                          { value: "back", label: "背面" },
                                        ]}
                                      />
                                      {(() => {
                                        const dims =
                                          getEffectiveCardDimensions(detailCard);
                                        const scale = Math.min(
                                          224 / dims.widthPxPreview,
                                          312 / dims.frontHeightPxPreview,
                                          1.12
                                        );
                                        const w = dims.widthPxPreview;
                                        const h =
                                          mailCardSide === "back"
                                            ? dims.backHeightPxPreview
                                            : dims.frontHeightPxPreview;
                                        return (
                                          <div
                                            className="relative shrink-0 overflow-hidden shadow-[0_8px_20px_rgba(0,0,0,0.18)]"
                                            style={{
                                              width: `${w * scale}px`,
                                              height: `${h * scale}px`,
                                            }}
                                          >
                                            <div
                                              style={{
                                                width: `${w}px`,
                                                height: `${h}px`,
                                                transform: `scale(${scale})`,
                                                transformOrigin: "top left",
                                              }}
                                            >
                                              <VinylCard
                                                card={detailCard}
                                                viewMode={mailCardSide}
                                                disableSelectionAndDrag
                                              />
                                            </div>
                                          </div>
                                        );
                                      })()}
                                    </div>

                                    {/* Flat Hairline-Separated Metadata Fields */}
                                    <div className="min-w-0 divide-y divide-black/[0.06] text-xs dark:divide-white/[0.08]">
                                      <div className="grid grid-cols-1 gap-4 pb-3.5 sm:grid-cols-2">
                                        <div className="min-w-0">
                                          <div className="text-[11px] font-semibold text-[#6E6E73] dark:text-[#98989D]">
                                            专辑基本信息
                                          </div>
                                          <dl className="mt-1.5 space-y-1 tabular-nums">
                                            <div className="break-words">
                                              <dt className="inline text-[#6E6E73] dark:text-[#98989D]">
                                                制式：
                                              </dt>
                                              <dd className="inline font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {detailCard.cardFormat === "cd"
                                                  ? "CD 卡片"
                                                  : "黑胶 LP"}
                                              </dd>
                                            </div>
                                            <div className="break-words">
                                              <dt className="inline text-[#6E6E73] dark:text-[#98989D]">
                                                标题：
                                              </dt>
                                              <dd className="inline font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {detailCard.title || "—"}
                                              </dd>
                                            </div>
                                            <div className="break-words">
                                              <dt className="inline text-[#6E6E73] dark:text-[#98989D]">
                                                艺人：
                                              </dt>
                                              <dd className="inline text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {detailCard.personnel || "—"}
                                              </dd>
                                            </div>
                                            <div className="break-words">
                                              <dt className="inline text-[#6E6E73] dark:text-[#98989D]">
                                                流派：
                                              </dt>
                                              <dd className="inline text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {detailCard.genre || "—"}
                                              </dd>
                                            </div>
                                            <div className="break-words">
                                              <dt className="inline text-[#6E6E73] dark:text-[#98989D]">
                                                唱片编号：
                                              </dt>
                                              <dd className="inline font-mono font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {detailCard.catalogNumber || "—"}
                                              </dd>
                                            </div>
                                          </dl>
                                        </div>

                                        <div className="min-w-0">
                                          <div className="text-[11px] font-semibold text-[#6E6E73] dark:text-[#98989D]">
                                            首版 / 再版与档案
                                          </div>
                                          <dl className="mt-1.5 space-y-1 tabular-nums">
                                            <div className="break-words">
                                              <dt className="inline text-[#6E6E73] dark:text-[#98989D]">
                                                首版：
                                              </dt>
                                              <dd className="inline text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {[
                                                  detailCard.originalLabel,
                                                  detailCard.originalYear,
                                                  detailCard.originalRegion,
                                                ]
                                                  .filter(Boolean)
                                                  .join(" · ") || "—"}
                                              </dd>
                                            </div>
                                            <div className="break-words">
                                              <dt className="inline text-[#6E6E73] dark:text-[#98989D]">
                                                再版：
                                              </dt>
                                              <dd className="inline text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {[
                                                  detailCard.reissueLabel,
                                                  detailCard.reissueYear,
                                                  detailCard.reissueRegion,
                                                ]
                                                  .filter(Boolean)
                                                  .join(" · ") || "—"}
                                              </dd>
                                            </div>
                                            <div className="break-words">
                                              <dt className="inline text-[#6E6E73] dark:text-[#98989D]">
                                                纸色：
                                              </dt>
                                              <dd className="inline text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {PAPER_STOCK_OPTIONS[
                                                  detailCard.paperStock
                                                ]?.label ?? detailCard.paperStock}
                                              </dd>
                                            </div>
                                            <div className="break-all">
                                              <dt className="inline text-[#6E6E73] dark:text-[#98989D]">
                                                档案文件：
                                              </dt>
                                              <dd className="inline font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {`${detailCard.title || "card"}.sleevenote.json (${rawArchiveKb} KB)`}
                                              </dd>
                                            </div>
                                          </dl>
                                        </div>
                                      </div>

                                      {(detailCard.tagline || detailCard.editionInfo) && (
                                        <div className="min-w-0 py-3.5 space-y-1">
                                          <div className="text-[11px] font-semibold text-[#6E6E73] dark:text-[#98989D]">
                                            导语与版本描述
                                          </div>
                                          {detailCard.tagline && (
                                            <p className="break-words font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                              {detailCard.tagline}
                                            </p>
                                          )}
                                          {detailCard.editionInfo && (
                                            <p className="break-words leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                                              {detailCard.editionInfo}
                                            </p>
                                          )}
                                        </div>
                                      )}

                                      <div className="min-w-0 py-3.5">
                                        <div className="text-[11px] font-semibold text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                                          完整曲目列表 ({detailCard.tracklist.length})
                                        </div>
                                        {detailCard.tracklist.length === 0 ? (
                                          <div className="mt-1 text-[#86868B] dark:text-[#636366]">
                                            无曲目记录
                                          </div>
                                        ) : (
                                          <ol className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] tabular-nums">
                                            {detailCard.tracklist.map((t, idx) => (
                                              <li
                                                key={`${idx}-${t}`}
                                                className="min-w-0 truncate text-[#1D1D1F] dark:text-[#F5F5F7]"
                                              >
                                                <span className="mr-1.5 font-mono text-[10.5px] text-[#86868B]">
                                                  {String(idx + 1).padStart(2, "0")}.
                                                </span>
                                                {t}
                                              </li>
                                            ))}
                                          </ol>
                                        )}
                                      </div>

                                      {(detailCard.awardsAndReviews.length > 0 ||
                                        detailCard.musicalCharacteristics.length > 0 ||
                                        detailCard.coverArtNote ||
                                        detailCard.coverArtCredit) && (
                                        <div className="min-w-0 py-3.5 space-y-1.5 leading-relaxed">
                                          {detailCard.awardsAndReviews.length > 0 && (
                                            <div className="break-words">
                                              <span className="text-[11px] font-semibold text-[#6E6E73] dark:text-[#98989D]">
                                                奖项评价：
                                              </span>
                                              <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {detailCard.awardsAndReviews.join(" / ")}
                                              </span>
                                            </div>
                                          )}
                                          {detailCard.musicalCharacteristics.length > 0 && (
                                            <div className="break-words">
                                              <span className="text-[11px] font-semibold text-[#6E6E73] dark:text-[#98989D]">
                                                音乐特性：
                                              </span>
                                              <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {detailCard.musicalCharacteristics.join(
                                                  " · "
                                                )}
                                              </span>
                                            </div>
                                          )}
                                          {(detailCard.coverArtCredit ||
                                            detailCard.coverArtNote) && (
                                            <div className="break-words">
                                              <span className="text-[11px] font-semibold text-[#6E6E73] dark:text-[#98989D]">
                                                封面署名与附注：
                                              </span>
                                              <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                                                {[
                                                  detailCard.coverArtCredit,
                                                  detailCard.coverArtNote,
                                                ]
                                                  .filter(Boolean)
                                                  .join(" · ")}
                                              </span>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Raw Archive JSON Drawer (strictly bounded, wrapped inside viewport) */}
                                  {showRawArchiveJson && (
                                    <div className="min-w-0 max-w-full overflow-hidden rounded-xl bg-black/[0.04] p-3.5 dark:bg-black/35">
                                      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#6E6E73] dark:text-[#98989D]">
                                        <span className="inline-flex items-center gap-1.5">
                                          <FileJson className="h-3.5 w-3.5 shrink-0" />
                                          <span>完整档案 JSON 结构</span>
                                        </span>
                                        <span className="shrink-0 tabular-nums">
                                          {rawArchiveKb} KB
                                        </span>
                                      </div>
                                      <pre className="no-scrollbar max-h-64 w-full max-w-full overflow-auto whitespace-pre-wrap break-all [overflow-wrap:anywhere] font-mono text-[11px] leading-relaxed text-[#1D1D1F] dark:text-[#E5E5EA]">
                                        {previewArchivePayload}
                                      </pre>
                                    </div>
                                  )}

                                  {/* Inline Approve / Reject Action Bar */}
                                  {linkedEntry && liveStatus === "pending" && (
                                    <div className="flex flex-col gap-2.5 border-t border-black/[0.06] pt-4 sm:flex-row sm:items-center dark:border-white/[0.08]">
                                      <ReviewNoteInputWithPresets
                                        value={reviewNotesDraft[linkedEntry.id] ?? ""}
                                        onChange={(nextVal) =>
                                          setReviewNotesDraft((prev) => ({
                                            ...prev,
                                            [linkedEntry.id]: nextVal,
                                          }))
                                        }
                                        placeholder="点击选择预设回复或输入审核备注 / 驳回原因（可选）"
                                      />
                                      <div className="flex shrink-0 items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const note =
                                              reviewNotesDraft[linkedEntry.id] ?? "";
                                            const fallbackReason =
                                              matchedExisting ||
                                              linkedEntry.duplicateCatalogNumber
                                                ? "唱片编号与社区已有卡片重复"
                                                : "未通过管理员上线审核，请完善卡片信息或封面后重新提交。";
                                            onRejectUpload?.(
                                              linkedEntry.id,
                                              note.trim() || fallbackReason
                                            );
                                            setReviewNotesDraft((prev) => ({
                                              ...prev,
                                              [linkedEntry.id]: "",
                                            }));
                                          }}
                                          className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-500/10 dark:text-red-400 whitespace-nowrap"
                                        >
                                          <XCircle className="h-3.5 w-3.5" />
                                          <span>驳回</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const note =
                                              reviewNotesDraft[linkedEntry.id] ?? "";
                                            onApproveUpload?.(
                                              linkedEntry.id,
                                              note.trim() || undefined
                                            );
                                            setReviewNotesDraft((prev) => ({
                                              ...prev,
                                              [linkedEntry.id]: "",
                                            }));
                                          }}
                                          className="am-glass-btn-contrast inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap"
                                        >
                                          <CheckCircle2 className="h-3.5 w-3.5" />
                                          <span>通过并上线</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </>
                              ) : (
                                /* Normal User Card Attachment Summary */
                                <div className="flex min-w-0 items-center gap-3.5 rounded-2xl bg-black/[0.03] p-3 dark:bg-white/[0.04]">
                                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#EAE6DC] dark:bg-[#2C2C2E]">
                                    <img
                                      src={
                                        detailCard.coverUrl
                                          ? resolveDisplayCoverUrl(
                                              detailCard.coverUrl
                                            ) || DEFAULT_COVER_PLACEHOLDER_URL
                                          : DEFAULT_COVER_PLACEHOLDER_URL
                                      }
                                      alt={detailCard.title || "默认唱片封面"}
                                      referrerPolicy="no-referrer"
                                      onError={handleCoverImageError}
                                      className="h-full w-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                      {detailCard.title || "未命名专辑"}
                                    </div>
                                    <div className="mt-0.5 truncate text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                                      {[
                                        detailCard.cardFormat === "cd" ? "CD" : "LP",
                                        formatBackArtistDisplay(detailCard.personnel),
                                        detailCard.catalogNumber,
                                        detailCard.originalLabel,
                                        detailCard.originalYear,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {activeSection === "profile" && (
              <form
                onSubmit={handleSaveProfile}
                className="am-glass-card rounded-3xl p-6 space-y-5"
              >
                <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  头像与基本资料
                </h3>

                <div className="border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                  <span className="mb-2 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                    个人头像
                  </span>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        handleAvatarFileSelected(f);
                        e.target.value = "";
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    className="am-glass-btn group relative flex h-28 w-28 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl border border-dashed border-black/20 text-[#3A3A3C] transition-all hover:border-black/35 dark:border-white/20 dark:text-[#D1D1D6] dark:hover:border-white/40"
                  >
                    {draftAvatarSrc ? (
                      <>
                        <img
                          src={draftAvatarSrc}
                          alt="个人头像"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover select-none"
                        />
                        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                          <Upload className="h-4 w-4" />
                          <span className="text-[11px] font-medium">更换头像</span>
                        </span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-5 w-5 text-[#6E6E73] dark:text-[#98989D]" />
                        <span className="text-xs font-medium">上传本地图片</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-nickname"
                      className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                    >
                      用户昵称 *
                    </label>
                    <input
                      id="profile-nickname"
                      type="text"
                      required
                      maxLength={24}
                      value={nicknameDraft}
                      onChange={(e) => setNicknameDraft(e.target.value)}
                      placeholder="输入显示昵称（2-24 字符）"
                      className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-email"
                      className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                    >
                      绑定邮箱 *
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      required
                      value={emailDraft}
                      onChange={(e) => setEmailDraft(e.target.value)}
                      placeholder="name@example.com"
                      className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-avatar-url"
                    className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                  >
                    自定义头像链接（可选）
                  </label>
                  <input
                    id="profile-avatar-url"
                    type="text"
                    value={avatarUrlDraft}
                    onChange={(e) => setAvatarUrlDraft(e.target.value)}
                    placeholder="粘贴图片 URL 或点击上方按钮上传并裁切本地图片"
                    className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-bio"
                    className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                  >
                    个人简介 / 藏碟签名
                  </label>
                  <GlassTextarea
                    id="profile-bio"
                    rows={3}
                    value={bioDraft}
                    onChange={(e) => setBioDraft(e.target.value)}
                    placeholder="介绍一下你的音乐品味、常用收藏介质或制作习惯..."
                    className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>

                <AnimatePresence>
                  {isProfileDirty && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="flex items-center justify-end gap-2 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]"
                    >
                      <button
                        type="submit"
                        className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>保存个人资料</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </form>
            )}

            {activeSection === "preferences" && (
              <div className="am-glass-card rounded-3xl p-6 space-y-5">
                <div className="flex items-center gap-2">
                  <Settings2 className="h-4 w-4 text-[#007AFF] dark:text-[#0A84FF]" />
                  <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    默认制式与档案备份偏好
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-4 border-t border-black/[0.06] pt-4 sm:grid-cols-2 dark:border-white/[0.08]">
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                      默认新建卡片制式
                    </span>
                    <FluidSegmentedControl<"lp" | "cd">
                      ariaLabel="默认新建卡片制式"
                      shape="rounded"
                      layout="equal"
                      size="md"
                      value={user.preferences.defaultFormat}
                      onChange={(val) =>
                        handleUpdatePreferences({ defaultFormat: val })
                      }
                      options={[
                        {
                          value: "lp",
                          label: "黑胶 LP",
                          icon: <Disc3 className="h-3.5 w-3.5 shrink-0" />,
                        },
                        {
                          value: "cd",
                          label: "CD 卡片",
                          icon: <Disc className="h-3.5 w-3.5 shrink-0" />,
                        },
                      ]}
                    />
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                      默认档案纸色
                    </span>
                    <AppleGlassSelect<PaperStock>
                      ariaLabel="默认档案纸色"
                      value={user.preferences.defaultPaperStock}
                      onChange={(val) =>
                        handleUpdatePreferences({ defaultPaperStock: val })
                      }
                      options={(Object.keys(PAPER_STOCK_OPTIONS) as PaperStock[]).map(
                        (k) => ({
                          value: k,
                          label: PAPER_STOCK_OPTIONS[k].label,
                          swatchHex: PAPER_STOCK_OPTIONS[k].bgHex,
                        })
                      )}
                    />
                  </div>
                </div>

                <div className="space-y-3 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        自动同步至服务端 SQLite 数据库
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                        开启后，保存卡片将自动同步至当前账号的「我的制作」服务端数据库
                      </div>
                    </div>
                    <GlassSwitch
                      ariaLabel="自动同步本机档案"
                      checked={user.preferences.autoSyncArchive}
                      onChange={(checked) =>
                        handleUpdatePreferences({ autoSyncArchive: checked })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 border-t border-black/[0.05] pt-3 dark:border-white/[0.06]">
                    <div>
                      <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        在社区展示个人署名与头像
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                        后续发布卡片至「卡片社区」时自动关联你的昵称与方形头像
                      </div>
                    </div>
                    <GlassSwitch
                      ariaLabel="在社区展示个人署名与头像"
                      checked={user.preferences.publicProfile}
                      onChange={(checked) =>
                        handleUpdatePreferences({ publicProfile: checked })
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                  <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">
                    建议定期导出 `.vinylcard.json` 档案库备份文件以防浏览器缓存清理
                  </div>
                  <button
                    type="button"
                    disabled={savedCards.length === 0}
                    onClick={onExportLibrary}
                    className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium disabled:opacity-45 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>导出全部本机卡片 ({savedCards.length})</span>
                  </button>
                </div>
              </div>
            )}

            {activeSection === "security" && (
              <div className="am-glass-card rounded-3xl p-6 space-y-5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#007AFF] dark:text-[#0A84FF]" />
                  <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    登录密码与会话安全
                  </h3>
                </div>

                {pwError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {pwError}
                  </div>
                )}

                <form
                  onSubmit={handlePasswordSubmit}
                  className="space-y-4 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]"
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="sec-cur-pw"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        当前密码
                      </label>
                      <input
                        id="sec-cur-pw"
                        type="password"
                        value={currentPw}
                        onChange={(e) => setCurrentPw(e.target.value)}
                        placeholder="输入原密码"
                        className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sec-new-pw"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        新密码
                      </label>
                      <input
                        id="sec-new-pw"
                        type="password"
                        maxLength={16}
                        value={newPw}
                        onChange={(e) => setNewPw(e.target.value)}
                        placeholder="8-16 位字母和数字（可含常用标点）"
                        className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sec-confirm-pw"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        确认新密码
                      </label>
                      <input
                        id="sec-confirm-pw"
                        type="password"
                        maxLength={16}
                        value={confirmNewPw}
                        onChange={(e) => setConfirmNewPw(e.target.value)}
                        placeholder="再次输入新密码"
                        className="am-glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      当前账号 ID：<span className="font-mono">{user.id}</span>
                    </span>
                    <button
                      type="submit"
                      className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>更新登录密码</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {activeSection === "cards" && (
              <div className="am-glass-card rounded-3xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      近期保存的唱片档案
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                      点击任意条目即可载入编辑区继续制作，或前往完整档案库管理全部分类
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenArchive}
                    className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>进入完整我的卡片</span>
                  </button>
                </div>

                {savedCards.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-black/15 py-10 text-center text-xs text-[#6E6E73] dark:border-white/15 dark:text-[#98989D]">
                    当前暂无已保存的卡片档案
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 border-t border-black/[0.06] pt-4 sm:grid-cols-2 lg:grid-cols-3 dark:border-white/[0.08]">
                    {savedCards.slice(0, 6).map((c) => {
                      const coverSrc = c.coverUrl ? resolveDisplayCoverUrl(c.coverUrl) : "";
                      const isCd = c.cardFormat === "cd";
                      const artist = formatBackArtistDisplay(c.personnel);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onLoadCard(c)}
                          className="am-glass-btn flex items-center gap-3 rounded-2xl p-3 text-left"
                        >
                          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[#F2F2F7] dark:border-white/12 dark:bg-[#2C2C2E]">
                            <img
                              src={coverSrc || DEFAULT_COVER_PLACEHOLDER_URL}
                              alt={c.title || "默认唱片封面"}
                              referrerPolicy="no-referrer"
                              onError={handleCoverImageError}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {c.title || "未命名专辑"}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                              {[isCd ? "CD" : "LP", artist, c.originalYear]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {activeSection === "moderation" && isAdmin && (
              <div className="am-glass-card rounded-3xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#007AFF] dark:text-[#0A84FF]" />
                    <div>
                      <h3 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        社区上传审核队列
                      </h3>
                      <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                        所有用户提交至卡片社区的卡片均须经管理员审核通过后方可在社区公开上线（重复编号将额外提醒）
                      </p>
                    </div>
                  </div>

                  <FluidSegmentedControl<"pending" | "all">
                    ariaLabel="筛选审核队列"
                    size="sm"
                    shape="rounded"
                    layout="auto"
                    value={moderationFilter}
                    onChange={setModerationFilter}
                    options={[
                      { value: "pending", label: `待审核 (${pendingReviews.length})` },
                      {
                        value: "all",
                        label: `全部记录 (${reviewEntries.length})`,
                      },
                    ]}
                  />
                </div>

                {/* WeCom Instant Review Notification Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-black/[0.025] px-4 py-3 dark:border-white/[0.08] dark:bg-white/[0.03]">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[#007AFF] dark:text-[#0A84FF]" />
                    <div className="min-w-0 text-xs">
                      <div className="flex flex-wrap items-center gap-2 font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                        <span>企业微信即时审核通知</span>
                        {weComStatus ? (
                          weComStatus.configured ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#34C759]/15 px-2 py-0.5 text-[10.5px] font-semibold text-[#1E8E3E] dark:bg-[#30D158]/20 dark:text-[#30D158]">
                              已配置 · 接收人 {weComStatus.toUser}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#FF9500]/15 px-2 py-0.5 text-[10.5px] font-semibold text-[#C96B00] dark:bg-[#FF9F0A]/20 dark:text-[#FF9F0A]">
                              待配置服务端环境变量
                            </span>
                          )
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                        {weComStatus?.configured
                          ? "用户投稿新卡片时，将同步通过企业微信自建应用推送至微信；如推送失败，请检查服务器公网 IP 是否已加入应用「企业可信 IP」。"
                          : "请在服务端环境变量配置 WECOM_CORP_ID、WECOM_AGENT_ID、WECOM_SECRET（可选 WECOM_TO_USER）并加入企业可信 IP，即可与评论区共用同一自建应用接收提醒。"}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={weComTesting || (weComStatus !== null && !weComStatus.configured)}
                    onClick={() => void handleTestWeComPush()}
                    className="am-glass-btn inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {weComTesting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
                    )}
                    <span>{weComTesting ? "发送中..." : "发送测试通知"}</span>
                  </button>
                </div>

                {(() => {
                  const displayedReviews =
                    moderationFilter === "pending"
                      ? pendingReviews
                      : reviewEntries;
                  if (displayedReviews.length === 0) {
                    return (
                      <div className="rounded-2xl border border-dashed border-black/15 py-12 text-center text-xs text-[#6E6E73] dark:border-white/15 dark:text-[#98989D]">
                        {moderationFilter === "pending"
                          ? "当前暂无待审核的上传申请"
                          : "暂无社区上传审核记录"}
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-3 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                      {displayedReviews.map((entry) => {
                        const status = entry.reviewStatus ?? "approved";
                        const isPending = status === "pending";
                        const coverSrc = entry.card.coverUrl
                          ? resolveDisplayCoverUrl(entry.card.coverUrl)
                          : "";
                        const artist =
                          formatBackArtistDisplay(entry.card.personnel) ||
                          "未知艺人";
                        const normCat = normalizeCatalogNumber(
                          entry.duplicateCatalogNumber || entry.card.catalogNumber
                        );
                        const matchedExisting = normCat
                          ? communityLibrary.find(
                              (lib) =>
                                lib.id !== entry.id &&
                                normalizeCatalogNumber(lib.card.catalogNumber) ===
                                  normCat
                            )
                          : undefined;
                        const noteValue = reviewNotesDraft[entry.id] ?? "";

                        return (
                          <div
                            key={entry.id}
                            className="rounded-2xl border border-black/[0.08] bg-black/[0.025] p-4 space-y-3 dark:border-white/[0.09] dark:bg-white/[0.03]"
                          >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="flex min-w-0 items-start gap-3.5">
                                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-[#EAE6DC] dark:border-white/12 dark:bg-[#2C2C2E]">
                                  <img
                                    src={coverSrc || DEFAULT_COVER_PLACEHOLDER_URL}
                                    alt={entry.card.title || "默认唱片封面"}
                                    referrerPolicy="no-referrer"
                                    onError={handleCoverImageError}
                                    className="h-full w-full object-cover"
                                  />
                                </div>

                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="truncate text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                      {entry.card.title || "未命名专辑"}
                                    </span>
                                    <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">
                                      {artist}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                                    <span>
                                      {entry.card.cardFormat === "cd" ? "CD" : "LP"}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono">
                                      编号{" "}
                                      {entry.duplicateCatalogNumber ||
                                        entry.card.catalogNumber ||
                                        "—"}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>上传者 {entry.authorName}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      提交于{" "}
                                      {formatUploadDateTime(entry.publishedAt)}
                                    </span>
                                  </div>

                                  {matchedExisting && (
                                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                      <span className="truncate">
                                        与社区已有《{matchedExisting.card.title}
                                        》（{matchedExisting.authorName}）唱片编号重合
                                      </span>
                                    </div>
                                  )}

                                  {status === "approved" && (
                                    <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                      <span>
                                        已通过审核
                                        {entry.reviewedBy
                                          ? ` · 审核人 ${entry.reviewedBy}`
                                          : ""}
                                        {entry.reviewedAt
                                          ? ` · ${formatUploadDateTime(
                                              entry.reviewedAt
                                            )}`
                                          : ""}
                                      </span>
                                    </div>
                                  )}

                                  {status === "pending" && (
                                    <div className="flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                                      <Clock className="h-3.5 w-3.5 shrink-0" />
                                      <span>等待管理员审核</span>
                                    </div>
                                  )}

                                  {status === "rejected" && (
                                    <div className="flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-400">
                                      <XCircle className="h-3.5 w-3.5 shrink-0" />
                                      <span>
                                        已驳回
                                        {entry.reviewNote
                                          ? ` · ${entry.reviewNote}`
                                          : ""}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex shrink-0 flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onLoadCard(entry.card)}
                                  className="am-glass-btn inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                                >
                                  <PenLine className="h-3.5 w-3.5" />
                                  <span>进入编辑</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectSide("front");
                                    setInspectEntry(entry);
                                  }}
                                  className="am-glass-btn inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>查看卡片</span>
                                </button>
                              </div>
                            </div>

                            {isPending && (
                              <div className="flex flex-col gap-2.5 border-t border-black/[0.06] pt-3 sm:flex-row sm:items-center dark:border-white/[0.08]">
                                <ReviewNoteInputWithPresets
                                  value={noteValue}
                                  onChange={(nextVal) =>
                                    setReviewNotesDraft((prev) => ({
                                      ...prev,
                                      [entry.id]: nextVal,
                                    }))
                                  }
                                  placeholder="点击选择预设回复或输入审核备注 / 驳回原因（可选）"
                                />
                                <div className="flex shrink-0 items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const fallbackReason =
                                        matchedExisting ||
                                        entry.duplicateCatalogNumber
                                          ? "唱片编号与社区已有卡片重复"
                                          : "未通过管理员上线审核，请完善卡片信息或封面后重新提交。";
                                      onRejectUpload?.(
                                        entry.id,
                                        noteValue.trim() || fallbackReason
                                      );
                                      setReviewNotesDraft((prev) => ({
                                        ...prev,
                                        [entry.id]: "",
                                      }));
                                    }}
                                    className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-500/10 dark:text-red-400 whitespace-nowrap"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    <span>驳回</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onApproveUpload?.(
                                        entry.id,
                                        noteValue.trim() || undefined
                                      );
                                      setReviewNotesDraft((prev) => ({
                                        ...prev,
                                        [entry.id]: "",
                                      }));
                                    }}
                                    className="am-glass-btn-contrast inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-xs font-semibold whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>通过并上线</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}

            {activeSection === "releases" && isAdmin && (
              <div className="space-y-5">
                <div className="am-glass-card rounded-3xl p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        <FileText className="h-4 w-4 text-[#007AFF] dark:text-[#64D2FF]" />
                        <span>
                          {editingReleaseId ? "编辑版本更新文章" : "发布版本更新文章"}
                        </span>
                      </h3>
                      <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                        支持 Markdown 格式书写与即时预览，保存后将持久化至数据库，供所有用户在新手指南「版本更新说明」中随时查阅。
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <FluidSegmentedControl<"edit" | "preview">
                        ariaLabel="切换 Markdown 编辑或预览"
                        size="sm"
                        shape="rounded"
                        layout="auto"
                        value={releaseEditorMode}
                        onChange={setReleaseEditorMode}
                        options={[
                          { value: "edit", label: "编辑内容" },
                          { value: "preview", label: "实时预览" },
                        ]}
                      />
                    </div>
                  </div>

                  <form onSubmit={handleSubmitRelease} className="mt-4 space-y-3.5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                          版本号
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={40}
                          value={releaseVersion}
                          onChange={(e) => setReleaseVersion(e.target.value)}
                          placeholder="例如 v2.4.1"
                          className="am-glass-input w-full rounded-xl px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                          更新标题
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={120}
                          value={releaseTitle}
                          onChange={(e) => setReleaseTitle(e.target.value)}
                          placeholder="例如：排版一致性与社区体验升级"
                          className="am-glass-input w-full rounded-xl px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                        简略摘要（显示在教程页面折叠标签中）
                      </label>
                      <input
                        type="text"
                        maxLength={300}
                        value={releaseSummary}
                        onChange={(e) => setReleaseSummary(e.target.value)}
                        placeholder="用一两句话概括本次核心改动，未填则显示默认引导语"
                        className="am-glass-input w-full rounded-xl px-3 py-2 text-xs"
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                          更新正文（完整 Markdown：H1-H6、嵌套列表、待办、表格、引用、代码块、图片、删除线、链接，原样保留空格与空行）
                        </label>
                        {releaseEditorMode === "edit" && (
                          <div className="flex flex-wrap items-center gap-1">
                            {[
                              { label: "标题", snippet: "## 新增功能\n" },
                              { label: "列表", snippet: "- " },
                              { label: "待办", snippet: "- [ ] " },
                              { label: "引用", snippet: "> " },
                              { label: "加粗", snippet: "**重点说明**" },
                              { label: "斜体", snippet: "*斜体文字*" },
                              { label: "删除线", snippet: "~~已移除~~" },
                              { label: "代码", snippet: "`示例`" },
                              { label: "代码块", snippet: "```text\n示例内容\n```\n" },
                              { label: "表格", snippet: "| 项目 | 说明 |\n| --- | --- |\n| 内容 | 详情 |\n" },
                              { label: "分割线", snippet: "\n---\n" },
                              { label: "链接", snippet: "[查看详情](https://example.com)" },
                              { label: "图片", snippet: "![图片说明](https://example.com/image.png)" },
                            ].map((btn) => (
                              <button
                                key={btn.label}
                                type="button"
                                onClick={() => {
                                  const ta = releaseTextareaRef.current;
                                  if (ta && typeof ta.selectionStart === "number") {
                                    const start = ta.selectionStart;
                                    const end = ta.selectionEnd;
                                    setReleaseContentMd(
                                      (prev) =>
                                        `${prev.slice(0, start)}${btn.snippet}${prev.slice(end)}`
                                    );
                                    requestAnimationFrame(() => {
                                      ta.focus();
                                      const pos = start + btn.snippet.length;
                                      ta.setSelectionRange(pos, pos);
                                    });
                                  } else {
                                    setReleaseContentMd((prev) => `${prev}${btn.snippet}`);
                                  }
                                }}
                                className="rounded-lg bg-black/[0.05] px-2 py-0.5 text-[11px] font-medium text-[#3A3A3C] transition-colors hover:bg-black/[0.09] dark:bg-white/[0.08] dark:text-[#D1D1D6] dark:hover:bg-white/[0.14]"
                              >
                                + {btn.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {releaseEditorMode === "edit" ? (
                        <textarea
                          ref={releaseTextareaRef}
                          rows={12}
                          required
                          spellCheck={false}
                          style={{ tabSize: 2 }}
                          value={releaseContentMd}
                          onChange={(e) => setReleaseContentMd(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key !== "Tab") return;
                            e.preventDefault();
                            const ta = e.currentTarget;
                            const start = ta.selectionStart;
                            const end = ta.selectionEnd;
                            if (e.shiftKey) {
                              const lineStart = releaseContentMd.lastIndexOf("\n", start - 1) + 1;
                              const linePrefix = releaseContentMd.slice(lineStart, lineStart + 2);
                              const removeLen = linePrefix === "  " ? 2 : linePrefix.startsWith("\t") || linePrefix.startsWith(" ") ? 1 : 0;
                              if (removeLen > 0) {
                                const next =
                                  releaseContentMd.slice(0, lineStart) +
                                  releaseContentMd.slice(lineStart + removeLen);
                                setReleaseContentMd(next);
                                requestAnimationFrame(() => {
                                  ta.setSelectionRange(
                                    Math.max(lineStart, start - removeLen),
                                    Math.max(lineStart, end - removeLen)
                                  );
                                });
                              }
                            } else {
                              const next =
                                releaseContentMd.slice(0, start) +
                                "  " +
                                releaseContentMd.slice(end);
                              setReleaseContentMd(next);
                              requestAnimationFrame(() => {
                                ta.setSelectionRange(start + 2, start + 2);
                              });
                            }
                          }}
                          placeholder={
                            "### 本次更新内容\n- **新特性**：描述具体改进细节\n  - 支持缩进子列表与 Tab 缩进\n- [x] **问题修复**：修复已知排版或交互问题"
                          }
                          className="am-glass-input vc-thumb-scrollbar w-full rounded-2xl px-3.5 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap"
                        />
                      ) : (
                        <div className="vc-thumb-scrollbar min-h-[240px] max-h-[420px] overflow-y-auto rounded-2xl border border-black/[0.08] bg-white/55 p-4 dark:border-white/[0.1] dark:bg-black/25">
                          {releaseContentMd.trim() ? (
                            <MarkdownRenderer content={releaseContentMd} />
                          ) : (
                            <div className="py-10 text-center text-xs text-[#86868B]">
                              暂无 Markdown 正文内容，请切回「编辑内容」开始输入
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      {editingReleaseId && (
                        <button
                          type="button"
                          onClick={resetReleaseForm}
                          className="am-glass-btn rounded-full px-4 py-1.5 text-xs font-medium"
                        >
                          取消编辑
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={releaseBusy}
                        className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
                      >
                        {releaseBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {editingReleaseId ? "保存版本修改" : "发布版本更新"}
                        </span>
                      </button>
                    </div>
                  </form>
                </div>

                {/* Published Releases List */}
                <div className="am-glass-card rounded-3xl p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      已发布版本记录 ({releasesList.length})
                    </h4>
                    <button
                      type="button"
                      disabled={releasesLoading}
                      onClick={() => void loadAdminReleases()}
                      className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${releasesLoading ? "animate-spin" : ""}`}
                      />
                      <span>刷新</span>
                    </button>
                  </div>

                  {releasesLoading && releasesList.length === 0 ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#6E6E73] dark:text-[#98989D]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>正在加载版本更新文章…</span>
                    </div>
                  ) : releasesList.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#86868B] dark:text-[#636366]">
                      暂未发布版本更新文章，请在上方表单新建第一篇发布说明
                    </div>
                  ) : (
                    <div className="mt-3.5 space-y-3">
                      {releasesList.map((item, idx) => (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-black/[0.07] bg-white/45 p-4 dark:border-white/[0.09] dark:bg-white/[0.04]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center rounded-full bg-[#007AFF]/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#007AFF] tabular-nums dark:bg-[#0A84FF]/20 dark:text-[#64D2FF]">
                                  {item.version}
                                </span>
                                {idx === 0 && (
                                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                                    当前展示
                                  </span>
                                )}
                                <h5 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {item.title}
                                </h5>
                              </div>
                              {item.summary && (
                                <p className="mt-1.5 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                                  {item.summary}
                                </p>
                              )}
                              <div className="mt-1.5 text-[11px] text-[#86868B] tabular-nums dark:text-[#8E8E93]">
                                发布于 {formatUploadDateTime(item.publishedAt)} · 作者{" "}
                                {item.authorName}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditRelease(item)}
                                className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium"
                              >
                                <Pencil className="h-3 w-3" />
                                <span>编辑</span>
                              </button>
                              {pendingDeleteReleaseId === item.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={releaseBusy}
                                    onClick={() =>
                                      void handleConfirmDeleteRelease(item.id)
                                    }
                                    className="rounded-full bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                  >
                                    确认删除
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteReleaseId(null)}
                                    className="am-glass-btn rounded-full px-2.5 py-1 text-xs"
                                  >
                                    取消
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteReleaseId(item.id)}
                                  className="am-glass-btn inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>删除</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
                            <MarkdownRenderer content={item.contentMd} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSection === "database" && isAdmin && (
              <DatabaseAdminPanel defaultUsername={user.username || "CapyPola"} />
            )}
          </div>
        </div>
      </div>

      <AvatarCropModal
        open={cropModalOpen}
        imageSrc={pendingCropSrc}
        onClose={() => {
          setCropModalOpen(false);
          setPendingCropSrc("");
        }}
        onConfirm={(croppedDataUrl) => {
          setAvatarUrlDraft(croppedDataUrl);
          setCropModalOpen(false);
          setPendingCropSrc("");
        }}
      />

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {inspectEntry && (() => {
              const dims = getEffectiveCardDimensions(inspectEntry.card);
              const stageScale = Math.min(
                280 / dims.widthPxPreview,
                390 / dims.frontHeightPxPreview,
                1.3
              );
              const cardW = dims.widthPxPreview;
              const cardH =
                inspectSide === "back"
                  ? dims.backHeightPxPreview
                  : dims.frontHeightPxPreview;

              return (
                <React.Fragment key="admin-inspect-portal">
                  <motion.div
                    key="admin-inspect-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    onClick={() => setInspectEntry(null)}
                    className="fixed inset-0 z-[95] bg-black/22 dark:bg-black/50"
                  />
                  <div className="pointer-events-none fixed inset-0 z-[96] flex items-center justify-center p-4 sm:p-6">
                    <motion.div
                      key="admin-inspect-dialog"
                      initial={{ opacity: 0, scale: 0.96, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: 8 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      onClick={(e) => e.stopPropagation()}
                      role="dialog"
                      aria-modal="true"
                      aria-label={`审核预览 ${inspectEntry.card.title}`}
                      style={{
                        backdropFilter: "blur(60px) saturate(220%)",
                        WebkitBackdropFilter: "blur(60px) saturate(220%)",
                      }}
                      className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto flex max-h-[88vh] w-full max-w-[540px] flex-col overflow-hidden rounded-3xl"
                    >
                      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.08] px-5 py-3.5 dark:border-white/[0.1]">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {inspectEntry.card.title || "未命名专辑"}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-[#6E6E73] tabular-nums dark:text-[#98989D]">
                            {formatBackArtistDisplay(inspectEntry.card.personnel)} · 编号{" "}
                            {inspectEntry.card.catalogNumber || "—"} · 上传者{" "}
                            {inspectEntry.authorName}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label="关闭审核预览"
                          onClick={() => setInspectEntry(null)}
                          className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex flex-1 flex-col items-center justify-center gap-3 overflow-y-auto p-5">
                        <FluidSegmentedControl<"front" | "back">
                          ariaLabel="切换卡片正背面"
                          size="sm"
                          shape="rounded"
                          layout="auto"
                          value={inspectSide}
                          onChange={setInspectSide}
                          options={[
                            { value: "front", label: "卡片正面" },
                            { value: "back", label: "卡片背面" },
                          ]}
                        />
                        <div
                          className="relative shrink-0 overflow-hidden shadow-[0_8px_20px_rgba(0,0,0,0.16)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
                          style={{
                            width: `${cardW * stageScale}px`,
                            height: `${cardH * stageScale}px`,
                          }}
                        >
                          <div
                            style={{
                              width: `${cardW}px`,
                              height: `${cardH}px`,
                              transform: `scale(${stageScale})`,
                              transformOrigin: "top left",
                            }}
                          >
                            <VinylCard
                              card={inspectEntry.card}
                              viewMode={inspectSide}
                              disableSelectionAndDrag
                            />
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  </div>
                </React.Fragment>
              );
            })()}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
