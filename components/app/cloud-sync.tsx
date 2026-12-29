"use client";
import { useEffect, useRef } from "react";
import { useDraft } from "@/lib/store";
import { ASSESSMENT_YEAR, useVault } from "@/lib/vault";

/**
 * When the vault is unlocked: backs up the draft a few seconds after each change, and on a new
 * device (empty local draft) restores this year's backup automatically.
 */
export function CloudSync() {
  const { answers, replaceAll } = useDraft();
  const vault = useVault();
  const restored = useRef(false);
  const first = useRef(true);

  useEffect(() => {
    if (vault.status !== "unlocked" || restored.current) return;
    restored.current = true;
    if (Object.keys(answers).length > 0) return;
    vault
      .list()
      .then((rs) => (rs.some((r) => r.year === ASSESSMENT_YEAR) ? vault.load(ASSESSMENT_YEAR) : null))
      .then((b) => b && replaceAll(b.answers))
      .catch(() => {});
  }, [vault, answers, replaceAll]);

  useEffect(() => {
    if (vault.status !== "unlocked") return;
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => vault.backup(answers), 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, vault.status]);

  return null;
}
