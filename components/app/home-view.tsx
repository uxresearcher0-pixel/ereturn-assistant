"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useActiveFile, type ActiveFile } from "@/lib/active-file";
import { FS, fmtTin } from "@/lib/files-i18n";
import { digits } from "@/lib/format";
import { NS } from "@/lib/nav-i18n";
import { useDraft } from "@/lib/store";
import type { Lang } from "@/lib/types";
import { useAuthRedirect } from "@/lib/auth-redirect";
import { useVault, type Stage, type TaxFile } from "@/lib/vault";
import { AppShell } from "./app-shell";

const card = "flex flex-col gap-4 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-sm sm:p-6";
const toneOf = (s: Stage) => (s === "archived" ? "neutral" : s === "filed" || s === "closed" ? "success" : s === "draft" ? "outline" : "brand");

function fmtDate(iso: string, lang: Lang) {
  return digits(new Date(iso).toLocaleDateString(lang === "bn" ? "bn-BD-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" }), lang);
}

export function HomeView({ lang }: { lang: Lang }) {
  const N = NS[lang];
  const F = FS[lang];
  const vault = useVault();
  const draft = useDraft();
  const router = useRouter();
  const redirecting = useAuthRedirect(lang, "home", true);
  const { file: active, setFile } = useActiveFile();
  const [files, setFiles] = useState<TaxFile[] | null>(null);
  const [loadErr, setLoadErr] = useState(false);

  useEffect(() => {
    if (vault.status !== "unlocked") return;
    let live = true;
    vault.files().then((r) => { if (live) setFiles(r.files.filter((f) => !f.deleteRequestedAt)); }).catch(() => live && setLoadErr(true));
    return () => { live = false; };
  }, [vault]);

  const open = (f: TaxFile, to = "S01") => {
    setFile({ id: f.id, name: f.profile.name, tin: f.profile.tin, stage: f.stage });
    router.push(`/${lang}/${to}`);
  };

  let body: React.ReactNode;
  if (vault.status === "loading" || redirecting) {
    body = <p className="text-sm text-ink-2" role="status">{N.loading}</p>;
  } else if (vault.status !== "unlocked") {
    const locked = vault.status === "locked";
    body = (
      <>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold lh-32">{locked ? N.lockedT : N.guestTitle}</h1>
          <p className="text-[15px] lh-24 text-ink-2">{locked ? N.lockedD : N.guestLead}</p>
        </div>
        {locked ? (
          <ButtonLink href={`/${lang}/account`} icon="lock_open" className="self-start">{N.unlock}</ButtonLink>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <section className={card} aria-labelledby="g-start">
              <h2 id="g-start" className="text-lg font-semibold lh-28">{N.guestStartT}</h2>
              <p className="flex-1 text-sm lh-20 text-ink-2">{N.guestStartD}</p>
              <ButtonLink href={`/${lang}/S01`} icon="edit" className="self-start">{N.guestStart}</ButtonLink>
            </section>
            {vault.status === "signedOut" && (
              <section className={card} aria-labelledby="g-sign">
                <h2 id="g-sign" className="text-lg font-semibold lh-28">{N.guestSignT}</h2>
                <p className="flex-1 text-sm lh-20 text-ink-2">{N.guestSignD}</p>
                <ButtonLink href={`/${lang}/account`} variant="outline" icon="login" className="self-start">{N.guestSign}</ButtonLink>
              </section>
            )}
          </div>
        )}
      </>
    );
  } else {
    body = <HomeDashboard lang={lang} email={vault.email ?? ""} files={files} loadErr={loadErr} active={active} onOpen={open} />;
  }

  return (
    <AppShell lang={lang} current="home" savedAt={draft.savedAt} hrefFor={(l) => `/${l}/home`}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">{body}</main>
    </AppShell>
  );
}

/** Signed-in welcome content. Pure (data in, events out), so Storybook can show it without a server. */
export function HomeDashboard({ lang, email, files, loadErr, active, onOpen }: {
  lang: Lang; email: string; files: TaxFile[] | null; loadErr: boolean; active: ActiveFile | null; onOpen: (f: TaxFile) => void;
}) {
  const N = NS[lang];
  const F = FS[lang];
  const open = onOpen;
  const vault = { email };
    const list = files ?? [];
    const count = (pred: (f: TaxFile) => boolean) => list.filter(pred).length;
    const stats: { key: keyof typeof N.stats; icon: string; n: number }[] = [
      { key: "progress", icon: "edit", n: count((f) => f.stage === "draft") },
      { key: "client", icon: "how_to_reg", n: count((f) => f.stage === "ready") },
      { key: "ready", icon: "task_alt", n: count((f) => f.stage === "approved") },
      { key: "done", icon: "inventory_2", n: count((f) => f.stage === "filed" || f.stage === "closed" || f.stage === "archived") },
    ];
    const recent = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
    const activeFile = active ? list.find((f) => f.id === active.id) : undefined;
    return (
      <>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold lh-32">{N.title}</h1>
          <p className="text-[15px] lh-24 text-ink-2">{N.lead(vault.email ?? "")}</p>
        </div>

        {/* Continue where you left off */}
        <section className={card} aria-labelledby="h-continue">
          {active?.name ? (
            <>
              <h2 id="h-continue" className="text-lg font-semibold lh-28">{N.continueT}</h2>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-tint text-brand"><Icon name="folder_open" /></div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="truncate text-base font-semibold lh-24">{active.name}</p>
                  <p className="text-[13px] lh-20 text-ink-2">{digits(F.tinShort(fmtTin(active.tin ?? "")), lang)}</p>
                </div>
                {activeFile && <Badge tone={toneOf(activeFile.stage)}>{F.stages[activeFile.stage]}</Badge>}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <ButtonLink href={`/${lang}/S01`} icon="edit" trailingIcon="arrow_forward" className="w-full sm:w-auto">{N.continueBtn}</ButtonLink>
                <ButtonLink href={`/${lang}/documents`} variant="outline" icon="description" className="w-full sm:w-auto">{N.docsBtn}</ButtonLink>
              </div>
            </>
          ) : (
            <>
              <h2 id="h-continue" className="text-lg font-semibold lh-28">{N.noActiveT}</h2>
              <p className="text-sm lh-20 text-ink-2">{N.noActiveD}</p>
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={`/${lang}/files`} icon="folder_open">{N.chooseBtn}</ButtonLink>
                <ButtonLink href={`/${lang}/files#new`} variant="outline" icon="create_new_folder">{N.newBtn}</ButtonLink>
              </div>
            </>
          )}
        </section>

        {/* At a glance */}
        <section aria-labelledby="h-stats" className="flex flex-col gap-3">
          <h2 id="h-stats" className="text-lg font-semibold lh-28">{N.statsT}</h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {stats.map((s) => (
              <li key={s.key} className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-card p-3 shadow-xs md:flex-col md:items-start md:gap-2 md:p-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-tint text-brand md:size-auto md:bg-transparent"><Icon name={s.icon} /></span>
                <div className="flex min-w-0 flex-col md:gap-2">
                  <p className="text-xl font-semibold leading-7 text-ink md:text-2xl md:leading-8">{files ? digits(String(s.n), lang) : "–"}</p>
                  <p className="text-[13px] lh-20 text-ink-2">{N.stats[s.key]}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Recent files and quick actions: side by side on wide screens */}
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className={card} aria-labelledby="h-files">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-1 flex-col">
              <h2 id="h-files" className="text-lg font-semibold lh-28">{N.filesT}</h2>
              {recent.length > 0 && <p className="text-[13px] lh-20 text-ink-2">{N.recentD}</p>}
            </div>
            <Link href={`/${lang}/files`} className="inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
              {N.allFiles}<Icon name="arrow_forward" size={16} />
            </Link>
          </div>
          {loadErr && <Alert tone="error" role="alert">{N.fileError}</Alert>}
          {files === null && !loadErr && <p className="text-sm text-ink-2" role="status">{N.loading}</p>}
          {files && recent.length === 0 && <p className="text-sm lh-20 text-ink-2">{N.none}</p>}
          {recent.length > 0 && (
            <ul className="flex flex-col divide-y divide-line">
              {recent.map((f) => (
                <li key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0 sm:flex sm:flex-wrap sm:gap-3">
                  <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:flex-1">
                    <p className="truncate text-sm font-semibold lh-20">{f.profile.name}</p>
                    <p className="text-[13px] lh-20 text-ink-2">{digits(`${F.tinShort(fmtTin(f.profile.tin))} · ${N.updated(fmtDate(f.updatedAt, lang))}`, lang)}</p>
                  </div>
                  <Badge tone={toneOf(f.stage)} className="justify-self-start">{F.stages[f.stage]}</Badge>
                  <Button variant="outline" onClick={() => open(f)} className="justify-self-end">
                    {N.open}<span className="sr-only"> · {f.profile.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Quick actions */}
        <section aria-labelledby="h-quick" className="flex flex-col gap-3">
          <h2 id="h-quick" className="text-lg font-semibold lh-28">{N.quickT}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
            {[
              { href: "files#new", icon: "create_new_folder", label: N.quick.newFile },
              { href: "report#import", icon: "upload_file", label: N.quick.importLast },
              { href: "documents", icon: "description", label: N.quick.docs },
              { href: "account", icon: "lock", label: N.quick.account },
            ].map((q) => (
              <li key={q.href}>
                <Link href={`/${lang}/${q.href}`} className="flex h-14 items-center gap-3 rounded-[var(--radius-lg)] border border-line bg-card px-4 text-sm font-medium text-ink shadow-xs hover:border-brand hover:bg-brand-tint">
                  <Icon name={q.icon} className="text-brand" />
                  <span className="flex-1">{q.label}</span>
                  <Icon name="arrow_forward" size={18} className="text-ink-2" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
        </div>

        <Alert tone="info" title={N.reminderT}>{N.reminderD}</Alert>
      </>
    );
}
