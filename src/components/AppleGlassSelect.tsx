import React, { useState } from "react";
import * as Select from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";

export interface AppleGlassSelectOption<T extends string | number = string> {
  value: T;
  label: string;
  description?: string;
  swatchHex?: string;
  fontFamily?: string;
}

interface AppleGlassSelectProps<T extends string | number> {
  value: T;
  options: Array<AppleGlassSelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: "sm" | "md";
  menuPlacement?: "bottom" | "top";
  className?: string;
}

export function AppleGlassSelect<T extends string | number>({
  value,
  options,
  onChange,
  ariaLabel,
  size = "md",
  menuPlacement = "bottom",
  className = "",
}: AppleGlassSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const selected = options.find((opt) => opt.value === value) ?? options[0];

  return (
    <div className={`relative ${className}`}>
      <Select.Root
        value={String(value)}
        open={open}
        onOpenChange={setOpen}
        onValueChange={(nextStr) => {
          const matched = options.find((opt) => String(opt.value) === nextStr);
          if (matched) {
            onChange(matched.value);
          }
        }}
      >
        <Select.Trigger
          type="button"
          aria-label={ariaLabel}
          style={{
            backdropFilter: "blur(32px) saturate(200%)",
            WebkitBackdropFilter: "blur(32px) saturate(200%)",
          }}
          className={`group am-glass-input flex w-full items-center justify-between gap-2 overflow-hidden text-left outline-none ${
            size === "sm"
              ? "rounded-xl px-3 py-1.5 text-xs font-medium"
              : "rounded-xl px-3.5 py-2 text-sm font-medium"
          } data-[state=open]:border-black/35 data-[state=open]:bg-white/85 dark:data-[state=open]:border-white/40 dark:data-[state=open]:bg-white/15`}
        >
          <div className="min-w-0 flex-1 truncate">
            <Select.Value asChild>
              <span className="block min-w-0 truncate text-[#1D1D1F] dark:text-[#F5F5F7]">
                {selected?.label}
              </span>
            </Select.Value>
          </div>
          <Select.Icon asChild>
            <ChevronDown className="h-4 w-4 shrink-0 text-[#6E6E73] transition-transform duration-150 group-data-[state=open]:rotate-180 group-data-[state=open]:text-[#1D1D1F] dark:text-[#98989D] dark:group-data-[state=open]:text-[#F5F5F7]" />
          </Select.Icon>
        </Select.Trigger>

        <Select.Portal>
          <Select.Content
            position="popper"
            side={menuPlacement}
            sideOffset={8}
            align="start"
            collisionPadding={8}
            style={{
              minWidth: "max(var(--radix-select-trigger-width), 210px)",
              maxWidth: "calc(100vw - 16px)",
              zIndex: 9990,
              backdropFilter: "blur(60px) saturate(220%)",
              WebkitBackdropFilter: "blur(60px) saturate(220%)",
            }}
            className="am-glass-dropdown backdrop-blur-[60px] backdrop-saturate-[220%] rounded-2xl p-2 outline-none"
          >
            <Select.Viewport className="no-scrollbar overflow-visible">
              {options.map((opt, idx) => (
                <React.Fragment key={String(opt.value)}>
                  {idx > 0 && (
                    <Select.Separator
                      aria-hidden="true"
                      className="mx-3 my-1 h-px bg-black/[0.07] dark:bg-white/[0.09]"
                    />
                  )}
                  <Select.Item
                    value={String(opt.value)}
                    className="relative flex w-full cursor-pointer select-none items-center justify-between gap-2.5 rounded-[10px] px-3 py-2.5 text-left outline-none transition-colors data-[highlighted]:bg-black/[0.05] data-[state=checked]:bg-black/[0.08] dark:data-[highlighted]:bg-white/[0.08] dark:data-[state=checked]:bg-white/[0.14]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {opt.swatchHex && (
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/25"
                          style={{ backgroundColor: opt.swatchHex }}
                        />
                      )}
                      <div className="min-w-0">
                        <div
                          className="truncate text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
                          style={
                            opt.fontFamily
                              ? { fontFamily: opt.fontFamily }
                              : undefined
                          }
                        >
                          <Select.ItemText>{opt.label}</Select.ItemText>
                        </div>
                        {opt.description && (
                          <div className="mt-0.5 truncate text-[10.5px] text-[#6E6E73] dark:text-[#98989D]">
                            {opt.description}
                          </div>
                        )}
                      </div>
                    </div>
                    <Select.ItemIndicator className="shrink-0 text-[#1D1D1F] dark:text-[#F5F5F7]">
                      <Check className="h-3.5 w-3.5" />
                    </Select.ItemIndicator>
                  </Select.Item>
                </React.Fragment>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
