import Link from "next/link";
import { cn } from "@/lib/format";
import type { Lang } from "@/lib/types";

export function LanguageToggle({ lang, hrefFor, label }: { lang: Lang; hrefFor: (l: Lang) => string; label: string }) {
  const items: { l: Lang; text: string }[] = [
    { l: "en", text: "English" },
    { l: "bn", text: "বাংলা" },
  ];
  return (
    <nav aria-label={label} className="flex items-center gap-0.5 rounded-[var(--radius-md)] bg-subtle p-[3px]">
      {items.map(({ l, text }) => {
        const on = l === lang;
        return (
          <Link
            key={l}
            href={hrefFor(l)}
            lang={l}
            hrefLang={l}
            aria-current={on ? "true" : undefined}
            className={cn(
              "inline-flex h-[30px] items-center rounded-[var(--radius-sm)] px-3 text-[13px] font-medium lh-20",
              on ? "bg-card text-ink shadow-xs" : "text-ink-2 hover:text-ink"
            )}
          >
            {text}
          </Link>
        );
      })}
    </nav>
  );
}
