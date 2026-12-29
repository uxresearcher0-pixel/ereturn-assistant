import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { digits } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { Lang } from "@/lib/types";
import { LanguageToggle } from "./language-toggle";

export function TopBar({ lang, savedAt, hrefFor }: { lang: Lang; savedAt: string | null; hrefFor: (l: Lang) => string }) {
  const S = t(lang);
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-line bg-card px-4 sm:px-6">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand text-white">
        <Icon name="receipt_long" />
      </div>
      <div className="flex min-w-0 flex-col">
        <p className="truncate text-[15px] font-semibold lh-20 text-ink">{S.app}</p>
        <p className="hidden text-xs lh-16 text-ink-2 sm:block">{S.tag}</p>
      </div>
      <div className="flex-1" />
      <p className="hidden items-center gap-2 text-[13px] lh-20 text-ink-2 md:flex">
        <Icon name="cloud_done" size={16} className={savedAt ? "text-ok" : "text-ink-2"} />
        {savedAt ? digits(S.saved(savedAt), lang) : S.notSaved}
      </p>
      <Badge tone="outline" icon="calendar_month" className="hidden sm:inline-flex">
        {digits(S.ay, lang)}
      </Badge>
      <LanguageToggle lang={lang} hrefFor={hrefFor} label={lang === "en" ? "Language" : "ভাষা"} />
    </header>
  );
}
