"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Alert } from "@/components/ui/alert";
import { Icon } from "@/components/ui/icon";
import { TextField } from "@/components/ui/text-field";
import { digits } from "@/lib/format";
import { issues } from "@/lib/personalize";
import { DETAILS, DETAILS_ID, buildReturn } from "@/lib/report";
import { RS } from "@/lib/report-i18n";
import { useDraft } from "@/lib/store";
import type { Lang } from "@/lib/types";
import { DocView } from "./doc-view";
import { DownloadButtons } from "./downloads";
import { ImportReturn } from "./import-return";
import { ApprovalCard } from "./approval";
import { AppShell } from "./app-shell";

export function ReportView({ lang }: { lang: Lang }) {
  const R = RS[lang];
  const draft = useDraft();
  const { answers } = draft;
  const doc = useMemo(() => buildReturn(answers), [answers]);
  const open = issues(answers).length;
  const value = (i: number) => answers[DETAILS_ID]?.fields?.[i] ?? "";
  const card = "flex flex-col gap-5 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-sm sm:p-8";
  const field = (i: number) => {
    const d = DETAILS[i];
    return (
      <div key={i} className={"full" in d && d.full ? "sm:col-span-2" : undefined}>
        <TextField id={`rd-${i}`} label={d[lang]} value={value(i)} onChange={(v) => draft.setField(DETAILS_ID, i, v)} currency={!d.text}
          help={"help" in d ? d.help[lang] : undefined} />
      </div>
    );
  };

  return (
    <>
      <AppShell lang={lang} current="report" savedAt={draft.savedAt} hrefFor={(l) => `/${l}/report`}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
        <Link href={`/${lang}/V01`} className="inline-flex items-center gap-2 self-start text-[13px] font-medium text-brand hover:underline">
          <Icon name="arrow_back" size={16} />{R.back}
        </Link>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold lh-32">{R.title}</h1>
          <p className="text-[15px] lh-24 text-ink-2">{R.lead}</p>
        </div>
        {open > 0 && (
          <Alert tone="warn" title={digits(R.of(open), lang)}>
            <Link href={`/${lang}/V01`} className="font-medium text-brand underline underline-offset-2">{R.back}</Link>
          </Alert>
        )}

        <ImportReturn lang={lang} />

        <section aria-labelledby="det-h" className={card}>
          <div className="flex flex-col gap-1">
            <h2 id="det-h" className="text-lg font-semibold lh-28">{R.detailsT}</h2>
            <p className="text-sm lh-20 text-ink-2">{R.detailsD}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(field)}</div>
          <h3 className="pt-2 text-[15px] font-semibold">{R.wealthT}</h3>
          <div className="grid gap-4 sm:grid-cols-2">{[12, 13, 14].map(field)}</div>
          <p className="flex items-start gap-2 text-[13px] lh-20 text-ink-2"><Icon name="lock" size={16} className="mt-0.5" />{R.privacy}</p>
        </section>

        <section aria-labelledby="rdl-h" className={card}>
          <h2 id="rdl-h" className="text-lg font-semibold lh-28">{R.dlTitle}</h2>
          <DownloadButtons lang={lang} kinds={["full", "checklist", "workbook"]} />
        </section>

        <ApprovalCard lang={lang} />

        <section aria-labelledby="pv-h" className="flex flex-col gap-3">
          <h2 id="pv-h" className="text-lg font-semibold lh-28">{R.previewT}</h2>
          <DocView doc={doc} />
        </section>
      </main>
      </AppShell>
      <div role="status" aria-live="polite" className="sr-only">{draft.announcement}</div>
    </>
  );
}
