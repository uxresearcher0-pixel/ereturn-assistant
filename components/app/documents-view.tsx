"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PasswordInput } from "@/components/ui/password-input";
import { useActiveFile } from "@/lib/active-file";
import { prepare, PrepError, setPendingImport } from "@/lib/doc-prep";
import { DOC_CATS, DS, fmtSize } from "@/lib/docs-i18n";
import { OS } from "@/lib/ocr-i18n";
import { FS, fmtTin } from "@/lib/files-i18n";
import { cn, digits } from "@/lib/format";
import { useDraft } from "@/lib/store";
import type { Lang } from "@/lib/types";
import { useAuthRedirect } from "@/lib/auth-redirect";
import { errorCode, useVault, type DocCategory, type DocItem } from "@/lib/vault";
import { useSync } from "./cloud-sync";
import { canRead, OcrPanel } from "./ocr-panel";
import { AppShell } from "./app-shell";

const field = "h-10 w-full rounded-[var(--radius-md)] border border-line-input bg-card px-3 text-sm text-ink shadow-xs focus-visible:border-brand focus-visible:shadow-ring focus-visible:outline-none";
const card = "flex flex-col gap-4 rounded-[var(--radius-xl)] border border-line bg-card p-5 shadow-xs sm:p-6";

function fmtDate(iso: string, lang: Lang) {
  return digits(new Date(iso).toLocaleDateString(lang === "bn" ? "bn-BD-u-nu-latn" : "en-GB", { day: "numeric", month: "short", year: "numeric" }), lang);
}

export function DocumentsView({ lang }: { lang: Lang }) {
  const T = DS[lang];
  const router = useRouter();
  const vault = useVault();
  const draft = useDraft();
  const sync = useSync();
  const { file } = useActiveFile();
  const [docs, setDocs] = useState<DocItem[] | null>(null);
  const [cat, setCat] = useState<DocCategory>("salary");
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<{ doc: DocItem; url: string } | null>(null);
  const [reading, setReading] = useState<DocItem | null>(null);
  const previewRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const readOnly = file?.stage === "archived" || Boolean(sync.readOnly);
  const unlocked = vault.status === "unlocked";
  const redirecting = useAuthRedirect(lang, "documents");

  const reload = useCallback(async () => {
    if (!file) return;
    try {
      setDocs(await vault.listDocs(file.id));
    } catch (e) {
      setErrors([T.err[errorCode(e)] ?? T.err.network]);
    }
  }, [file, vault, T]);

  useEffect(() => {
    if (unlocked && file) reload();
  }, [unlocked, file, reload]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  useEffect(() => { if (preview) previewRef.current?.focus(); }, [preview]);

  const announce = (m: string) => { setStatus(""); requestAnimationFrame(() => setStatus(m)); };

  const upload = async (list: FileList | File[] | null) => {
    if (!file || !list?.length || readOnly) return;
    setBusy(true);
    setErrors([]);
    const errs: string[] = [];
    for (const f of Array.from(list)) {
      announce(T.uploading(f.name));
      try {
        const p = await prepare(f);
        await vault.uploadDoc(file.id, p.bytes, { name: p.name, type: p.type, size: p.bytes.length, category: cat });
        announce(T.uploaded(p.name));
      } catch (e) {
        const code = e instanceof PrepError ? e.code : errorCode(e);
        errs.push(`${f.name}: ${T.err[code] ?? T.err.network}`);
      }
    }
    setErrors(errs);
    setBusy(false);
    if (inputRef.current) inputRef.current.value = "";
    await reload();
  };

  const bytesOf = async (d: DocItem) => new Blob([(await vault.downloadDoc(file!.id, d.id)) as BlobPart], { type: d.meta.type });

  const view = async (d: DocItem) => {
    try {
      const url = URL.createObjectURL(await bytesOf(d));
      setPreview((old) => { if (old) URL.revokeObjectURL(old.url); return { doc: d, url }; });
    } catch (e) {
      setErrors([T.err[errorCode(e)] ?? T.err.network]);
    }
  };
  const download = async (d: DocItem) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await bytesOf(d));
    a.download = d.meta.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importFrom = async (d: DocItem) => {
    setPendingImport(new File([await bytesOf(d)], d.meta.name, { type: "application/pdf" }));
    router.push(`/${lang}/report#import`);
  };

  let body: React.ReactNode;
  if (redirecting) {
    body = <p role="status" className="text-sm text-ink-2">{FS[lang].working}</p>;
  } else if (!unlocked || !file) {
    body = (
      <div className="flex flex-col gap-4">
        <Alert tone="info">{!unlocked ? FS[lang].needAccount : T.needFile}</Alert>
        <ButtonLink href={`/${lang}/${unlocked ? "files" : "account"}`} icon={unlocked ? "folder" : "login"} className="self-start">
          {unlocked ? T.allFiles : FS[lang].goAccount}
        </ButtonLink>
      </div>
    );
  } else {
    const groups = DOC_CATS.map((c) => ({ c, list: (docs ?? []).filter((d) => d.meta.category === c) })).filter((g) => g.list.length);
    body = (
      <>
        <Alert tone="info">{T.e2e}</Alert>
        {readOnly ? (
          <Alert tone="neutral">{T.readOnly}</Alert>
        ) : (
          <section
            aria-labelledby="up-h"
            className={cn(card, dragging && "border-brand bg-brand-tint")}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); upload(e.dataTransfer.files); }}
          >
            <h2 id="up-h" className="sr-only">{T.choose}</h2>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex flex-1 flex-col gap-2">
                <label htmlFor="doc-cat" className="text-sm font-medium lh-20">{T.type}</label>
                <select id="doc-cat" value={cat} onChange={(e) => setCat(e.target.value as DocCategory)} className={field}>
                  {DOC_CATS.map((c) => <option key={c} value={c}>{T.cats[c]}</option>)}
                </select>
              </div>
              <label htmlFor="doc-file" className={cn("inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] bg-brand px-4 text-sm font-medium text-white focus-within:shadow-ring hover:bg-brand-hover", busy && "pointer-events-none opacity-50")}>
                <Icon name="upload_file" size={18} />{T.choose}
                <input ref={inputRef} id="doc-file" type="file" multiple accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" className="sr-only" disabled={busy}
                  onChange={(e) => upload(e.target.files)} />
              </label>
            </div>
            <p className="flex items-center gap-2 text-[13px] text-ink-2"><Icon name="move_to_inbox" size={16} />{T.drop}</p>
          </section>
        )}
        {errors.length > 0 && (
          <Alert tone="error" role="alert">
            <ul className="flex flex-col gap-1">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </Alert>
        )}

        {reading && (
          <OcrPanel key={reading.id} lang={lang} name={reading.meta.name} category={reading.meta.category} type={reading.meta.type}
            getBlob={() => bytesOf(reading)} onClose={() => setReading(null)} />
        )}

        {preview && (
          <section aria-labelledby="pv-h" className={card}>
            <div className="flex items-center gap-3">
              <h2 id="pv-h" ref={previewRef} tabIndex={-1} className="min-w-0 flex-1 truncate text-base font-semibold outline-none">{preview.doc.meta.name}</h2>
              <Button variant="ghost" icon="close" onClick={() => setPreview(null)}>{T.close}</Button>
            </div>
            {preview.doc.meta.type === "application/pdf" ? (
              <iframe src={preview.url} title={T.previewOf(preview.doc.meta.name)} className="h-[70vh] w-full rounded-[var(--radius-md)] border border-line" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.url} alt={T.previewOf(preview.doc.meta.name)} className="max-h-[70vh] w-auto self-center rounded-[var(--radius-md)] border border-line" />
            )}
          </section>
        )}

        {docs && docs.length === 0 && <p className="text-sm text-ink-2">{T.none}</p>}
        {groups.map((g) => (
          <section key={g.c} aria-labelledby={`cat-${g.c}`} className="flex flex-col gap-3">
            <h2 id={`cat-${g.c}`} className="text-base font-semibold lh-24">
              {T.cats[g.c]} <span className="font-normal text-ink-2">({digits(g.list.length, lang)})</span>
            </h2>
            <ul className="flex flex-col gap-3">
              {g.list.map((d) => (
                <DocRow key={d.id} lang={lang} d={d} readOnly={readOnly} onView={() => view(d)} onDownload={() => download(d)}
                  onRead={canRead(d.meta.category) && !readOnly ? () => { setReading(d); window.scrollTo({ top: 0, behavior: "smooth" }); } : undefined}
                  onImport={d.meta.category === "lastReturn" && d.meta.type === "application/pdf" && !readOnly ? () => importFrom(d) : undefined}
                  onDelete={async (pw) => {
                    await vault.deleteDoc(file.id, d.id, pw);
                    if (preview?.doc.id === d.id) setPreview(null);
                    announce(T.deleted(d.meta.name));
                    await reload();
                  }} />
              ))}
            </ul>
          </section>
        ))}
      </>
    );
  }

  return (
    <>
      <AppShell lang={lang} current="documents" savedAt={draft.savedAt} hrefFor={(l) => `/${l}/documents`}>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
        <Link href={`/${lang}/files`} className="inline-flex items-center gap-2 self-start text-[13px] font-medium text-brand hover:underline">
          <Icon name="arrow_back" size={16} />{T.allFiles}
        </Link>
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold lh-32">{T.title}</h1>
          {file?.name && <p className="text-[15px] font-medium text-ink">{digits(FS[lang].chipLabel(file.name, fmtTin(file.tin ?? "")), lang)}</p>}
          <p className="text-[15px] lh-24 text-ink-2">{T.lead}</p>
        </div>
        {body}
        <p role="status" aria-live="polite" className="sr-only">{status}</p>
      </main>
      </AppShell>
    </>
  );
}

export function DocRow({ lang, d, readOnly, onView, onDownload, onImport, onRead, onDelete }: {
  lang: Lang; d: DocItem; readOnly: boolean; onView: () => void; onDownload: () => void; onImport?: () => void; onRead?: () => void; onDelete: (pw: string) => Promise<void>;
}) {
  const T = DS[lang];
  const [confirming, setConfirming] = useState(false);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isPdf = d.meta.type === "application/pdf";
  const sr = <span className="sr-only"> · {d.meta.name}</span>;
  return (
    <li className={card}>
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-tint text-brand">
          <Icon name={isPdf ? "picture_as_pdf" : "image"} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="truncate text-[15px] font-semibold lh-24">{d.meta.name}</h3>
          <p className="text-[13px] lh-20 text-ink-2">{isPdf ? "PDF" : d.meta.type === "image/png" ? "PNG" : "JPG"} · {digits(fmtSize(d.meta.size), lang)} · {T.added(fmtDate(d.createdAt, lang))}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 sm:pl-[52px]">
        <Button variant="outline" icon="visibility" onClick={onView}>{T.view}{sr}</Button>
        <Button variant="ghost" icon="download" onClick={onDownload}>{T.download}{sr}</Button>
        {onRead && <Button variant="ghost" icon="document_scanner" onClick={onRead}>{OS[lang].read}{sr}</Button>}
        {onImport && <Button variant="ghost" icon="upload_file" onClick={onImport}>{T.importValues}{sr}</Button>}
        {!readOnly && !confirming && <Button variant="ghost" icon="delete" onClick={() => setConfirming(true)}>{T.del}{sr}</Button>}
      </div>
      {confirming && (
        <form className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-err-border p-4 sm:ml-[52px]" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try { await onDelete(pw); } catch (x) { setErr(errorCode(x)); setBusy(false); }
        }}>
          <label htmlFor={`del-${d.id}`} className="text-sm font-medium lh-20">{T.delConfirm}</label>
          <PasswordInput id={`del-${d.id}`} lang={lang} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
          {err && <p role="alert" className="text-[13px] font-medium text-err-ink">{T.err[err] ?? T.err.network}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="outline" icon="delete" className="border-err-border text-err-ink" disabled={busy || !pw}>{T.delBtn}</Button>
            <Button variant="ghost" onClick={() => { setConfirming(false); setPw(""); setErr(null); }}>{T.cancel}</Button>
          </div>
        </form>
      )}
    </li>
  );
}
