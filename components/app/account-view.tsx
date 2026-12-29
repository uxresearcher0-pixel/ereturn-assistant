"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { TextField } from "@/components/ui/text-field";
import { AS } from "@/lib/account-i18n";
import { computePreview } from "@/lib/calc";
import { SCREENS } from "@/lib/content";
import { cn, digits } from "@/lib/format";
import { t } from "@/lib/i18n";
import { personalize } from "@/lib/personalize";
import { useDraft, type Answers } from "@/lib/store";
import type { Lang } from "@/lib/types";
import { errorCode, useVault, type ReturnMeta } from "@/lib/vault";
import { PreviewRow } from "./preview-row";
import { TopBar } from "./top-bar";

type Tab = "signin" | "signup" | "recover";

function PasswordField(props: { id: string; label: string; help?: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={props.id} className="text-sm font-medium lh-20 text-ink">{props.label}</label>
      <input id={props.id} type="password" value={props.value} onChange={(e) => props.onChange(e.target.value)} autoComplete={props.autoComplete}
        aria-describedby={props.help ? `${props.id}-help` : undefined}
        className="h-10 rounded-[var(--radius-md)] border border-line-input bg-card px-3 text-sm text-ink shadow-xs focus-visible:border-brand focus-visible:shadow-ring focus-visible:outline-none" />
      {props.help && <p id={`${props.id}-help`} className="text-[13px] lh-20 text-ink-2">{props.help}</p>}
    </div>
  );
}

function fmtDate(iso: string | null, lang: Lang) {
  if (!iso) return "";
  const d = new Date(iso);
  return digits(d.toLocaleDateString(lang === "bn" ? "bn-BD-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" }), lang);
}

export function AccountView({ lang }: { lang: Lang }) {
  const A = AS[lang];
  const S = t(lang);
  const vault = useVault();
  const draft = useDraft();
  const [tab, setTab] = useState<Tab>("signin");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [copied, setCopied] = useState(false);
  const [returns, setReturns] = useState<ReturnMeta[] | null>(null);
  const [viewing, setViewing] = useState<{ year: string; answers: Answers } | null>(null);
  const errRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (vault.status === "unlocked" && !newCode) vault.list().then(setReturns).catch(() => setReturns([]));
  }, [vault, vault.status, vault.lastBackup, newCode]);
  useEffect(() => { if (err) errRef.current?.focus(); }, [err]);
  useEffect(() => { if (viewing) viewRef.current?.focus(); }, [viewing]);

  const run = async (fn: () => Promise<void>) => {
    setErr(null);
    setBusy(true);
    try { await fn(); setPw(""); setPw2(""); } catch (e) { setErr(errorCode(e)); } finally { setBusy(false); }
  };
  const needNew = tab !== "signin";
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (needNew && pw.length < 10) return setErr("short");
    if (needNew && pw !== pw2) return setErr("mismatch");
    if (tab === "signin") run(() => vault.signIn(email, pw));
    if (tab === "signup") run(async () => setNewCode(await vault.signUp(email, pw)));
    if (tab === "recover") run(() => vault.recover(email, code, pw));
  };

  const download = (name: string, text: string, type = "text/plain") => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const card = "flex flex-col gap-6 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-sm sm:p-8";

  let body: React.ReactNode;
  if (vault.status === "loading") body = <p className="text-sm text-ink-2" role="status">{A.loading}</p>;
  else if (vault.status === "unavailable") body = <Alert tone="info" title={A.unavailable} />;
  else if (newCode) {
    body = (
      <section className={card} aria-labelledby="code-h">
        <h2 id="code-h" className="text-xl font-semibold lh-28">{A.codeT}</h2>
        <p className="text-[15px] lh-24 text-ink-2">{A.codeD}</p>
        <p className="rounded-[var(--radius-lg)] bg-subtle px-4 py-4 text-center font-mono text-lg font-semibold tracking-wider text-ink" lang="en" aria-label={`${A.code}: ${newCode.split("").join(" ")}`}>{newCode}</p>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" icon="content_copy" onClick={() => navigator.clipboard.writeText(newCode).then(() => setCopied(true))}>{copied ? A.copied : A.copy}</Button>
          <Button variant="outline" icon="download" onClick={() => download("ereturn-recovery-code.txt", `e-Return Assistant recovery code\nEmail: ${vault.email}\nCode: ${newCode}\n`)}>{A.downloadCode}</Button>
        </div>
        <label className="flex items-center gap-3 text-sm font-medium">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="size-5 accent-[var(--color-brand)]" />
          {A.savedIt}
        </label>
        <div><Button disabled={!ack} trailingIcon="arrow_forward" onClick={() => setNewCode(null)}>{A.done}</Button></div>
      </section>
    );
  } else if (vault.status === "signedOut") {
    body = (
      <section className={card} aria-labelledby="auth-h">
        <h2 id="auth-h" className="sr-only">{A.tabs[tab]}</h2>
        <div role="tablist" aria-label={A.title} className="flex flex-wrap gap-1 rounded-[var(--radius-md)] bg-subtle p-[3px] self-start">
          {(Object.keys(A.tabs) as Tab[]).map((k) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => { setTab(k); setErr(null); }}
              className={cn("h-9 rounded-[var(--radius-sm)] px-3 text-[13px] font-medium", tab === k ? "bg-card text-ink shadow-xs" : "text-ink-2 hover:text-ink")}>
              {A.tabs[k]}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
          {err && <Alert ref={errRef} tabIndex={-1} tone="error" role="alert" title={A.err[err] ?? A.err.network} className="outline-none" />}
          <TextField id="acc-email" label={A.email} value={email} onChange={setEmail} currency={false} />
          {tab === "recover" && <TextField id="acc-code" label={A.code} help={A.codeHelp} value={code} onChange={setCode} currency={false} />}
          <PasswordField id="acc-pw" label={tab === "recover" ? A.newPassword : A.password} help={needNew ? A.pwHelp : undefined} value={pw} onChange={setPw}
            autoComplete={tab === "signin" ? "current-password" : "new-password"} />
          {needNew && <PasswordField id="acc-pw2" label={A.confirm} value={pw2} onChange={setPw2} autoComplete="new-password" />}
          <div><Button type="submit" disabled={busy} icon={busy ? "sync" : "lock"}>{busy ? A.working : tab === "signin" ? A.signin : tab === "signup" ? A.signup : A.recover}</Button></div>
        </form>
      </section>
    );
  } else if (vault.status === "locked") {
    body = (
      <section className={card} aria-labelledby="unlock-h">
        <h2 id="unlock-h" className="text-xl font-semibold lh-28">{A.unlockT}</h2>
        <p className="text-[15px] lh-24 text-ink-2">{A.unlockD(vault.email ?? "")}</p>
        <form onSubmit={(e) => { e.preventDefault(); run(() => vault.unlock(pw)); }} className="flex flex-col gap-5">
          {err && <Alert ref={errRef} tabIndex={-1} tone="error" role="alert" title={A.err[err] ?? A.err.network} className="outline-none" />}
          <PasswordField id="unlock-pw" label={A.password} value={pw} onChange={setPw} autoComplete="current-password" />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={busy} icon="lock_open">{busy ? A.working : A.unlock}</Button>
            <Button variant="ghost" icon="logout" onClick={() => vault.signOut()}>{A.signout}</Button>
          </div>
        </form>
      </section>
    );
  } else {
    body = (
      <>
        <section className={card} aria-labelledby="ret-h">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="ret-h" className="flex-1 text-xl font-semibold lh-28">{A.returnsT}</h2>
            <Button variant="outline" icon="cloud_upload" onClick={() => vault.backup(draft.answers)}>{A.backupNow}</Button>
          </div>
          {vault.lastBackup && <p className="text-[13px] text-ok" role="status">{digits(A.backedUp(vault.lastBackup), lang)}</p>}
          {returns === null ? <p className="text-sm text-ink-2">{A.loading}</p> : returns.length === 0 ? <p className="text-sm text-ink-2">{A.none}</p> : (
            <ul className="flex flex-col gap-3">
              {returns.map((r) => (
                <li key={r.year} className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line p-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-semibold">{digits(A.ay(r.year.replace("-", "–")), lang)}</h3>
                      <Badge tone={r.status === "submitted" ? "success" : "warning"} icon={r.status === "submitted" ? "task_alt" : "edit"}>{r.status === "submitted" ? A.submitted : A.draft}</Badge>
                    </div>
                    <p className="text-[13px] text-ink-2">
                      {r.submittedAt ? `${A.submittedOn(fmtDate(r.submittedAt, lang))} · ` : ""}{A.updated(fmtDate(r.updatedAt, lang))} · {digits(A.versions(r.versions), lang)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" icon="visibility" onClick={async () => setViewing({ year: r.year, answers: (await vault.load(r.year)).answers })}>{A.view}<span className="sr-only"> {r.year}</span></Button>
                    <Button variant="ghost" icon="edit" onClick={async () => { if (confirm(A.restoreConfirm)) { draft.replaceAll((await vault.load(r.year)).answers); location.href = `/${lang}/S01`; } }}>{A.restore}</Button>
                    <Button variant="ghost" icon="download" onClick={async () => { const b = await vault.load(r.year); download(`ereturn-${r.year}.json`, JSON.stringify(b, null, 2), "application/json"); }}>{A.download}</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <p className="flex-1 text-[13px] text-ink-2">{A.signedInAs(vault.email ?? "")}</p>
            <Button variant="ghost" icon="logout" onClick={() => vault.signOut()}>{A.signout}</Button>
          </div>
        </section>
        {viewing && (
          <section className={card} aria-labelledby="view-h">
            <div className="flex items-center gap-3">
              <h2 id="view-h" ref={viewRef} tabIndex={-1} className="flex-1 text-xl font-semibold lh-28 outline-none">{digits(A.viewT(viewing.year.replace("-", "–")), lang)}</h2>
              <Button variant="ghost" icon="close" onClick={() => setViewing(null)}>{A.close}</Button>
            </div>
            {SCREENS.map((s) => {
              const { groups, total } = computePreview(personalize(s, viewing.answers), lang, viewing.answers);
              if (!groups.length || s.en.step === 0) return null;
              return (
                <div key={s.id} className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">{digits(s[lang].n, lang)}</h3>
                  {groups.map((g, gi) => (
                    <ul key={gi} className="flex flex-col gap-1">
                      {g.rows.map((row, ri) => <PreviewRow key={ri} state={row.state} field={row.field} value={row.value} statusLabel={S.sl[row.state]} />)}
                    </ul>
                  ))}
                  {total && <p className="flex justify-between rounded-[var(--radius-md)] bg-subtle px-3 py-2 text-sm"><span>{digits(total[0], lang)}</span><strong lang="en">{total[1]}</strong></p>}
                </div>
              );
            })}
          </section>
        )}
      </>
    );
  }

  return (
    <>
      <TopBar lang={lang} savedAt={draft.savedAt} hrefFor={(l) => `/${l}/account`} />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 sm:p-8">
        <Link href={`/${lang}/S01`} className="inline-flex items-center gap-1.5 self-start text-[13px] font-medium text-brand hover:underline">
          <Icon name="arrow_back" size={16} />{A.openApp}
        </Link>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold lh-32">{A.title}</h1>
          <p className="text-[15px] lh-24 text-ink-2">{A.lead}</p>
        </div>
        <Alert tone="info">{A.e2e}</Alert>
        {body}
        {vault.status === "unlocked" && <ButtonLink href={`/${lang}/S01`} variant="primary" trailingIcon="arrow_forward" className="self-start">{A.openApp}</ButtonLink>}
      </main>
    </>
  );
}
