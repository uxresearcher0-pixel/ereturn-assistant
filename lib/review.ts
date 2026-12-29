"use client";
import * as C from "./crypto";
import type { Answers } from "./store";

/** What the taxpayer sees: a snapshot of the draft, encrypted with a key that lives only in the link. */
export type Snapshot = { v: 1; name: string; tin: string; ay: string; answers: Answers; sentAt: string };
export type Decision = "approved" | "changes";
export type DecisionNote = { name: string; note: string };
export type ShareInfo = {
  id: string; createdAt: string; expiresAt: string; revokedAt: string | null;
  decision: Decision | null; decidedAt: string | null; note: DecisionNote | null; link: string | null; fp: string;
};

export function parseFragment(hash: string) {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const t = p.get("t"), k = p.get("k");
  return t && k ? { token: t, key: k } : null;
}

export async function fetchReview(token: string, key: string) {
  const res = await fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), cache: "no-store" });
  if (!res.ok) throw Object.assign(new Error("review"), { code: res.status === 404 ? "not_found" : "network" });
  const d = (await res.json()) as { ciphertext: string; iv: string; expiresAt: string; decision: Decision | null; decidedAt: string | null };
  const snapshot = await C.decryptJson<Snapshot>(C.b64.from(key), d.ciphertext, d.iv).catch(() => {
    throw Object.assign(new Error("review"), { code: "bad_key" });
  });
  return { snapshot, expiresAt: d.expiresAt, decision: d.decision, decidedAt: d.decidedAt };
}

export async function sendDecision(token: string, key: string, decision: Decision, note: DecisionNote) {
  const n = await C.encryptJson(C.b64.from(key), note);
  const res = await fetch("/api/review/decide", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, decision, noteCt: n.ciphertext, noteIv: n.iv }),
  });
  if (!res.ok) {
    const e = ((await res.json().catch(() => ({}))) as { error?: string }).error;
    throw Object.assign(new Error("decide"), { code: e ?? "network" });
  }
}
