import { cn } from "@/lib/format";

type Props = { name: string; size?: 16 | 18 | 20 | 24; fill?: boolean; className?: string; label?: string };

/** Material Symbols Rounded (self-hosted subset). Decorative unless `label` is given. */
export function Icon({ name, size = 20, fill, className, label }: Props) {
  return (
    <span
      className={cn("icon", fill && "icon-fill", className)}
      style={{ fontSize: size, width: size, height: size }}
      aria-hidden={label ? undefined : true}
      role={label ? "img" : undefined}
      aria-label={label}
    >
      {name}
    </span>
  );
}
