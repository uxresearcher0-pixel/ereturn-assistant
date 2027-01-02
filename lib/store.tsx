"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { draftKey, useActiveFile } from "./active-file";

export type ScreenAnswer = { opts?: Record<number, number[]>; fields?: Record<number, string>; filingPeriodVersion?: 2 };
export type Answers = Record<string, ScreenAnswer>;
type Draft = { answers: Answers; savedAt: string | null };


type Ctx = {
  /** The file whose draft is loaded (null = the device-only draft used when signed out). */
  fileId: string | null;
  loaded: boolean;
  answers: Answers;
  savedAt: string | null;
  setOption: (screen: string, block: number, values: number[]) => void;
  setField: (screen: string, field: number, value: string) => void;
  save: () => void;
  clear: () => void;
  replaceAll: (answers: Answers) => void;
  announce: (msg: string) => void;
  announcement: string;
};

const DraftContext = createContext<Ctx | null>(null);

function merge(base: Answers, over: Answers): Answers {
  const out: Answers = { ...base };
  for (const [id, a] of Object.entries(over)) {
    out[id] = { ...base[id], opts: { ...base[id]?.opts, ...a.opts }, fields: { ...base[id]?.fields, ...a.fields } };
  }
  return out;
}

function stamp() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * Drafts are kept in this browser (localStorage), one per tax file. When signed in, CloudSync backs the
 * open file's draft up, encrypted; signed out, the device-only draft is never sent anywhere.
 */
export function DraftProvider({ children }: { children: React.ReactNode }) {
  const { file, ready } = useActiveFile();
  const fileId = file?.id ?? null;
  const KEY = draftKey(fileId);
  const [draft, setDraft] = useState<Draft & { key: string | null }>({ answers: {}, savedAt: null, key: null });
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    if (!ready) return;
    let next: Draft = { answers: {}, savedAt: null };
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) next = JSON.parse(raw);
    } catch {
      /* storage unavailable: keep in-memory draft */
    }
    setDraft((d) => {
      // Keystrokes made before the first load (d.key still null) are kept on top of the stored draft.
      if (d.key !== null || !Object.keys(d.answers).length) return { ...next, key: KEY };
      const merged = merge(next.answers, d.answers);
      try {
        window.localStorage.setItem(KEY, JSON.stringify({ answers: merged, savedAt: d.savedAt }));
      } catch {}
      return { answers: merged, savedAt: d.savedAt, key: KEY };
    });
  }, [KEY, ready]);

  const persist = useCallback(
    (next: Draft) => {
      try {
        window.localStorage.setItem(KEY, JSON.stringify({ answers: next.answers, savedAt: next.savedAt }));
      } catch {
        /* ignore quota / private mode */
      }
    },
    [KEY]
  );

  // Autosave on every change (cheap, synchronous) so no edit is lost on navigation or reload.
  const update = useCallback(
    (fn: (a: Answers) => Answers) => {
      setDraft((d) => {
        if (d.key !== null && d.key !== KEY) return d; // another file is still loading: never write one file's answers under another's key
        const next = { answers: fn(d.answers), savedAt: stamp(), key: d.key };
        if (d.key === KEY) persist(next);
        return next;
      });
    },
    [persist, KEY]
  );

  const value = useMemo<Ctx>(
    () => ({
      fileId,
      loaded: draft.key === KEY,
      answers: draft.key === KEY || draft.key === null ? draft.answers : {},
      savedAt: draft.savedAt,
      setOption: (screen, block, values) =>
        update((a) => ({ ...a, [screen]: { ...a[screen], ...(screen === "T00" && block === 0 ? { filingPeriodVersion: 2 as const } : {}), opts: { ...a[screen]?.opts, [block]: values } } })),
      setField: (screen, field, v) =>
        update((a) => ({ ...a, [screen]: { ...a[screen], fields: { ...a[screen]?.fields, [field]: v } } })),
      save: () => {
        const next = { answers: draft.answers, savedAt: stamp(), key: KEY };
        persist(next);
        setDraft(next);
      },
      replaceAll: (answers) => {
        const next = { answers, savedAt: stamp(), key: KEY };
        persist(next);
        setDraft(next);
      },
      clear: () => {
        try {
          window.localStorage.removeItem(KEY);
        } catch {}
        setDraft({ answers: {}, savedAt: null, key: KEY });
      },
      announce: (msg) => {
        // Re-set so identical messages are announced again.
        setAnnouncement("");
        requestAnimationFrame(() => setAnnouncement(msg));
      },
      announcement,
    }),
    [draft, update, persist, announcement, fileId, KEY]
  );

  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

export function useDraft() {
  const ctx = useContext(DraftContext);
  if (!ctx) throw new Error("useDraft must be used inside DraftProvider");
  return ctx;
}
