"use client";
import { forwardRef, useState } from "react";
import { cn } from "@/lib/format";
import type { Lang } from "@/lib/types";
import { Icon } from "./icon";

const LABEL: Record<Lang, string> = { en: "Show password", bn: "পাসওয়ার্ড দেখান" };

type Props = Omit<React.ComponentProps<"input">, "type"> & { lang: Lang; invalid?: boolean };

/**
 * Password input with a show/hide toggle. The toggle is a real button with a
 * fixed name ("Show password") and aria-pressed, so screen readers announce
 * its state, and it never submits the form.
 */
export const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput(
  { lang, invalid, className, ...rest },
  ref
) {
  const [shown, setShown] = useState(false);
  return (
    <div
      className={cn(
        "flex h-10 w-full items-center rounded-[var(--radius-md)] border bg-card shadow-xs transition-shadow",
        invalid ? "border-err shadow-ring-err" : "border-line-input focus-within:border-brand focus-within:shadow-ring",
        className
      )}
    >
      <input
        ref={ref}
        type={shown ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={invalid ? true : undefined}
        className="h-full min-w-0 flex-1 bg-transparent pl-3 text-sm text-ink outline-none focus-visible:outline-none"
        {...rest}
      />
      <button
        type="button"
        aria-pressed={shown}
        aria-label={LABEL[lang]}
        title={LABEL[lang]}
        aria-controls={rest.id}
        onClick={() => setShown((s) => !s)}
        className="mr-1 grid size-8 shrink-0 place-items-center rounded-[var(--radius-sm)] text-ink-2 hover:bg-subtle hover:text-ink"
      >
        <Icon name={shown ? "visibility_off" : "visibility"} size={20} />
      </button>
    </div>
  );
});
