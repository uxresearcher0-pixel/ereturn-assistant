"use client";
import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { AS } from "@/lib/account-i18n";
import { t } from "@/lib/i18n";
import type { Lang } from "@/lib/types";
import { LanguageToggle } from "./language-toggle";

const AL = {
  en: {
    headline: "Prepare your return here. File it yourself on NBR.",
    lead: "One question at a time, in English or Bangla, with a live preview of every portal field.",
    guest: "Continue without an account",
    never: "We never ask for your NBR password or one-time code.",
    lang: "Language",
  },
  bn: {
    headline: "এখানে রিটার্ন প্রস্তুত করুন। NBR-এ নিজেই দাখিল করুন।",
    lead: "একবারে একটি প্রশ্ন, বাংলা বা ইংরেজিতে, পোর্টালের প্রতিটি ঘরের লাইভ প্রিভিউসহ।",
    guest: "অ্যাকাউন্ট ছাড়াই চালিয়ে যান",
    never: "আমরা কখনো আপনার NBR পাসওয়ার্ড বা ওটিপি চাই না।",
    lang: "ভাষা",
  },
} as const;

/**
 * Full-page layout for signing in, creating an account, recovering and unlocking.
 * No top bar and no side panel: nothing here works until the person is signed in,
 * so the only ways out are the guest link and the language switch.
 */
export function AuthLayout({ lang, hrefFor, title, lead, children }: {
  lang: Lang; hrefFor: (l: Lang) => string; title: string; lead?: string; children: React.ReactNode;
}) {
  const S = t(lang);
  const A = AS[lang];
  const L = AL[lang];
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      {/* Brand panel: wide screens only, decorative context beside the form */}
      <aside aria-label={S.app} className="relative hidden flex-col justify-between gap-10 overflow-hidden bg-[#1e1b4b] p-10 text-white lg:flex xl:p-14">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:40px_40px]" />
        <div className="relative flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-[var(--radius-md)] bg-brand"><Icon name="receipt_long" /></span>
          <span className="flex flex-col">
            <span className="text-base font-semibold lh-24">{S.app}</span>
            <span className="text-[13px] lh-20 text-indigo-200">{S.tag}</span>
          </span>
        </div>
        <div className="relative flex max-w-md flex-col gap-4">
          <p className="text-[32px] font-semibold leading-[40px] tracking-tight">{L.headline}</p>
          <p className="text-base lh-24 text-indigo-100">{L.lead}</p>
          <ul className="mt-4 flex flex-col gap-4">
            {A.why.map((w) => (
              <li key={w.icon} className="flex items-start gap-3 text-sm lh-20 text-indigo-50">
                <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-md)] bg-white/10"><Icon name={w.icon} size={18} /></span>
                <span className="pt-1.5">{w.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative flex items-center gap-2 text-[13px] lh-20 text-indigo-200"><Icon name="lock" size={16} />{L.never}</p>
      </aside>

      <div className="flex min-w-0 flex-col bg-page">
        <header className="flex items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <span className="flex items-center gap-2 lg:invisible">
            <span className="flex size-8 items-center justify-center rounded-[var(--radius-md)] bg-brand text-white"><Icon name="receipt_long" /></span>
            <span className="text-sm font-semibold lh-20 max-[359px]:sr-only">{S.app}</span>
          </span>
          <LanguageToggle lang={lang} hrefFor={hrefFor} label={L.lang} />
        </header>
        <main className="flex flex-1 items-center justify-center px-4 pb-10 sm:px-8">
          <div className="flex w-full max-w-[440px] flex-col gap-6">
            <div className="flex flex-col gap-2">
              <h1 id="auth-title" className="text-2xl font-semibold lh-32">{title}</h1>
              {lead && <p className="text-[15px] lh-24 text-ink-2">{lead}</p>}
            </div>
            {children}
            <p className="flex items-start gap-2 text-[13px] lh-20 text-ink-2"><Icon name="lock" size={16} className="mt-0.5 shrink-0 text-brand" />{A.e2e}</p>
            <Link href={`/${lang}/S01`} className="inline-flex items-center gap-2 self-start text-sm font-medium text-brand hover:underline">
              <Icon name="arrow_back" size={16} />{L.guest}
            </Link>
          </div>
        </main>
      </div>
    </div>
  );
}
