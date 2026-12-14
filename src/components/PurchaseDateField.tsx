import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

export interface PurchaseDateValidationResult {
  status: "empty" | "incomplete" | "valid" | "invalid";
  isValid: boolean;
  message: string | null;
  parsed?: { year: number; month: number; day: number };
}

export function getDaysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) return 31;
  return new Date(year, month, 0).getDate();
}

export function formatPurchaseDateInput(raw: string, prevValue = ""): string {
  const isDeleting = raw.length < prevValue.length;

  // Allow user to backspace across an auto-inserted trailing slash cleanly
  if (isDeleting && /[\/\-.\s]$/.test(raw)) {
    const strippedTrailing = raw.slice(0, -1);
    const digitsOnly = strippedTrailing.replace(/\D/g, "").slice(0, 8);
    if (digitsOnly.length <= 4) return digitsOnly;
    if (digitsOnly.length <= 6) return `${digitsOnly.slice(0, 4)}/${digitsOnly.slice(4)}`;
    return `${digitsOnly.slice(0, 4)}/${digitsOnly.slice(4, 6)}/${digitsOnly.slice(6)}`;
  }

  // Support typing a separator right after a 1-digit month (e.g. "2026/3/" -> "2026/03/")
  const oneDigitMonthSlash = raw.match(/^(\d{4})[\/\-.\s](\d)[\/\-.\s]$/);
  if (oneDigitMonthSlash) {
    return `${oneDigitMonthSlash[1]}/0${oneDigitMonthSlash[2]}/`;
  }

  if (/[\/\-.\s]/.test(raw)) {
    const endsWithSep = /[\/\-.\s]$/.test(raw);
    const cleaned = raw.replace(/[^\d\/\-.\s]/g, "");
    const rawParts = cleaned.split(/[\/\-.\s]+/);

    const yRaw = rawParts[0] ?? "";
    const y = yRaw.slice(0, 4);
    const overflowFromY = yRaw.slice(4);

    const mCombined = overflowFromY + (rawParts[1] ?? "");
    const m = mCombined.slice(0, 2);
    const overflowFromM = mCombined.slice(2);

    const dCombined = overflowFromM + (rawParts[2] ?? "");
    const d = dCombined.slice(0, 2);

    if (rawParts.length === 1 && !overflowFromY) {
      return y.length === 4 && endsWithSep ? `${y}/` : y;
    }
    if (!d && rawParts.length <= 2 && !overflowFromM) {
      if (!m) return endsWithSep ? `${y}/` : y;
      return `${y}/${m}${endsWithSep && m.length === 2 ? "/" : ""}`;
    }
    if (!d) {
      return `${y}/${m}${m.length > 0 ? "/" : ""}`;
    }
    return `${y}/${m}/${d}`;
  }

  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}/${digits.slice(4)}`;
  return `${digits.slice(0, 4)}/${digits.slice(4, 6)}/${digits.slice(6)}`;
}

export function validatePurchaseDate(raw: string): PurchaseDateValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { status: "empty", isValid: true, message: null };
  }

  const parts = trimmed.split(/[\/\-.\s]+/).filter(Boolean);
  const yearStr = parts[0] ?? "";
  const monthStr = parts[1] ?? "";
  const dayStr = parts[2] ?? "";

  if (!/^\d+$/.test(yearStr) || (monthStr && !/^\d+$/.test(monthStr)) || (dayStr && !/^\d+$/.test(dayStr))) {
    return {
      status: "invalid",
      isValid: false,
      message: "日期格式无效（仅支持 YYYY/MM/DD 数字）",
    };
  }

  if (yearStr.length < 4) {
    return {
      status: "incomplete",
      isValid: false,
      message: "请继续输入完整年份（4 位数字）",
    };
  }

  const year = Number.parseInt(yearStr, 10);
  if (year < 1900 || year > 2100) {
    return {
      status: "invalid",
      isValid: false,
      message: "年份需在 1900–2100 之间",
    };
  }

  if (!monthStr) {
    return {
      status: "incomplete",
      isValid: false,
      message: "请输入月份（01–12）",
    };
  }

  const month = Number.parseInt(monthStr, 10);
  if (monthStr.length === 2) {
    if (month < 1 || month > 12) {
      return {
        status: "invalid",
        isValid: false,
        message: "无效月份：仅支持 1–12 月",
      };
    }
  } else if (monthStr.length === 1) {
    if (month === 0 && dayStr) {
      return {
        status: "invalid",
        isValid: false,
        message: "无效月份：仅支持 1–12 月",
      };
    }
    if (!dayStr) {
      return {
        status: "incomplete",
        isValid: false,
        message: "请继续输入月份与日期",
      };
    }
    if (month < 1 || month > 12) {
      return {
        status: "invalid",
        isValid: false,
        message: "无效月份：仅支持 1–12 月",
      };
    }
  }

  if (!dayStr) {
    return {
      status: "incomplete",
      isValid: false,
      message: "请输入日期（01–31）",
    };
  }

  const day = Number.parseInt(dayStr, 10);
  const maxDays = getDaysInMonth(year, month);

  if (dayStr.length === 1) {
    if (day === 0) {
      return {
        status: "incomplete",
        isValid: false,
        message: "请继续输入日期（01–31）",
      };
    }
    return {
      status: "incomplete",
      isValid: false,
      message: "请补全 2 位日期",
    };
  }

  if (day < 1 || day > 31) {
    return {
      status: "invalid",
      isValid: false,
      message: "无效日期：日仅支持 1–31",
    };
  }

  if (day > maxDays) {
    return {
      status: "invalid",
      isValid: false,
      message: `无效日期：${year} 年 ${month} 月最多 ${maxDays} 天`,
    };
  }

  return {
    status: "valid",
    isValid: true,
    message: "有效日期",
    parsed: { year, month, day },
  };
}

export function formatDateYmd(year: number, month: number, day: number): string {
  return `${year}/${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
}

interface PurchaseDateFieldProps {
  value: string;
  onChange: (nextValue: string) => void;
}

const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];
const MONTH_LABELS = [
  "1月",
  "2月",
  "3月",
  "4月",
  "5月",
  "6月",
  "7月",
  "8月",
  "9月",
  "10月",
  "11月",
  "12月",
];

export const PurchaseDateField: React.FC<PurchaseDateFieldProps> = ({
  value,
  onChange,
}) => {
  const [focused, setFocused] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"day" | "month" | "year">("day");

  const now = useMemo(() => new Date(), []);
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth() + 1;
  const todayDay = now.getDate();

  const validation = useMemo(() => validatePurchaseDate(value), [value]);

  const [viewYear, setViewYear] = useState<number>(() =>
    validation.parsed?.year ?? todayYear
  );
  const [viewMonth, setViewMonth] = useState<number>(() =>
    validation.parsed?.month ?? todayMonth
  );
  const [yearPageStart, setYearPageStart] = useState<number>(() => {
    const baseYear = validation.parsed?.year ?? todayYear;
    return Math.floor(baseYear / 12) * 12;
  });

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const calendarBtnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [popoverPos, setPopoverPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openAbove: boolean;
  } | null>(null);

  useEffect(() => {
    if (calendarOpen) {
      const targetYear = validation.parsed?.year ?? todayYear;
      const targetMonth = validation.parsed?.month ?? todayMonth;
      setViewYear(targetYear);
      setViewMonth(targetMonth);
      setYearPageStart(Math.floor(targetYear / 12) * 12);
      setPickerMode("day");
    }
  }, [calendarOpen, validation.parsed?.year, validation.parsed?.month, todayYear, todayMonth]);

  const updatePopoverPosition = () => {
    const anchor = wrapperRef.current ?? calendarBtnRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const bottomSafe = vw < 1024 ? 88 : 12;
    const cardWidth = Math.min(286, Math.max(240, vw - margin * 2));
    const measuredHeight =
      popoverRef.current?.offsetHeight && popoverRef.current.offsetHeight > 120
        ? popoverRef.current.offsetHeight
        : 342;
    const maxHeight = Math.max(240, vh - margin - bottomSafe);
    const effectiveHeight = Math.min(measuredHeight, maxHeight);

    const left = Math.max(
      margin,
      Math.min(rect.right - cardWidth, vw - cardWidth - margin)
    );
    const spaceBelow = vh - bottomSafe - rect.bottom - 6;
    const spaceAbove = rect.top - margin - 6;
    const openAbove = spaceBelow < effectiveHeight && spaceAbove > spaceBelow;

    let top: number;
    if (openAbove) {
      top = rect.top - 6 - effectiveHeight;
    } else {
      top = rect.bottom + 6;
    }
    const maxTop = Math.max(margin, vh - bottomSafe - effectiveHeight);
    top = Math.max(margin, Math.min(top, maxTop));

    setPopoverPos({ top, left, width: cardWidth, maxHeight, openAbove });
  };

  useLayoutEffect(() => {
    if (!calendarOpen) return;
    updatePopoverPosition();
    const rafId = window.requestAnimationFrame(updatePopoverPosition);
    return () => window.cancelAnimationFrame(rafId);
  }, [calendarOpen, pickerMode, viewYear, viewMonth]);

  useEffect(() => {
    if (!calendarOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (calendarBtnRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setCalendarOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCalendarOpen(false);
    };
    const handleReposition = () => updatePopoverPosition();

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [calendarOpen]);

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth - 1, 1).getDay();
    const daysInCurr = getDaysInMonth(viewYear, viewMonth);
    const prevMonth = viewMonth === 1 ? 12 : viewMonth - 1;
    const prevYear = viewMonth === 1 ? viewYear - 1 : viewYear;
    const daysInPrev = getDaysInMonth(prevYear, prevMonth);

    const cells: Array<{
      year: number;
      month: number;
      day: number;
      inCurrentMonth: boolean;
    }> = [];

    for (let i = firstDayWeekday - 1; i >= 0; i--) {
      cells.push({
        year: prevYear,
        month: prevMonth,
        day: daysInPrev - i,
        inCurrentMonth: false,
      });
    }

    for (let d = 1; d <= daysInCurr; d++) {
      cells.push({
        year: viewYear,
        month: viewMonth,
        day: d,
        inCurrentMonth: true,
      });
    }

    const nextMonth = viewMonth === 12 ? 1 : viewMonth + 1;
    const nextYear = viewMonth === 12 ? viewYear + 1 : viewYear;
    let nextDay = 1;
    while (cells.length < 42) {
      cells.push({
        year: nextYear,
        month: nextMonth,
        day: nextDay++,
        inCurrentMonth: false,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevStep = () => {
    if (pickerMode === "year") {
      setYearPageStart((y) => Math.max(1900, y - 12));
      return;
    }
    if (pickerMode === "month") {
      setViewYear((y) => Math.max(1900, y - 1));
      return;
    }
    if (viewMonth === 1) {
      setViewYear((y) => Math.max(1900, y - 1));
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextStep = () => {
    if (pickerMode === "year") {
      setYearPageStart((y) => Math.min(2088, y + 12));
      return;
    }
    if (pickerMode === "month") {
      setViewYear((y) => Math.min(2100, y + 1));
      return;
    }
    if (viewMonth === 12) {
      setViewYear((y) => Math.min(2100, y + 1));
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const showError =
    validation.status === "invalid" ||
    (!focused && validation.status === "incomplete");

  const handleBlur = () => {
    setFocused(false);
    // Normalize single-digit month/day (e.g. 2026/3/5 -> 2026/03/05) when valid
    const parts = value.trim().split(/[\/\-.\s]+/).filter(Boolean);
    if (parts.length === 3 && /^\d{4}$/.test(parts[0]) && /^\d{1,2}$/.test(parts[1]) && /^\d{1,2}$/.test(parts[2])) {
      const y = Number.parseInt(parts[0], 10);
      const m = Number.parseInt(parts[1], 10);
      const d = Number.parseInt(parts[2], 10);
      if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= getDaysInMonth(y, m)) {
        const normalized = formatDateYmd(y, m, d);
        if (normalized !== value) {
          onChange(normalized);
        }
      }
    }
  };

  return (
    <div ref={wrapperRef} className="block">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6]">
          购买时间
        </span>
        {showError && validation.message && (
          <span className="inline-flex items-center gap-0.5 text-[10.5px] font-medium text-[#FF3B30] dark:text-[#FF453A]">
            <AlertCircle className="h-3 w-3 shrink-0" />
            <span className="truncate">{validation.message}</span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="text"
          inputMode="numeric"
          maxLength={10}
          value={value}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          onChange={(e) => onChange(formatPurchaseDateInput(e.target.value, value))}
          placeholder="YYYY/MM/DD"
          aria-invalid={showError}
          className={`am-glass-input h-9 min-w-0 flex-1 rounded-xl px-3 text-sm tabular-nums transition-colors ${
            showError
              ? "!border-[#FF3B30]/75 focus:!border-[#FF3B30] dark:!border-[#FF453A]/75"
              : ""
          }`}
        />

        <button
          ref={calendarBtnRef}
          type="button"
          aria-label="打开日期选择卡片"
          aria-expanded={calendarOpen}
          title="选择年月日"
          onClick={() => setCalendarOpen((v) => !v)}
          className={`am-glass-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
            calendarOpen
              ? "!border-[#1D1D1F]/40 !bg-[#1D1D1F] !text-white dark:!border-white/50 dark:!bg-[#F5F5F7] dark:!text-[#1D1D1F]"
              : "text-[#3A3A3C] dark:text-[#D1D1D6]"
          }`}
        >
          <CalendarIcon className="h-4 w-4" />
        </button>
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {calendarOpen && popoverPos && (
              <motion.div
                ref={popoverRef}
                role="dialog"
                aria-label="选择购买日期"
                initial={{
                  opacity: 0,
                  scale: 0.95,
                  y: popoverPos.openAbove ? 6 : -6,
                }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  scale: 0.96,
                  y: popoverPos.openAbove ? 4 : -4,
                  transition: { duration: 0.14, ease: "easeOut" },
                }}
                transition={{ type: "spring", stiffness: 460, damping: 32, mass: 0.6 }}
                style={{
                  position: "fixed",
                  top: popoverPos.top,
                  left: popoverPos.left,
                  width: popoverPos.width,
                  maxHeight: popoverPos.maxHeight,
                  overflowY: "auto",
                  zIndex: 9995,
                  backdropFilter: "blur(60px) saturate(220%)",
                  WebkitBackdropFilter: "blur(60px) saturate(220%)",
                }}
                className="am-glass-dropdown no-scrollbar rounded-2xl p-3 shadow-2xl select-none"
              >
                {/* Header Navigation */}
                <div className="mb-2.5 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    aria-label="上一页"
                    onClick={handlePrevStep}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[#3A3A3C] hover:bg-black/[0.06] dark:text-[#E5E5EA] dark:hover:bg-white/[0.1]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setPickerMode((m) => (m === "year" ? "day" : "year"))
                      }
                      className={`rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                        pickerMode === "year"
                          ? "bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]"
                          : "text-[#1D1D1F] hover:bg-black/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.1]"
                      }`}
                    >
                      {pickerMode === "year"
                        ? `${yearPageStart}–${yearPageStart + 11}`
                        : `${viewYear} 年`}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPickerMode((m) => (m === "month" ? "day" : "month"))
                      }
                      className={`rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                        pickerMode === "month"
                          ? "bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]"
                          : "text-[#1D1D1F] hover:bg-black/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.1]"
                      }`}
                    >
                      {viewMonth} 月
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-label="下一页"
                    onClick={handleNextStep}
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[#3A3A3C] hover:bg-black/[0.06] dark:text-[#E5E5EA] dark:hover:bg-white/[0.1]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {/* Year Picker Grid */}
                {pickerMode === "year" && (
                  <div className="grid grid-cols-3 gap-1.5 py-1">
                    {Array.from({ length: 12 }, (_, idx) => yearPageStart + idx).map(
                      (yr) => {
                        const isSelected = validation.parsed?.year === yr;
                        const isCurrentView = viewYear === yr;
                        const disabled = yr < 1900 || yr > 2100;
                        return (
                          <button
                            key={yr}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setViewYear(yr);
                              setPickerMode("month");
                            }}
                            className={`rounded-xl py-2 text-xs font-medium tabular-nums transition-colors disabled:opacity-30 ${
                              isSelected
                                ? "bg-[#1D1D1F] font-semibold text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]"
                                : isCurrentView
                                  ? "bg-black/[0.08] font-semibold text-[#1D1D1F] dark:bg-white/[0.15] dark:text-white"
                                  : "text-[#1D1D1F] hover:bg-black/[0.06] dark:text-[#E5E5EA] dark:hover:bg-white/[0.1]"
                            }`}
                          >
                            {yr}
                          </button>
                        );
                      }
                    )}
                  </div>
                )}

                {/* Month Picker Grid */}
                {pickerMode === "month" && (
                  <div className="grid grid-cols-3 gap-1.5 py-1">
                    {MONTH_LABELS.map((label, idx) => {
                      const monthNum = idx + 1;
                      const isSelected =
                        validation.parsed?.year === viewYear &&
                        validation.parsed?.month === monthNum;
                      const isCurrentView = viewMonth === monthNum;
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => {
                            setViewMonth(monthNum);
                            setPickerMode("day");
                          }}
                          className={`rounded-xl py-2 text-xs font-medium transition-colors ${
                            isSelected
                              ? "bg-[#1D1D1F] font-semibold text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]"
                              : isCurrentView
                                ? "bg-black/[0.08] font-semibold text-[#1D1D1F] dark:bg-white/[0.15] dark:text-white"
                                : "text-[#1D1D1F] hover:bg-black/[0.06] dark:text-[#E5E5EA] dark:hover:bg-white/[0.1]"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Day Picker Grid */}
                {pickerMode === "day" && (
                  <>
                    <div className="mb-1 grid grid-cols-7 text-center">
                      {WEEKDAY_LABELS.map((w) => (
                        <div
                          key={w}
                          className="py-1 text-[10.5px] font-medium text-[#86868B] dark:text-[#8E8E93]"
                        >
                          {w}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-0.5">
                      {calendarCells.map((cell) => {
                        const isSelected =
                          validation.parsed?.year === cell.year &&
                          validation.parsed?.month === cell.month &&
                          validation.parsed?.day === cell.day;
                        const isToday =
                          todayYear === cell.year &&
                          todayMonth === cell.month &&
                          todayDay === cell.day;
                        return (
                          <button
                            key={`${cell.year}-${cell.month}-${cell.day}`}
                            type="button"
                            onClick={() => {
                              onChange(formatDateYmd(cell.year, cell.month, cell.day));
                              setCalendarOpen(false);
                            }}
                            className={`flex h-8 w-full items-center justify-center rounded-lg text-xs tabular-nums transition-colors ${
                              isSelected
                                ? "bg-[#1D1D1F] font-semibold text-white dark:bg-[#F5F5F7] dark:text-[#1D1D1F]"
                                : isToday
                                  ? "ring-1 ring-[#1D1D1F]/45 font-semibold text-[#1D1D1F] hover:bg-black/[0.06] dark:ring-white/45 dark:text-[#F5F5F7] dark:hover:bg-white/[0.1]"
                                  : cell.inCurrentMonth
                                    ? "font-medium text-[#1D1D1F] hover:bg-black/[0.07] dark:text-[#F5F5F7] dark:hover:bg-white/[0.1]"
                                    : "text-[#AEAEB2] hover:bg-black/[0.04] dark:text-[#636366] dark:hover:bg-white/[0.06]"
                            }`}
                          >
                            {cell.day}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* Footer Actions */}
                <div className="mt-2.5 flex items-center justify-between border-t border-black/[0.06] pt-2 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => {
                      onChange(formatDateYmd(todayYear, todayMonth, todayDay));
                      setCalendarOpen(false);
                    }}
                    className="rounded-lg px-2 py-1 text-[11px] font-medium text-[#1D1D1F] hover:bg-black/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.1]"
                  >
                    今天 ({formatDateYmd(todayYear, todayMonth, todayDay)})
                  </button>
                  <div className="flex items-center gap-1">
                    {value.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          onChange("");
                          setCalendarOpen(false);
                        }}
                        className="rounded-lg px-2 py-1 text-[11px] font-medium text-[#6E6E73] hover:bg-black/[0.06] dark:text-[#98989D] dark:hover:bg-white/[0.1]"
                      >
                        清空
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCalendarOpen(false)}
                      className="rounded-lg bg-black/[0.06] px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.1] dark:bg-white/[0.12] dark:text-[#F5F5F7] dark:hover:bg-white/[0.2]"
                    >
                      关闭
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
};
