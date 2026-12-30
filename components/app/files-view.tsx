"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PasswordInput } from "@/components/ui/password-input";
import { useActiveFile } from "@/lib/active-file";
import { SCREENS } from "@/lib/content";
import { normalizeTin } from "@/lib/crypto";
import { RV } from "@/lib/review-i18n";
import { FS, fmtTin } from "@/lib/files-i18n";
import { digits } from "@/lib/format";
import { useDraft } from "@/lib/store";
import type { Lang } from "@/lib/types";
import { useAuthRedirect } from "@/lib/auth-redirect";
import { errorCode, STAGES, useVault, type Profile, type Stage, type TaxFile } from "@/lib/vault";
import { answersFrom, seedFile } from "./cloud-sync";
import { AppShell } from "./app-shell";

const RETAIN = [2, 3, 5, 6, 10];
const field = "h-10 w-full rounded-[var(--radius-md)] border border-line-input bg-card px-3 text-sm text-ink shadow-xs focus-visible:border-brand focus-visible:shadow-ring focus-visible:outline-none";
const card = "flex flex-col gap-4 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-xs sm:p-6";

function fmtDate(iso: string | null, lang: Lang) {
  if (!iso) return "";
  return digits(new Date(iso).toLocaleDateString(lang === "bn" ? "bn-BD-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }), lang);
}

function Field({ id, label, help, error, ...rest }: { id: string; label: string; help?: string; error?: string } & React.ComponentProps<"input">) {
  const describedBy = [help && `${id}-help`, error && `${id}-err`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium lh-20 text-ink">{label}</label>
      <input id={id} aria-describedby={describedBy} aria-invalid={error ? true : undefined} className={field} {...rest} />
      {help && <p id={`${id}-help`} className="text-[13px] lh-20 text-ink-2">{help}</p>}
      {error && (
        <p id={`${id}-err`} className="flex items-start gap-2 text-[13px] font-medium lh-20 text-err-ink">
          <Icon name="error" size={16} className="mt-0.5" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export function FilesView({ lang }: { lang: Lang }) {
  const F = FS[lang];
  const router = useRouter();
  const vault = useVault();
  const redirecting = useAuthRedirect(lang, "files");
  const draft = useDraft();
  const { file: active, setFile } = useActiveFile();
  const [files, setFiles] = useState<TaxFile[] | null>(null);
  const [undoDays, setUndoDays] = useState(30);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState("");
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const r = await vault.files();
      setFiles(r.files);
      setUndoDays(r.undoDays);
      setLoadErr(null);
    } catch (e) {
      setLoadErr(errorCode(e));
    }
  }, [vault]);

  useEffect(() => {
    if (vault.status === "unlocked") reload();
  }, [vault.status, reload]);
  // "/files#new" (from the welcome page) opens the new-file form straight away.
  useEffect(() => { if (location.hash === "#new") setCreating(true); }, []);

  const announce = (m: string) => {
    setStatus("");
    requestAnimationFrame(() => setStatus(m));
  };

  const open = (f: TaxFile, to: string = SCREENS[0].id) => {
    setFile({ id: f.id, name: f.profile.name, tin: f.profile.tin, stage: f.stage });
    router.push(`/${lang}/${to}`);
  };

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const digitsOnly = normalizeTin(q) ?? q.replace(/[^\d০-৯]/g, "");
    return (files ?? []).filter((f) => {
      if (!needle) return true;
      return f.profile.name.toLowerCase().includes(needle) || (digitsOnly.length >= 3 && f.profile.tin.includes(digitsOnly.replace(/[০-৯]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c)))));
    });
  }, [files, q]);

  const live = shown.filter((f) => !f.deleteRequestedAt && f.stage !== "archived");
  const archived = shown.filter((f) => !f.deleteRequestedAt && f.stage === "archived");
  const pending = shown.filter((f) => f.deleteRequestedAt);

  let body: React.ReactNode;
  if (vault.status === "loading" || redirecting) body = <p role="status" className="text-sm text-ink-2">{F.working}</p>;
  else if (vault.status === "unavailable") body = <Alert tone="info" title={F.unavailable} />;
  else if (vault.status !== "unlocked")
    body = (
      <div className="flex flex-col gap-4">
        <Alert tone="info">{vault.status === "locked" ? F.locked : F.needAccount}</Alert>
        <ButtonLink href={`/${lang}/account`} icon="login" className="self-start">{F.goAccount}</ButtonLink>
      </div>
    );
  else
    body = (
      <>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-2">
            <label htmlFor="file-search" className="text-sm font-medium lh-20 text-ink">{F.search}</label>
            <div className="relative">
              <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-2" />
              <input id="file-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} className={`${field} pl-9`} />
            </div>
          </div>
          {!creating && <Button icon="create_new_folder" onClick={() => setCreating(true)}>{F.newFile}</Button>}
        </div>

        {creating && (
          <NewFile
            lang={lang}
            onCancel={() => setCreating(false)}
            onCreate={async (p) => {
              const id = await vault.createFile(p);
              seedFile(id, answersFrom(p), 0);
              setFile({ id, name: p.name, tin: p.tin, stage: "draft" });
              router.push(`/${lang}/${SCREENS[0].id}`);
            }}
          />
        )}

        {loadErr && <Alert tone="error" role="alert">{F.err[loadErr] ?? F.err.network}</Alert>}
        {files && files.length === 0 && !creating && <p className="text-sm text-ink-2">{F.none}</p>}
        {files && files.length > 0 && shown.length === 0 && <p className="text-sm text-ink-2" role="status">{F.noMatch}</p>}

        {[
          { title: F.inProgress, list: live },
          { title: F.archived, list: archived },
          { title: F.pending, list: pending },
        ].map(
          (sec) =>
            sec.list.length > 0 && (
              <section key={sec.title} aria-labelledby={`sec-${sec.title}`} className="flex flex-col gap-3">
                <h2 id={`sec-${sec.title}`} className="text-base font-semibold lh-24">
                  {sec.title} <span className="font-normal text-ink-2">({digits(sec.list.length, lang)})</span>
                </h2>
                <ul className="flex flex-col gap-3">
                  {sec.list.map((f) => (
                    <FileCard
                      key={f.id}
                      lang={lang}
                      f={f}
                      undoDays={undoDays}
                      isOpen={active?.id === f.id}
                      onOpen={() => open(f)}
                      onImport={() => open(f, "report#import")}
                      onDocs={() => open(f, "documents")}
                      onEdited={(p) => { if (active?.id === f.id) setFile({ id: f.id, name: p.name, tin: p.tin, stage: f.stage }); }}
                      onChanged={async (msg) => {
                        await reload();
                        if (active?.id === f.id) {
                          const fresh = (await vault.files().catch(() => null))?.files.find((x) => x.id === f.id);
                          if (!fresh || fresh.deleteRequestedAt) {
                            setFile(null);
                          } else setFile({ id: f.id, name: fresh.profile.name, tin: fresh.profile.tin, stage: fresh.stage });
                        }
                        announce(msg);
                      }}
                    />
                  ))}
                </ul>
              </section>
            )
        )}
      </>
    );

  return (
    <>
      <AppShell lang={lang} current="files" savedAt={draft.savedAt} hrefFor={(l) => `/${l}/files`}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold lh-32">{F.title}</h1>
          <p className="text-[15px] lh-24 text-ink-2">{F.lead}</p>
        </div>
        {body}
        <p role="status" aria-live="polite" className="sr-only">{status}</p>
      </main>
      </AppShell>
    </>
  );
}

function NewFile({ lang, onCancel, onCreate, initial, idPrefix = "nf" }: { lang: Lang; onCancel: () => void; onCreate: (p: Profile) => Promise<void>; initial?: Profile; idPrefix?: string }) {
  const F = FS[lang];
  const editing = Boolean(initial);
  const [p, setP] = useState({ name: initial?.name ?? "", tin: initial?.tin ?? "", nid: initial?.nid ?? "", mobile: initial?.mobile ?? "" });
  const [errs, setErrs] = useState<{ name?: string; tin?: string }>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const tinRef = useRef<HTMLInputElement>(null);
  const errRef = useRef<HTMLDivElement>(null);

  useEffect(() => nameRef.current?.focus(), []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tin = normalizeTin(p.tin);
    const next = { name: p.name.trim() ? undefined : F.err.name, tin: tin ? undefined : F.err.tin };
    setErrs(next);
    if (next.name) return nameRef.current?.focus();
    if (next.tin) return tinRef.current?.focus();
    setBusy(true);
    setErr(null);
    try {
      await onCreate({ ...initial, name: p.name.trim(), tin: tin!, nid: p.nid.trim() || undefined, mobile: p.mobile.trim() || undefined });
    } catch (e2) {
      setErr(errorCode(e2));
      setBusy(false);
      requestAnimationFrame(() => errRef.current?.focus());
    }
  };

  return (
    <form onSubmit={submit} noValidate className={editing ? "flex flex-col gap-4" : card} aria-labelledby={`${idPrefix}-h`}>
      {editing ? <h4 id={`${idPrefix}-h`} className="text-sm font-semibold">{F.editDetails}</h4> : <h2 id={`${idPrefix}-h`} className="text-lg font-semibold lh-28">{F.newFile}</h2>}
      {err && <Alert ref={errRef} tabIndex={-1} tone="error" role="alert" className="outline-none">{F.err[err] ?? F.err.network}</Alert>}
      <div className="grid items-start gap-4 md:grid-cols-2">
      <Field ref={nameRef} id={`${idPrefix}-name`} label={F.name} value={p.name} error={errs.name} autoComplete="off" required
        onChange={(e) => setP({ ...p, name: e.target.value })} />
        <Field id={`${idPrefix}-tin`} label={F.tin} help={F.tinHelp} value={p.tin} error={errs.tin} inputMode="numeric" autoComplete="off" required
          ref={tinRef} onChange={(e) => setP({ ...p, tin: e.target.value })} />
        <Field id={`${idPrefix}-nid`} label={F.nid} value={p.nid} inputMode="numeric" autoComplete="off" onChange={(e) => setP({ ...p, nid: e.target.value })} />
      <Field id={`${idPrefix}-mobile`} label={F.mobile} value={p.mobile} type="tel" autoComplete="off" onChange={(e) => setP({ ...p, mobile: e.target.value })} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" icon={editing ? "save" : "folder_open"} disabled={busy}>{busy ? F.working : editing ? F.saveDetails : F.create}</Button>
        <Button variant="ghost" onClick={onCancel}>{F.cancel}</Button>
      </div>
    </form>
  );
}

export function FileCard({ lang, f, isOpen, onOpen, onImport, onDocs, onChanged, onEdited, undoDays }: { lang: Lang; f: TaxFile; isOpen: boolean; onOpen: () => void; onImport: () => void; onDocs: () => void; onChanged: (msg: string) => Promise<void>; onEdited: (p: Profile) => void; undoDays: number }) {
  const F = FS[lang];
  const vault = useVault();
  const uid = useId();
  const [manage, setManage] = useState(false);
  const [editing, setEditing] = useState(false);
  const [stage, setStage] = useState<Stage>(f.stage);
  const [years, setYears] = useState(5);
  const [pw, setPw] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ret = f.returns.find((r) => r.year === "2026-2027");
  const locked = f.retainUntil && f.retainUntil >= new Date().toISOString().slice(0, 10);
  const purgeOn = f.deleteRequestedAt ? new Date(new Date(f.deleteRequestedAt).getTime() + undoDays * 864e5).toISOString() : null;
  const tone = f.stage === "archived" ? "neutral" : f.stage === "filed" || f.stage === "closed" ? "success" : f.stage === "draft" ? "outline" : "brand";

  useEffect(() => setStage(f.stage), [f.stage]);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setErr(null);
    try {
      const msg = await fn();
      setPw("");
      setConfirmText("");
      await onChanged(msg);
    } catch (e) {
      setErr(errorCode(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={card}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-tint text-brand">
          <Icon name={f.stage === "archived" ? "inventory_2" : "folder"} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="truncate text-base font-semibold lh-24">{f.profile.name}</h3>
          <p className="text-[13px] lh-20 text-ink-2">{digits(F.tinShort(fmtTin(f.profile.tin)), lang)}</p>
          <p className="text-[13px] lh-20 text-ink-2">
            {F.ay}: {ret ? F.retStatus[ret.status] : F.notStarted} · {F.updated(fmtDate(f.updatedAt, lang))}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Badge tone={tone}>{F.stages[f.stage]}</Badge>
            {isOpen && <Badge tone="brand" icon="tab">{F.openHere}</Badge>}
            {f.approval && f.approval.state !== "approved" && f.stage !== "archived" && (
              <Badge tone={f.approval.state === "changes" ? "warning" : f.approval.state === "waiting" ? "brand" : "neutral"} icon="how_to_reg">
                {RV[lang].badge[f.approval.state]}
              </Badge>
            )}
            {purgeOn && <Badge tone="warning" icon="schedule">{F.willDelete(fmtDate(purgeOn, lang))}</Badge>}
            {f.stage === "archived" && f.retainUntil && <Badge tone="neutral" icon="lock">{fmtDate(f.retainUntil, lang)}</Badge>}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 sm:pl-[52px]">
        {f.deleteRequestedAt ? (
          <Button variant="outline" icon="restore_from_trash" disabled={busy} onClick={() => run(async () => (await vault.restoreFile(f.id), F.restoredOk))}>
            {F.restore}<span className="sr-only"> · {f.profile.name}</span>
          </Button>
        ) : (
          <>
            <Button icon="folder_open" onClick={onOpen}>{F.open}<span className="sr-only"> · {f.profile.name}</span></Button>
            <a href={`/${lang}/${SCREENS[0].id}?file=${f.id}`} target="_blank" rel="opener" className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-md)] border border-line bg-card px-4 text-sm font-medium text-ink shadow-xs hover:bg-subtle">
              <Icon name="open_in_new" size={18} />{F.openNewTab}<span className="sr-only"> · {f.profile.name}{F.newTabNote}</span>
            </a>
            <Button variant="ghost" icon="folder_copy" onClick={onDocs}>{F.documents}<span className="sr-only"> · {f.profile.name}</span></Button>
            {f.stage !== "archived" && (
              <Button variant="ghost" icon="upload_file" onClick={onImport}>{F.importLast}<span className="sr-only"> · {f.profile.name}</span></Button>
            )}
            <Button variant="ghost" icon={manage ? "expand_less" : "expand_more"} aria-expanded={manage} aria-controls={`${uid}-m`} onClick={() => setManage(!manage)}>
              {F.manage}<span className="sr-only"> · {f.profile.name}</span>
            </Button>
          </>
        )}
      </div>

      {err && <Alert tone="error" role="alert">{F.err[err] ?? F.err.network}</Alert>}

      {manage && !f.deleteRequestedAt && (
        <div id={`${uid}-m`} className="flex flex-col gap-5 border-t border-line pt-4 sm:pl-[52px]">
          {f.stage !== "archived" && (editing ? (
            <NewFile lang={lang} initial={f.profile} idPrefix={`${uid}-e`} onCancel={() => setEditing(false)}
              onCreate={async (p) => {
                await vault.updateFile(f.id, { profile: p });
                setEditing(false);
                onEdited(p);
                await onChanged(F.detailsSaved);
              }} />
          ) : (
            <Button variant="outline" icon="edit" className="self-start" onClick={() => setEditing(true)}>{F.editDetails}<span className="sr-only"> · {f.profile.name}</span></Button>
          ))}
          {f.stage !== "archived" && (
            <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); run(async () => (await vault.updateFile(f.id, { stage }), F.stageSaved)); }}>
              <div className="flex flex-1 flex-col gap-2">
                <label htmlFor={`${uid}-stage`} className="text-sm font-medium lh-20">{F.stage}</label>
                <select id={`${uid}-stage`} value={stage} onChange={(e) => setStage(e.target.value as Stage)} className={field}>
                  {STAGES.filter((s) => s !== "archived").map((s) => <option key={s} value={s}>{F.stages[s]}</option>)}
                </select>
              </div>
              <Button type="submit" variant="outline" disabled={busy || stage === f.stage}>{F.saveStage}</Button>
            </form>
          )}

          {f.stage === "closed" && (
            <form className="flex flex-col gap-3 rounded-[var(--radius-lg)] bg-subtle p-4" onSubmit={(e) => { e.preventDefault(); run(async () => F.archivedOk(fmtDate(await vault.archiveFile(f.id, years), lang))); }}>
              <h4 className="text-sm font-semibold">{F.archiveT}</h4>
              <p className="text-[13px] lh-20 text-ink-2">{F.archiveD}</p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex flex-1 flex-col gap-2">
                  <label htmlFor={`${uid}-years`} className="text-sm font-medium lh-20">{F.keepFor}</label>
                  <select id={`${uid}-years`} value={years} onChange={(e) => setYears(Number(e.target.value))} className={field}>
                    {RETAIN.map((y) => <option key={y} value={y}>{digits(F.years(y), lang)}</option>)}
                  </select>
                </div>
                <Button type="submit" icon="inventory_2" disabled={busy}>{F.archiveBtn}</Button>
              </div>
            </form>
          )}

          {locked ? (
            <Alert tone="neutral">{F.lockedUntil(fmtDate(f.retainUntil, lang))}</Alert>
          ) : (
            <form
              className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-err-border p-4"
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  if (!f.profile.tin && confirmText.trim().toLowerCase() !== f.profile.name.trim().toLowerCase()) throw Object.assign(new Error(), { code: "name_mismatch" });
                  await vault.requestDelete(f.id, pw, confirmText);
                  return F.deletedOk;
                });
              }}
            >
              <h4 className="text-sm font-semibold">{F.deleteT}</h4>
              <p className="text-[13px] lh-20 text-ink-2">{digits(F.deleteD(undoDays), lang)}</p>
              <div className="flex flex-col gap-4 sm:flex-row">
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <label htmlFor={`${uid}-pw`} className="text-sm font-medium lh-20 text-ink">{F.password}</label>
                  <PasswordInput id={`${uid}-pw`} lang={lang} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
                </div>
                <Field id={`${uid}-confirm`} label={f.profile.tin ? F.typeTin : F.typeName} autoComplete="off" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
              </div>
              <Button type="submit" variant="outline" icon="delete" className="self-start border-err-border text-err-ink" disabled={busy || !pw || !confirmText}>{F.deleteBtn}</Button>
            </form>
          )}
        </div>
      )}
    </li>
  );
}
