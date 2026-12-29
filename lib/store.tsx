"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type ScreenAnswer = { opts?: Record<number, number[]>; fields?: Record<number, string> };
export type Answers = Record<string, ScreenAnswer>;
type Draft = { answers: Answers; savedAt: string | null };

const KEY = "ereturn-assistant:draft:v1";

type Ctx = {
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

function stamp() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * Drafts live only in this browser (localStorage), as the spec requires:
 * no tax data is sent to a server.
 */
export function DraftProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState<Draft>({ answers: {}, savedAt: null });
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) setDraft(JSON.parse(raw));
    } catch {
      /* storage unavailable: keep in-memory draft */
    }
  }, []);

  const persist = useCallback((next: Draft) => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* ignore quota / private mode */
    }
  }, []);

  // Autosave on every change (cheap, synchronous) so no edit is lost on navigation or reload.
  const update = useCallback(
    (fn: (a: Answers) => Answers) => {
      setDraft((d) => {
        const next = { answers: fn(d.answers), savedAt: stamp() };
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const value = useMemo<Ctx>(
    () => ({
      answers: draft.answers,
      savedAt: draft.savedAt,
      setOption: (screen, block, values) =>
        update((a) => ({ ...a, [screen]: { ...a[screen], opts: { ...a[screen]?.opts, [block]: values } } })),
      setField: (screen, field, v) =>
        update((a) => ({ ...a, [screen]: { ...a[screen], fields: { ...a[screen]?.fields, [field]: v } } })),
      save: () => {
        const next = { answers: draft.answers, savedAt: stamp() };
        persist(next);
        setDraft(next);
      },
      replaceAll: (answers) => {
        const next = { answers, savedAt: stamp() };
        persist(next);
        setDraft(next);
      },
      clear: () => {
        try {
          window.localStorage.removeItem(KEY);
        } catch {}
        setDraft({ answers: {}, savedAt: null });
      },
      announce: (msg) => {
        // Re-set so identical messages are announced again.
        setAnnouncement("");
        requestAnimationFrame(() => setAnnouncement(msg));
      },
      announcement,
    }),
    [draft, update, persist, announcement]
  );

  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

export function useDraft() {
  const ctx = useContext(DraftContext);
  if (!ctx) throw new Error("useDraft must be used inside DraftProvider");
  return ctx;
}
