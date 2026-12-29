"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { draftKey, syncKey, useActiveFile } from "@/lib/active-file";
import { normalizeTin } from "@/lib/crypto";
import type { Answers } from "@/lib/store";
import { useDraft } from "@/lib/store";
import { ApiError, ASSESSMENT_YEAR, useVault, type Profile } from "@/lib/vault";

/** Short non-reversible fingerprint, so storage never holds a second copy of the figures. */
export function fingerprint(v: unknown) {
  const str = JSON.stringify(v);
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  return `${str.length}:${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

type Meta = { base: number; fp: string };
const readMeta = (id: string): Meta => {
  try {
    return JSON.parse(localStorage.getItem(syncKey(id)) ?? "") as Meta;
  } catch {
    return { base: 0, fp: "" };
  }
};
const writeMeta = (id: string, m: Meta) => {
  try {
    localStorage.setItem(syncKey(id), JSON.stringify(m));
  } catch {}
};

/** Builds a file profile from the taxpayer details typed on the report page (REPORT fields 0 = name, 1 = NID, 2 = TIN, 10 = mobile). */
export function profileFrom(a: Answers, fallbackName: string): Profile {
  const f = a.REPORT?.fields ?? {};
  return { name: f[0]?.trim() || fallbackName, tin: normalizeTin(f[2] ?? "") ?? "", nid: f[1] || undefined, mobile: f[10] || undefined };
}
/** The reverse: a new file starts with its profile filled into the taxpayer details. */
export function answersFrom(p: Profile): Answers {
  const fields: Record<number, string> = { 0: p.name, 2: p.tin };
  if (p.nid) fields[1] = p.nid;
  if (p.mobile) fields[10] = p.mobile;
  return { REPORT: { fields } };
}

/** Seeds this browser's cache for a file before it's opened, so the draft loads straight away. */
export function seedFile(id: string, answers: Answers, version: number) {
  try {
    localStorage.setItem(draftKey(id), JSON.stringify({ answers, savedAt: null }));
  } catch {}
  writeMeta(id, { base: version, fp: fingerprint(answers) });
}

type SyncCtx = {
  conflict: boolean;
  readOnly: "archived" | "pending_deletion" | null;
  needsFile: boolean;
  submit: () => Promise<void>;
  useSaved: () => Promise<void>;
  keepMine: () => Promise<void>;
};
const Sync = createContext<SyncCtx | null>(null);
export const useSync = () => {
  const v = useContext(Sync);
  if (!v) throw new Error("useSync must be used inside CloudSync");
  return v;
};

/**
 * Keeps the open tax file's draft backed up, encrypted, a few seconds after each change. Every save
 * names the version it was based on; if another tab or device saved first, nothing is overwritten and
 * the user chooses which copy to keep. Signed in with no file yet, an existing draft becomes the first file.
 */
export function CloudSync({ children }: { children: React.ReactNode }) {
  const { answers, replaceAll, loaded, fileId } = useDraft();
  const { file, setFile, ready } = useActiveFile();
  const vault = useVault();
  const [conflict, setConflict] = useState(false);
  const [readOnly, setReadOnly] = useState<SyncCtx["readOnly"]>(null);
  const [needsFile, setNeedsFile] = useState(false);
  const migrating = useRef(false);
  const [recheck, setRecheck] = useState(0);
  const latest = useRef(answers);
  latest.current = answers;
  const opened = useRef<string | null>(null);
  const unlocked = vault.status === "unlocked";

  // Signed out (here or in another tab): close the file in this tab.
  useEffect(() => {
    if (ready && file && (vault.status === "signedOut" || vault.status === "unavailable")) setFile(null);
  }, [ready, file, vault.status, setFile]);

  // Signed in with no file open: if there are no files yet, the existing draft (or last year's single backup) becomes the first file.
  useEffect(() => {
    if (!unlocked || !ready || file || !loaded || migrating.current) return;
    migrating.current = true;
    const startFp = fingerprint(answers);
    (async () => {
      const { files } = await vault.files();
      if (files.length) return setNeedsFile(true);
      let source: Answers | null = Object.keys(answers).length ? answers : null;
      if (!source) {
        const legacy = await vault.list().catch(() => []);
        if (legacy.some((r) => r.year === ASSESSMENT_YEAR)) source = (await vault.load(ASSESSMENT_YEAR)).answers;
      }
      if (!source) return setNeedsFile(true);
      const profile = profileFrom(source, "My return");
      const id = await vault.createFile(profile);
      const version = await vault.saveFileReturn(id, source, 0);
      seedFile(id, source, version);
      vault.markBackedUp();
      setNeedsFile(false);
      setFile({ id, name: profile.name, tin: profile.tin, stage: "draft" });
    })()
      .catch(() => {})
      .finally(() => {
        migrating.current = false;
        // The draft changed while this check ran: run it again with the latest answers.
        if (fingerprint(latest.current) !== startFp) setRecheck((n) => n + 1);
      });
  }, [unlocked, ready, file, loaded, answers, vault, setFile, recheck]);

  // Opening a file (or unlocking with one open): fetch the saved copy and take it unless this tab has unsaved edits.
  useEffect(() => {
    if (!unlocked || !file || !loaded || fileId !== file.id || opened.current === file.id) return;
    opened.current = file.id;
    setNeedsFile(false);
    setConflict(false);
    (async () => {
      const { files } = await vault.files();
      const f = files.find((x) => x.id === file.id);
      if (!f) return setFile(null);
      setReadOnly(f.stage === "archived" ? "archived" : f.deleteRequestedAt ? "pending_deletion" : null);
      if (f.profile.name !== file.name || f.profile.tin !== file.tin || f.stage !== file.stage)
        setFile({ id: f.id, name: f.profile.name, tin: f.profile.tin, stage: f.stage });
      const saved = await vault.loadFileReturn(file.id);
      const meta = readMeta(file.id);
      if (!saved || saved.version === meta.base) return;
      const localEdited = Object.keys(answers).length > 0 && fingerprint(answers) !== meta.fp;
      if (localEdited) return setConflict(true);
      writeMeta(file.id, { base: saved.version, fp: fingerprint(saved.answers) });
      replaceAll(saved.answers);
    })().catch(() => {
      opened.current = null;
    });
  }, [unlocked, file, loaded, fileId, answers, vault, replaceAll, setFile]);

  useEffect(() => {
    if (!file) opened.current = null;
  }, [file]);

  const save = useCallback(
    async (opts?: { force?: boolean; submitted?: boolean }) => {
      if (!file || !unlocked) return;
      const meta = readMeta(file.id);
      try {
        const version = await vault.saveFileReturn(file.id, answers, meta.base, opts);
        writeMeta(file.id, { base: version, fp: fingerprint(answers) });
        setConflict(false);
        vault.markBackedUp();
      } catch (e) {
        if (e instanceof ApiError && e.code === "conflict") setConflict(true);
        else if (e instanceof ApiError && (e.code === "archived" || e.code === "pending_deletion")) setReadOnly(e.code);
        vault.markBackedUp(e instanceof ApiError ? e.code : "network");
      }
    },
    [file, unlocked, answers, vault]
  );

  // Autosave the open file a few seconds after each change.
  useEffect(() => {
    if (!unlocked || !file || !loaded || fileId !== file.id || opened.current !== file.id || conflict || readOnly) return;
    if (!Object.keys(answers).length || readMeta(file.id).fp === fingerprint(answers)) return;
    const t = setTimeout(() => save(), 2500);
    return () => clearTimeout(t);
  }, [answers, unlocked, file, loaded, fileId, conflict, readOnly, save]);

  const value: SyncCtx = {
    conflict,
    readOnly,
    needsFile: unlocked && !file && needsFile,
    async submit() {
      if (!file) return;
      await save({ submitted: true });
      const stage = file.stage ?? "draft";
      if (["draft", "ready", "approved"].includes(stage)) {
        await vault.updateFile(file.id, { stage: "filed" }).catch(() => {});
        setFile({ ...file, stage: "filed" });
      }
    },
    async useSaved() {
      if (!file) return;
      const saved = await vault.loadFileReturn(file.id);
      if (!saved) return setConflict(false);
      writeMeta(file.id, { base: saved.version, fp: fingerprint(saved.answers) });
      replaceAll(saved.answers);
      setConflict(false);
    },
    async keepMine() {
      await save({ force: true });
    },
  };

  return <Sync.Provider value={value}>{children}</Sync.Provider>;
}
