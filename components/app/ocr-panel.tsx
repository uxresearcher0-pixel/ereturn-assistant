"use client";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { fieldsOf } from "@/lib/calc";
import { getScreen } from "@/lib/content";
import { cn, digits } from "@/lib/format";
import type { OcrResult } from "@/lib/ocr";
import { OS } from "@/lib/ocr-i18n";
import { amountOf, OCR_TARGETS, suggest, type OcrTarget, type OcrWord } from "@/lib/ocr-suggest";
import { useDraft } from "@/lib/store";
import type { Lang } from "@/lib/types";

type Row = OcrTarget & { label: string; value: string; use: boolean; from?: string; page?: number; current: string };
const input = "h-10 w-full rounded-[var(--radius-md)] border border-line-input bg-card px-3 text-sm text-ink shadow-xs focus-visible:border-brand focus-visible:shadow-ring focus-visible:outline-none";

export const canRead = (category: string) => category in OCR_TARGETS;

/** Point-and-pick reader: suggested values from the document, each one checked, picked or typed by the user. */
export function OcrPanel({ lang, name, category, type, getBlob, onClose }: { lang: Lang; name: string; category: string; type: string; getBlob: () => Promise<Blob>; onClose: () => void }) {
  const T = OS[lang];
  const draft = useDraft();
  const [res, setRes] = useState<OcrResult | null>(null);
  const [state, setState] = useState<"reading" | "done" | "failed">("reading");
  const [progress, setProgress] = useState<number | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [picking, setPicking] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const headRef = useRef<HTMLHeadingElement>(null);

  const label = (t: OcrTarget) => fieldsOf(getScreen(t.screen)![lang])[t.field]?.l ?? t.key;
  const current = (t: OcrTarget) => draft.answers[t.screen]?.fields?.[t.field] ?? "";
  const blank = () => (OCR_TARGETS[category] ?? []).map((t) => ({ ...t, label: label(t), value: "", use: false, current: current(t) }));

  useEffect(() => {
    headRef.current?.focus();
    let alive = true;
    (async () => {
      try {
        const { readDocument } = await import("@/lib/ocr");
        const r = await readDocument(await getBlob(), type, (p) => alive && setProgress(Math.round(p * 100)));
        if (!alive) return;
        const sug = suggest(category, r.lines);
        setRows(blank().map((row) => {
          const s = sug.find((x) => x.key === row.key);
          return s ? { ...row, value: s.value, from: s.from, page: s.page, use: !row.current || row.current === s.value } : row;
        }));
        setRes(r);
        setState(r.lines.length ? "done" : "failed");
      } catch {
        if (!alive) return;
        setRows(blank());
        setState("failed");
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const take = (i: number, text: string) => {
    const r = rows[i];
    const v = r.amount ? amountOf(text) : text.trim();
    if (!v) return;
    set(i, { value: r.amount || !r.value || picking === null ? v : `${r.value} ${v}`, use: true, from: undefined });
    if (r.amount) setPicking(null);
  };
  const clickWord = (w: OcrWord, page: number) => {
    if (picking === null) return;
    const line = res?.lines.find((l) => l.page === page && l.words.includes(w));
    const r = rows[picking];
    // For an amount, a number split into pieces ("6,00", ",000") is joined from the clicked word to the line's end.
    take(picking, r.amount && !amountOf(w.text) && line ? line.words.slice(line.words.indexOf(w)).map((x) => x.text).join("") : w.text);
  };
  const chosen = rows.filter((r) => r.use && r.value.trim());
  const apply = () => {
    for (const r of chosen) draft.setField(r.screen, r.field, r.value.trim());
    setStatus("");
    requestAnimationFrame(() => setStatus(T.applied(chosen.length)));
    setRows((rs) => rs.map((r) => ({ ...r, current: r.use && r.value.trim() ? r.value.trim() : r.current })));
  };

  return (
    <section aria-labelledby="ocr-h" className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-brand bg-card p-5 shadow-sm sm:p-6">
      <div className="flex items-start gap-3">
        <h2 id="ocr-h" ref={headRef} tabIndex={-1} className="min-w-0 flex-1 text-base font-semibold lh-24 outline-none">{T.title(name)}</h2>
        <Button variant="ghost" icon="close" onClick={onClose}>{T.close}</Button>
      </div>
      <p className="text-sm lh-20 text-ink-2">{T.lead}</p>
      {state === "reading" && <p role="status" className="text-sm text-ink-2">{progress === null ? T.loadingEngine : digits(T.progress(progress), lang)}</p>}
      {state === "failed" && <Alert tone="warn" role="alert">{T.failed}</Alert>}
      {state === "done" && res && (
        <Alert tone={res.method === "text" ? "info" : "warn"}>{res.method === "text" ? T.exact : digits(T.ocrNote(Math.round(res.confidence)), lang)}</Alert>
      )}
      {state === "done" && rows.every((r) => !r.value) && <Alert tone="neutral">{T.none}</Alert>}

      {state !== "reading" && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <ul className="flex flex-col divide-y divide-line rounded-[var(--radius-lg)] border border-line">
              {rows.map((r, i) => (
                <li key={r.key} className={cn("flex flex-col gap-2 p-3", picking === i && "bg-brand-tint")}>
                  <div className="flex items-start gap-2">
                    <input id={`ocr-${r.key}`} type="checkbox" checked={r.use} onChange={(e) => set(i, { use: e.target.checked })} aria-label={T.use(r.label)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand)]" />
                    <label htmlFor={`ocr-v-${r.key}`} className="text-sm font-medium lh-20">{r.label}</label>
                  </div>
                  <div className="flex gap-2">
                    <input id={`ocr-v-${r.key}`} value={r.value} inputMode={r.amount ? "numeric" : undefined} aria-label={T.valueFor(r.label)}
                      onChange={(e) => set(i, { value: e.target.value, use: true, from: undefined })} className={input} />
                    {res && res.lines.length > 0 && (
                      <Button variant={picking === i ? "primary" : "outline"} icon="ads_click" aria-pressed={picking === i} title={T.pick} className="shrink-0 px-3" onClick={() => setPicking(picking === i ? null : i)}>
                        <span className="sr-only">{T.pick} · {r.label}</span>
                      </Button>
                    )}
                  </div>
                  {r.from && <p className="text-[13px] lh-20 text-ink-2">{digits(T.found(r.from, r.page ?? 1), lang)}</p>}
                  {r.current && r.current !== r.value && <p className="text-[13px] lh-20 text-warn">{T.now(r.current)}</p>}
                </li>
              ))}
            </ul>
            {picking !== null && res && (
              <div className="flex flex-col gap-2 rounded-[var(--radius-lg)] bg-brand-tint p-3">
                <p className="text-[13px] font-medium lh-20 text-brand" role="status">{T.pickHint(rows[picking].label)}</p>
                <label htmlFor="ocr-line" className="text-sm font-medium lh-20">{T.lineFor(rows[picking].label)}</label>
                <select id="ocr-line" value="" onChange={(e) => { if (e.target.value) { const l = res.lines[Number(e.target.value)]; take(picking, rows[picking].amount ? l.text : l.text); } }} className={input}>
                  <option value="">{T.lineNone}</option>
                  {res.lines.map((l, j) => <option key={j} value={j}>{l.text.slice(0, 90)}</option>)}
                </select>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button icon="done_all" disabled={!chosen.length} onClick={apply}>{digits(T.apply(chosen.length), lang)}</Button>
            </div>
          </div>
          {res && (
            <div role="region" aria-label={name} tabIndex={0} className="flex max-h-[80vh] flex-col gap-3 overflow-auto rounded-[var(--radius-lg)] border border-line bg-subtle p-2 focus-visible:shadow-ring focus-visible:outline-none">
              {res.pages.map((p, pi) => (
                <div key={pi} className="relative w-full" style={{ aspectRatio: `${p.width} / ${p.height}` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={T.pageAlt(pi + 1, name)} className="absolute inset-0 size-full rounded-[var(--radius-sm)] bg-white" />
                  {picking !== null && p.words.map((w, wi) => (
                    <button key={wi} type="button" tabIndex={-1} aria-hidden title={w.text} onClick={() => clickWord(w, pi + 1)}
                      className="absolute rounded-[2px] border border-brand/40 bg-brand/10 hover:bg-brand/30"
                      style={{ left: `${(w.x0 / p.width) * 100}%`, top: `${(w.y0 / p.height) * 100}%`, width: `${((w.x1 - w.x0) / p.width) * 100}%`, height: `${((w.y1 - w.y0) / p.height) * 100}%` }} />
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <p role="status" aria-live="polite" className="sr-only">{status}</p>
    </section>
  );
}
