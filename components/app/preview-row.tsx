import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/format";
import type { RowState } from "@/lib/types";

const STYLE: Record<RowState, { icon: string; iconColor: string; badge: string; row: string; value: string }> = {
  C: { icon: "check_circle", iconColor: "text-ok", badge: "bg-ok-tint text-ok", row: "border-transparent", value: "text-ink" },
  U: { icon: "sync", iconColor: "text-brand", badge: "bg-card text-brand", row: "border-brand-border bg-brand-tint", value: "text-ink" },
  P: { icon: "schedule", iconColor: "text-warn", badge: "bg-warn-tint text-warn", row: "border-transparent", value: "text-ink" },
  E: { icon: "radio_button_unchecked", iconColor: "text-line-input", badge: "bg-subtle text-ink-2", row: "border-transparent", value: "text-ink-2" },
};

/** Field and value are NBR portal text: always English, Latin digits. */
export function PreviewRow({ state, field, value, statusLabel }: { state: RowState; field: string; value: string; statusLabel: string }) {
  const s = STYLE[state];
  return (
    <li className={cn("flex items-center gap-3 rounded-[var(--radius-md)] border px-3 py-2", s.row)}>
      <Icon name={s.icon} className={s.iconColor} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5" lang="en">
        <span className="text-xs lh-16 text-ink-2">{field}</span>
        <span className={cn("text-sm font-semibold lh-20 break-words", s.value)}>{value}</span>
      </div>
      <span className={cn("inline-flex h-[22px] shrink-0 items-center rounded-full px-2 text-xs font-medium lh-16", s.badge)}>{statusLabel}</span>
    </li>
  );
}
