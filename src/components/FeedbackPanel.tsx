import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Info, Pencil, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import * as twikooModule from "twikoo";
import type { UserProfile } from "../types/user";
import { UserAvatarSquare } from "./UserAvatarSquare";
import { resolveDisplayCoverUrl } from "./VinylCard";
import { findPublicUserProfile } from "../utils/userSession";

interface FeedbackPanelProps {
  isActive: boolean;
  currentUser: UserProfile | null;
}

const DEFAULT_TWIKOO_ENV_ID = "https://vinyltwikoo.capypola.cn/";
const TWIKOO_META_STORAGE_KEY = "twikoo";
const TWIKOO_ACCESS_TOKEN_KEY = "twikoo-access-token";
const TWIKOO_SYNC_UID_KEY = "vinylcard_twikoo_synced_uid";
const EMAIL_PATTERN =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

function readTwikooAccessToken(): string {
  if (typeof window === "undefined") return "";
  try {
    return (window.localStorage.getItem(TWIKOO_ACCESS_TOKEN_KEY) ?? "").trim();
  } catch {
    return "";
  }
}

function isTwikooUserTrashButton(btn: HTMLButtonElement): boolean {
  if (!btn.closest(".tk-action") || !btn.classList.contains("tk-action-link")) {
    return false;
  }
  const svgs = btn.querySelectorAll("svg");
  for (const svg of Array.from(svgs)) {
    const viewBox = (
      svg.getAttribute("viewBox") ||
      svg.getAttribute("viewbox") ||
      ""
    ).trim();
    if (viewBox.includes("448")) return true;
  }
  const paths = btn.querySelectorAll("path");
  for (const pathEl of Array.from(paths)) {
    const d = (pathEl.getAttribute("d") || "").trim();
    if (d.startsWith("M166.2") || d.startsWith("M136.7")) return true;
  }
  return false;
}

function isTwikooAdminDeleteButton(btn: HTMLButtonElement): boolean {
  const label = (btn.textContent ?? "").trim();
  return (
    Boolean(btn.closest(".tk-admin-actions, .tk-actions")) &&
    (label === "删除" || label.toLowerCase() === "delete")
  );
}

function markTwikooDeleteButtons(root: HTMLElement, isAdmin: boolean): void {
  const buttons = root.querySelectorAll("button");
  buttons.forEach((btn) => {
    if (isTwikooUserTrashButton(btn)) {
      if (btn.getAttribute("data-vc-user-trash") !== "true") {
        btn.setAttribute("data-vc-user-trash", "true");
      }
      if (!btn.disabled) btn.disabled = true;
      if (btn.tabIndex !== -1) btn.tabIndex = -1;
      if (btn.getAttribute("aria-hidden") !== "true") {
        btn.setAttribute("aria-hidden", "true");
      }
      return;
    }

    if (btn.hasAttribute("data-vc-user-trash")) {
      btn.removeAttribute("data-vc-user-trash");
    }

    if (isTwikooAdminDeleteButton(btn)) {
      if (btn.getAttribute("data-vc-delete-btn") !== "true") {
        btn.setAttribute("data-vc-delete-btn", "true");
      }
      if (!isAdmin) {
        if (!btn.disabled) btn.disabled = true;
        if (btn.tabIndex !== -1) btn.tabIndex = -1;
        if (btn.getAttribute("aria-hidden") !== "true") {
          btn.setAttribute("aria-hidden", "true");
        }
      } else {
        if (btn.disabled) btn.disabled = false;
        if (btn.hasAttribute("tabindex")) btn.removeAttribute("tabindex");
        if (btn.hasAttribute("aria-hidden")) btn.removeAttribute("aria-hidden");
      }
    } else if (btn.hasAttribute("data-vc-delete-btn")) {
      btn.removeAttribute("data-vc-delete-btn");
    }
  });
}

function syncTwikooLocalMeta(user: UserProfile | null): void {
  if (typeof window === "undefined") return;
  try {
    if (user) {
      const nick = (user.nickname || user.username || "").trim();
      const mail = (user.email || "").trim();
      let link = "";
      const prevSyncedUid = window.localStorage.getItem(TWIKOO_SYNC_UID_KEY);
      if (prevSyncedUid === user.id) {
        try {
          const prevMeta = JSON.parse(
            window.localStorage.getItem(TWIKOO_META_STORAGE_KEY) || "{}"
          ) as { link?: string };
          if (typeof prevMeta.link === "string") {
            link = prevMeta.link;
          }
        } catch {
          link = "";
        }
      }
      window.localStorage.setItem(
        TWIKOO_META_STORAGE_KEY,
        JSON.stringify({ nick, mail, link })
      );
      window.localStorage.setItem(TWIKOO_SYNC_UID_KEY, user.id);
    } else {
      const wasSynced = window.localStorage.getItem(TWIKOO_SYNC_UID_KEY);
      if (wasSynced) {
        window.localStorage.removeItem(TWIKOO_META_STORAGE_KEY);
        window.localStorage.removeItem(TWIKOO_SYNC_UID_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function applySyncedAvatarToElement(
  avatarEl: Element,
  avatarUrl: string,
  displayName: string
): void {
  if (!avatarUrl) return;
  const existingImg = avatarEl.querySelector(
    "img.tk-avatar-img"
  ) as HTMLImageElement | null;
  if (existingImg) {
    if (existingImg.getAttribute("src") !== avatarUrl) {
      existingImg.setAttribute("src", avatarUrl);
    }
    if (existingImg.getAttribute("alt") !== displayName) {
      existingImg.setAttribute("alt", displayName);
    }
    if (existingImg.getAttribute("referrerpolicy") !== "no-referrer") {
      existingImg.setAttribute("referrerpolicy", "no-referrer");
    }
    avatarEl.classList.add("tk-has-avatar");
    return;
  }

  const iconPlaceholder = avatarEl.querySelector(".tk-avatar-img");
  if (iconPlaceholder && iconPlaceholder.tagName !== "IMG") {
    const img = document.createElement("img");
    img.className = "tk-avatar-img";
    img.src = avatarUrl;
    img.alt = displayName;
    img.referrerPolicy = "no-referrer";
    avatarEl.replaceChild(img, iconPlaceholder);
    avatarEl.classList.add("tk-has-avatar");
  }
}

function syncTwikooTextareaHeight(textarea: HTMLTextAreaElement): void {
  const customHeightRaw = textarea.dataset.vcCustomHeight;
  if (customHeightRaw) {
    textarea.style.height = `${customHeightRaw}px`;
    textarea.style.overflowY = "auto";
    return;
  }

  const style = window.getComputedStyle(textarea);
  const lineHeight = parseFloat(style.lineHeight) || 20;
  const padY =
    (parseFloat(style.paddingTop) || 0) +
    (parseFloat(style.paddingBottom) || 0);
  const borderY =
    (parseFloat(style.borderTopWidth) || 0) +
    (parseFloat(style.borderBottomWidth) || 0);
  const minHeight = Math.ceil(2 * lineHeight + padY + borderY);

  textarea.style.height = "auto";
  const neededHeight = Math.ceil(textarea.scrollHeight + borderY);
  textarea.style.height = `${Math.max(minHeight, neededHeight)}px`;
  textarea.style.overflowY = "hidden";
}

function enhanceTwikooTextareas(root: HTMLElement): void {
  const wrappers = root.querySelectorAll(".tk-textarea");
  wrappers.forEach((wrapper) => {
    const textarea = wrapper.querySelector(
      "textarea.tk-textarea__inner"
    ) as HTMLTextAreaElement | null;
    if (!textarea) return;

    if (!textarea.dataset.vcEnhanced) {
      textarea.dataset.vcEnhanced = "1";
      textarea.setAttribute("rows", "2");

      textarea.addEventListener("input", () => {
        syncTwikooTextareaHeight(textarea);
      });
      textarea.addEventListener("change", () => {
        syncTwikooTextareaHeight(textarea);
      });

      if (typeof ResizeObserver !== "undefined") {
        let lastWidth = textarea.getBoundingClientRect().width;
        const ro = new ResizeObserver(() => {
          const nextWidth = textarea.getBoundingClientRect().width;
          if (Math.abs(nextWidth - lastWidth) > 0.5) {
            lastWidth = nextWidth;
            syncTwikooTextareaHeight(textarea);
          }
        });
        ro.observe(textarea);
      }
    }

    if (!wrapper.querySelector(".vc-tk-resizer")) {
      const resizer = document.createElement("div");
      resizer.setAttribute("role", "separator");
      resizer.setAttribute("aria-hidden", "true");
      resizer.setAttribute("title", "拖拽调整文本框高度（双击恢复自适应）");
      resizer.className = "vc-tk-resizer";
      resizer.innerHTML =
        '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" class="block"><path d="M 8.5 1.5 A 7 7 0 0 1 1.5 8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"></path></svg>';

      resizer.addEventListener("pointerdown", (e: PointerEvent) => {
        e.preventDefault();
        const startY = e.clientY;
        const startHeight = textarea.getBoundingClientRect().height;
        const minHeight = 70;

        const onMove = (ev: PointerEvent) => {
          const next = Math.max(
            minHeight,
            Math.round(startHeight + (ev.clientY - startY))
          );
          textarea.dataset.vcCustomHeight = String(next);
          textarea.style.height = `${next}px`;
          textarea.style.overflowY = "auto";
        };

        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
        };

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      });

      resizer.addEventListener("dblclick", () => {
        delete textarea.dataset.vcCustomHeight;
        syncTwikooTextareaHeight(textarea);
      });

      wrapper.appendChild(resizer);
    }

    syncTwikooTextareaHeight(textarea);
  });
}

function syncGlassSelectOptions(
  select: HTMLSelectElement,
  wrapper: HTMLElement
): void {
  const labelEl = wrapper.querySelector(
    ".vc-tk-select-label"
  ) as HTMLElement | null;
  const listEl = wrapper.querySelector(
    ".vc-tk-select-list"
  ) as HTMLElement | null;
  if (!labelEl || !listEl) return;

  const options = Array.from(select.options);
  const selectedOpt =
    options.find((opt) => opt.value === select.value) ??
    options[select.selectedIndex] ??
    options[0];
  const nextLabel = selectedOpt?.textContent?.trim() || "";
  if (labelEl.textContent !== nextLabel) {
    labelEl.textContent = nextLabel;
  }

  const signature = options
    .map((o) => `${o.value}::${o.textContent ?? ""}`)
    .join("|");
  if (listEl.dataset.vcSig !== signature) {
    listEl.dataset.vcSig = signature;
    listEl.innerHTML = "";
    options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vc-tk-select-option";
      btn.dataset.value = opt.value;
      btn.setAttribute("role", "option");

      const textSpan = document.createElement("span");
      textSpan.textContent = opt.textContent?.trim() || "";

      const checkSvg = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg"
      );
      checkSvg.setAttribute("class", "vc-tk-select-check");
      checkSvg.setAttribute("width", "13");
      checkSvg.setAttribute("height", "13");
      checkSvg.setAttribute("viewBox", "0 0 24 24");
      checkSvg.setAttribute("fill", "none");
      checkSvg.setAttribute("stroke", "currentColor");
      checkSvg.setAttribute("stroke-width", "2.2");
      checkSvg.setAttribute("stroke-linecap", "round");
      checkSvg.setAttribute("stroke-linejoin", "round");
      const checkPath = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path"
      );
      checkPath.setAttribute("d", "M20 6 9 17l-5-5");
      checkSvg.appendChild(checkPath);

      btn.appendChild(textSpan);
      btn.appendChild(checkSvg);

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (select.value !== opt.value) {
          select.value = opt.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        syncGlassSelectOptions(select, wrapper);
        wrapper.dataset.open = "false";
      });

      listEl.appendChild(btn);
    });
  }

  const currentValue = select.value;
  listEl.querySelectorAll(".vc-tk-select-option").forEach((el) => {
    const optBtn = el as HTMLButtonElement;
    const nextSelected = optBtn.dataset.value === currentValue ? "true" : "false";
    if (optBtn.dataset.selected !== nextSelected) {
      optBtn.dataset.selected = nextSelected;
      optBtn.setAttribute("aria-selected", nextSelected);
    }
  });
}

function enhanceTwikooSelects(root: HTMLElement): void {
  const selects = root.querySelectorAll(
    "select.tk-admin-comment-filter-type, select.tk-admin-config-select, .tk-admin-import select"
  );

  selects.forEach((node) => {
    const select = node as HTMLSelectElement;
    const nextSibling = select.nextElementSibling as HTMLElement | null;
    if (nextSibling?.classList.contains("vc-tk-select")) {
      syncGlassSelectOptions(select, nextSibling);
      return;
    }

    select.classList.add("vc-tk-native-select-hidden");

    const isFilter = select.classList.contains("tk-admin-comment-filter-type");
    const wrapper = document.createElement("div");
    wrapper.className = `vc-tk-select ${
      isFilter ? "vc-tk-select--filter" : "vc-tk-select--full"
    }`;
    wrapper.dataset.open = "false";
    wrapper.dataset.placement = "bottom";

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "vc-tk-select-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");

    const labelSpan = document.createElement("span");
    labelSpan.className = "vc-tk-select-label";

    const chevronSvg = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg"
    );
    chevronSvg.setAttribute("class", "vc-tk-select-chevron");
    chevronSvg.setAttribute("width", "14");
    chevronSvg.setAttribute("height", "14");
    chevronSvg.setAttribute("viewBox", "0 0 24 24");
    chevronSvg.setAttribute("fill", "none");
    chevronSvg.setAttribute("stroke", "currentColor");
    chevronSvg.setAttribute("stroke-width", "2");
    chevronSvg.setAttribute("stroke-linecap", "round");
    chevronSvg.setAttribute("stroke-linejoin", "round");
    const chevronPath = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "path"
    );
    chevronPath.setAttribute("d", "m6 9 6 6 6-6");
    chevronSvg.appendChild(chevronPath);

    trigger.appendChild(labelSpan);
    trigger.appendChild(chevronSvg);

    const menu = document.createElement("div");
    menu.className = "vc-tk-select-menu";
    menu.setAttribute("role", "listbox");

    const list = document.createElement("div");
    list.className = "vc-tk-select-list";
    menu.appendChild(list);

    wrapper.appendChild(trigger);
    wrapper.appendChild(menu);

    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const currentlyOpen = wrapper.dataset.open === "true";
      root
        .querySelectorAll('.vc-tk-select[data-open="true"]')
        .forEach((other) => {
          if (other !== wrapper) {
            (other as HTMLElement).dataset.open = "false";
          }
        });
      if (!currentlyOpen) {
        const rect = trigger.getBoundingClientRect();
        wrapper.dataset.placement =
          window.innerHeight - rect.bottom < 180 && rect.top > 180
            ? "top"
            : "bottom";
        syncGlassSelectOptions(select, wrapper);
        wrapper.dataset.open = "true";
      } else {
        wrapper.dataset.open = "false";
      }
    });

    if (select.dataset.vcSelectBound !== "1") {
      select.dataset.vcSelectBound = "1";
      select.addEventListener("change", () => {
        const currentWrapper = select.nextElementSibling as HTMLElement | null;
        if (currentWrapper?.classList.contains("vc-tk-select")) {
          syncGlassSelectOptions(select, currentWrapper);
        }
      });
    }

    select.parentNode?.insertBefore(wrapper, select.nextSibling);
    syncGlassSelectOptions(select, wrapper);
  });
}

export const FeedbackPanel: React.FC<FeedbackPanelProps> = ({
  isActive,
  currentUser,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mountedKeyRef = useRef<string | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);
  const isMutatingDomRef = useRef(false);
  const pendingDeleteButtonRef = useRef<HTMLButtonElement | null>(null);
  const isTwikooAdminRef = useRef(false);
  const lastCheckedTokenRef = useRef<string | null>(null);
  const lastPanelPresentRef = useRef(false);
  const adminCheckSeqRef = useRef(0);
  const [initError, setInitError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [showManualMeta, setShowManualMeta] = useState(false);
  const [isTwikooAdmin, setIsTwikooAdmin] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmSnippet, setDeleteConfirmSnippet] = useState("");

  useEffect(() => {
    isTwikooAdminRef.current = isTwikooAdmin;
    const root = containerRef.current;
    if (root) {
      markTwikooDeleteButtons(root, isTwikooAdmin);
    }
  }, [isTwikooAdmin]);

  const configuredEnvId =
    (import.meta.env.VITE_TWIKOO_ENV_ID ?? "").trim() || DEFAULT_TWIKOO_ENV_ID;
  const isConfigured = configuredEnvId.length > 0;

  const verifyTwikooAdminStatus = useCallback(
    async (force = false) => {
      const token = readTwikooAccessToken();
      if (!isConfigured || !token) {
        adminCheckSeqRef.current += 1;
        lastCheckedTokenRef.current = token;
        isTwikooAdminRef.current = false;
        setIsTwikooAdmin(false);
        return;
      }

      if (!force && lastCheckedTokenRef.current === token) {
        return;
      }

      const seq = ++adminCheckSeqRef.current;
      lastCheckedTokenRef.current = token;

      try {
        const resp = await fetch(configuredEnvId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            envId: configuredEnvId,
            event: "GET_CONFIG",
            accessToken: token,
          }),
        });
        if (seq !== adminCheckSeqRef.current) return;
        if (!resp.ok) {
          isTwikooAdminRef.current = false;
          setIsTwikooAdmin(false);
          return;
        }
        const data = (await resp.json()) as { config?: { IS_ADMIN?: boolean } };
        if (seq !== adminCheckSeqRef.current) return;
        const verified = data?.config?.IS_ADMIN === true;
        isTwikooAdminRef.current = verified;
        setIsTwikooAdmin(verified);
      } catch {
        if (seq !== adminCheckSeqRef.current) return;
        isTwikooAdminRef.current = false;
        setIsTwikooAdmin(false);
      }
    },
    [configuredEnvId, isConfigured]
  );

  const syncedNick = currentUser
    ? (currentUser.nickname || currentUser.username || "").trim()
    : "";
  const syncedEmail = currentUser ? (currentUser.email || "").trim() : "";
  const hasCompleteSyncedMeta = Boolean(
    currentUser && syncedNick && EMAIL_PATTERN.test(syncedEmail)
  );
  const hideMetaInputs = Boolean(
    currentUser && hasCompleteSyncedMeta && !showManualMeta
  );

  const userSyncKey = currentUser
    ? `${currentUser.id}|${currentUser.nickname}|${currentUser.username}|${currentUser.email}|${currentUser.avatarUrl}`
    : "guest";

  useEffect(() => {
    setShowManualMeta(false);
  }, [currentUser?.id]);

  const syncDomWithLoggedInUser = useCallback(() => {
    const root = containerRef.current;
    if (!root || isMutatingDomRef.current) return;

    isMutatingDomRef.current = true;
    try {
      enhanceTwikooTextareas(root);
      enhanceTwikooSelects(root);
      markTwikooDeleteButtons(root, isTwikooAdminRef.current);

      const panelPresent = Boolean(root.querySelector(".tk-admin .tk-panel"));
      const currentToken = readTwikooAccessToken();
      if (
        panelPresent !== lastPanelPresentRef.current ||
        currentToken !== lastCheckedTokenRef.current
      ) {
        lastPanelPresentRef.current = panelPresent;
        void verifyTwikooAdminStatus(panelPresent && !isTwikooAdminRef.current);
      }

      if (!currentUser) return;

      const currentAvatar = currentUser.avatarUrl
        ? resolveDisplayCoverUrl(currentUser.avatarUrl)
        : "";
      const currentDisplayName = (
        currentUser.nickname ||
        currentUser.username ||
        ""
      ).trim();

      if (currentAvatar) {
        const submitAvatars = root.querySelectorAll(".tk-submit .tk-avatar");
        submitAvatars.forEach((avatarEl) => {
          applySyncedAvatarToElement(avatarEl, currentAvatar, currentDisplayName);
        });
      }

      const commentEls = root.querySelectorAll(".tk-comment");
      commentEls.forEach((commentEl) => {
        const nickEl = commentEl.querySelector(
          ":scope > .tk-main .tk-nick, :scope > .tk-main .tk-nick-link"
        );
        const authorName = (nickEl?.textContent ?? "").trim();
        if (!authorName) return;

        const authorLower = authorName.toLowerCase();
        const matchesCurrentUser =
          authorLower === currentUser.nickname.trim().toLowerCase() ||
          authorLower === currentUser.username.trim().toLowerCase();

        const matchedProfile = matchesCurrentUser
          ? currentUser
          : findPublicUserProfile({ authorName });

        if (!matchedProfile) return;

        const resolvedName = (
          matchedProfile.nickname ||
          matchedProfile.username ||
          authorName
        ).trim();
        if (nickEl && resolvedName && nickEl.textContent?.trim() !== resolvedName) {
          nickEl.textContent = resolvedName;
        }

        const resolvedAvatar = matchedProfile.avatarUrl
          ? resolveDisplayCoverUrl(matchedProfile.avatarUrl)
          : "";
        if (resolvedAvatar) {
          const commentAvatar = commentEl.querySelector(":scope > .tk-avatar");
          if (commentAvatar) {
            applySyncedAvatarToElement(commentAvatar, resolvedAvatar, resolvedName);
          }
        }
      });
    } finally {
      observerRef.current?.takeRecords();
      isMutatingDomRef.current = false;
    }
  }, [currentUser, verifyTwikooAdminStatus]);

  useEffect(() => {
    if (!isActive || mountedKeyRef.current === userSyncKey) return;
    let cancelled = false;

    const mountTwikoo = async () => {
      setIsInitializing(true);
      setInitError(null);
      try {
        syncTwikooLocalMeta(currentUser);

        const resolvedModule = twikooModule as unknown as {
          init?: (opts: Record<string, unknown>) => Promise<void>;
          default?:
            | ((opts: Record<string, unknown>) => Promise<void>)
            | {
                init?: (opts: Record<string, unknown>) => Promise<void>;
                default?: {
                  init?: (opts: Record<string, unknown>) => Promise<void>;
                };
              };
        };

        const initFn =
          typeof resolvedModule.init === "function"
            ? resolvedModule.init
            : typeof resolvedModule.default === "function"
              ? resolvedModule.default
              : typeof resolvedModule.default?.init === "function"
                ? resolvedModule.default.init
                : resolvedModule.default?.default?.init;

        if (typeof initFn !== "function") {
          throw new Error("Twikoo 前端初始化函数不可用");
        }

        const el = containerRef.current;
        if (!el || cancelled) return;

        const targetEnvId = isConfigured
          ? configuredEnvId
          : `${window.location.origin}/api/twikoo-preview`;

        await initFn({
          envId: targetEnvId,
          el,
          path: "/feedback",
          title: "VinylCard 意见反馈",
          lang: "zh-CN",
          onCommentLoaded: () => {
            if (!cancelled) {
              requestAnimationFrame(() => syncDomWithLoggedInUser());
              void verifyTwikooAdminStatus();
            }
          },
        });

        if (!cancelled) {
          mountedKeyRef.current = userSyncKey;
          requestAnimationFrame(() => syncDomWithLoggedInUser());
          void verifyTwikooAdminStatus(true);
        }
      } catch (err) {
        if (!cancelled) {
          setInitError(
            err instanceof Error ? err.message : "Twikoo 前端评论组件加载失败"
          );
        }
      } finally {
        if (!cancelled) {
          setIsInitializing(false);
        }
      }
    };

    void mountTwikoo();
    return () => {
      cancelled = true;
    };
  }, [
    isActive,
    userSyncKey,
    currentUser,
    configuredEnvId,
    isConfigured,
    syncDomWithLoggedInUser,
    verifyTwikooAdminStatus,
  ]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !isActive) return;

    syncDomWithLoggedInUser();
    const observer = new MutationObserver(() => {
      if (isMutatingDomRef.current) return;
      syncDomWithLoggedInUser();
    });
    observerRef.current = observer;
    observer.observe(root, { childList: true, subtree: true });

    const handleInteractiveSync = (e: MouseEvent) => {
      const targetEl = e.target as Element | null;
      if (targetEl?.closest(".tk-panel-logout")) {
        adminCheckSeqRef.current += 1;
        lastCheckedTokenRef.current = "";
        isTwikooAdminRef.current = false;
        setIsTwikooAdmin(false);
        window.setTimeout(() => {
          void verifyTwikooAdminStatus(true);
        }, 120);
        return;
      }
      if (!targetEl?.closest(".OwO-item, .tk-cancel, .tk-send, .tk-action-link")) {
        return;
      }
      requestAnimationFrame(() => {
        enhanceTwikooTextareas(root);
        markTwikooDeleteButtons(root, isTwikooAdminRef.current);
      });
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === TWIKOO_ACCESS_TOKEN_KEY || e.key === null) {
        void verifyTwikooAdminStatus(true);
      }
    };
    const handleWindowFocus = () => {
      void verifyTwikooAdminStatus(true);
    };
    const handleDocumentClick = (e: MouseEvent) => {
      const targetEl = e.target as Element | null;
      if (targetEl?.closest(".vc-tk-select")) return;
      root
        .querySelectorAll('.vc-tk-select[data-open="true"]')
        .forEach((el) => {
          (el as HTMLElement).dataset.open = "false";
        });
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      root
        .querySelectorAll('.vc-tk-select[data-open="true"]')
        .forEach((el) => {
          (el as HTMLElement).dataset.open = "false";
        });
    };

    void verifyTwikooAdminStatus(true);

    root.addEventListener("click", handleInteractiveSync);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("click", handleDocumentClick);
    document.addEventListener("keydown", handleEscape);

    return () => {
      observer.disconnect();
      if (observerRef.current === observer) {
        observerRef.current = null;
      }
      root.removeEventListener("click", handleInteractiveSync);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("click", handleDocumentClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isActive, syncDomWithLoggedInUser, verifyTwikooAdminStatus]);

  // Block Twikoo user self-delete trash buttons unconditionally and gate admin delete buttons strictly
  // behind verified Twikoo admin sessions. For verified admins, replace native window.confirm() with our glass dialog.
  useEffect(() => {
    const root = containerRef.current;
    if (!root || !isActive) return;

    const shouldBlockButton = (btn: HTMLButtonElement): boolean => {
      if (isTwikooUserTrashButton(btn)) return true;
      if (isTwikooAdminDeleteButton(btn) && !isTwikooAdminRef.current) return true;
      return false;
    };

    const handleCapturePointerOrKey = (e: Event) => {
      const targetEl = e.target as Element | null;
      const btn = targetEl?.closest("button") as HTMLButtonElement | null;
      if (!btn || !shouldBlockButton(btn)) return;
      if (e.type === "keydown") {
        const key = (e as KeyboardEvent).key;
        if (key !== "Enter" && key !== " ") return;
      }
      e.preventDefault();
      e.stopPropagation();
    };

    const handleCaptureClick = (e: MouseEvent) => {
      if (!e.isTrusted) return;
      const targetEl = e.target as Element | null;
      const btn = targetEl?.closest("button") as HTMLButtonElement | null;
      if (!btn) return;

      if (shouldBlockButton(btn)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (!isTwikooAdminDeleteButton(btn)) return;

      e.preventDefault();
      e.stopPropagation();

      const itemEl = btn.closest(".tk-admin-comment-item, .tk-comment");
      const snippet = (itemEl?.querySelector(".tk-content")?.textContent ?? "")
        .trim()
        .slice(0, 60);

      pendingDeleteButtonRef.current = btn;
      setDeleteConfirmSnippet(snippet);
      setDeleteConfirmOpen(true);
    };

    root.addEventListener("pointerdown", handleCapturePointerOrKey, true);
    root.addEventListener("mousedown", handleCapturePointerOrKey, true);
    root.addEventListener("keydown", handleCapturePointerOrKey, true);
    root.addEventListener("click", handleCaptureClick, true);
    return () => {
      root.removeEventListener("pointerdown", handleCapturePointerOrKey, true);
      root.removeEventListener("mousedown", handleCapturePointerOrKey, true);
      root.removeEventListener("keydown", handleCapturePointerOrKey, true);
      root.removeEventListener("click", handleCaptureClick, true);
    };
  }, [isActive]);

  const handleCancelDelete = () => {
    pendingDeleteButtonRef.current = null;
    setDeleteConfirmOpen(false);
    setDeleteConfirmSnippet("");
  };

  const handleConfirmDelete = () => {
    const btn = pendingDeleteButtonRef.current;
    pendingDeleteButtonRef.current = null;
    setDeleteConfirmOpen(false);
    setDeleteConfirmSnippet("");
    if (!btn || !btn.isConnected) return;

    const originalConfirm = window.confirm;
    try {
      window.confirm = () => true;
      btn.click();
    } finally {
      window.confirm = originalConfirm;
    }
  };

  return (
    <div className="no-scrollbar flex flex-1 flex-col overflow-y-auto px-5 pt-7 pb-6 sm:px-8 lg:px-10">
      <div className="vc-feedback-grid mx-auto w-full max-w-[1380px]">
        {/* Left Column Header: Page Title + Account Identity */}
        <div className="vc-feedback-left-head space-y-4">
          <header className="space-y-1.5 border-b border-black/[0.07] pb-4 dark:border-white/[0.08]">
            <h1
              style={{ fontFamily: "var(--font-display)" }}
              className="text-2xl font-bold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]"
            >
              意见反馈
            </h1>
            <p className="text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
              欢迎留下使用建议、版式优化想法或问题反馈
            </p>
          </header>

          {!isConfigured && (
            <div className="flex items-start gap-2 border-b border-black/[0.06] pb-3.5 text-xs leading-relaxed text-[#3A3A3C] dark:border-white/[0.08] dark:text-[#D1D1D6]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#007AFF] dark:text-[#64D2FF]" />
              <div>
                当前处于界面预览状态，配置{" "}
                <code className="font-mono text-[11px] underline">
                  VITE_TWIKOO_ENV_ID
                </code>{" "}
                后即可发表留言。
              </div>
            </div>
          )}

          {currentUser && (
            <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] pb-3.5 dark:border-white/[0.08]">
              <div className="flex min-w-0 items-center gap-2.5">
                <UserAvatarSquare user={currentUser} size="sm" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                    <span className="truncate font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {syncedNick}
                    </span>
                    <span className="text-[#8E8E93]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      已同步账号信息
                    </span>
                  </div>
                  {syncedEmail && (
                    <div className="truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">
                      {syncedEmail}
                    </div>
                  )}
                </div>
              </div>
              {hasCompleteSyncedMeta && (
                <button
                  type="button"
                  onClick={() => setShowManualMeta((prev) => !prev)}
                  className="am-glass-btn inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap"
                >
                  <Pencil className="h-3 w-3" />
                  <span>{showManualMeta ? "收起" : "编辑"}</span>
                </button>
              )}
            </div>
          )}

          {isInitializing && mountedKeyRef.current !== userSyncKey && (
            <div className="py-4 text-xs text-[#6E6E73] dark:text-[#98989D]">
              正在载入评论组件...
            </div>
          )}

          {initError && (
            <div className="py-2 text-xs text-[#C41D1D] dark:text-[#FF6961]">
              {initError}
            </div>
          )}
        </div>

        {/* Seamless Twikoo Container (no outer border or card background) */}
        <div
          className={`vc-twikoo-theme ${hideMetaInputs ? "vc-hide-meta" : ""} ${
            isTwikooAdmin ? "vc-twikoo-is-admin" : ""
          }`}
        >
          <div ref={containerRef} id="twikoo-feedback-root" />
        </div>
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {deleteConfirmOpen && (
              <React.Fragment key="twikoo-delete-confirm-portal">
                <motion.div
                  key="twikoo-delete-confirm-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  onClick={handleCancelDelete}
                  className="fixed inset-0 z-[95] bg-black/24 dark:bg-black/55"
                />
                <div className="pointer-events-none fixed inset-0 z-[96] flex items-center justify-center p-4 sm:p-6">
                  <motion.div
                    key="twikoo-delete-confirm-dialog"
                    initial={{ opacity: 0, scale: 0.96, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 8 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    onClick={(e) => e.stopPropagation()}
                    role="alertdialog"
                    aria-modal="true"
                    aria-label="确认删除评论"
                    style={{
                      backdropFilter: "blur(60px) saturate(220%)",
                      WebkitBackdropFilter: "blur(60px) saturate(220%)",
                    }}
                    className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] pointer-events-auto w-full max-w-[420px] overflow-hidden rounded-3xl p-6"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/12 text-red-600 dark:bg-red-500/20 dark:text-red-400">
                        <AlertTriangle className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          确认删除这条评论？
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
                          {deleteConfirmSnippet
                            ? `「${deleteConfirmSnippet}${deleteConfirmSnippet.length >= 60 ? "…" : ""}」删除后将无法恢复。`
                            : "删除后该评论将立即从数据库移除且无法恢复。"}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={handleCancelDelete}
                        className="am-glass-btn rounded-full px-4 py-1.5 text-xs font-medium whitespace-nowrap"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmDelete}
                        className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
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
