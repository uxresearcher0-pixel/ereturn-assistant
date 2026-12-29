"use client";
import { useEffect, useRef } from "react";
import { useDraft } from "@/lib/store";
import { ASSESSMENT_YEAR, useVault } from "@/lib/vault";

const LAST = "ereturn-assistant:last-backup";

/** Short non-reversible fingerprint, so sessionStorage never holds a second copy of the figures. */
function fingerprint(v: unknown) {
  const str = JSON.stringify(v);
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995);
  }
  return `${str.length}:${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

/**
 * When the vault is unlocked: backs up the draft a few seconds after each change, and on a new
 * device (empty local draft) restores this year's backup automatically.
 */
export function CloudSync() {
  const { answers, replaceAll } = useDraft();
  const vault = useVault();
  const restored = useRef(false);

  useEffect(() => {
    if (vault.status !== "unlocked" || restored.current) return;
    restored.current = true;
    if (Object.keys(answers).length > 0) return;
    vault
      .list()
      .then((rs) => (rs.some((r) => r.year === ASSESSMENT_YEAR) ? vault.load(ASSESSMENT_YEAR) : null))
      .then((b) => {
        if (!b) return;
        sessionStorage.setItem(LAST, fingerprint(b.answers));
        replaceAll(b.answers);
      })
      .catch(() => {});
  }, [vault, answers, replaceAll]);

  useEffect(() => {
    if (vault.status !== "unlocked" || Object.keys(answers).length === 0) return;
    // Back up whenever the draft differs from what this tab last backed up, including edits made
    // while the vault was still unlocking. Unchanged drafts (plain page loads) are not re-sent.
    const sig = fingerprint(answers);
    if (sessionStorage.getItem(LAST) === sig) return;
    const t = setTimeout(() => {
      vault.backup(answers).then(() => sessionStorage.setItem(LAST, sig)).catch(() => {});
    }, 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, vault.status]);

  return null;
}
