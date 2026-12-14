import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  UserPlus,
  X,
} from "lucide-react";
import type { UserProfile } from "../types/user";
import {
  checkAccountAvailability,
  DbApiError,
  loginDbAccount,
  registerDbAccount,
} from "../utils/dbApiClient";
import {
  validateEmailFormat,
  validateNicknameFormat,
  validatePasswordFormat,
  validateUsernameFormat,
} from "../utils/userSession";
import { FluidSegmentedControl } from "./FluidSegmentedControl";
import { UserAvatarSquare } from "./UserAvatarSquare";

type AuthMode = "login" | "register";
type FieldCheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ok"; message: string }
  | { status: "error"; message: string };

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (
    user: UserProfile,
    noticeMessage: string,
    isNewRegistration?: boolean
  ) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  onSuccess,
}) => {
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [loginId, setLoginId] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPw, setShowLoginPw] = useState(false);

  const [regUsername, setRegUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regNickname, setRegNickname] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [showRegPw, setShowRegPw] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [usernameCheck, setUsernameCheck] = useState<FieldCheckState>({ status: "idle" });
  const [nicknameCheck, setNicknameCheck] = useState<FieldCheckState>({ status: "idle" });
  const [emailCheck, setEmailCheck] = useState<FieldCheckState>({ status: "idle" });

  useEffect(() => {
    if (!open) return;
    setAuthError(null);
    setUsernameCheck({ status: "idle" });
    setNicknameCheck({ status: "idle" });
    setEmailCheck({ status: "idle" });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;

  const verifyUsernameAvailability = async (val: string) => {
    const formatErr = validateUsernameFormat(val);
    if (formatErr) {
      setUsernameCheck({ status: "error", message: formatErr });
      return false;
    }
    setUsernameCheck({ status: "checking" });
    try {
      const res = await checkAccountAvailability({ username: val.trim() });
      if (res.usernameAvailable === false) {
        setUsernameCheck({
          status: "error",
          message: "该用户名已被注册，请更换其他用户名",
        });
        return false;
      }
      setUsernameCheck({ status: "ok", message: "用户名可用" });
      return true;
    } catch {
      setUsernameCheck({ status: "idle" });
      return true;
    }
  };

  const verifyNicknameAvailability = async (val: string) => {
    const formatErr = validateNicknameFormat(val);
    if (formatErr) {
      setNicknameCheck({ status: "error", message: formatErr });
      return false;
    }
    setNicknameCheck({ status: "checking" });
    try {
      const res = await checkAccountAvailability({ nickname: val.trim() });
      if (res.nicknameAvailable === false) {
        setNicknameCheck({
          status: "error",
          message: "该昵称已被使用，请更换其他昵称",
        });
        return false;
      }
      setNicknameCheck({ status: "ok", message: "昵称可用" });
      return true;
    } catch {
      setNicknameCheck({ status: "idle" });
      return true;
    }
  };

  const verifyEmailAvailability = async (val: string) => {
    const formatErr = validateEmailFormat(val);
    if (formatErr) {
      setEmailCheck({ status: "error", message: formatErr });
      return false;
    }
    setEmailCheck({ status: "checking" });
    try {
      const res = await checkAccountAvailability({ email: val.trim().toLowerCase() });
      if (res.emailAvailable === false) {
        setEmailCheck({
          status: "error",
          message: "该邮箱已被注册，请更换其他邮箱",
        });
        return false;
      }
      setEmailCheck({ status: "ok", message: "邮箱格式正确" });
      return true;
    } catch {
      setEmailCheck({ status: "idle" });
      return true;
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const identifier = loginId.trim();
    if (!identifier || !loginPassword) {
      setAuthError("请输入用户名/邮箱与密码");
      return;
    }
    setSubmitting(true);
    try {
      const result = await loginDbAccount({
        identifier,
        password: loginPassword,
      });
      setLoginPassword("");
      onSuccess(
        result.user,
        `欢迎回来，${result.user.nickname || result.user.username}`,
        false
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "登录失败，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const cleanUsername = regUsername.trim();
    const cleanNickname = regNickname.trim();
    const cleanEmail = regEmail.trim().toLowerCase();

    const uErr = validateUsernameFormat(cleanUsername);
    if (uErr) {
      setUsernameCheck({ status: "error", message: uErr });
      setAuthError(uErr);
      return;
    }
    const nErr = validateNicknameFormat(cleanNickname);
    if (nErr) {
      setNicknameCheck({ status: "error", message: nErr });
      setAuthError(nErr);
      return;
    }
    const eErr = validateEmailFormat(cleanEmail);
    if (eErr) {
      setEmailCheck({ status: "error", message: eErr });
      setAuthError(eErr);
      return;
    }
    const pErr = validatePasswordFormat(regPassword);
    if (pErr) {
      setAuthError(pErr);
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setAuthError("两次输入的密码不一致");
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerDbAccount({
        username: cleanUsername,
        nickname: cleanNickname,
        email: cleanEmail,
        password: regPassword,
      });
      setRegPassword("");
      setRegConfirmPassword("");
      onSuccess(
        result.user,
        `欢迎加入，${result.user.nickname}（已注册并自动登录）`,
        true
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "注册失败，请稍后重试";
      setAuthError(msg);
      if (err instanceof DbApiError) {
        if (err.field === "username") {
          setUsernameCheck({ status: "error", message: msg });
        } else if (err.field === "nickname") {
          setNicknameCheck({ status: "error", message: msg });
        } else if (err.field === "email") {
          setEmailCheck({ status: "error", message: msg });
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const renderCheckHint = (state: FieldCheckState, defaultHint: string) => {
    if (state.status === "checking") {
      return (
        <p className="mt-1 flex items-center gap-1 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
          <Loader2 className="h-3 w-3 animate-spin" />
          <span>正在校验唯一性…</span>
        </p>
      );
    }
    if (state.status === "error") {
      return (
        <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
          {state.message}
        </p>
      );
    }
    if (state.status === "ok") {
      return (
        <p className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3 w-3 shrink-0" />
          <span>{state.message}</span>
        </p>
      );
    }
    return (
      <p className="mt-1 text-[11px] text-[#86868B] dark:text-[#8E8E93]">
        {defaultHint}
      </p>
    );
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <React.Fragment key="auth-modal-portal">
          <motion.div
            key="auth-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={onClose}
            className="fixed inset-0 z-[95] bg-black/22 dark:bg-black/50"
          />
          <div className="pointer-events-none fixed inset-0 z-[96] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              key="auth-dialog"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="登录或注册 VinylCard 账号"
              style={{
                backdropFilter: "blur(60px) saturate(220%)",
                WebkitBackdropFilter: "blur(60px) saturate(220%)",
              }}
              className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto flex max-h-[90vh] w-full max-w-[490px] flex-col overflow-hidden rounded-3xl"
            >
              {/* Header */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.1]">
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatarSquare user={null} size="md" />
                  <div className="min-w-0">
                    <h2
                      style={{ fontFamily: "var(--font-display)" }}
                      className="truncate text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
                    >
                      {authMode === "login" ? "登录 VinylCard 账号" : "注册新账号"}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="关闭登录窗口"
                  onClick={onClose}
                  className="am-glass-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Body */}
              <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <FluidSegmentedControl<AuthMode>
                  ariaLabel="切换登录或注册"
                  size="md"
                  shape="rounded"
                  layout="equal"
                  value={authMode}
                  onChange={(m) => {
                    setAuthMode(m);
                    setAuthError(null);
                  }}
                  options={[
                    { value: "login", label: "登录" },
                    { value: "register", label: "注册账号" },
                  ]}
                />

                {authError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {authError}
                  </div>
                )}

                {authMode === "login" ? (
                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="modal-login-id"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        用户名或邮箱
                      </label>
                      <input
                        id="modal-login-id"
                        type="text"
                        autoFocus
                        autoComplete="username"
                        value={loginId}
                        onChange={(e) => setLoginId(e.target.value)}
                        placeholder="请输入用户名或邮箱"
                        className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="modal-login-pw"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        登录密码
                      </label>
                      <div className="relative">
                        <input
                          id="modal-login-pw"
                          type={showLoginPw ? "text" : "password"}
                          autoComplete="current-password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="请输入登录密码"
                          className="am-glass-input w-full rounded-xl py-2.5 pr-10 pl-3.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                        <button
                          type="button"
                          aria-label={showLoginPw ? "隐藏密码" : "显示密码"}
                          onClick={() => setShowLoginPw((v) => !v)}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
                        >
                          {showLoginPw ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="pt-1">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="am-glass-btn-contrast inline-flex w-full items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                      >
                        {submitting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <LogIn className="h-3.5 w-3.5" />
                        )}
                        <span>{submitting ? "正在登录…" : "立即登录"}</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleRegisterSubmit} className="space-y-3.5" noValidate>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="modal-reg-username"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          用户名 *
                        </label>
                        <input
                          id="modal-reg-username"
                          type="text"
                          required
                          autoFocus
                          maxLength={12}
                          autoComplete="username"
                          value={regUsername}
                          onChange={(e) => {
                            setRegUsername(e.target.value);
                            setUsernameCheck({ status: "idle" });
                          }}
                          onBlur={() => {
                            if (regUsername.trim()) {
                              void verifyUsernameAvailability(regUsername);
                            }
                          }}
                          placeholder="6-12 位小写字母/数字"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                        {renderCheckHint(
                          usernameCheck,
                          "仅限 6-12 位小写字母和数字"
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="modal-reg-nickname"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          展示昵称 *
                        </label>
                        <input
                          id="modal-reg-nickname"
                          type="text"
                          required
                          maxLength={24}
                          value={regNickname}
                          onChange={(e) => {
                            setRegNickname(e.target.value);
                            setNicknameCheck({ status: "idle" });
                          }}
                          onBlur={() => {
                            if (regNickname.trim()) {
                              void verifyNicknameAvailability(regNickname);
                            }
                          }}
                          placeholder="例如：黑胶藏家"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                        {renderCheckHint(
                          nicknameCheck,
                          "社区署名将公开显示昵称"
                        )}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="modal-reg-email"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        真实邮箱 *
                      </label>
                      <input
                        id="modal-reg-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={regEmail}
                        onChange={(e) => {
                          setRegEmail(e.target.value);
                          setEmailCheck({ status: "idle" });
                        }}
                        onBlur={() => {
                          if (regEmail.trim()) {
                            void verifyEmailAvailability(regEmail);
                          }
                        }}
                        placeholder="请输入真实的邮箱"
                        className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                      />
                      {renderCheckHint(
                        emailCheck,
                        "系统将校验邮箱格式与真实域名有效性，唯一不可重复"
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="modal-reg-pw"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          设置密码 *
                        </label>
                        <div className="relative">
                          <input
                            id="modal-reg-pw"
                            type={showRegPw ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            maxLength={16}
                            value={regPassword}
                            onChange={(e) => setRegPassword(e.target.value)}
                            placeholder="8-16 位字母和数字"
                            className="am-glass-input w-full rounded-xl py-2.5 pr-10 pl-3.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                          />
                          <button
                            type="button"
                            aria-label={showRegPw ? "隐藏密码" : "显示密码"}
                            onClick={() => setShowRegPw((v) => !v)}
                            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
                          >
                            {showRegPw ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="modal-reg-confirm"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          确认密码 *
                        </label>
                        <input
                          id="modal-reg-confirm"
                          type={showRegPw ? "text" : "password"}
                          required
                          autoComplete="new-password"
                          maxLength={16}
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          placeholder="再次输入密码"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                      </div>
                      <p className="col-span-full -mt-1.5 text-[11px] text-[#86868B] dark:text-[#8E8E93]">
                        8-16 位，须含字母与数字，可添加常用标点符号
                      </p>
                    </div>

                    <div className="pt-1">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="am-glass-btn-contrast inline-flex w-full items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                      >
                        {submitting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="h-3.5 w-3.5" />
                        )}
                        <span>{submitting ? "正在校验并创建账号…" : "创建并登录账号"}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </motion.div>
          </div>
        </React.Fragment>
      )}
    </AnimatePresence>,
    document.body
  );
};
