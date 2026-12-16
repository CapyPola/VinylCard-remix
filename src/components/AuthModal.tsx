import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import type { UserProfile } from "../types/user";
import {
  checkAccountAvailability,
  claimFirstAdmin,
  confirmPasswordReset,
  DbApiError,
  fetchDbStatus,
  loginDbAccount,
  registerDbAccount,
  requestPasswordResetCode,
  requestRegistrationEmailCode,
} from "../utils/dbApiClient";
import {
  validateEmailFormat,
  validateNicknameFormat,
  validatePasswordFormat,
  validateUsernameFormat,
} from "../utils/userSession";

type AuthMode = "login" | "register" | "claim-admin" | "forgot-password";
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
  const [needsAdminInit, setNeedsAdminInit] = useState(false);
  const [loginId, setLoginId] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPw, setShowLoginPw] = useState(false);

  const [regUsername, setRegUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regEmailCode, setRegEmailCode] = useState("");
  const [sendingRegCode, setSendingRegCode] = useState(false);
  const [regCooldown, setRegCooldown] = useState(0);
  const [regCodeSentTo, setRegCodeSentTo] = useState("");
  const [regNickname, setRegNickname] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [showRegPw, setShowRegPw] = useState(false);

  const [adminUsername, setAdminUsername] = useState("CapyPola");
  const [adminNickname, setAdminNickname] = useState("CapyPola");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminConfirmPassword, setAdminConfirmPassword] = useState("");
  const [showAdminPw, setShowAdminPw] = useState(false);

  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");
  const [showResetPw, setShowResetPw] = useState(false);
  const [sendingResetCode, setSendingResetCode] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(0);

  const [usernameCheck, setUsernameCheck] = useState<FieldCheckState>({ status: "idle" });
  const [nicknameCheck, setNicknameCheck] = useState<FieldCheckState>({ status: "idle" });
  const [emailCheck, setEmailCheck] = useState<FieldCheckState>({ status: "idle" });

  useEffect(() => {
    if (!open) return;
    let active = true;
    setAuthError(null);
    setAuthSuccess(null);
    setUsernameCheck({ status: "idle" });
    setNicknameCheck({ status: "idle" });
    setEmailCheck({ status: "idle" });

    fetchDbStatus()
      .then((status) => {
        if (!active) return;
        const canClaim = !status.adminInitialized && !status.envAdminPasswordSet;
        setNeedsAdminInit(canClaim);
        if (!canClaim) {
          setAuthMode((prev) => (prev === "claim-admin" ? "login" : prev));
        }
      })
      .catch(() => {
        // Ignore transient check failure
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResetCooldown((sec) => Math.max(0, sec - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resetCooldown]);

  useEffect(() => {
    if (regCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setRegCooldown((sec) => Math.max(0, sec - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [regCooldown]);

  useEffect(() => {
    if (!authError) return;
    const timer = window.setTimeout(() => {
      setAuthError(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [authError]);

  useEffect(() => {
    if (!authSuccess) return;
    const timer = window.setTimeout(() => {
      setAuthSuccess(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [authSuccess]);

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

  const handleSendRegCode = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    const cleanEmail = regEmail.trim().toLowerCase();
    const eErr = validateEmailFormat(cleanEmail);
    if (eErr) {
      setEmailCheck({ status: "error", message: eErr });
      setAuthError(eErr);
      return;
    }
    setSendingRegCode(true);
    try {
      const available = await verifyEmailAvailability(cleanEmail);
      if (!available) {
        setAuthError("该邮箱已被注册，请更换其他邮箱");
        return;
      }
      const res = await requestRegistrationEmailCode(cleanEmail);
      setRegCooldown(res.cooldownSeconds || 60);
      setRegCodeSentTo(cleanEmail);
      setAuthSuccess(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "发送验证码失败，请稍后重试";
      setAuthError(msg);
      if (err instanceof DbApiError && err.field === "email") {
        setEmailCheck({ status: "error", message: msg });
      }
    } finally {
      setSendingRegCode(false);
    }
  };

  const clearRegisterForm = () => {
    setRegUsername("");
    setRegNickname("");
    setRegEmail("");
    setRegEmailCode("");
    setRegPassword("");
    setRegConfirmPassword("");
    setShowRegPw(false);
    setRegCooldown(0);
    setRegCodeSentTo("");
    setUsernameCheck({ status: "idle" });
    setNicknameCheck({ status: "idle" });
    setEmailCheck({ status: "idle" });
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    const cleanUsername = regUsername.trim();
    const cleanNickname = regNickname.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanCode = regEmailCode.trim();
    const chosenPassword = regPassword;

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
    if (!/^\d{6}$/.test(cleanCode)) {
      setAuthError("请先发送并填写邮件中的 6 位数字邮箱验证码");
      return;
    }
    const pErr = validatePasswordFormat(chosenPassword);
    if (pErr) {
      setAuthError(pErr);
      return;
    }
    if (chosenPassword !== regConfirmPassword) {
      setAuthError("两次输入的密码不一致");
      return;
    }

    setSubmitting(true);
    try {
      await registerDbAccount({
        username: cleanUsername,
        nickname: cleanNickname,
        email: cleanEmail,
        emailCode: cleanCode,
        password: chosenPassword,
        autoLogin: false,
      });
      clearRegisterForm();
      setLoginId(cleanUsername);
      setLoginPassword(chosenPassword);
      setShowLoginPw(false);
      setAuthMode("login");
      setAuthSuccess("注册成功！已为你自动填入账号与密码，请点击「立即登录」");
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

  const handleClaimAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const cleanUsername = adminUsername.trim();
    const cleanNickname = adminNickname.trim() || cleanUsername;
    const cleanEmail = adminEmail.trim().toLowerCase();

    if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(cleanUsername)) {
      setAuthError("管理员用户名需为 3-24 位字母、数字、下划线、点或连字符");
      return;
    }
    if (cleanNickname.length < 2 || cleanNickname.length > 24) {
      setAuthError("显示昵称长度需为 2-24 个字符");
      return;
    }
    if (cleanEmail) {
      const eErr = validateEmailFormat(cleanEmail);
      if (eErr) {
        setAuthError(eErr);
        return;
      }
    }
    if (adminPassword.length < 6) {
      setAuthError("管理员密码长度至少需要 6 位");
      return;
    }
    if (adminPassword !== adminConfirmPassword) {
      setAuthError("两次输入的密码不一致");
      return;
    }

    setSubmitting(true);
    try {
      const result = await claimFirstAdmin({
        username: cleanUsername,
        nickname: cleanNickname,
        email: cleanEmail,
        password: adminPassword,
      });
      setAdminPassword("");
      setAdminConfirmPassword("");
      setNeedsAdminInit(false);
      onSuccess(
        result.user,
        `已初始化数据库管理员「${result.user.nickname || result.user.username}」并自动登录`,
        true
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "初始化管理员失败，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetCode = async () => {
    setAuthError(null);
    setAuthSuccess(null);
    const cleanEmail = resetEmail.trim().toLowerCase();
    const eErr = validateEmailFormat(cleanEmail);
    if (eErr) {
      setAuthError(eErr);
      return;
    }
    setSendingResetCode(true);
    try {
      const res = await requestPasswordResetCode(cleanEmail);
      setResetCooldown(res.cooldownSeconds || 60);
      setAuthSuccess(res.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "发送验证码失败，请稍后重试");
    } finally {
      setSendingResetCode(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    const cleanEmail = resetEmail.trim().toLowerCase();
    const cleanCode = resetCode.trim();
    const eErr = validateEmailFormat(cleanEmail);
    if (eErr) {
      setAuthError(eErr);
      return;
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      setAuthError("请输入邮件中的 6 位数字验证码");
      return;
    }
    const pErr = validatePasswordFormat(resetPassword);
    if (pErr) {
      setAuthError(pErr);
      return;
    }
    if (resetPassword !== resetConfirmPassword) {
      setAuthError("两次输入的新密码不一致");
      return;
    }

    setSubmitting(true);
    try {
      const res = await confirmPasswordReset({
        email: cleanEmail,
        code: cleanCode,
        newPassword: resetPassword,
      });
      setLoginId(cleanEmail);
      setLoginPassword("");
      setResetCode("");
      setResetPassword("");
      setResetConfirmPassword("");
      setAuthMode("login");
      setAuthSuccess(res.message || "密码已重置，请使用新密码登录");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "重置密码失败，请稍后重试");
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
              className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto relative flex h-[min(560px,92vh)] w-full max-w-[490px] flex-col overflow-hidden rounded-3xl"
            >
              {/* Floating Toast Overlay (does not shift form layout) */}
              <div className="pointer-events-none absolute top-[72px] right-4 left-4 z-30 flex justify-center">
                <AnimatePresence mode="wait">
                  {authError ? (
                    <motion.div
                      key={`err-${authError}`}
                      role="alert"
                      initial={{ opacity: 0, y: -10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.97 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="max-w-full rounded-2xl border border-red-500/30 bg-[#FFF1F2]/92 px-4 py-2.5 text-center text-xs font-medium text-red-700 shadow-lg shadow-red-950/10 backdrop-blur-xl dark:border-red-400/30 dark:bg-[#2C1014]/90 dark:text-red-200 dark:shadow-black/40"
                    >
                      {authError}
                    </motion.div>
                  ) : authSuccess ? (
                    <motion.div
                      key={`ok-${authSuccess}`}
                      role="status"
                      initial={{ opacity: 0, y: -10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.97 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="max-w-full rounded-2xl border border-emerald-500/30 bg-[#ECFDF5]/92 px-4 py-2.5 text-center text-xs font-medium text-emerald-700 shadow-lg shadow-emerald-950/10 backdrop-blur-xl dark:border-emerald-400/30 dark:bg-[#0C261E]/90 dark:text-emerald-200 dark:shadow-black/40"
                    >
                      {authSuccess}
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>

              {/* Header */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.08] px-6 py-4 dark:border-white/[0.1]">
                <div className="min-w-0 flex-1 overflow-hidden">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.h2
                      key={authMode}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      style={{ fontFamily: "var(--font-display)" }}
                      className="truncate text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
                    >
                      {authMode === "login"
                        ? "登录 VinylCard 账号"
                        : authMode === "register"
                          ? "注册新账号"
                          : authMode === "forgot-password"
                            ? "找回密码"
                            : "首次初始化管理员"}
                    </motion.h2>
                  </AnimatePresence>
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
              <div className="no-scrollbar relative flex flex-1 flex-col overflow-x-hidden overflow-y-auto px-6 py-4">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={authMode}
                    initial={{ opacity: 0, y: 10, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.985 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-1 flex-col"
                  >
                {authMode === "login" ? (
                  <form onSubmit={handleLoginSubmit} className="flex flex-1 flex-col justify-between">
                    <div className="my-auto space-y-4 pb-8">
                    {needsAdminInit && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-black/[0.08] bg-black/[0.03] px-3 py-2 text-[11px] text-[#3A3A3C] dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#D1D1D6]">
                        <span>当前数据库尚未设置管理员账户</span>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode("claim-admin");
                            setAuthError(null);
                          }}
                          className="shrink-0 font-semibold text-[#007AFF] hover:underline dark:text-[#0A84FF]"
                        >
                          立即初始化
                        </button>
                      </div>
                    )}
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
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label
                          htmlFor="modal-login-pw"
                          className="block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          登录密码
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const guess = loginId.trim();
                            if (guess.includes("@")) setResetEmail(guess);
                            setAuthError(null);
                            setAuthSuccess(null);
                            setAuthMode("forgot-password");
                          }}
                          className="text-xs font-medium text-[#007AFF] hover:underline dark:text-[#0A84FF]"
                        >
                          忘记密码?
                        </button>
                      </div>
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
                    </div>

                    <p className="pt-4 text-center text-xs text-[#6E6E73] dark:text-[#98989D]">
                      还没有VinylCard账号？
                      <button
                        type="button"
                        onClick={() => {
                          setAuthError(null);
                          setAuthSuccess(null);
                          setAuthMode("register");
                        }}
                        className="ml-1 font-medium text-[#007AFF] hover:underline dark:text-[#0A84FF]"
                      >
                        来注册一个吧~
                      </button>
                    </p>
                  </form>
                ) : authMode === "register" ? (
                  <form onSubmit={handleRegisterSubmit} className="flex flex-1 flex-col justify-between space-y-3" noValidate>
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
                      <div className="flex items-center gap-2">
                        <input
                          id="modal-reg-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={regEmail}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setRegEmail(nextVal);
                            setEmailCheck({ status: "idle" });
                            if (regCodeSentTo && nextVal.trim().toLowerCase() !== regCodeSentTo) {
                              setRegEmailCode("");
                            }
                          }}
                          onBlur={() => {
                            if (regEmail.trim()) {
                              void verifyEmailAvailability(regEmail);
                            }
                          }}
                          placeholder="请输入真实的邮箱"
                          className="am-glass-input min-w-0 flex-1 rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                        <button
                          type="button"
                          disabled={sendingRegCode || regCooldown > 0}
                          onClick={() => void handleSendRegCode()}
                          className="am-glass-btn inline-flex h-[42px] shrink-0 items-center justify-center rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                        >
                          {sendingRegCode ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : regCooldown > 0 ? (
                            `${regCooldown}s 后重发`
                          ) : (
                            "发送验证码"
                          )}
                        </button>
                      </div>
                      {renderCheckHint(
                        emailCheck,
                        "需通过邮箱验证码验证真实归属，唯一不可重复"
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="modal-reg-email-code"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        邮箱验证码 *
                      </label>
                      <input
                        id="modal-reg-email-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={regEmailCode}
                        onChange={(e) =>
                          setRegEmailCode(e.target.value.replace(/\D+/g, "").slice(0, 6))
                        }
                        placeholder="请输入邮件中的 6 位数字验证码"
                        className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm tracking-widest placeholder:tracking-normal placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                      />
                      {regCodeSentTo && (
                        <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                          已向 {regCodeSentTo} 发送验证码，15 分钟内有效（请留意垃圾箱）
                        </p>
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
                        <span>{submitting ? "正在校验并完成注册…" : "完成注册"}</span>
                      </button>
                      <p className="pt-2.5 text-center text-xs text-[#6E6E73] dark:text-[#98989D]">
                        已有 VinylCard 账号？
                        <button
                          type="button"
                          onClick={() => {
                            setAuthError(null);
                            setAuthSuccess(null);
                            setAuthMode("login");
                          }}
                          className="ml-1 font-medium text-[#007AFF] hover:underline dark:text-[#0A84FF]"
                        >
                          返回登录
                        </button>
                      </p>
                    </div>
                  </form>
                ) : authMode === "forgot-password" ? (
                  <form onSubmit={handleResetPasswordSubmit} className="space-y-3.5" noValidate>
                    <p className="rounded-xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#98989D]">
                      请输入账号绑定的真实邮箱，系统将发送 6 位一次性验证码至该邮箱；为保障账号安全，验证通过后需设置新密码，并自动退出其他设备的旧登录状态。
                    </p>

                    <div>
                      <label
                        htmlFor="modal-reset-email"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        绑定邮箱 *
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="modal-reset-email"
                          type="email"
                          required
                          autoFocus
                          autoComplete="email"
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
                          placeholder="请输入账号绑定的邮箱"
                          className="am-glass-input min-w-0 flex-1 rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                        <button
                          type="button"
                          disabled={sendingResetCode || resetCooldown > 0}
                          onClick={() => void handleSendResetCode()}
                          className="am-glass-btn inline-flex h-[42px] shrink-0 items-center justify-center rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                        >
                          {sendingResetCode ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : resetCooldown > 0 ? (
                            `${resetCooldown}s 后重发`
                          ) : (
                            "发送验证码"
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="modal-reset-code"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        邮箱验证码 *
                      </label>
                      <input
                        id="modal-reset-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.replace(/\D+/g, "").slice(0, 6))}
                        placeholder="请输入 6 位数字验证码"
                        className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm tracking-widest placeholder:tracking-normal placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="modal-reset-pw"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          设置新密码 *
                        </label>
                        <div className="relative">
                          <input
                            id="modal-reset-pw"
                            type={showResetPw ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            maxLength={16}
                            value={resetPassword}
                            onChange={(e) => setResetPassword(e.target.value)}
                            placeholder="8-16 位字母和数字"
                            className="am-glass-input w-full rounded-xl py-2.5 pr-10 pl-3.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                          />
                          <button
                            type="button"
                            aria-label={showResetPw ? "隐藏密码" : "显示密码"}
                            onClick={() => setShowResetPw((v) => !v)}
                            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
                          >
                            {showResetPw ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="modal-reset-confirm"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          确认新密码 *
                        </label>
                        <input
                          id="modal-reset-confirm"
                          type={showResetPw ? "text" : "password"}
                          required
                          autoComplete="new-password"
                          maxLength={16}
                          value={resetConfirmPassword}
                          onChange={(e) => setResetConfirmPassword(e.target.value)}
                          placeholder="再次输入新密码"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                      </div>
                      <p className="col-span-full -mt-1.5 text-[11px] text-[#86868B] dark:text-[#8E8E93]">
                        8-16 位，须含字母与数字，可添加常用标点符号
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="am-glass-btn-contrast inline-flex w-full items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                      >
                        {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>{submitting ? "正在重置密码…" : "验证并重置密码"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthError(null);
                          setAuthSuccess(null);
                          setAuthMode("login");
                        }}
                        className="py-1 text-center text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
                      >
                        返回登录
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleClaimAdminSubmit} className="space-y-3.5" noValidate>
                    <div className="rounded-xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#98989D]">
                      当前 SQLite 数据库尚未初始化管理员。设置完成后，此一次性初始化入口将自动锁定，并可直接进入「用户中心 → 数据库」与「卡片审核」。
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="modal-admin-username"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          管理员用户名 *
                        </label>
                        <input
                          id="modal-admin-username"
                          type="text"
                          required
                          autoFocus
                          maxLength={24}
                          autoComplete="username"
                          value={adminUsername}
                          onChange={(e) => setAdminUsername(e.target.value)}
                          placeholder="3-24 位字母、数字或下划线"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="modal-admin-nickname"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          显示昵称 *
                        </label>
                        <input
                          id="modal-admin-nickname"
                          type="text"
                          required
                          maxLength={24}
                          value={adminNickname}
                          onChange={(e) => setAdminNickname(e.target.value)}
                          placeholder="例如：CapyPola"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="modal-admin-email"
                        className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                      >
                        联系邮箱（可选）
                      </label>
                      <input
                        id="modal-admin-email"
                        type="email"
                        autoComplete="email"
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="admin@example.com（可留空）"
                        className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="modal-admin-pw"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          管理员密码 *
                        </label>
                        <div className="relative">
                          <input
                            id="modal-admin-pw"
                            type={showAdminPw ? "text" : "password"}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            value={adminPassword}
                            onChange={(e) => setAdminPassword(e.target.value)}
                            placeholder="至少 6 位密码"
                            className="am-glass-input w-full rounded-xl py-2.5 pr-10 pl-3.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                          />
                          <button
                            type="button"
                            aria-label={showAdminPw ? "隐藏密码" : "显示密码"}
                            onClick={() => setShowAdminPw((v) => !v)}
                            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
                          >
                            {showAdminPw ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="modal-admin-confirm"
                          className="mb-1.5 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]"
                        >
                          确认密码 *
                        </label>
                        <input
                          id="modal-admin-confirm"
                          type={showAdminPw ? "text" : "password"}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={adminConfirmPassword}
                          onChange={(e) => setAdminConfirmPassword(e.target.value)}
                          placeholder="再次输入密码"
                          className="am-glass-input w-full rounded-xl px-3.5 py-2.5 text-sm placeholder:text-[#86868B] dark:placeholder:text-[#636366]"
                        />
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
                          <ShieldCheck className="h-3.5 w-3.5" />
                        )}
                        <span>{submitting ? "正在初始化管理员…" : "完成初始化并登录"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthError(null);
                          setAuthSuccess(null);
                          setAuthMode("login");
                        }}
                        className="mt-2 block w-full py-1 text-center text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
                      >
                        返回登录
                      </button>
                    </div>
                  </form>
                )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          </div>
        </React.Fragment>
      )}
    </AnimatePresence>,
    document.body
  );
};
