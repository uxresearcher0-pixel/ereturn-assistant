"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/** The tax file open in this tab. Kept per tab (sessionStorage), so different tabs can hold different clients. */
export type ActiveFile = { id: string; name?: string; tin?: string; stage?: string };

const SLOT = "ereturn-assistant:active-file";
type Ctx = { file: ActiveFile | null; ready: boolean; setFile: (f: ActiveFile | null) => void };
const C = createContext<Ctx | null>(null);

export function ActiveFileProvider({ children }: { children: React.ReactNode }) {
  const [file, set] = useState<ActiveFile | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      // "?file=<id>" opens a file in a new tab; it's moved into this tab's storage and taken out of the address.
      const url = new URL(location.href);
      const q = url.searchParams.get("file");
      if (q && /^[0-9a-f-]{36}$/i.test(q)) {
        sessionStorage.setItem(SLOT, JSON.stringify({ id: q }));
        url.searchParams.delete("file");
        history.replaceState(history.state, "", url.pathname + url.search + url.hash);
      }
      const raw = sessionStorage.getItem(SLOT);
      if (raw) set(JSON.parse(raw));
    } catch {}
    setReady(true);
  }, []);

  const setFile = useCallback((f: ActiveFile | null) => {
    try {
      if (f) sessionStorage.setItem(SLOT, JSON.stringify(f));
      else sessionStorage.removeItem(SLOT);
    } catch {}
    set(f);
  }, []);

  const value = useMemo(() => ({ file, ready, setFile }), [file, ready, setFile]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useActiveFile() {
  const v = useContext(C);
  if (!v) throw new Error("useActiveFile must be used inside ActiveFileProvider");
  return v;
}

export const draftKey = (fileId: string | null) => (fileId ? `ereturn-assistant:draft:file:${fileId}` : "ereturn-assistant:draft:v1");
export const syncKey = (fileId: string) => `ereturn-assistant:sync:file:${fileId}`;

/** Removes every cached client draft from this browser (on sign-out, so a shared computer keeps nothing). */
export function purgeFileCaches() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("ereturn-assistant:draft:file:") || k.startsWith("ereturn-assistant:sync:file:")) localStorage.removeItem(k);
  } catch {}
}
