import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import { forwardRef } from "react";
import { cn } from "@/lib/format";
import { Icon } from "./icon";

export const buttonVariants = cva(
  "inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] px-4 text-sm font-medium lh-20 transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-brand text-white hover:bg-brand-hover",
        secondary: "bg-subtle text-ink hover:bg-line",
        outline: "border border-line bg-card text-ink shadow-xs hover:bg-subtle",
        ghost: "text-ink hover:bg-subtle",
      },
    },
    defaultVariants: { variant: "primary" },
  }
);

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & { icon?: string; trailingIcon?: string };

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { className, variant, icon, trailingIcon, children, type = "button", ...rest },
  ref
) {
  return (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant }), className)} {...rest}>
      {icon && <Icon name={icon} size={18} />}
      {children}
      {trailingIcon && <Icon name={trailingIcon} size={18} />}
    </button>
  );
});

/** Same look for links (navigation should be a link, not a button). */
export function ButtonLink({
  href, variant, icon, trailingIcon, children, className, external, ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & VariantProps<typeof buttonVariants> & { icon?: string; trailingIcon?: string; external?: boolean }) {
  const inner = (
    <>
      {icon && <Icon name={icon} size={18} />}
      {children}
      {trailingIcon && <Icon name={trailingIcon} size={18} />}
    </>
  );
  const cls = cn(buttonVariants({ variant }), className);
  if (external) return <a href={href} className={cls} target="_blank" rel="noopener noreferrer" {...rest}>{inner}</a>;
  return <Link href={href!} className={cls} {...rest}>{inner}</Link>;
}
