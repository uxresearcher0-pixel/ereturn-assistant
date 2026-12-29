"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { digits } from "@/lib/format";
import { RS } from "@/lib/report-i18n";
import { buildChecklist, buildReturn, type Doc } from "@/lib/report";
import { useDraft } from "@/lib/store";
import type { Lang } from "@/lib/types";

type Kind = "checklist" | "full";
type Fmt = "docx" | "pdf";

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function download(doc: Doc, fmt: Fmt) {
  const blob = fmt === "docx" ? await (await import("@/lib/export-docx")).toDocx(doc) : (await import("@/lib/export-pdf")).toPdf(doc);
  const name = `${doc.file}.${fmt}`;
  save(blob, name);
  return name;
}

/** Four download buttons: checklist and full return, each as Word or PDF. */
export function DownloadButtons({ lang, kinds = ["checklist", "full"] }: { lang: Lang; kinds?: Kind[] }) {
  const R = RS[lang];
  const { answers, announce } = useDraft();
  const [busy, setBusy] = useState<string | null>(null);
  const go = async (kind: Kind, fmt: Fmt) => {
    setBusy(`${kind}-${fmt}`);
    try {
      // Bangla needs text shaping that built-in PDF fonts lack, so PDFs are in English like the NBR forms.
      const doc = kind === "full" ? buildReturn(answers) : buildChecklist(answers, fmt === "pdf" ? "en" : lang);
      announce(R.done(await download(doc, fmt)));
    } catch {
      announce(R.failed);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      {kinds.map((k) => (
        <div key={k} className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line p-4">
          <div className="flex min-w-0 flex-1 gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-tint text-brand">
              <Icon name={k === "full" ? "description" : "checklist"} size={20} />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 className="text-sm font-semibold lh-20">{k === "full" ? R.full : R.checklist}</h3>
              <p className="text-[13px] lh-20 text-ink-2">{k === "full" ? R.fullD : R.checklistD}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 sm:pl-12">
            {(["docx", "pdf"] as Fmt[]).map((fmt) => (
              <Button key={fmt} variant="outline" icon={busy === `${k}-${fmt}` ? "sync" : "download"} disabled={busy !== null} onClick={() => go(k, fmt)}>
                {busy === `${k}-${fmt}` ? R.working : fmt === "docx" ? R.word : R.pdf}
                <span className="sr-only"> · {k === "full" ? R.full : R.checklist}</span>
              </Button>
            ))}
          </div>
        </div>
      ))}
      {lang === "bn" && <p className="text-[13px] lh-20 text-ink-2">{R.pdfEn}</p>}
    </div>
  );
}

/** Review screen card. */
export function Downloads({ lang }: { lang: Lang }) {
  const R = RS[lang];
  return (
    <section aria-labelledby="dl-h" className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-sm sm:p-8">
      <div className="flex flex-col gap-1">
        <h2 id="dl-h" className="text-lg font-semibold lh-28">{R.dlTitle}</h2>
        <p className="text-sm lh-20 text-ink-2">{R.dlLead}</p>
      </div>
      <DownloadButtons lang={lang} />
      <Link href={`/${lang}/report`} className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-brand hover:underline">
        {digits(R.preview, lang)}<Icon name="arrow_forward" size={16} />
      </Link>
    </section>
  );
}
