"use client";
import { cn } from "@/lib/format";
import { Icon } from "./icon";

type Props = {
  type: "radio" | "checkbox";
  name: string;
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** A native radio/checkbox inside a card-sized label: full keyboard + screen reader support. */
export function OptionCard({ type, name, id, label, hint, checked, onChange }: Props) {
  const icon = type === "radio" ? (checked ? "radio_button_checked" : "radio_button_unchecked") : checked ? "check_box" : "check_box_outline_blank";
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-[var(--radius-lg)] border p-4 transition-colors",
        "has-[:focus-visible]:border-brand has-[:focus-visible]:shadow-ring",
        checked ? "border-brand bg-brand-tint" : "border-line bg-card hover:bg-subtle"
      )}
    >
      <input
        id={id}
        type={type}
        name={name}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="sr-only"
      />
      <Icon name={icon} fill={checked && type === "checkbox"} className={checked ? "text-brand" : "text-line-input"} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium lh-20 text-ink">{label}</span>
        {hint && (
          <span id={`${id}-hint`} className="text-[13px] lh-20 text-ink-2">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}
