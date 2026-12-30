"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/ui/icon";
import { useActiveFile } from "@/lib/active-file";
import { FS, fmtTin } from "@/lib/files-i18n";
import { cn, digits } from "@/lib/format";
import { NAV_ITEMS, NS, type NavKey } from "@/lib/nav-i18n";
import type { Lang } from "@/lib/types";
import { useVault } from "@/lib/vault";

/** Main navigation: the same list in the persistent side panel and in the mobile/flow drawer. */
export function SideNavList({ lang, current, idPrefix = "nav", onNavigate }: { lang: Lang; current?: NavKey; idPrefix?: string; onNavigate?: () => void }) {
  const N = NS[lang];
  const v = useVault();
  const { file } = useActiveFile();
  const F = FS[lang];
  return (
    <div className="flex h-full flex-col gap-4">
      <nav aria-label={N.nav} id={`${idPrefix}-list`}>
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map((it) => {
            const on = it.key === current;
            return (
              <li key={it.key}>
                <Link
                  href={`/${lang}/${it.href}`}
                  onClick={onNavigate}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-[var(--radius-md)] px-3 text-sm lh-20 transition-colors",
                    on ? "bg-brand-tint font-semibold text-brand" : "font-medium text-ink hover:bg-subtle"
                  )}
                >
                  <Icon name={it.icon} />
                  <span className="flex-1 truncate">{N.items[it.key]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="flex-1" />
      {v.status === "unlocked" ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-subtle p-4">
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium lh-16 text-ink-2">{N.openFile}</p>
            {file?.name ? (
              <>
                <p className="truncate text-sm font-semibold lh-20 text-ink">{file.name}</p>
                <p className="text-xs lh-16 text-ink-2">{digits(F.tinShort(fmtTin(file.tin ?? "")), lang)}</p>
              </>
            ) : (
              <Link href={`/${lang}/files`} onClick={onNavigate} className="text-sm font-medium lh-20 text-brand underline">{N.chooseFile}</Link>
            )}
          </div>
          <div className="flex items-center gap-2 border-t border-line pt-3">
            <p className="min-w-0 flex-1 truncate text-xs lh-16 text-ink-2">{v.email}</p>
            <button
              type="button"
              onClick={() => { onNavigate?.(); void v.signOut(); }}
              className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-sm)] px-2 text-[13px] font-medium text-ink hover:bg-card"
            >
              <Icon name="logout" size={16} />
              {N.signOut}
            </button>
          </div>
        </div>
      ) : v.status === "signedOut" || v.status === "locked" ? (
        <div className="flex flex-col gap-2 rounded-[var(--radius-lg)] bg-subtle p-4">
          <p className="text-xs lh-16 text-ink-2">{v.status === "locked" ? NS[lang].lockedD : N.signedOutNote}</p>
          <Link href={`/${lang}/account`} onClick={onNavigate} className="inline-flex items-center gap-1 text-[13px] font-medium text-brand underline">
            <Icon name={v.status === "locked" ? "lock_open" : "login"} size={16} />
            {v.status === "locked" ? N.unlock : N.signIn}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** Persistent panel on wide screens (account-area pages). */
export function SidePanel({ lang, current }: { lang: Lang; current?: NavKey }) {
  return (
    // The outer column runs the full page height (background and border); the list inside stays in view while scrolling.
    <aside className="hidden w-64 shrink-0 border-r border-line bg-card lg:block">
      <div className="sticky top-16 h-[calc(100vh-64px)] px-4 py-6">
        <SideNavList lang={lang} current={current} idPrefix="panel" />
      </div>
    </aside>
  );
}

/** Menu button + drawer. `always`: shown at every width (the question flow, where the step list owns the sidebar). */
export function NavDrawer({ lang, current, always }: { lang: Lang; current?: NavKey; always?: boolean }) {
  const N = NS[lang];
  const ref = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  useEffect(() => { ref.current?.close(); }, [path]);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => ref.current?.showModal()}
        className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-ink hover:bg-subtle", !always && "lg:hidden")}
      >
        <Icon name="menu" />
        <span className="sr-only">{N.menu}</span>
      </button>
      <dialog
        ref={ref}
        aria-label={N.menu}
        onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
        className="m-0 h-full max-h-none w-72 max-w-[85vw] border-r border-line bg-card p-0 shadow-lg backdrop:bg-black/40"
      >
        <div className="flex h-full flex-col gap-4 px-4 py-4">
          <div className="flex items-center gap-2">
            <p className="flex-1 px-3 text-xs font-medium lh-16 text-ink-2">{N.menu}</p>
            <button type="button" onClick={() => ref.current?.close()} className="inline-flex size-9 items-center justify-center rounded-[var(--radius-md)] text-ink hover:bg-subtle">
              <Icon name="close" />
              <span className="sr-only">{N.close}</span>
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <SideNavList lang={lang} current={current} idPrefix="drawer" onNavigate={() => ref.current?.close()} />
          </div>
        </div>
      </dialog>
    </>
  );
}
