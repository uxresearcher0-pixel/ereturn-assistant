"use client";
import { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useActiveFile } from "@/lib/active-file";
import { FS } from "@/lib/files-i18n";
import { digits } from "@/lib/format";
import { filingPeriodPending } from "@/lib/calc";
import { AY } from "@/lib/report";
import type { ShareInfo } from "@/lib/review";
import { RV } from "@/lib/review-i18n";
import { useDraft } from "@/lib/store";
import type { Lang } from "@/lib/types";
import { errorCode, useVault } from "@/lib/vault";
import { fingerprint } from "./cloud-sync";

export const fmtDay = (iso: string, lang: Lang) =>
  digits(new Date(iso).toLocaleDateString(lang === "bn" ? "bn-BD-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" }), lang);

/** Agent side: create a private approval link for the open file's draft and follow the taxpayer's answer. */
export function ApprovalCard({ lang }: { lang: Lang }) {
  const T = RV[lang];
  const vault = useVault();
  const draft = useDraft();
  const { file } = useActiveFile();
  const [shares, setShares] = useState<ShareInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const ready = vault.status === "unlocked" && Boolean(file);
  const pending = filingPeriodPending(draft.answers);
  const readOnly = file?.stage === "archived";

  const reload = useCallback(async () => {
    if (!file) return;
    try {
      setShares(await vault.listShares(file.id));
    } catch (e) {
      setErr(errorCode(e));
    }
  }, [file, vault]);
  useEffect(() => { if (ready) reload(); }, [ready, reload]);

  const say = (m: string) => { setStatus(""); requestAnimationFrame(() => setStatus(m)); };
  const latest = shares?.[0];
  const live = latest && !latest.revokedAt && !latest.decision && new Date(latest.expiresAt) > new Date() ? latest : null;

  const create = async () => {
    if (!file || pending) return;
    setBusy(true);
    setErr(null);
    try {
      await vault.createShare(file.id, { v: 1, name: file.name ?? "", tin: file.tin ?? "", ay: AY, answers: draft.answers, sentAt: new Date().toISOString() }, fingerprint(draft.answers), lang);
      await reload();
      say(T.created);
    } catch (e) {
      setErr(errorCode(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="approval" aria-labelledby="apr-h" className="flex flex-col gap-5 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-sm sm:p-8">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-tint text-brand"><Icon name="how_to_reg" /></div>
        <div className="flex flex-col gap-1">
          <h2 id="apr-h" className="text-lg font-semibold lh-28">{T.cardTitle}</h2>
          <p className="text-sm lh-20 text-ink-2">{T.cardLead}</p>
        </div>
      </div>
      {!ready ? (
        <Alert tone="info">{T.needFile}</Alert>
      ) : (
        <>
          <Alert tone="warn">{T.cardWarn}</Alert>
          {err && <Alert tone="error" role="alert">{FS[lang].err[err] ?? FS[lang].err.network}</Alert>}
          {latest && <ShareStatus lang={lang} s={latest} edited={latest.fp !== fingerprint(draft.answers)} />}
          {live && (
            <div className="flex flex-col gap-2">
              <label htmlFor="apr-link" className="text-sm font-medium lh-20">{T.linkLabel}</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input id="apr-link" readOnly value={live.link ?? ""} onFocus={(e) => e.target.select()}
                  className="h-10 min-w-0 flex-1 rounded-[var(--radius-md)] border border-line-input bg-subtle px-3 font-mono text-[13px] text-ink focus-visible:border-brand focus-visible:shadow-ring focus-visible:outline-none" />
                <Button variant="outline" icon="content_copy" onClick={async () => { await navigator.clipboard.writeText(live.link ?? "").catch(() => {}); say(T.copied); }}>{T.copy}</Button>
                <Button variant="ghost" icon="link_off" onClick={async () => { await vault.revokeShare(file!.id, live.id); await reload(); say(T.revoked); }}>{T.revoke}</Button>
              </div>
            </div>
          )}
          {pending && <Alert tone="warn">{lang === "en" ? "Confirm the updated filing period before creating a new approval link." : "নতুন অনুমোদনের লিংক তৈরির আগে দাখিলের সময় নিশ্চিত করুন।"}</Alert>}
          {!readOnly && (
            <div className="flex flex-col gap-2">
              <Button icon="send" className="self-start" disabled={busy || pending} onClick={create}>{busy ? T.creating : latest ? T.createNew : T.create}</Button>
              {live && <p className="text-[13px] text-ink-2">{T.replaces}</p>}
            </div>
          )}
        </>
      )}
      <p role="status" aria-live="polite" className="sr-only">{status}</p>
    </section>
  );
}

export function ShareStatus({ lang, s, edited }: { lang: Lang; s: ShareInfo; edited: boolean }) {
  const T = RV[lang];
  if (s.decision === "approved")
    return (
      <div className="flex flex-col gap-2">
        <Alert tone="success">{T.approvedBy(s.note?.name ?? "—", fmtDay(s.decidedAt!, lang))}{s.note?.note ? ` “${s.note.note}”` : ""}</Alert>
        {edited && <Alert tone="warn">{T.editedSince}</Alert>}
      </div>
    );
  if (s.decision === "changes")
    return (
      <Alert tone="warn">
        <p>{T.changesBy(s.note?.name ?? "—", fmtDay(s.decidedAt!, lang))}</p>
        <p className="mt-1 whitespace-pre-wrap font-medium">{s.note?.note}</p>
      </Alert>
    );
  if (s.revokedAt) return <Alert tone="neutral">{T.wasRevoked}</Alert>;
  if (new Date(s.expiresAt) <= new Date()) return <Alert tone="neutral">{T.wasExpired}</Alert>;
  return (
    <div className="flex flex-col gap-2">
      <Alert tone="info">{T.waiting(fmtDay(s.expiresAt, lang))}</Alert>
      {edited && <Alert tone="warn">{T.editedSince}</Alert>}
    </div>
  );
}
