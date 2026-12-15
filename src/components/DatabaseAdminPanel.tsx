import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import {
  claimFirstAdmin,
  cleanupExpiredSessions,
  createAdminTableRow,
  deleteAdminTableRow,
  downloadDbBackup,
  fetchAdminDbMeta,
  fetchAdminTableRows,
  fetchDbStatus,
  loginDbAccount,
  logoutDbAccount,
  optimizeDatabase,
  updateAdminTableRow,
  type AdminDbMetaResponse,
  type AdminTableMeta,
  type DbStatusResponse,
} from "../utils/dbApiClient";
import { formatBytes } from "../utils/imageProcessor";
import { AppleGlassSelect } from "./AppleGlassSelect";

const PAGE_SIZE = 20;

const FIELD_LABELS: Record<string, string> = {
  id: "ID",
  key: "键名",
  value: "键值",
  user_id: "用户 ID",
  username: "用户名",
  nickname: "昵称",
  email: "邮箱",
  bio: "简介",
  avatar_url: "头像 URL",
  role: "角色",
  title_tier: "称号层级",
  created_at: "创建时间",
  last_login_at: "最后登录",
  updated_at: "更新时间",
  expires_at: "过期时间",
  default_format: "默认版式",
  default_paper_stock: "默认纸张",
  auto_sync_archive: "自动同步",
  public_profile: "公开主页",
  author_id: "作者 ID",
  author_name: "作者昵称",
  author_title_tier: "作者称号",
  source_card_id: "来源卡片 ID",
  title: "专辑标题",
  artist: "艺人",
  card_format: "规格",
  catalog_number: "唱片编号",
  cover_url: "封面链接",
  card_json: "卡片 JSON",
  review_status: "审核状态",
  review_note: "审核备注",
  reviewed_at: "审核时间",
  duplicate_of_entry_id: "重复目标 ID",
  duplicate_catalog_number: "重复编号",
  published_at: "发布时间",
  entry_id: "社区条目 ID",
  category: "分类",
  content: "内容",
  type: "类型",
  is_read: "已读状态",
  recipient_user_id: "接收用户 ID",
  subject: "邮件主题",
  preview_text: "摘要预览",
  body: "正文内容",
  sender_name: "发件人",
  related_card_json: "关联卡片 JSON",
  applicant_user_id: "申请人 ID",
  applicant_name: "申请人昵称",
  filename: "文件名",
  public_url: "访问路径",
  mime_type: "MIME 类型",
  size_bytes: "大小 (Bytes)",
  uploaded_by: "上传者",
  related_entry_id: "关联条目 ID",
  token_hash: "会话摘要",
  version: "版本号",
  summary: "更新摘要",
  content_md: "更新详情 (Markdown)",
};

function formatCellPreview(col: string, val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "number") {
    if (col === "size_bytes") return formatBytes(val);
    if (col === "is_read") return val === 1 ? "已读 (1)" : "未读 (0)";
    if (col === "auto_sync_archive" || col === "public_profile") {
      return val === 1 ? "开启 (1)" : "关闭 (0)";
    }
    if (
      col.endsWith("_at") &&
      val > 1_000_000_000_000 &&
      val < 4_000_000_000_000
    ) {
      return new Date(val).toLocaleString("zh-CN", {
        hour12: false,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    }
    return String(val);
  }
  const s = String(val);
  if (s.startsWith("data:image/")) {
    return `[内嵌图片 ${Math.round((s.length * 0.75) / 1024)} KB]`;
  }
  if (s.length > 72) {
    return `${s.slice(0, 72)}…`;
  }
  return s || "（空）";
}

function formatInputValue(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "object") {
    try {
      return JSON.stringify(val, null, 2);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

interface DatabaseAdminPanelProps {
  defaultUsername?: string;
}

export const DatabaseAdminPanel: React.FC<DatabaseAdminPanelProps> = ({
  defaultUsername = "CapyPola",
}) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [status, setStatus] = useState<DbStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // First-run claim form
  const [claimUsername, setClaimUsername] = useState(defaultUsername);
  const [claimNickname, setClaimNickname] = useState(defaultUsername);
  const [claimEmail, setClaimEmail] = useState("");
  const [claimPassword, setClaimPassword] = useState("");
  const [claimPasswordConfirm, setClaimPasswordConfirm] = useState("");
  const [claimBusy, setClaimBusy] = useState(false);

  // Login form
  const [loginIdentifier, setLoginIdentifier] = useState(defaultUsername);
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);

  // Console state
  const [meta, setMeta] = useState<AdminDbMetaResponse | null>(null);
  const [selectedTable, setSelectedTable] = useState<string>("users");
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalRows, setTotalRows] = useState(0);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Toast / banner feedback
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  // Create / Edit modal
  const [editorMode, setEditorMode] = useState<"create" | "edit" | null>(null);
  const [editingRow, setEditingRow] = useState<Record<string, unknown> | null>(null);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingRow, setSavingRow] = useState(false);

  // Delete confirmation modal
  const [deleteTargetRow, setDeleteTargetRow] = useState<Record<string, unknown> | null>(null);
  const [deletingRow, setDeletingRow] = useState(false);

  const showToast = useCallback((tone: "success" | "error", text: string) => {
    setFeedback({ tone, text });
  }, []);

  const loadMetaAndRows = useCallback(
    async (
      tableOverride?: string,
      pageOverride?: number,
      queryOverride?: string
    ) => {
      setTableLoading(true);
      try {
        const metaRes = await fetchAdminDbMeta();
        setMeta(metaRes);
        const validTables = metaRes.tables.map((t) => t.name);
        const activeTable =
          tableOverride && validTables.includes(tableOverride)
            ? tableOverride
            : validTables.includes(selectedTable)
              ? selectedTable
              : validTables[0] || "users";
        if (activeTable !== selectedTable) {
          setSelectedTable(activeTable);
        }
        const targetPage = pageOverride ?? page;
        const targetQuery = queryOverride ?? appliedQuery;
        const rowsRes = await fetchAdminTableRows({
          table: activeTable,
          page: targetPage,
          pageSize: PAGE_SIZE,
          q: targetQuery,
        });
        setRows(rowsRes.rows);
        setTotalRows(rowsRes.total);
        setPage(rowsRes.page);
      } catch (err) {
        showToast(
          "error",
          err instanceof Error ? err.message : "加载数据库信息失败"
        );
      } finally {
        setTableLoading(false);
      }
    },
    [appliedQuery, page, selectedTable, showToast]
  );

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const res = await fetchDbStatus();
      setStatus(res);
      if (res.authenticated && res.user?.role === "admin") {
        await loadMetaAndRows();
      }
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? err.message
          : "无法连接服务端 SQLite 接口，请确认服务正在运行"
      );
    } finally {
      setStatusLoading(false);
    }
  }, [loadMetaAndRows]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const activeSchema: AdminTableMeta | undefined = useMemo(
    () => meta?.tables.find((t) => t.name === selectedTable),
    [meta, selectedTable]
  );

  const totalDbRecords = useMemo(
    () => meta?.tables.reduce((sum, t) => sum + t.rowCount, 0) ?? 0,
    [meta]
  );

  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));

  const handleSelectTable = (tableName: string) => {
    setSelectedTable(tableName);
    setSearchInput("");
    setAppliedQuery("");
    setPage(1);
    setFeedback(null);
    void loadMetaAndRows(tableName, 1, "");
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    setAppliedQuery(trimmed);
    setPage(1);
    void loadMetaAndRows(selectedTable, 1, trimmed);
  };

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setPage(clamped);
    void loadMetaAndRows(selectedTable, clamped, appliedQuery);
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (claimPassword.length < 6) {
      showToast("error", "管理员密码长度至少需要 6 位");
      return;
    }
    if (claimPassword !== claimPasswordConfirm) {
      showToast("error", "两次输入的密码不一致");
      return;
    }
    setClaimBusy(true);
    try {
      await claimFirstAdmin({
        username: claimUsername.trim(),
        nickname: claimNickname.trim() || claimUsername.trim(),
        email: claimEmail.trim(),
        password: claimPassword,
      });
      setClaimPassword("");
      setClaimPasswordConfirm("");
      showToast("success", "数据库管理员已初始化并登录");
      await refreshStatus();
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "初始化管理员失败"
      );
    } finally {
      setClaimBusy(false);
    }
  };

  const handleDbLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!loginIdentifier.trim() || !loginPassword) {
      showToast("error", "请输入管理员账号与密码");
      return;
    }
    setLoginBusy(true);
    try {
      const res = await loginDbAccount({
        identifier: loginIdentifier.trim(),
        password: loginPassword,
      });
      setLoginPassword("");
      if (res.user?.role !== "admin") {
        showToast("error", "该账号不是管理员，无法管理数据库");
        await logoutDbAccount().catch(() => {});
        await refreshStatus();
        return;
      }
      showToast("success", "已连接 SQLite 数据库管理控制台");
      await refreshStatus();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleDbLogout = async () => {
    setBusyAction(true);
    try {
      await logoutDbAccount();
      setMeta(null);
      setRows([]);
      setTotalRows(0);
      showToast("success", "已退出数据库管理会话");
      await refreshStatus();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "退出失败");
    } finally {
      setBusyAction(false);
    }
  };

  const handleCleanupSessions = async () => {
    setBusyAction(true);
    try {
      const res = await cleanupExpiredSessions();
      showToast("success", `已清理 ${res.removed} 条过期登录会话`);
      await loadMetaAndRows();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "清理失败");
    } finally {
      setBusyAction(false);
    }
  };

  const handleOptimizeDb = async () => {
    setBusyAction(true);
    try {
      const res = await optimizeDatabase();
      const savedBytes = Math.max(0, res.beforeBytes - res.afterBytes);
      const migratedCount = res.migratedToCos ?? 0;
      const parts = [`提取 ${res.extractedImages} 张内嵌图片`];
      if (migratedCount > 0) {
        parts.push(`迁移 ${migratedCount} 张本地图片至 COS`);
      }
      parts.push(
        `体积从 ${formatBytes(res.beforeBytes)} 降至 ${formatBytes(res.afterBytes)}（释放 ${formatBytes(savedBytes)}）`
      );
      showToast("success", `优化完成：${parts.join("，")}`);
      await loadMetaAndRows();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "数据库优化失败");
    } finally {
      setBusyAction(false);
    }
  };

  const handleBackupDownload = async () => {
    setBusyAction(true);
    try {
      await downloadDbBackup();
      showToast("success", "已生成一致性 SQLite 备份并开始下载");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "备份下载失败");
    } finally {
      setBusyAction(false);
    }
  };

  const openCreateModal = () => {
    if (!activeSchema) return;
    const init: Record<string, string> = {};
    for (const col of activeSchema.columns) {
      if (col === "created_at" || col === "updated_at" || col === "published_at") {
        init[col] = String(Date.now());
      } else {
        init[col] = "";
      }
    }
    setEditingRow(null);
    setDraftValues(init);
    setModalError(null);
    setEditorMode("create");
  };

  const openEditModal = (row: Record<string, unknown>) => {
    if (!activeSchema) return;
    const init: Record<string, string> = {};
    for (const col of activeSchema.columns) {
      if (col === "password_hash") continue;
      const raw = row[col];
      if (
        activeSchema.jsonColumns.includes(col) &&
        typeof raw === "string" &&
        raw.trim()
      ) {
        try {
          init[col] = JSON.stringify(JSON.parse(raw), null, 2);
          continue;
        } catch {
          // fall through to raw string
        }
      }
      init[col] = formatInputValue(raw);
    }
    setEditingRow(row);
    setDraftValues(init);
    setModalError(null);
    setEditorMode("edit");
  };

  const buildPkFromRow = (
    schema: AdminTableMeta,
    row: Record<string, unknown>
  ): Record<string, unknown> => {
    const pk: Record<string, unknown> = {};
    for (const key of schema.primaryKey) {
      pk[key] = row[key];
    }
    return pk;
  };

  const handleSaveRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSchema || !editorMode) return;
    setModalError(null);

    const payload: Record<string, unknown> = {};
    const readonlySet = new Set(activeSchema.readonlyColumns);
    const pkSet = new Set(activeSchema.primaryKey);

    for (const col of activeSchema.columns) {
      if (col === "password_hash") continue;
      if (editorMode === "edit" && (pkSet.has(col) || readonlySet.has(col))) {
        continue;
      }
      const rawStr = draftValues[col] ?? "";
      if (activeSchema.jsonColumns.includes(col) && rawStr.trim()) {
        try {
          JSON.parse(rawStr);
        } catch {
          setModalError(`字段「${FIELD_LABELS[col] || col}」不是合法的 JSON 格式`);
          return;
        }
      }
      if (
        rawStr.trim() !== "" &&
        (col.endsWith("_at") ||
          col === "size_bytes" ||
          col === "auto_sync_archive" ||
          col === "public_profile" ||
          col === "is_read")
      ) {
        const num = Number(rawStr);
        payload[col] = Number.isFinite(num) ? num : rawStr;
      } else {
        payload[col] = rawStr;
      }
    }

    setSavingRow(true);
    try {
      if (editorMode === "create") {
        await createAdminTableRow(activeSchema.name, payload);
        showToast("success", `已在「${activeSchema.label}」新增记录`);
      } else if (editingRow) {
        await updateAdminTableRow(
          activeSchema.name,
          buildPkFromRow(activeSchema, editingRow),
          payload
        );
        showToast("success", `已更新「${activeSchema.label}」记录`);
      }
      setEditorMode(null);
      setEditingRow(null);
      await loadMetaAndRows();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSavingRow(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeSchema || !deleteTargetRow) return;
    setDeletingRow(true);
    try {
      await deleteAdminTableRow(
        activeSchema.name,
        buildPkFromRow(activeSchema, deleteTargetRow)
      );
      showToast("success", "记录已删除");
      setDeleteTargetRow(null);
      await loadMetaAndRows();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "删除失败");
      setDeleteTargetRow(null);
    } finally {
      setDeletingRow(false);
    }
  };

  if (statusLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-black/[0.06] bg-black/[0.025] py-16 text-xs text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#98989D]">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span>正在连接服务端 SQLite 数据库…</span>
      </div>
    );
  }

  if (statusError || !status) {
    return (
      <div className="space-y-4 rounded-2xl border border-red-500/25 bg-red-500/[0.06] p-6 dark:border-red-400/25 dark:bg-red-500/10">
        <div className="flex items-start gap-2.5 text-sm font-semibold text-red-700 dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusError || "无法获取数据库状态"}</span>
        </div>
        <button
          type="button"
          onClick={() => void refreshStatus()}
          className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>重试连接</span>
        </button>
      </div>
    );
  }

  const isDbAdminAuthenticated =
    status.authenticated && status.user?.role === "admin";

  // View 1: First-run admin setup
  if (!isDbAdminAuthenticated && !status.adminInitialized && !status.envAdminPasswordSet) {
    return (
      <div className="mx-auto max-w-lg space-y-5 rounded-2xl border border-black/[0.06] bg-black/[0.025] p-5 sm:p-6 dark:border-white/[0.08] dark:bg-white/[0.03]">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-black/[0.06] text-[#1D1D1F] dark:bg-white/[0.12] dark:text-[#F5F5F7]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              首次初始化 SQLite 数据库管理员
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
              检测到当前 SQLite 数据库尚未设置管理员账号。请立即设置一次性的管理员账号与强密码，初始化完成后此入口将自动锁定。
            </p>
          </div>
        </div>

        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-xl px-3.5 py-2 text-xs ${
              feedback.tone === "error"
                ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleClaimAdmin} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                管理员用户名
              </label>
              <input
                type="text"
                required
                value={claimUsername}
                onChange={(e) => setClaimUsername(e.target.value)}
                className="am-glass-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                显示昵称
              </label>
              <input
                type="text"
                value={claimNickname}
                onChange={(e) => setClaimNickname(e.target.value)}
                className="am-glass-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              联系邮箱（可选）
            </label>
            <input
              type="email"
              value={claimEmail}
              onChange={(e) => setClaimEmail(e.target.value)}
              placeholder="admin@example.com"
              className="am-glass-input w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                管理员密码（至少 6 位）
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={claimPassword}
                onChange={(e) => setClaimPassword(e.target.value)}
                className="am-glass-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                确认密码
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={claimPasswordConfirm}
                onChange={(e) => setClaimPasswordConfirm(e.target.value)}
                className="am-glass-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={claimBusy}
              className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {claimBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>完成初始化并进入控制台</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  // View 2: SQLite admin sign-in gate
  if (!isDbAdminAuthenticated) {
    return (
      <div className="mx-auto max-w-md space-y-5 rounded-2xl border border-black/[0.06] bg-black/[0.025] p-5 sm:p-6 dark:border-white/[0.08] dark:bg-white/[0.03]">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-black/[0.06] text-[#1D1D1F] dark:bg-white/[0.12] dark:text-[#F5F5F7]">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              登录服务端 SQLite 管理控制台
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
              此控制台直连服务器上的真实 SQLite 数据库，仅限管理员身份访问。
              {status.envAdminPasswordSet
                ? "当前已启用环境变量 ADMIN_PASSWORD 验证。"
                : ""}
            </p>
          </div>
        </div>

        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-xl px-3.5 py-2 text-xs ${
              feedback.tone === "error"
                ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            <span>{feedback.text}</span>
          </div>
        )}

        <form onSubmit={handleDbLogin} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              管理员用户名或邮箱
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={loginIdentifier}
              onChange={(e) => setLoginIdentifier(e.target.value)}
              className="am-glass-input w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
              密码
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              className="am-glass-input w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={loginBusy}
              className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {loginBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>验证并进入数据库</span>
            </button>
          </div>
        </form>
      </div>
    );
  }

  // View 3: Full Visual Database Console
  return (
    <div className="space-y-4">
      {/* Feedback banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs ${
            feedback.tone === "error"
              ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:border-red-400/25 dark:bg-red-500/15 dark:text-red-300"
              : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.tone === "error" ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Overview Stats & Actions */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-3 dark:border-white/[0.08] dark:bg-white/[0.04]">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            <Database className="h-3.5 w-3.5" />
            <span>SQLite 文件</span>
          </div>
          <div className="mt-1 text-base font-bold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
            {formatBytes(meta?.dbSizeBytes ?? 0)}
          </div>
        </div>
        <div className="rounded-2xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-3 dark:border-white/[0.08] dark:bg-white/[0.04]">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            <HardDrive className="h-3.5 w-3.5" />
            <span>{meta?.cosEnabled ? "媒体外置存储 (COS)" : "图片目录占用"}</span>
          </div>
          <div className="mt-1 text-base font-bold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
            {meta?.cosEnabled ? "已接入腾讯云 COS" : formatBytes(meta?.uploadSizeBytes ?? 0)}
          </div>
          <div className="truncate text-[10px] text-[#86868B] tabular-nums dark:text-[#8E8E93]">
            {meta?.cosEnabled
              ? `本地残留 ${meta?.uploadFileCount ?? 0} 个 · ${meta.cosPublicDomain || "默认源站"}`
              : `共 ${meta?.uploadFileCount ?? 0} 个本地文件`}
          </div>
        </div>
        <div className="rounded-2xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-3 dark:border-white/[0.08] dark:bg-white/[0.04]">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            <Table2 className="h-3.5 w-3.5" />
            <span>可管理数据表</span>
          </div>
          <div className="mt-1 text-base font-bold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
            {meta?.tables.length ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-3 dark:border-white/[0.08] dark:bg-white/[0.04]">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>总记录数</span>
          </div>
          <div className="mt-1 text-base font-bold text-[#1D1D1F] tabular-nums dark:text-[#F5F5F7]">
            {totalDbRecords}
          </div>
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={tableLoading || busyAction}
            onClick={() => void loadMetaAndRows()}
            className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${tableLoading ? "animate-spin" : ""}`} />
            <span>刷新数据</span>
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleBackupDownload()}
            className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>下载 .db 备份</span>
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleCleanupSessions()}
            className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>清理过期会话</span>
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleOptimizeDb()}
            className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium disabled:opacity-50"
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>瘦身优化</span>
          </button>
        </div>

        <button
          type="button"
          disabled={busyAction}
          onClick={() => void handleDbLogout()}
          className="am-glass-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#98989D] dark:hover:text-[#F5F5F7]"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>退出控制台</span>
        </button>
      </div>

      {/* Table Selector: Mobile Dropdown + Desktop Pill Strip */}
      {meta && (
        <>
          <div className="sm:hidden">
            <AppleGlassSelect<string>
              ariaLabel="选择要管理的数据表"
              size="sm"
              value={selectedTable}
              onChange={handleSelectTable}
              options={meta.tables.map((t) => ({
                value: t.name,
                label: `${t.label} (${t.rowCount})`,
              }))}
              className="w-full"
            />
          </div>

          <div className="no-scrollbar hidden gap-1.5 overflow-x-auto pb-1 sm:flex sm:flex-wrap">
            {meta.tables.map((t) => {
              const active = t.name === selectedTable;
              return (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => handleSelectTable(t.name)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]"
                      : "bg-black/[0.045] text-[#3A3A3C] hover:bg-black/[0.08] dark:bg-white/[0.06] dark:text-[#D1D1D6] dark:hover:bg-white/[0.12]"
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                      active
                        ? "bg-white/20 text-white dark:bg-black/15 dark:text-[#1D1D1F]"
                        : "bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.1] dark:text-[#98989D]"
                    }`}
                  >
                    {t.rowCount}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Active Table Card */}
      {activeSchema && (
        <div className="space-y-3 rounded-2xl border border-black/[0.06] bg-black/[0.02] p-3.5 sm:p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {activeSchema.label}
                </h4>
                <span className="font-mono text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                  {activeSchema.name}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#98989D]">
                {activeSchema.description}
              </p>
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <form
                onSubmit={handleSearchSubmit}
                className="relative flex min-w-0 flex-1 items-center sm:w-56"
              >
                <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#86868B]" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="搜索当前表…"
                  className="am-glass-input w-full rounded-full py-1.5 pr-3 pl-8 text-xs"
                />
              </form>
              {activeSchema.allowCreate && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="am-glass-btn-contrast inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>新增记录</span>
                </button>
              )}
            </div>
          </div>

          {/* Data Grid */}
          <div className="vc-db-scrollbar max-h-[56vh] overflow-auto rounded-xl border border-black/[0.06] bg-white/55 dark:border-white/[0.08] dark:bg-black/20">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="sticky top-0 z-10 border-b border-black/[0.06] bg-[#F4F4F6]/95 text-[#6E6E73] backdrop-blur-sm dark:border-white/[0.08] dark:bg-[#232326]/95 dark:text-[#98989D]">
                  {(activeSchema.allowEdit || activeSchema.allowDelete) && (
                    <th className="sticky left-0 z-10 bg-[#F2F2F2]/95 px-3 py-2 font-semibold whitespace-nowrap dark:bg-[#1E1E20]/95">
                      操作
                    </th>
                  )}
                  {activeSchema.columns
                    .filter((c) => c !== "password_hash")
                    .map((col) => (
                      <th
                        key={col}
                        className="px-3 py-2 font-semibold whitespace-nowrap"
                        title={col}
                      >
                        {FIELD_LABELS[col] || col}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {tableLoading ? (
                  <tr>
                    <td
                      colSpan={activeSchema.columns.length + 1}
                      className="px-4 py-10 text-center text-[#6E6E73] dark:text-[#98989D]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>正在读取记录…</span>
                      </span>
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeSchema.columns.length + 1}
                      className="px-4 py-10 text-center text-[#86868B] dark:text-[#636366]"
                    >
                      当前数据表暂无匹配记录
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => {
                    const rowKey =
                      activeSchema.primaryKey
                        .map((k) => String(row[k] ?? ""))
                        .join("::") || String(idx);
                    return (
                      <tr
                        key={rowKey}
                        className="transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.04]"
                      >
                        {(activeSchema.allowEdit || activeSchema.allowDelete) && (
                          <td className="sticky left-0 z-10 bg-[#FAFAFA]/95 px-3 py-2 whitespace-nowrap dark:bg-[#1B1B1D]/95">
                            <div className="inline-flex items-center gap-1">
                              {activeSchema.allowEdit && (
                                <button
                                  type="button"
                                  aria-label="编辑记录"
                                  title="编辑记录"
                                  onClick={() => openEditModal(row)}
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.1] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.16]"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {activeSchema.allowDelete && (
                                <button
                                  type="button"
                                  aria-label="删除记录"
                                  title="删除记录"
                                  onClick={() => setDeleteTargetRow(row)}
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-red-500/[0.08] text-red-600 hover:bg-red-500/15 dark:bg-red-500/15 dark:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                        {activeSchema.columns
                          .filter((c) => c !== "password_hash")
                          .map((col) => (
                            <td
                              key={col}
                              className="max-w-[260px] truncate px-3 py-2 text-[#1D1D1F] dark:text-[#E5E5EA]"
                              title={
                                row[col] === null || row[col] === undefined
                                  ? ""
                                  : String(row[col])
                              }
                            >
                              {formatCellPreview(col, row[col])}
                            </td>
                          ))}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E6E73] dark:text-[#98989D]">
            <span className="tabular-nums">
              共 {totalRows} 条记录 · 第 {page} / {totalPages} 页
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1 || tableLoading}
                onClick={() => handlePageChange(page - 1)}
                className="am-glass-btn rounded-full px-3 py-1 text-xs disabled:opacity-40"
              >
                上一页
              </button>
              <button
                type="button"
                disabled={page >= totalPages || tableLoading}
                onClick={() => handlePageChange(page + 1)}
                className="am-glass-btn rounded-full px-3 py-1 text-xs disabled:opacity-40"
              >
                下一页
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {editorMode && activeSchema && (
              <React.Fragment key="db-row-editor-portal">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setEditorMode(null)}
                  className="fixed inset-0 z-[120] bg-black/30 dark:bg-black/60"
                />
                <div className="pointer-events-none fixed inset-0 z-[121] flex items-center justify-center p-4 sm:p-6">
                  <motion.form
                    onSubmit={handleSaveRow}
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 8 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      backdropFilter: "blur(60px) saturate(220%)",
                      WebkitBackdropFilter: "blur(60px) saturate(220%)",
                    }}
                    className="am-glass-dropdown pointer-events-auto flex max-h-[86vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl"
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-black/[0.08] px-5 py-3.5 dark:border-white/[0.1]">
                      <div>
                        <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {editorMode === "create" ? "新增记录" : "编辑记录"} ·{" "}
                          {activeSchema.label}
                        </h3>
                        <p className="mt-0.5 font-mono text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                          {activeSchema.name}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="关闭窗口"
                        onClick={() => setEditorMode(null)}
                        className="am-glass-btn flex h-8 w-8 items-center justify-center rounded-full"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="vc-db-scrollbar flex-1 space-y-3 overflow-y-auto px-5 py-4">
                      {modalError && (
                        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                          {modalError}
                        </div>
                      )}
                      {activeSchema.columns
                        .filter((col) => col !== "password_hash")
                        .map((col) => {
                          const isPk = activeSchema.primaryKey.includes(col);
                          const isReadonly =
                            activeSchema.readonlyColumns.includes(col);
                          const disabled =
                            editorMode === "edit" && (isPk || isReadonly);
                          const isJson = activeSchema.jsonColumns.includes(col);
                          const isLongText =
                            isJson ||
                            col === "bio" ||
                            col === "content" ||
                            col === "body" ||
                            col === "preview_text" ||
                            col === "review_note" ||
                            col === "summary" ||
                            col === "content_md" ||
                            col === "cover_url" ||
                            col === "avatar_url";
                          return (
                            <div key={col}>
                              <label className="mb-1 flex items-center justify-between text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
                                <span>
                                  {FIELD_LABELS[col] || col}{" "}
                                  <span className="font-mono text-[10px] text-[#86868B]">
                                    ({col})
                                  </span>
                                </span>
                                {disabled && (
                                  <span className="text-[10px] text-[#86868B]">
                                    只读
                                  </span>
                                )}
                              </label>
                              {isLongText ? (
                                <textarea
                                  rows={isJson ? 6 : 2}
                                  disabled={disabled}
                                  value={draftValues[col] ?? ""}
                                  onChange={(e) =>
                                    setDraftValues((prev) => ({
                                      ...prev,
                                      [col]: e.target.value,
                                    }))
                                  }
                                  className={`am-glass-input w-full rounded-xl px-3 py-2 text-xs disabled:opacity-55 ${
                                    isJson ? "font-mono text-[11px]" : ""
                                  }`}
                                />
                              ) : (
                                <input
                                  type="text"
                                  disabled={disabled}
                                  value={draftValues[col] ?? ""}
                                  onChange={(e) =>
                                    setDraftValues((prev) => ({
                                      ...prev,
                                      [col]: e.target.value,
                                    }))
                                  }
                                  className="am-glass-input w-full rounded-xl px-3 py-2 text-xs disabled:opacity-55"
                                />
                              )}
                            </div>
                          );
                        })}
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-black/[0.08] px-5 py-3.5 dark:border-white/[0.1]">
                      <button
                        type="button"
                        onClick={() => setEditorMode(null)}
                        className="am-glass-btn rounded-full px-4 py-1.5 text-xs font-medium"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        disabled={savingRow}
                        className="am-glass-btn-contrast inline-flex items-center gap-1.5 rounded-full px-5 py-1.5 text-xs font-semibold disabled:opacity-50"
                      >
                        {savingRow && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        <span>{editorMode === "create" ? "确认新增" : "保存修改"}</span>
                      </button>
                    </div>
                  </motion.form>
                </div>
              </React.Fragment>
            )}

            {deleteTargetRow && activeSchema && (
              <React.Fragment key="db-row-delete-portal">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setDeleteTargetRow(null)}
                  className="fixed inset-0 z-[120] bg-black/30 dark:bg-black/60"
                />
                <div className="pointer-events-none fixed inset-0 z-[121] flex items-center justify-center p-4">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 8 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      backdropFilter: "blur(60px) saturate(220%)",
                      WebkitBackdropFilter: "blur(60px) saturate(220%)",
                    }}
                    className="am-glass-dropdown pointer-events-auto w-full max-w-sm space-y-4 rounded-3xl p-5"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                      <div>
                        <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          确认删除该条记录？
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                          将从「{activeSchema.label}」中永久删除主键{" "}
                          <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {activeSchema.primaryKey
                              .map((k) => `${k}=${String(deleteTargetRow[k] ?? "")}`)
                              .join(", ")}
                          </span>
                          。{activeSchema.name === "media_files" ? "同时会删除服务器磁盘上的对应图片文件。" : "此操作不可撤销。"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setDeleteTargetRow(null)}
                        className="am-glass-btn rounded-full px-4 py-1.5 text-xs font-medium"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        disabled={deletingRow}
                        onClick={() => void handleConfirmDelete()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        {deletingRow && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        <span>确认删除</span>
                      </button>
                    </div>
                  </motion.div>
                </div>
              </React.Fragment>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
