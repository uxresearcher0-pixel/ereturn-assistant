"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import * as C from "./crypto";
import type { Answers } from "./store";

export const ASSESSMENT_YEAR = "2026-2027";
const KEY_SLOT = "ereturn-assistant:vault-key"; // sessionStorage: this tab only, cleared when it closes

export type VaultStatus = "loading" | "unavailable" | "signedOut" | "locked" | "unlocked";
export type ReturnMeta = { year: string; status: "draft" | "submitted"; submittedAt: string | null; updatedAt: string; versions: number };
type SessionUser = { email: string; kdfSalt: string; kdfIterations: number; wrappedKey: string };
export type Backup = { answers: Answers; savedAt: string; app: "ereturn-assistant"; schema: 1 };

class ApiError extends Error {
  constructor(public code: string, public status: number) {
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
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? "network", res.status);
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
};

const VaultContext = createContext<Ctx | null>(null);

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>("loading");
  const [user, setUser] = useState<SessionUser | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const keyRef = useRef<Uint8Array | null>(null);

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
  return e instanceof ApiError ? e.code : "network";
}
