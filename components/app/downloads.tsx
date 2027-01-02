"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { filingPeriodPending } from "@/lib/calc";
import { digits } from "@/lib/format";
import { RS } from "@/lib/report-i18n";
import { AY, buildChecklist, buildReturn, type Doc } from "@/lib/report";
import { useDraft } from "@/lib/store";
import type { Lang } from "@/lib/types";

type Kind = "checklist" | "full" | "workbook";
type Fmt = "docx" | "pdf" | "xlsx";

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function render(doc: Doc, fmt: "docx" | "pdf") {
  return fmt === "docx" ? (await import("@/lib/export-docx")).toDocx(doc) : (await import("@/lib/export-pdf")).toPdf(doc);
}

export async function download(doc: Doc, fmt: "docx" | "pdf") {
  const name = `${doc.file}.${fmt}`;
  save(await render(doc, fmt), name);
  return name;
}

async function workbook(answers: Parameters<typeof buildReturn>[0]) {
  return (await import("@/lib/export-xlsx")).toXlsx(answers);
}
const WORKBOOK = `ereturn-tax-workbook-AY${AY}.xlsx`;

/** All five files in one archive. */
async function downloadZip(answers: Parameters<typeof buildReturn>[0], lang: Lang) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const full = buildReturn(answers);
  const files: [Doc, Fmt][] = [[full, "docx"], [full, "pdf"], [buildChecklist(answers, lang), "docx"], [buildChecklist(answers, "en"), "pdf"]];
  for (const [doc, fmt] of files) zip.file(`${doc.file}.${fmt}`, await render(doc, fmt as "docx" | "pdf"));
  zip.file(WORKBOOK, await workbook(answers));
  const name = `ereturn-AY${AY}.zip`;
  save(await zip.generateAsync({ type: "blob", compression: "DEFLATE" }), name);
  return name;
}

/** Download buttons: checklist and full return as Word or PDF, and the Excel tax workbook. */
export function DownloadButtons({ lang, kinds = ["checklist", "full", "workbook"] }: { lang: Lang; kinds?: Kind[] }) {
  const R = RS[lang];
  const { answers, announce } = useDraft();
  const [busy, setBusy] = useState<string | null>(null);
  const pending = filingPeriodPending(answers);
  const zipAll = async () => {
    if (pending) return;
    setBusy("zip");
    try {
      announce(R.done(await downloadZip(answers, lang)));
    } catch {
      announce(R.failed);
    } finally {
      setBusy(null);
    }
  };
  const go = async (kind: Kind, fmt: Fmt) => {
    if (pending) return;
    setBusy(`${kind}-${fmt}`);
    try {
      if (kind === "workbook") {
        save(await workbook(answers), WORKBOOK);
        announce(R.done(WORKBOOK));
        return;
      }
      // Bangla needs text shaping that built-in PDF fonts lack, so PDFs are in English like the NBR forms.
      const doc = kind === "full" ? buildReturn(answers) : buildChecklist(answers, fmt === "pdf" ? "en" : lang);
      announce(R.done(await download(doc, fmt as "docx" | "pdf")));
    } catch {
      announce(R.failed);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      {pending && <p role="status">{lang === "en" ? "Confirm your filing period before downloading." : "ডাউনলোডের আগে দাখিলের সময় নিশ্চিত করুন।"} <Link href={`/${lang}/T00`} className="underline">{lang === "en" ? "Update filing period" : "দাখিলের সময় হালনাগাদ করুন"}</Link></p>}
      {kinds.map((k) => {
        const title = k === "full" ? R.full : k === "workbook" ? R.workbook : R.checklist;
        const fmts: Fmt[] = k === "workbook" ? ["xlsx"] : ["docx", "pdf"];
        return (
        <div key={k} className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line p-4">
          <div className="flex min-w-0 flex-1 gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-tint text-brand">
              <Icon name={k === "full" ? "description" : k === "workbook" ? "calculate" : "checklist"} size={20} />
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <h3 className="text-sm font-semibold lh-20">{title}</h3>
              <p className="text-[13px] lh-20 text-ink-2">{k === "full" ? R.fullD : k === "workbook" ? R.workbookD : R.checklistD}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 sm:pl-12">
            {fmts.map((fmt) => (
              <Button key={fmt} variant="outline" icon={busy === `${k}-${fmt}` ? "sync" : "download"} disabled={busy !== null || pending} onClick={() => go(k, fmt)}>
                {busy === `${k}-${fmt}` ? R.working : fmt === "docx" ? R.word : fmt === "xlsx" ? R.xlsx : R.pdf}
                <span className="sr-only"> · {title}</span>
              </Button>
            ))}
          </div>
        </div>
        );
      })}
      <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-brand-border bg-brand-tint p-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="text-sm font-semibold lh-20">{R.zip}</h3>
          <p className="text-[13px] lh-20 text-ink-2">{R.zipD}</p>
        </div>
        <Button icon={busy === "zip" ? "sync" : "folder_zip"} disabled={busy !== null || pending} onClick={zipAll}>
          {busy === "zip" ? R.working : R.zipBtn}
        </Button>
      </div>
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
      <Link href={`/${lang}/report`} className="inline-flex items-center gap-2 self-start text-sm font-medium text-brand hover:underline">
        {digits(R.preview, lang)}<Icon name="arrow_forward" size={16} />
      </Link>
    </section>
  );
}
