import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/format";
import { Icon } from "./icon";

export const badgeVariants = cva("inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium lh-16 whitespace-nowrap", {
  variants: {
    tone: {
      neutral: "bg-subtle text-ink-2",
      brand: "bg-brand-tint text-brand",
      success: "bg-ok-tint text-ok",
      warning: "bg-warn-tint text-warn",
      outline: "border border-line bg-card text-ink",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ tone, icon, children, className }: VariantProps<typeof badgeVariants> & { icon?: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn(badgeVariants({ tone }), className)}>
      {icon && <Icon name={icon} size={16} className="!size-[14px] !text-[14px]" />}
      {children}
    </span>
  );
}
