import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { Progress } from "@/components/ui/progress";
import { cn, digits } from "@/lib/format";
import { STEP_START } from "@/lib/flow";
import { STEP_ICONS, t } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

type Props = { lang: Lang; step: number; q?: [number, number]; position: number; total: number };

export function StepNav({ lang, step, q, position, total }: Props) {
  const S = t(lang);
  const pct = (position / total) * 100;
  return (
    <aside className="hidden w-64 shrink-0 flex-col gap-1 border-r border-line bg-card px-4 py-6 lg:flex">
      <nav aria-label={S.stepsNav} className="flex flex-col gap-1">
        <p className="px-3 pb-2 text-xs font-medium lh-16 text-ink-2">{S.stepsT}</p>
        <ol className="flex flex-col gap-1">
          {S.steps.map((label, i) => {
            const state = i < step ? "done" : i === step ? "current" : "upcoming";
            return (
              <li key={i}>
                <Link
                  href={`/${lang}/${STEP_START[i]}`}
                  aria-current={state === "current" ? "step" : undefined}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-[var(--radius-md)] px-3 text-sm lh-20 transition-colors",
                    state === "current" ? "bg-brand-tint font-semibold text-brand" : "font-medium hover:bg-subtle",
                    state === "done" && "text-ink",
                    state === "upcoming" && "text-ink-2"
                  )}
                >
                  <Icon name={state === "done" ? "check_circle" : STEP_ICONS[i]} className={state === "done" ? "text-ok" : undefined} />
                  <span className="flex-1 truncate">{label}</span>
                  {state === "done" && <span className="sr-only">{lang === "en" ? "(completed)" : "(সম্পন্ন)"}</span>}
                  {state === "current" && q && <span className="text-xs font-medium lh-16">{digits(`${q[0]}/${q[1]}`, lang)}</span>}
                </Link>
              </li>
            );
          })}
        </ol>
      </nav>
      <div className="flex-1" />
      <div className="flex flex-col gap-2 rounded-[var(--radius-lg)] bg-subtle p-4">
        <div className="flex items-center">
          <p className="flex-1 text-[13px] font-medium lh-20 text-ink">{S.prog}</p>
          <p className="text-[13px] font-semibold lh-20 text-ink">{digits(`${Math.round(pct)}%`, lang)}</p>
        </div>
        <Progress value={pct} height={6} label={S.prog} />
        <p className="text-xs lh-16 text-ink-2">{digits(S.scr(position, total), lang)}</p>
      </div>
    </aside>
  );
}

/** Compact step indicator shown instead of the sidebar on narrow screens. */
export function MobileSteps({ lang, step }: { lang: Lang; step: number }) {
  const S = t(lang);
  return (
    <nav aria-label={lang === "en" ? "Return steps, compact" : "রিটার্নের ধাপ, সংক্ষিপ্ত"} className="lg:hidden">
      <ol className="flex flex-wrap gap-2">
        {S.steps.map((label, i) => (
          <li key={i}>
            <Link
              href={`/${lang}/${STEP_START[i]}`}
              aria-current={i === step ? "step" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-line px-3 text-[13px] font-medium",
                i === step ? "bg-brand-tint text-brand" : i < step ? "text-ink" : "text-ink-2"
              )}
            >
              <Icon name={i < step ? "check_circle" : STEP_ICONS[i]} size={16} className={i < step ? "text-ok" : undefined} />
              {label}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
