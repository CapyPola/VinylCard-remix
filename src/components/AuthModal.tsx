import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Eye,
  EyeOff,
  LogIn,
  UserPlus,
  X,
} from "lucide-react";
import type { UserProfile } from "../types/user";
import {
  loginWithCredentials,
  registerAccount,
} from "../utils/userSession";
import { FluidSegmentedControl } from "./FluidSegmentedControl";
import { UserAvatarSquare } from "./UserAvatarSquare";

type AuthMode = "login" | "register";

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

  useEffect(() => {
    if (!open) return;
    setAuthError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const result = loginWithCredentials(loginId, loginPassword);
    if (!result.ok) {
      setAuthError(result.error);
      return;
    }
    setLoginPassword("");
    onSuccess(
      result.user,
      `欢迎回来，${result.user.nickname || result.user.username}`,
      false
    );
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (regPassword !== regConfirmPassword) {
      setAuthError("两次输入的密码不一致");
      return;
    }
    const result = registerAccount({
      username: regUsername,
      email: regEmail,
      nickname: regNickname,
      password: regPassword,
    });
    if (!result.ok) {
      setAuthError(result.error);
      return;
    }
    setRegPassword("");
    setRegConfirmPassword("");
    onSuccess(
      result.user,
      `账号 @${result.user.username} 注册成功并已自动登录`,
      true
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
              className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto flex max-h-[90vh] w-full max-w-[480px] flex-col overflow-hidden rounded-3xl"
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
                    <p className="truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      登录后即可进入个人用户中心
                    </p>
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
              <div className="no-scrollbar flex-1 overflow-y-auto px-6 py-5 space-y-4">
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
                        className="am-glass-btn-contrast inline-flex w-full items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold whitespace-nowrap"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>立即登录</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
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
                          autoFocus
                          value={regUsername}
                          onChange={(e) => setRegUsername(e.target.value)}
                          placeholder="3-24 位字母、数字"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="modal-reg-nickname"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          展示昵称
                        </label>
                        <input
                          id="modal-reg-nickname"
                          type="text"
                          value={regNickname}
                          onChange={(e) => setRegNickname(e.target.value)}
                          placeholder="例如：黑胶藏家"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="modal-reg-email"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        联系邮箱
                      </label>
                      <input
                        id="modal-reg-email"
                        type="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="name@example.com（可选）"
                        className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                      />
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
                            value={regPassword}
                            onChange={(e) => setRegPassword(e.target.value)}
                            placeholder="至少 6 位字符"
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
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          placeholder="再次输入密码"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                      </div>
                    </div>

                    <div className="pt-1">
                      <button
                        type="submit"
                        className="am-glass-btn-contrast inline-flex w-full items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold whitespace-nowrap"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>创建并登录账号</span>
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
