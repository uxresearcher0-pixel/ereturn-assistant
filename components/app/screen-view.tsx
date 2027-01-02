"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Progress } from "@/components/ui/progress";
import { computePreview, defaultOptions, fieldValue, filingPeriodPending } from "@/lib/calc";
import { SCREENS, getScreen } from "@/lib/content";
import { NBR_GUIDANCE, NBR_PORTAL, REVIEW_EDIT_TARGETS, STEP_START, indexOf, nextId, prevId } from "@/lib/flow";
import { digits, parseAmount } from "@/lib/format";
import { t } from "@/lib/i18n";
import { issues, personalize } from "@/lib/personalize";
import { Downloads } from "./downloads";
import { useDraft } from "@/lib/store";
import { useSync } from "./cloud-sync";
import type { FieldsBlock, Lang, OptionBlock } from "@/lib/types";
import { DataTable, FieldGrid, Note, OptionList, SelectView, Summary } from "./blocks";
import { LivePreview } from "./live-preview";
import { MobileSteps, StepNav } from "./step-nav";
import { TopBar } from "./top-bar";

let initialLoad = true;

export function ScreenView({ id, lang }: { id: string; lang: Lang }) {
  const S = t(lang);
  const router = useRouter();
  const draft = useDraft();
  const sync = useSync();
  const { answers } = draft;
  // Replace the demo employer, bank and figures with the user's own answers.
  const screen = useMemo(() => personalize(getScreen(id)!, answers), [id, answers]);
  const c = screen[lang];
  const [submitted, setSubmitted] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const inputs = useRef<Record<number, HTMLInputElement | null>>({});
  const headingRef = useRef<HTMLHeadingElement>(null);

  const href = (sid: string, l: Lang = lang) => `/${l}/${sid}`;
  const position = indexOf(id) + 1;
  const total = SCREENS.length;
  const next = nextId(id, answers);
  const prev = prevId(id);

  // Move focus to the question on navigation so screen readers announce the new step.
  useEffect(() => {
    // Skip on the very first page load (browser handles that); focus on every in-app navigation.
    if (initialLoad) { initialLoad = false; return; }
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [id]);

  // Validation: W01 bank balances is required (0 allowed).
  const filingPending = filingPeriodPending(answers);
  const needsFiling = filingPending && id === "T00";
  const bankMissing = id === "W01" && parseAmount(fieldValue(screen, "en", 0, answers)) === null;
  const errors: Record<number, string | undefined> = submitted && bankMissing ? { 0: c.validation!.fieldError } : {};

  const preview = useMemo(() => computePreview(screen, lang, answers, { showErrors: submitted }), [screen, lang, answers, submitted]);

  const onContinue = () => {
    if (needsFiling) {
      setSubmitted(true);
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    if (filingPending && id === "V02") { router.push(href("T00")); return; }
    if (bankMissing) {
      setSubmitted(true);
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    setSubmitted(false);
    if (id === "V02") {
      draft.save();
      sync.submit();
      draft.announce(S.receiptSaved);
      return;
    }
    if (next) router.push(href(next));
  };

  const onAlt = () => {
    if (id === "S01") {
      if (window.confirm(S.confirmDelete)) {
        draft.clear();
        draft.announce(S.deleted);
      }
    }
  };

  let fieldOffset = 0;
  const legendId = `${id}-question`;

  return (
    <>
      <a href="#question" className="sr-only z-50 rounded-[var(--radius-md)] bg-brand px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        {S.skip}
      </a>
      <TopBar lang={lang} savedAt={draft.savedAt} hrefFor={(l) => href(id, l)} />
      <div className="flex min-h-[calc(100vh-64px)]">
        <StepNav lang={lang} step={c.step} q={c.q} position={position} total={total} />
        <div className="flex min-w-0 flex-1 flex-col gap-8 p-4 sm:p-8 xl:flex-row xl:items-start">
          <main id="question" className="flex w-full min-w-0 flex-col gap-6 xl:max-w-[672px]" tabIndex={-1}>
            <MobileSteps lang={lang} step={c.step} />
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <p className="flex-1 text-[13px] font-medium lh-20 text-brand">{digits(c.sec, lang)}</p>
                {c.q && <p className="text-[13px] lh-20 text-ink-2">{digits(S.qof(c.q[0], c.q[1]), lang)}</p>}
              </div>
              <Progress value={c.q ? (c.q[0] / c.q[1]) * 100 : 100} label={S.prog} />
            </div>

            {filingPending && (
              <Alert ref={needsFiling ? errorRef : undefined} tone="warn" role="alert" tabIndex={-1} title={lang === "en" ? "Confirm your filing period" : "দাখিলের সময় নিশ্চিত করুন"}>
                {lang === "en" ? "Your saved January–March choice overlaps the extended deadline. Tax totals are pending until you choose the updated period. Your other answers are unchanged." : "আগের জানুয়ারি–মার্চ নির্বাচন বর্ধিত সময়সীমার সঙ্গে মিলে গেছে। নতুন সময় নির্বাচন না করা পর্যন্ত করের হিসাব অসম্পূর্ণ। অন্য উত্তর অপরিবর্তিত।"}
                {!needsFiling && <Link href={href("T00")} className="block underline">{lang === "en" ? "Update filing period" : "দাখিলের সময় হালনাগাদ করুন"}</Link>}
              </Alert>
            )}
            {submitted && bankMissing && (
              <Alert ref={errorRef} tone="error" title={c.validation!.summaryTitle} tabIndex={-1} role="alert" data-testid="error-summary" className="outline-none focus:shadow-ring-err">
                <a href={`#${id}-f0`} onClick={(e) => { e.preventDefault(); inputs.current[0]?.focus(); }} className="font-medium text-err-ink underline underline-offset-2">
                  {c.validation!.summaryLink}
                </a>
              </Alert>
            )}

            <section aria-labelledby={legendId} className="flex flex-col gap-6 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-sm sm:p-8">
              <div className="flex flex-col gap-2">
                <h1 id={legendId} ref={headingRef} tabIndex={-1} className="text-2xl font-semibold lh-32 text-ink outline-none">
                  {digits(c.t, lang)}
                </h1>
                {c.d && <p className="text-[15px] lh-24 text-ink-2">{digits(c.d, lang)}</p>}
              </div>

              {(c.b ?? []).map((b, bi) => {
                switch (b.k) {
                  case "radio":
                  case "checkbox": {
                    const sel = needsFiling && bi === 0 ? [] : answers[id]?.opts?.[bi] ?? defaultOptions(b as OptionBlock);
                    return <OptionList key={bi} lang={lang} screenId={id} block={b as OptionBlock} index={bi} selected={sel} legendId={legendId} onChange={(v) => draft.setOption(id, bi, v)} />;
                  }
                  case "fields": {
                    const off = fieldOffset;
                    fieldOffset += (b as FieldsBlock).f.length;
                    const values = (b as FieldsBlock).f.map((_, j) => fieldValue(screen, lang, off + j, answers));
                    const all: string[] = [];
                    values.forEach((v, j) => (all[off + j] = v));
                    return (
                      <FieldGrid key={bi} lang={lang} screenId={id} block={b as FieldsBlock} offset={off} values={all} errors={errors}
                        onChange={(i, v) => draft.setField(id, i, v)} inputRef={(i, el) => (inputs.current[i] = el)} />
                    );
                  }
                  case "select":
                    return <SelectView key={bi} lang={lang} screenId={id} block={b} id={`${id}-s${bi}`} />;
                  case "summary":
                    return (
                      <div key={bi} className="flex flex-col gap-3">
                        <Summary lang={lang} screenId={id} block={b} editHref={id === "V01" ? (ci) => href(REVIEW_EDIT_TARGETS[ci]) : undefined} />
                      </div>
                    );
                  case "table":
                    return <DataTable key={bi} lang={lang} screenId={id} block={b} label={digits(c.n, lang)} />;
                  case "note":
                    return <Note key={bi} lang={lang} screenId={id} block={b} linkHref={id === "V01" ? (i) => { const t = issues(answers)[i]?.target; return t ? href(t) : undefined; } : undefined} />;
                  case "text":
                    return <p key={bi} className="text-sm lh-20 text-ink-2">{digits(b.t, lang)}</p>;
                }
              })}

              {c.why && (
                <details className="group rounded-[var(--radius-lg)] bg-subtle px-4 py-3">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium lh-20 text-ink [&::-webkit-details-marker]:hidden">
                    <Icon name="help" className="text-ink-2" />
                    <span className="flex-1">{S.why}</span>
                    <Icon name="expand_more" className="text-ink-2 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="pt-2 pl-7 text-sm lh-20 text-ink-2">{digits(c.why, lang)}</p>
                </details>
              )}
            </section>

            {id === "V01" && <Downloads lang={lang} />}

            <div className="flex flex-wrap items-center gap-3">
              {c.back !== false && prev && (
                <ButtonLink href={href(prev)} variant="outline" icon="arrow_back">{S.back}</ButtonLink>
              )}
              <Button variant="ghost" icon="bookmark" onClick={() => { draft.save(); }}>{S.save}</Button>
              <div className="hidden flex-1 sm:block" />
              {c.alt && id === "V02" && (
                <ButtonLink href={NBR_PORTAL} external variant="outline" trailingIcon="open_in_new">
                  {digits(c.alt, lang)}<span className="sr-only"> {S.newTab}</span>
                </ButtonLink>
              )}
              {c.alt && id !== "V02" && (
                <Button variant="outline" icon={id === "S01" ? "delete" : "download"} onClick={onAlt}>{digits(c.alt, lang)}</Button>
              )}
              {id === "S03G" ? (
                <>
                  <ButtonLink href={NBR_GUIDANCE} external variant="outline" trailingIcon="open_in_new">
                    {digits(c.cta!, lang)}<span className="sr-only"> {S.newTab}</span>
                  </ButtonLink>
                  <Button trailingIcon="arrow_forward" onClick={onContinue}>{S.cont}</Button>
                </>
              ) : (
                <Button trailingIcon={id === "V02" ? "check_circle" : "arrow_forward"} onClick={onContinue}>{c.cta ? digits(c.cta, lang) : S.cont}</Button>
              )}
            </div>
            {c.edit !== false && c.step > 0 && (
              <Link href={href(STEP_START[c.step])} className="inline-flex items-center gap-2 self-start text-[13px] font-medium lh-20 text-brand hover:underline">
                <Icon name="view_agenda" size={16} />{S.sectionEdit}
              </Link>
            )}
            <p className="text-xs lh-16 text-ink-2">{S.demo}</p>
          </main>

          {preview.groups.length > 0 && <LivePreview lang={lang} groups={preview.groups} total={preview.total} />}
        </div>
      </div>
      <div role="status" aria-live="polite" className="sr-only">{draft.announcement}</div>
    </>
  );
}
