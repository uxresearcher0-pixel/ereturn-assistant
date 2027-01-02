"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { fmtTin } from "@/lib/files-i18n";
import { cn, digits } from "@/lib/format";
import { filingPeriodPending } from "@/lib/calc";
import { buildReturn } from "@/lib/report";
import { fetchReview, parseFragment, sendDecision, type Decision, type Snapshot } from "@/lib/review";
import { RV } from "@/lib/review-i18n";
import type { Lang } from "@/lib/types";
import { fmtDay } from "./approval";
import { DocView } from "./doc-view";
import { download } from "./downloads";
import { LanguageToggle } from "./language-toggle";

const field = "w-full rounded-[var(--radius-md)] border border-line-input bg-card px-3 text-sm text-ink shadow-xs focus-visible:border-brand focus-visible:shadow-ring focus-visible:outline-none";
const card = "flex flex-col gap-4 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-xs sm:p-8";

type State =
  | { k: "loading" }
  | { k: "error"; msg: string }
  | { k: "ready"; token: string; key: string; snap: Snapshot; expiresAt: string; decision: Decision | null; decidedAt: string | null; thanks?: Decision };

/** Taxpayer side: opens the encrypted draft from the link's #fragment, shows it read-only, and records approve / changes. */
export function ReviewView({ lang }: { lang: Lang }) {
  const T = RV[lang];
  const [st, setSt] = useState<State>({ k: "loading" });
  const [hash, setHash] = useState("");

  useEffect(() => {
    const h = window.location.hash;
    setHash(h);
    const f = parseFragment(h);
    if (!f) return setSt({ k: "error", msg: T.badLink });
    fetchReview(f.token, f.key)
      .then((r) => setSt({ k: "ready", token: f.token, key: f.key, snap: r.snapshot, expiresAt: r.expiresAt, decision: r.decision, decidedAt: r.decidedAt }))
      .catch((e: { code?: string }) => setSt({ k: "error", msg: e.code === "not_found" ? T.notFound : e.code === "bad_key" ? T.badLink : T.network }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pending = st.k === "ready" && filingPeriodPending(st.snap.answers);
  const doc = useMemo(() => (st.k === "ready" ? buildReturn(st.snap.answers) : null), [st]);

  return (
    <>
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-3 px-4 sm:px-8">
          <span className="flex items-center gap-2 text-[15px] font-semibold"><Icon name="receipt_long" className="text-brand" />e-Return Assistant</span>
          <LanguageToggle lang={lang} label={lang === "bn" ? "ভাষা" : "Language"} hrefFor={(l) => `/${l}/review${hash}`} />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 sm:p-8">
        <h1 className="text-2xl font-semibold lh-32">{T.pageTitle}</h1>
        {st.k === "loading" && <p role="status" className="text-sm text-ink-2">{T.loading}</p>}
        {st.k === "error" && <Alert tone="error" role="alert">{st.msg}</Alert>}
        {st.k === "ready" && doc && (
          <>
            <div className="flex flex-col gap-1">
              <p className="text-[15px] font-medium">{st.snap.name} · {digits(T.tinLine(fmtTin(st.snap.tin)), lang)}</p>
              <p className="text-[15px] lh-24 text-ink-2">{T.intro(fmtDay(st.snap.sentAt, lang))}</p>
              <p className="text-[13px] text-ink-2">{T.expires(fmtDay(st.expiresAt, lang))}</p>
            </div>
            {pending && <Alert role="alert" tone="warn">{lang === "en" ? "The filing window has changed. Ask the preparer to confirm the period and send a new draft before approval." : "দাখিলের সময়সীমা পরিবর্তিত হয়েছে। অনুমোদনের আগে প্রস্তুতকারীর কাছে নতুন খসড়া চেয়ে নিন।"}</Alert>}
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button variant="outline" icon="picture_as_pdf" disabled={pending} onClick={() => download(doc, "pdf")}>{T.downloadPdf}</Button>
              <Button variant="ghost" icon="print" disabled={pending} onClick={() => window.print()}>{T.print}</Button>
            </div>
            <DocView doc={doc} />
            {st.thanks ? (
              <Alert tone="success" role="status">{st.thanks === "approved" ? T.thanksApproved : T.thanksChanges}</Alert>
            ) : st.decision ? (
              <Alert tone="neutral">{T.answered(st.decision === "approved" ? T.approve : T.changes, fmtDay(st.decidedAt!, lang))}</Alert>
            ) : pending ? null : (
              <DecideForm lang={lang} onSend={async (d, note) => {
                await sendDecision(st.token, st.key, d, note);
                setSt({ ...st, decision: d, decidedAt: new Date().toISOString(), thanks: d });
              }} />
            )}
          </>
        )}
      </main>
    </>
  );
}

function DecideForm({ lang, onSend }: { lang: Lang; onSend: (d: Decision, note: { name: string; note: string }) => Promise<void> }) {
  const T = RV[lang];
  const [name, setName] = useState("");
  const [d, setD] = useState<Decision>("approved");
  const [ok, setOk] = useState(false);
  const [note, setNote] = useState("");
  const [errs, setErrs] = useState<{ name?: string; ok?: string; note?: string }>({});
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = { name: name.trim() ? undefined : T.errName, ok: d === "approved" && !ok ? T.errConfirm : undefined, note: d === "changes" && !note.trim() ? T.errNote : undefined };
    setErrs(next);
    if (next.name) return nameRef.current?.focus();
    if (next.ok) return okRef.current?.focus();
    if (next.note) return noteRef.current?.focus();
    setBusy(true);
    setFail(null);
    try {
      await onSend(d, { name: name.trim(), note: note.trim() });
    } catch (x) {
      const c = (x as { code?: string }).code;
      setFail(c === "already_decided" ? T.already_decided : c === "not_found" ? T.notFound : T.network);
      setBusy(false);
    }
  };
  const err = (id: string, m?: string) => m && <p id={id} className="flex items-center gap-1 text-[13px] font-medium text-err-ink"><Icon name="error" size={16} />{m}</p>;

  return (
    <form onSubmit={submit} noValidate className={cn(card, "print:hidden")} aria-labelledby="dec-h">
      <h2 id="dec-h" className="text-lg font-semibold lh-28">{T.decideTitle}</h2>
      {fail && <Alert tone="error" role="alert">{fail}</Alert>}
      <div className="flex flex-col gap-2">
        <label htmlFor="dec-name" className="text-sm font-medium lh-20">{T.yourName}</label>
        <input ref={nameRef} id="dec-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-invalid={Boolean(errs.name)} aria-describedby={errs.name ? "dec-name-e" : undefined} className={cn(field, "h-10")} />
        {err("dec-name-e", errs.name)}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium lh-20">{T.choice}</legend>
        {(["approved", "changes"] as Decision[]).map((v) => (
          <label key={v} className="flex items-center gap-3 rounded-[var(--radius-md)] border border-line p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-tint">
            <input type="radio" name="dec" value={v} checked={d === v} onChange={() => setD(v)} className="size-4 accent-[var(--color-brand)]" />
            {v === "approved" ? T.approve : T.changes}
          </label>
        ))}
      </fieldset>
      {d === "approved" && (
        <div className="flex flex-col gap-2">
          <label className="flex items-start gap-3 text-sm lh-20">
            <input ref={okRef} type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} aria-invalid={Boolean(errs.ok)} aria-describedby={errs.ok ? "dec-ok-e" : undefined} className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand)]" />
            {T.confirm}
          </label>
          {err("dec-ok-e", errs.ok)}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor="dec-note" className="text-sm font-medium lh-20">{d === "changes" ? T.note : T.noteOptional}</label>
        <textarea ref={noteRef} id="dec-note" rows={4} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={Boolean(errs.note)} aria-describedby={errs.note ? "dec-note-e" : undefined} className={cn(field, "py-2")} />
        {err("dec-note-e", errs.note)}
      </div>
      <Button type="submit" icon="send" className="self-start" disabled={busy}>{busy ? T.sending : T.send}</Button>
    </form>
  );
}
