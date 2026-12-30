"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PasswordInput } from "@/components/ui/password-input";
import { TextField } from "@/components/ui/text-field";
import { AS } from "@/lib/account-i18n";
import { computePreview } from "@/lib/calc";
import { SCREENS } from "@/lib/content";
import { cn, digits } from "@/lib/format";
import { t } from "@/lib/i18n";
import { personalize } from "@/lib/personalize";
import { useDraft, type Answers } from "@/lib/store";
import type { Lang } from "@/lib/types";
import { ApiError, errorCode, useVault } from "@/lib/vault";
import { PreviewRow } from "./preview-row";
import { AppShell } from "./app-shell";

type Tab = "signin" | "signup" | "recover";

function PasswordField(props: { id: string; label: string; help?: string; value: string; onChange: (v: string) => void; autoComplete: string; lang: Lang }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={props.id} className="text-sm font-medium lh-20 text-ink">{props.label}</label>
      <PasswordInput id={props.id} lang={props.lang} value={props.value} onChange={(e) => props.onChange(e.target.value)} autoComplete={props.autoComplete}
        aria-describedby={props.help ? `${props.id}-help` : undefined} />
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
  const router = useRouter();
  const welcome = () => router.push(`/${lang}/home`);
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
  const [delPw, setDelPw] = useState("");
  const [delAck, setDelAck] = useState(false);
  const [delErr, setDelErr] = useState<string | null>(null);
  const [delUntil, setDelUntil] = useState<string | null>(null);
  const errRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (err) errRef.current?.focus(); }, [err]);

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
    if (tab === "signin") run(async () => { await vault.signIn(email, pw); welcome(); });
    if (tab === "signup") run(async () => setNewCode(await vault.signUp(email, pw)));
    if (tab === "recover") run(async () => { await vault.recover(email, code, pw); welcome(); });
  };

  const download = (name: string, text: string, type = "text/plain") => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const card = "flex flex-col gap-6 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-sm sm:p-8";
  // Wide screens: the form beside a short list of what an account gives you.
  const split = "grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]";
  const why = (
    <aside aria-labelledby="why-h" className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-line bg-subtle p-5 sm:p-8">
      <h2 id="why-h" className="text-lg font-semibold lh-28">{A.whyT}</h2>
      <ul className="flex flex-col gap-4">
        {A.why.map((w) => (
          <li key={w.icon} className="flex items-start gap-3 text-sm lh-20 text-ink">
            <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-md)] bg-brand-tint text-brand"><Icon name={w.icon} size={18} /></span>
            <span className="pt-1.5">{w.text}</span>
          </li>
        ))}
      </ul>
    </aside>
  );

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
        <div><Button disabled={!ack} trailingIcon="arrow_forward" onClick={() => { setNewCode(null); welcome(); }}>{A.done}</Button></div>
      </section>
    );
  } else if (vault.status === "signedOut") {
    body = (
      <div className={split}>
      <section className={card} aria-labelledby="auth-h">
        <h2 id="auth-h" className="sr-only">{A.tabs[tab]}</h2>
        <div role="tablist" aria-label={A.title} className="flex flex-wrap gap-1 rounded-[var(--radius-md)] bg-subtle p-1 self-start">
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
          <PasswordField lang={lang} id="acc-pw" label={tab === "recover" ? A.newPassword : A.password} help={needNew ? A.pwHelp : undefined} value={pw} onChange={setPw}
            autoComplete={tab === "signin" ? "current-password" : "new-password"} />
          {needNew && <PasswordField lang={lang} id="acc-pw2" label={A.confirm} value={pw2} onChange={setPw2} autoComplete="new-password" />}
          <div><Button type="submit" disabled={busy} icon={busy ? "sync" : "lock"}>{busy ? A.working : tab === "signin" ? A.signin : tab === "signup" ? A.signup : A.recover}</Button></div>
        </form>
      </section>
      {why}
      </div>
    );
  } else if (vault.status === "locked") {
    body = (
      <div className={split}>
      <section className={card} aria-labelledby="unlock-h">
        <h2 id="unlock-h" className="text-xl font-semibold lh-28">{A.unlockT}</h2>
        <p className="text-[15px] lh-24 text-ink-2">{A.unlockD(vault.email ?? "")}</p>
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await vault.unlock(pw); welcome(); }); }} className="flex flex-col gap-5">
          {err && <Alert ref={errRef} tabIndex={-1} tone="error" role="alert" title={A.err[err] ?? A.err.network} className="outline-none" />}
          <PasswordField lang={lang} id="unlock-pw" label={A.password} value={pw} onChange={setPw} autoComplete="current-password" />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={busy} icon="lock_open">{busy ? A.working : A.unlock}</Button>
            <Button variant="ghost" icon="logout" onClick={() => vault.signOut()}>{A.signout}</Button>
          </div>
        </form>
      </section>
      {why}
      </div>
    );
  } else {
    body = (
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section className={card} aria-labelledby="files-h">
          <h2 id="files-h" className="text-xl font-semibold lh-28">{A.filesT}</h2>
          <p className="text-[15px] lh-24 text-ink-2">{A.filesD}</p>
          <ButtonLink href={`/${lang}/files`} icon="folder_open" className="self-start">{A.filesBtn}</ButtonLink>
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <p className="flex-1 text-[13px] text-ink-2">{A.signedInAs(vault.email ?? "")}</p>
            <Button variant="ghost" icon="logout" onClick={() => vault.signOut()}>{A.signout}</Button>
          </div>
        </section>
        <section className={card} aria-labelledby="del-h">
          <h2 id="del-h" className="text-xl font-semibold lh-28">{A.delT}</h2>
          <p className="text-[15px] lh-24 text-ink-2">{A.delD}</p>
          {delErr && <Alert tone="error" role="alert">{delErr === "retention" ? A.delLocked(delUntil ?? "") : A.err[delErr] ?? A.err.network}</Alert>}
          <form className="flex flex-col gap-4" onSubmit={async (e) => {
            e.preventDefault();
            setDelErr(null);
            setBusy(true);
            try { await vault.deleteAccount(delPw); setDelPw(""); } catch (x) {
              setDelErr(errorCode(x));
              setDelUntil(x instanceof ApiError ? fmtDate((x.data.retainUntil as string) ?? null, lang) : null);
            } finally { setBusy(false); }
          }}>
            <PasswordField lang={lang} id="del-pw" label={A.password} value={delPw} onChange={setDelPw} autoComplete="current-password" />
            <label className="flex items-start gap-2 text-sm lh-20">
              <input type="checkbox" checked={delAck} onChange={(e) => setDelAck(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
              {A.delAck}
            </label>
            <Button type="submit" variant="outline" icon="delete_forever" className="self-start border-err-border text-err-ink" disabled={busy || !delPw || !delAck}>{A.delBtn}</Button>
          </form>
        </section>
      </div>
    );
  }

  return (
    <>
      <AppShell lang={lang} current="account" savedAt={draft.savedAt} hrefFor={(l) => `/${l}/account`}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
        <Link href={`/${lang}/S01`} className="inline-flex items-center gap-2 self-start text-[13px] font-medium text-brand hover:underline">
          <Icon name="arrow_back" size={16} />{A.openApp}
        </Link>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold lh-32">{A.title}</h1>
          <p className="text-[15px] lh-24 text-ink-2">{A.lead}</p>
        </div>
        <Alert tone="info">{A.e2e}</Alert>
        {body}
      </main>
      </AppShell>
    </>
  );
}
