"use client";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { digits } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { PreviewGroupData } from "@/lib/calc";
import type { Lang } from "@/lib/types";
import { PreviewRow } from "./preview-row";

type Props = { lang: Lang; groups: PreviewGroupData[]; total?: [string, string]; quiet?: boolean };

/**
 * The preview is a labelled region. Changes are announced through a polite live region
 * ("Preview updated: field — value") after typing pauses, without moving focus.
 */
export function LivePreview({ lang, groups, total, quiet }: Props) {
  const S = t(lang);
  const [message, setMessage] = useState("");
  const prev = useRef<Map<string, string> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const now = new Map<string, string>();
    groups.forEach((g) => g.rows.forEach((r) => now.set(`${g.g}|${r.field}`, r.value)));
    if (total) now.set("__total", `${total[0]}|${total[1]}`);
    const before = prev.current;
    prev.current = now;
    if (!before || quiet) return;
    const changes: string[] = [];
    now.forEach((v, k) => {
      if (before.get(k) !== v) {
        if (k === "__total") {
          const [l, val] = v.split("|");
          changes.push(S.previewUpdated(digits(l, lang), val));
        } else changes.push(S.previewUpdated(k.split("|")[1], v));
      }
    });
    if (!changes.length) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(changes.slice(0, 2).join(". ")), 700);
  }, [groups, total, quiet, S, lang]);

  return (
    <aside aria-labelledby="preview-heading" className="flex w-full flex-col gap-4 rounded-[var(--radius-xl)] border border-line bg-card p-6 shadow-sm xl:w-[416px] xl:shrink-0 xl:sticky xl:top-24">
      <div className="flex items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-brand-tint text-brand">
          <Icon name="visibility" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id="preview-heading" className="text-base font-semibold lh-24 text-ink">
            {S.preview}
          </h2>
          <p className="text-[13px] lh-20 text-ink-2">{S.previewSub}</p>
        </div>
        <Badge tone="brand" icon="bolt">
          {S.live}
        </Badge>
      </div>
      <hr className="border-line" />
      {groups.map((g, gi) => (
        <div key={gi} className="flex flex-col gap-1">
          {g.g && (
            <h3 className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.04em] lh-16 text-ink-2" lang={/[a-z]/i.test(g.g) ? "en" : undefined}>
              {g.g}
            </h3>
          )}
          <ul className="flex flex-col gap-1">
            {g.rows.map((r, ri) => (
              <PreviewRow key={ri} state={r.state} field={r.field} value={r.value} statusLabel={S.sl[r.state]} />
            ))}
          </ul>
        </div>
      ))}
      {total && (
        <div className="flex items-center gap-3 rounded-[var(--radius-lg)] bg-subtle px-4 py-3">
          <p className="flex-1 text-[13px] font-medium lh-20 text-ink-2">{digits(total[0], lang)}</p>
          <p className="text-xl font-semibold lh-28 text-ink tabular-nums" lang="en">
            {total[1]}
          </p>
        </div>
      )}
      <p className="flex items-start gap-2 text-xs lh-16 text-ink-2">
        <Icon name="info" size={16} />
        <span>{S.portalNote}</span>
      </p>
      <div role="status" aria-live="polite" className="sr-only">
        {message}
      </div>
    </aside>
  );
}
