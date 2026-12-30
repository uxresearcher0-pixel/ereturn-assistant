"use client";
import type { NavKey } from "@/lib/nav-i18n";
import type { Lang } from "@/lib/types";
import { SidePanel } from "./side-nav";
import { SyncBanner, TopBar } from "./top-bar";

/** Top bar + persistent side panel (wide screens) for the account-area pages. The page supplies its own <main>. */
export function AppShell({ lang, current, savedAt, hrefFor, children }: {
  lang: Lang; current: NavKey; savedAt: string | null; hrefFor: (l: Lang) => string; children: React.ReactNode;
}) {
  return (
    <>
      <TopBar lang={lang} savedAt={savedAt} hrefFor={hrefFor} current={current} panel />
      <div className="flex min-h-[calc(100vh-64px)]">
        <SidePanel lang={lang} current={current} />
        <div className="flex min-w-0 flex-1 flex-col"><SyncBanner lang={lang} inset />{children}</div>
      </div>
    </>
  );
}
