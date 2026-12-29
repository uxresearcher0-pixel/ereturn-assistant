import { forwardRef } from "react";
import { cn } from "@/lib/format";
import { Icon } from "./icon";

export type Tone = "info" | "warn" | "error" | "success" | "neutral";
const TONES: Record<Tone, { box: string; icon: string; color: string }> = {
  info: { box: "bg-brand-tint border-brand-border", icon: "info", color: "text-brand" },
  warn: { box: "bg-warn-tint border-warn-border", icon: "warning", color: "text-warn" },
  error: { box: "bg-err-tint border-err-border", icon: "error", color: "text-err" },
  success: { box: "bg-ok-tint border-ok-border", icon: "check_circle", color: "text-ok" },
  neutral: { box: "bg-subtle border-transparent", icon: "help", color: "text-ink-2" },
};

type Props = { tone: Tone; title?: string; children?: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>;

export const Alert = forwardRef<HTMLDivElement, Props>(function Alert({ tone, title, children, className, ...rest }, ref) {
  const t = TONES[tone];
  return (
    <div ref={ref} className={cn("flex gap-3 rounded-[var(--radius-lg)] border p-4", t.box, className)} {...rest}>
      <Icon name={t.icon} className={t.color} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title && <p className="text-sm font-semibold lh-20 text-ink">{title}</p>}
        {children && <div className="text-sm lh-20 text-ink-2">{children}</div>}
      </div>
    </div>
  );
});
