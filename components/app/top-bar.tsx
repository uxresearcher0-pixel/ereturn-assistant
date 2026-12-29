"use client";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { digits } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { Lang } from "@/lib/types";
import { useVault } from "@/lib/vault";
import { LanguageToggle } from "./language-toggle";

function AccountLink({ lang }: { lang: Lang }) {
  const v = useVault();
  if (v.status === "unavailable" || v.status === "loading") return null;
  const label =
    v.status === "unlocked"
      ? v.backupError
        ? lang === "en" ? "Backup failed" : "ব্যাকআপ হয়নি"
        : v.lastBackup ? digits(lang === "en" ? `Backed up ${v.lastBackup}` : `ব্যাকআপ ${v.lastBackup}`, lang) : lang === "en" ? "Backups" : "ব্যাকআপ"
      : v.status === "locked" ? (lang === "en" ? "Unlock backups" : "ব্যাকআপ আনলক") : lang === "en" ? "Sign in to back up" : "ব্যাকআপের জন্য সাইন ইন";
  const icon = v.status === "unlocked" ? (v.backupError ? "cloud_off" : "cloud_done") : v.status === "locked" ? "lock" : "account_circle";
  return (
    <Link href={`/${lang}/account`} className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] px-2 text-[13px] font-medium text-ink hover:bg-subtle">
      <Icon name={icon} size={18} className={v.backupError ? "text-err" : v.status === "unlocked" ? "text-ok" : undefined} />
      <span className="hidden sm:inline">{label}</span>
      <span className="sr-only sm:hidden">{label}</span>
    </Link>
  );
}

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
      <AccountLink lang={lang} />
      <LanguageToggle lang={lang} hrefFor={hrefFor} label={lang === "en" ? "Language" : "ভাষা"} />
    </header>
  );
}
