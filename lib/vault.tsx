"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import * as C from "./crypto";
import type { Decision, DecisionNote, ShareInfo, Snapshot } from "./review";
import { purgeFileCaches } from "./active-file";
import type { Answers } from "./store";

export const ASSESSMENT_YEAR = "2026-2027";
const KEY_SLOT = "ereturn-assistant:vault-key"; // sessionStorage: this tab only, cleared when it closes

export type VaultStatus = "loading" | "unavailable" | "signedOut" | "locked" | "unlocked";
export type ReturnMeta = { year: string; status: "draft" | "submitted"; submittedAt: string | null; updatedAt: string; versions: number };
type SessionUser = { email: string; kdfSalt: string; kdfIterations: number; wrappedKey: string };
export type Backup = { answers: Answers; savedAt: string; app: "ereturn-assistant"; schema: 1 };
export type Profile = { name: string; tin: string; nid?: string; mobile?: string; note?: string };
export type Stage = "draft" | "ready" | "approved" | "filed" | "closed" | "archived";
export const STAGES: Stage[] = ["draft", "ready", "approved", "filed", "closed", "archived"];
export type TaxFile = {
  id: string;
  profile: Profile;
  stage: Stage;
  archivedAt: string | null;
  retainUntil: string | null;
  deleteRequestedAt: string | null;
  updatedAt: string;
  returns: { year: string; status: "draft" | "submitted"; version: number; updatedAt: string }[];
  approval: { state: "waiting" | "approved" | "changes" | "revoked" | "expired"; decidedAt: string | null } | null;
};
export type DocCategory = "salary" | "bank" | "investment" | "tds" | "lastReturn" | "acknowledgement" | "id" | "other";
export type DocMeta = { name: string; type: string; size: number; category: DocCategory };
export type DocItem = { id: string; meta: DocMeta; size: number; createdAt: string };
export type FileReturn = { answers: Answers; version: number; status: "draft" | "submitted" };

export class ApiError extends Error {
  constructor(public code: string, public status: number, public data: Record<string, unknown> = {}) {
    super(code);
  }
}

async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? "GET",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? "network", res.status, data as Record<string, unknown>);
  return data as T;
}

type Ctx = {
  status: VaultStatus;
  email: string | null;
  lastBackup: string | null;
  backupError: string | null;
  signUp: (email: string, password: string) => Promise<string>;
  signIn: (email: string, password: string) => Promise<void>;
  unlock: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  recover: (email: string, code: string, newPassword: string) => Promise<void>;
  backup: (answers: Answers, opts?: { submitted?: boolean }) => Promise<void>;
  list: () => Promise<ReturnMeta[]>;
  load: (year: string) => Promise<Backup>;
  files: () => Promise<{ files: TaxFile[]; undoDays: number }>;
  createFile: (profile: Profile) => Promise<string>;
  updateFile: (id: string, change: { profile?: Profile; stage?: Stage }) => Promise<void>;
  archiveFile: (id: string, years: number) => Promise<string>;
  requestDelete: (id: string, password: string, tin: string) => Promise<void>;
  restoreFile: (id: string) => Promise<void>;
  loadFileReturn: (id: string, year?: string) => Promise<FileReturn | null>;
  /** Saves; throws ApiError("conflict") if another tab or device saved first, unless force. Returns the new version. */
  saveFileReturn: (id: string, answers: Answers, base: number, opts?: { force?: boolean; submitted?: boolean }) => Promise<number>;
  markBackedUp: (error?: string | null) => void;
  listDocs: (fileId: string) => Promise<DocItem[]>;
  uploadDoc: (fileId: string, bytes: Uint8Array, meta: DocMeta) => Promise<string>;
  downloadDoc: (fileId: string, docId: string) => Promise<Uint8Array>;
  deleteDoc: (fileId: string, docId: string, password: string) => Promise<void>;
  createShare: (fileId: string, snapshot: Snapshot, fp: string, lang: string) => Promise<string>;
  listShares: (fileId: string) => Promise<ShareInfo[]>;
  revokeShare: (fileId: string, shareId: string) => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
};

const VaultContext = createContext<Ctx | null>(null);

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>("loading");
  const [user, setUser] = useState<SessionUser | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const keyRef = useRef<Uint8Array | null>(null);

  const need = () => {
    if (!keyRef.current) throw new ApiError("locked", 401);
    return keyRef.current;
  };
  const tagOf = async (key: Uint8Array, tin: string) => {
    const n = C.normalizeTin(tin);
    return n ? C.tinTag(key, n) : undefined;
  };

  const keep = (key: Uint8Array) => {
    keyRef.current = key;
    try {
      sessionStorage.setItem(KEY_SLOT, C.b64.to(key));
    } catch {}
    setStatus("unlocked");
  };

  const refresh = useCallback(async () => {
    try {
      const s = await api<{ available: boolean; user: SessionUser | null }>("/api/auth/session");
      if (!s.available) return setStatus("unavailable");
      setUser(s.user);
      if (!s.user) {
        sessionStorage.removeItem(KEY_SLOT);
        return setStatus("signedOut");
      }
      const saved = sessionStorage.getItem(KEY_SLOT);
      if (saved) {
        keyRef.current = C.b64.from(saved);
        setStatus("unlocked");
      } else setStatus("locked");
    } catch {
      setStatus("unavailable");
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const value = useMemo<Ctx>(
    () => ({
      status,
      email: user?.email ?? null,
      lastBackup,
      backupError,
      async signUp(email, password) {
        const kdfSalt = C.newSalt();
        const { authKey, wrapKey } = await C.fromPassword(password, kdfSalt, 600_000);
        const dataKey = C.newDataKey();
        const code = C.newRecoveryCode();
        const rec = await C.fromRecoveryCode(code, email.trim().toLowerCase());
        await api("/api/auth/signup", {
          method: "POST",
          body: {
            email,
            kdfSalt,
            authKey,
            wrappedKey: await C.wrap(dataKey, wrapKey),
            recoveryAuthKey: rec.authKey,
            recoveryWrappedKey: await C.wrap(dataKey, rec.wrapKey),
          },
        });
        keep(dataKey);
        await refresh();
        return code;
      },
      async signIn(email, password) {
        const pre = await api<{ kdfSalt: string; kdfIterations: number }>("/api/auth/prelogin", { method: "POST", body: { email } });
        const { authKey, wrapKey } = await C.fromPassword(password, pre.kdfSalt, pre.kdfIterations);
        const r = await api<{ wrappedKey: string }>("/api/auth/login", { method: "POST", body: { email, authKey } });
        keep(await C.unwrap(r.wrappedKey, wrapKey));
        await refresh();
      },
      async unlock(password) {
        if (!user) throw new ApiError("signed_out", 401);
        const { wrapKey } = await C.fromPassword(password, user.kdfSalt, user.kdfIterations);
        try {
          keep(await C.unwrap(user.wrappedKey, wrapKey));
        } catch {
          throw new ApiError("wrong_credentials", 401);
        }
      },
      async signOut() {
        await api("/api/auth/logout", { method: "POST" }).catch(() => {});
        keyRef.current = null;
        sessionStorage.removeItem(KEY_SLOT);
        sessionStorage.removeItem("ereturn-assistant:active-file");
        purgeFileCaches();
        setUser(null);
        setLastBackup(null);
        setStatus("signedOut");
      },
      async recover(email, code, newPassword) {
        const e = email.trim().toLowerCase();
        const rec = await C.fromRecoveryCode(code, e);
        const r = await api<{ recoveryWrappedKey: string }>("/api/auth/recover", { method: "POST", body: { email: e, recoveryAuthKey: rec.authKey } });
        let dataKey: Uint8Array;
        try {
          dataKey = await C.unwrap(r.recoveryWrappedKey, rec.wrapKey);
        } catch {
          throw new ApiError("wrong_credentials", 401);
        }
        const newKdfSalt = C.newSalt();
        const p = await C.fromPassword(newPassword, newKdfSalt, 600_000);
        await api("/api/auth/recover", {
          method: "POST",
          body: { email: e, recoveryAuthKey: rec.authKey, newKdfSalt, newAuthKey: p.authKey, newWrappedKey: await C.wrap(dataKey, p.wrapKey) },
        });
        keep(dataKey);
        await refresh();
      },
      async backup(answers, opts) {
        const key = keyRef.current;
        if (!key) return;
        try {
          const payload: Backup = { answers, savedAt: new Date().toISOString(), app: "ereturn-assistant", schema: 1 };
          const sealed = await C.encryptJson(key, payload);
          await api(`/api/returns/${ASSESSMENT_YEAR}`, {
            method: "PUT",
            body: { ...sealed, status: opts?.submitted ? "submitted" : "draft", submittedAt: opts?.submitted ? new Date().toISOString().slice(0, 10) : undefined },
          });
          const d = new Date();
          setLastBackup(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
          setBackupError(null);
        } catch (e) {
          setBackupError(e instanceof ApiError ? e.code : "network");
          if (e instanceof ApiError && e.status === 401) refresh();
        }
      },
      async list() {
        return (await api<{ returns: ReturnMeta[] }>("/api/returns")).returns;
      },
      async load(year) {
        const key = keyRef.current;
        if (!key) throw new ApiError("locked", 401);
        const r = await api<{ ciphertext: string; iv: string }>(`/api/returns/${year}`);
        return C.decryptJson<Backup>(key, r.ciphertext, r.iv);
      },
      async files() {
        const key = need();
        const r = await api<{ files: (Omit<TaxFile, "profile"> & { ciphertext: string; iv: string })[]; undoDays: number }>("/api/files");
        const files = await Promise.all(
          r.files.map(async ({ ciphertext, iv, ...f }) => ({ ...f, profile: await C.decryptJson<Profile>(key, ciphertext, iv) }))
        );
        return { files, undoDays: r.undoDays };
      },
      async createFile(profile) {
        const key = need();
        const r = await api<{ id: string }>("/api/files", { method: "POST", body: { ...(await C.encryptJson(key, profile)), tinTag: await tagOf(key, profile.tin) } });
        return r.id;
      },
      async updateFile(id, change) {
        const key = need();
        const body: Record<string, unknown> = {};
        if (change.profile) Object.assign(body, await C.encryptJson(key, change.profile), { tinTag: await tagOf(key, change.profile.tin) });
        if (change.stage) body.stage = change.stage;
        await api(`/api/files/${id}`, { method: "PATCH", body });
      },
      async archiveFile(id, years) {
        return (await api<{ retainUntil: string }>(`/api/files/${id}/archive`, { method: "POST", body: { years } })).retainUntil;
      },
      async requestDelete(id, password, tin) {
        const key = need();
        if (!user) throw new ApiError("signed_out", 401);
        const { authKey } = await C.fromPassword(password, user.kdfSalt, user.kdfIterations);
        await api(`/api/files/${id}/delete`, { method: "POST", body: { authKey, tinTag: await tagOf(key, tin) } });
      },
      async restoreFile(id) {
        await api(`/api/files/${id}/restore`, { method: "POST" });
      },
      async loadFileReturn(id, year = ASSESSMENT_YEAR) {
        const key = need();
        try {
          const r = await api<{ ciphertext: string; iv: string; version: number; status: "draft" | "submitted" }>(`/api/files/${id}/returns/${year}`);
          const b = await C.decryptJson<Backup>(key, r.ciphertext, r.iv);
          return { answers: b.answers, version: r.version, status: r.status };
        } catch (e) {
          if (e instanceof ApiError && e.status === 404) return null;
          throw e;
        }
      },
      async saveFileReturn(id, answers, base, opts) {
        const key = need();
        const payload: Backup = { answers, savedAt: new Date().toISOString(), app: "ereturn-assistant", schema: 1 };
        const r = await api<{ version: number }>(`/api/files/${id}/returns/${ASSESSMENT_YEAR}`, {
          method: "PUT",
          body: { ...(await C.encryptJson(key, payload)), baseVersion: base, force: opts?.force === true, status: opts?.submitted ? "submitted" : "draft" },
        });
        return r.version;
      },
      async listDocs(fileId) {
        const key = need();
        const r = await api<{ documents: { id: string; metaCt: string; metaIv: string; size: number; createdAt: string }[] }>(`/api/files/${fileId}/documents`);
        return Promise.all(r.documents.map(async (d) => ({ id: d.id, size: d.size, createdAt: d.createdAt, meta: await C.decryptJson<DocMeta>(key, d.metaCt, d.metaIv) })));
      },
      async uploadDoc(fileId, bytes, meta) {
        const key = need();
        const m = await C.encryptJson(key, meta);
        const body = await C.encryptBytes(key, bytes);
        const res = await fetch(`/api/files/${fileId}/documents`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream", "X-Doc-Meta": `${m.iv}.${m.ciphertext}` },
          body: body as BodyInit,
          credentials: "same-origin",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new ApiError((data as { error?: string }).error ?? (res.status === 413 ? "too_large" : "network"), res.status);
        return (data as { id: string }).id;
      },
      async downloadDoc(fileId, docId) {
        const key = need();
        const res = await fetch(`/api/files/${fileId}/documents/${docId}`, { credentials: "same-origin", cache: "no-store" });
        if (!res.ok) throw new ApiError("network", res.status);
        return C.decryptBytes(key, new Uint8Array(await res.arrayBuffer()));
      },
      async deleteDoc(fileId, docId, password) {
        if (!user) throw new ApiError("signed_out", 401);
        const { authKey } = await C.fromPassword(password, user.kdfSalt, user.kdfIterations);
        await api(`/api/files/${fileId}/documents/${docId}`, { method: "DELETE", body: { authKey } });
      },
      async createShare(fileId, snapshot, fp, lang) {
        const key = need();
        const shareKey = C.newDataKey();
        const token = C.randomToken();
        const link = `${location.origin}/${lang}/review#t=${token}&k=${C.b64.to(shareKey)}`;
        const body = await C.encryptJson(shareKey, snapshot);
        const env = await C.encryptJson(key, { k: C.b64.to(shareKey), link, fp });
        await api(`/api/files/${fileId}/shares`, {
          method: "POST",
          body: { ...body, keyCt: env.ciphertext, keyIv: env.iv, tokenHash: await C.sha256b64(token) },
        });
        return link;
      },
      async listShares(fileId) {
        const key = need();
        type Row = { id: string; keyCt: string; keyIv: string; createdAt: string; expiresAt: string; revokedAt: string | null; decision: Decision | null; noteCt: string | null; noteIv: string | null; decidedAt: string | null };
        const r = await api<{ shares: Row[] }>(`/api/files/${fileId}/shares`);
        return Promise.all(r.shares.map(async (s) => {
          const env = await C.decryptJson<{ k: string; link: string; fp: string }>(key, s.keyCt, s.keyIv);
          const note = s.noteCt && s.noteIv ? await C.decryptJson<DecisionNote>(C.b64.from(env.k), s.noteCt, s.noteIv).catch(() => null) : null;
          return { id: s.id, createdAt: s.createdAt, expiresAt: s.expiresAt, revokedAt: s.revokedAt, decision: s.decision, decidedAt: s.decidedAt, note, link: env.link, fp: env.fp };
        }));
      },
      async revokeShare(fileId, shareId) {
        await api(`/api/files/${fileId}/shares/${shareId}`, { method: "DELETE" });
      },
      markBackedUp(error) {
        if (error) return setBackupError(error);
        const d = new Date();
        setLastBackup(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
        setBackupError(null);
      },
      async deleteAccount(password) {
        if (!user) throw new ApiError("signed_out", 401);
        const { authKey } = await C.fromPassword(password, user.kdfSalt, user.kdfIterations);
        await api("/api/auth/delete", { method: "POST", body: { authKey } });
        keyRef.current = null;
        sessionStorage.clear();
        purgeFileCaches();
        setUser(null);
        setStatus("signedOut");
      },
    }),
    [status, user, lastBackup, backupError, refresh]
  );

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

export function useVault() {
  const v = useContext(VaultContext);
  if (!v) throw new Error("useVault must be used inside VaultProvider");
  return v;
}

export function errorCode(e: unknown) {
  if (e instanceof ApiError) return e.code;
  const code = (e as { code?: unknown })?.code;
  return typeof code === "string" ? code : "network";
}
