"use client";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useActiveFile } from "@/lib/active-file";
import { getScreen } from "@/lib/content";
import { fieldValue } from "@/lib/calc";
import { fmtTin } from "@/lib/files-i18n";
import { digits, formatAmount } from "@/lib/format";
import { IS } from "@/lib/import-i18n";
import { parseReturn, previousYear, type Parsed, type Suggestion } from "@/lib/nbr-import";
import { DETAILS, DETAILS_ID } from "@/lib/report";
import { useDraft } from "@/lib/store";
import type { Lang } from "@/lib/types";
import { ASSESSMENT_YEAR } from "@/lib/vault";

type Row = Suggestion & { use: boolean; current: string; same: boolean };
const AMOUNT_KEYS = new Set(["netWealth", "instLoans", "otherLiab"]);
const norm = (s: string) => s.replace(/[\s,]/g, "").toLowerCase();

export function ImportReturn({ lang }: { lang: Lang }) {
  const I = IS[lang];
  const draft = useDraft();
  const { file } = useActiveFile();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [done, setDone] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (parsed) resultRef.current?.focus();
  }, [parsed]);

  // A return chosen on the documents page ("Import values from this return") arrives here in memory.
  useEffect(() => {
    if (!draft.loaded) return;
    import("@/lib/doc-prep").then(({ takePendingImport }) => {
      const f = takePendingImport();
      if (f) {
        document.getElementById("import")?.scrollIntoView();
        onFile(f);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.loaded]);

  const label = (s: Suggestion) =>
    s.target.screen === DETAILS_ID ? DETAILS[s.target.field][lang] : s.key === "employer" ? I.employer : I.designation;
  const currentOf = (s: Suggestion) => {
    if (s.target.screen === DETAILS_ID) return draft.answers[DETAILS_ID]?.fields?.[s.target.field] ?? "";
    const scr = getScreen(s.target.screen);
    // Only what the user typed counts as "current"; demo placeholders don't.
    return draft.answers[s.target.screen]?.fields?.[s.target.field] !== undefined && scr ? fieldValue(scr, "en", s.target.field, draft.answers) : "";
  };

  const onFile = async (f: File | undefined) => {
    setError(null);
    setParsed(null);
    setDone("");
    if (!f) return;
    setBusy(true);
    try {
      const { pdfLines } = await import("@/lib/pdf-text");
      const lines = await pdfLines(await f.arrayBuffer());
      const p = parseReturn(lines);
      if (!p.textFound) return setError(I.noText);
      if (!p.ay && p.suggestions.length < 3) return setError(I.notReturn);
      const tinMismatch = Boolean(file?.tin && p.tin && file.tin !== p.tin);
      setRows(
        p.suggestions.map((s) => {
          const value = AMOUNT_KEYS.has(s.key) ? formatAmount(Number(s.value)) : s.value;
          const current = currentOf(s);
          const same = current !== "" && norm(current) === norm(value);
          return { ...s, value, current, same, use: !tinMismatch && !same && current === "" };
        })
      );
      setParsed(p);
    } catch {
      setError(I.failed);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = ""; // the PDF itself isn't kept anywhere
    }
  };

  const chosen = rows.filter((r) => r.use && !r.same);
  const apply = () => {
    for (const r of chosen) draft.setField(r.target.screen, r.target.field, r.value);
    setDone(I.applied(chosen.length));
    setParsed(null);
    setRows([]);
  };

  const want = previousYear(ASSESSMENT_YEAR);
  const warnings: { tone: "warn" | "error"; text: string }[] = [];
  if (parsed) {
    if (file?.tin && parsed.tin && file.tin !== parsed.tin) warnings.push({ tone: "error", text: digits(I.otherTin(fmtTin(parsed.tin), fmtTin(file.tin)), lang) });
    if (parsed.tinsSeen.length > 1) warnings.push({ tone: "warn", text: I.manyTins });
    if (parsed.ay && parsed.ay !== want) warnings.push({ tone: "warn", text: digits(I.wrongYear(parsed.ay.replace("-", "–"), want.replace("-", "–")), lang) });
  }

  return (
    <section id="import" aria-labelledby="imp-h" className="flex flex-col gap-5 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-sm sm:p-8">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-tint text-brand"><Icon name="upload_file" /></div>
        <div className="flex flex-col gap-1">
          <h2 id="imp-h" className="text-lg font-semibold lh-28">{I.title}</h2>
          <p className="text-sm lh-20 text-ink-2">{I.lead}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="imp-file" className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-line bg-card px-4 text-sm font-medium text-ink shadow-xs focus-within:shadow-ring hover:bg-subtle">
          <Icon name="picture_as_pdf" size={18} />{I.choose}
          <input ref={inputRef} id="imp-file" type="file" accept="application/pdf,.pdf" className="sr-only" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        {busy && <p role="status" className="text-sm text-ink-2">{I.reading}</p>}
      </div>

      {error && <Alert tone="error" role="alert">{error}</Alert>}
      {done && <Alert tone="success" role="status">{digits(done, lang)}</Alert>}

      {parsed && (
        <div className="flex flex-col gap-4">
          <h3 ref={resultRef} tabIndex={-1} className="text-[15px] font-semibold lh-24 outline-none">
            {digits(parsed.ay ? I.found(rows.length, parsed.ay.replace("-", "–")) : I.foundNoAy(rows.length), lang)}
          </h3>
          {warnings.map((w, i) => <Alert key={i} tone={w.tone} role={w.tone === "error" ? "alert" : undefined}>{w.text}</Alert>)}
          <ul className="flex flex-col divide-y divide-line rounded-[var(--radius-lg)] border border-line">
            {rows.map((r, i) => {
              const id = `imp-${r.key}`;
              return (
                <li key={r.key} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:gap-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <input id={`${id}-use`} type="checkbox" checked={r.use && !r.same} disabled={r.same}
                      onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, use: e.target.checked } : x)))}
                      className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand)]" />
                    <div className="flex min-w-0 flex-col gap-1">
                      <label htmlFor={`${id}-use`} className="text-sm font-medium lh-20">{label(r)}</label>
                      <p className="text-[13px] lh-20 text-ink-2">
                        {digits(I.page(r.page), lang)}{r.kind === "carry" ? ` · ${I.carry}` : r.kind === "check" ? ` · ${I.check}` : ""}
                      </p>
                      {r.same ? (
                        <p className="flex items-center gap-1 text-[13px] text-ok"><Icon name="check_circle" size={16} />{I.same}</p>
                      ) : r.current ? (
                        <p className="flex items-start gap-1 text-[13px] lh-20 text-warn"><Icon name="warning" size={16} className="mt-0.5" /><span>{I.differs(r.current)}</span></p>
                      ) : null}
                    </div>
                  </div>
                  <input aria-label={I.valueFor(label(r))} value={r.value} disabled={r.same}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, value: e.target.value, use: true } : x)))}
                    className="h-10 w-full rounded-[var(--radius-md)] border border-line-input bg-card px-3 text-sm text-ink shadow-xs focus-visible:border-brand focus-visible:shadow-ring focus-visible:outline-none disabled:opacity-60 sm:w-72" />
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button icon="done_all" disabled={!chosen.length} onClick={apply}>{digits(I.apply(chosen.length), lang)}</Button>
            <Button variant="ghost" onClick={() => { setParsed(null); setRows([]); }}>{I.cancel}</Button>
          </div>
        </div>
      )}
    </section>
  );
}
