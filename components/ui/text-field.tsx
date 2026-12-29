"use client";
import { forwardRef } from "react";
import { cn } from "@/lib/format";
import { Icon } from "./icon";

type Props = {
  id: string;
  label: string;
  help?: string;
  error?: string;
  value: string;
  placeholder?: string;
  currency?: boolean;
  onChange: (v: string) => void;
  onBlur?: () => void;
};

export const TextField = forwardRef<HTMLInputElement, Props>(function TextField(
  { id, label, help, error, value, placeholder, currency = true, onChange, onBlur },
  ref
) {
  const describedBy = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium lh-20 text-ink">
        {label}
      </label>
      <div
        className={cn(
          "flex h-10 items-center gap-2 rounded-[var(--radius-md)] border bg-card px-3 shadow-xs transition-shadow",
          error ? "border-err shadow-ring-err" : "border-line-input focus-within:border-brand focus-within:shadow-ring"
        )}
      >
        {currency && (
          <span className="text-sm font-medium text-ink-2" aria-hidden="true">
            ৳
          </span>
        )}
        <input
          ref={ref}
          id={id}
          value={value}
          placeholder={placeholder}
          inputMode={currency ? "decimal" : undefined}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-2 focus-visible:outline-none"
        />
      </div>
      {help && (
        <p id={`${id}-help`} className="text-[13px] lh-20 text-ink-2">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-[13px] font-medium lh-20 text-err-ink">
          <Icon name="error" size={16} className="mt-0.5" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
});
