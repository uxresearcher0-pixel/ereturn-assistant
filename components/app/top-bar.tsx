"use client";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { digits } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { Lang } from "@/lib/types";
import { useVault } from "@/lib/vault";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useActiveFile } from "@/lib/active-file";
import { FS, fmtTin } from "@/lib/files-i18n";
import { useSync } from "./cloud-sync";
import { LanguageToggle } from "./language-toggle";
import { NavDrawer } from "./side-nav";
import type { NavKey } from "@/lib/nav-i18n";

/** Which taxpayer's file is open in this tab — always visible, so an agent never edits the wrong client. */
function FileChip({ lang }: { lang: Lang }) {
  const v = useVault();
  const { file } = useActiveFile();
  if (v.status !== "unlocked") return null;
  const F = FS[lang];
  const label = file ? (file.name ? digits(F.chipLabel(file.name, fmtTin(file.tin ?? "")), lang) : "…") : F.chipNone;
  const tin = file?.name && file.tin ? digits(` · ${F.tinShort(fmtTin(file.tin))}`, lang) : "";
  return (
    <Link href={`/${lang}/files`} className="inline-flex h-9 min-w-0 max-w-[22rem] items-center gap-2 rounded-[var(--radius-md)] border border-line px-2 text-[13px] font-medium text-ink hover:bg-subtle">
      <Icon name={file ? "folder_open" : "folder"} size={18} className="text-brand" />
      {/* Visible text = accessible name; the name shortens first so the TIN always stays readable. */}
      <span className="hidden min-w-0 md:flex">
        <span className="truncate">{file?.name && file.tin ? file.name : label}</span>
        {tin && <span className="shrink-0 whitespace-pre">{tin}</span>}
      </span>
      <span className="sr-only md:hidden">{label}</span>
    </Link>
  );
}

export function SyncBanner({ lang, inset = false }: { lang: Lang; inset?: boolean }) {
  const sync = useSync();
  const F = FS[lang];
  if (!sync.conflict && !sync.readOnly && !sync.needsFile) return null;
  return (
    <div className={inset ? "mx-auto w-full max-w-6xl px-4 pt-4 sm:px-8 sm:pt-8" : "mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6"}>
      {sync.conflict ? (
        <Alert tone="warn" role="alert" title={F.conflictT}>
          <p>{F.conflictD}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" icon="cloud_download" onClick={() => sync.useSaved()}>{F.useSaved}</Button>
            <Button variant="ghost" icon="edit" onClick={() => sync.keepMine()}>{F.keepMine}</Button>
          </div>
        </Alert>
      ) : sync.readOnly ? (
        <Alert tone="info" role="status">
          {sync.readOnly === "archived" ? F.roArchived : F.roPending} <Link href={`/${lang}/files`} className="font-medium text-brand underline">{F.allFiles}</Link>
        </Alert>
      ) : (
        <Alert tone="info" title={F.chooseT}>
          <p>{F.chooseD}</p>
          <Link href={`/${lang}/files`} className="mt-2 inline-flex font-medium text-brand underline">{F.chipNone}</Link>
        </Alert>
      )}
    </div>
  );
}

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
    <Link href={`/${lang}/account`} className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] px-2 text-[13px] font-medium text-ink hover:bg-subtle">
      <Icon name={icon} size={18} className={v.backupError ? "text-err" : v.status === "unlocked" ? "text-ok" : undefined} />
      <span className="hidden sm:inline">{label}</span>
      <span className="sr-only sm:hidden">{label}</span>
    </Link>
  );
}

export function TopBar({ lang, savedAt, hrefFor, current = "return", panel = false }: { lang: Lang; savedAt: string | null; hrefFor: (l: Lang) => string; current?: NavKey; panel?: boolean }) {
  const S = t(lang);
  return (
    <>
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-card px-4 max-[359px]:gap-2 max-[359px]:px-3 sm:gap-4 sm:px-6">
      <NavDrawer lang={lang} current={current} always={!panel} />
      <div className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand text-white max-[399px]:hidden">
        <Icon name="receipt_long" />
      </div>
      <div className="flex min-w-0 flex-col">
        <p className="truncate text-[15px] font-semibold lh-20 text-ink">
          {/* Phones have no room for the full name beside the menu, account and language controls. */}
          <span aria-hidden="true" className="sm:hidden">{S.app.split(" ")[0]}</span>
          <span className="sr-only sm:not-sr-only">{S.app}</span>
        </p>
        <p className="hidden text-xs lh-16 text-ink-2 sm:block">{S.tag}</p>
      </div>
      {/* Negative margin: on phones the empty spacer shouldn't cost two full gaps. */}
      <div className="-mx-1.5 flex-1 sm:mx-0" />
      <p className="hidden items-center gap-2 text-[13px] lh-20 text-ink-2 md:flex">
        <Icon name="cloud_done" size={16} className={savedAt ? "text-ok" : "text-ink-2"} />
        {savedAt ? digits(S.saved(savedAt), lang) : S.notSaved}
      </p>
      <Badge tone="outline" icon="calendar_month" className="hidden sm:inline-flex">
        {digits(S.ay, lang)}
      </Badge>
      <FileChip lang={lang} />
      <AccountLink lang={lang} />
      <LanguageToggle lang={lang} hrefFor={hrefFor} label={lang === "en" ? "Language" : "ভাষা"} />
    </header>
    {!panel && <SyncBanner lang={lang} />}
    </>
  );
}
