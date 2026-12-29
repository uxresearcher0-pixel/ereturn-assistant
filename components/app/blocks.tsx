"use client";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Icon } from "@/components/ui/icon";
import { OptionCard } from "@/components/ui/option-card";
import { TextField } from "@/components/ui/text-field";
import { cn, digits } from "@/lib/format";
import type { Block, FieldsBlock, Lang, NoteBlock, OptionBlock, SummaryBlock, TableBlock } from "@/lib/types";
import { t } from "@/lib/i18n";

type Common = { lang: Lang; screenId: string };

export function OptionList({ lang, screenId, block, index, selected, legendId, onChange }: Common & { block: OptionBlock; index: number; selected: number[]; legendId: string; onChange: (v: number[]) => void }) {
  const name = `${screenId}-b${index}`;
  return (
    <fieldset className="flex flex-col gap-3" aria-labelledby={legendId}>
      {block.o.map((o, i) => {
        const [, label, hint] = o.split("|");
        const checked = selected.includes(i);
        return (
          <OptionCard
            key={i}
            type={block.k}
            name={name}
            id={`${name}-o${i}`}
            label={digits(label, lang)}
            hint={hint ? digits(hint, lang) : undefined}
            checked={checked}
            onChange={(c) => {
              if (block.k === "radio") onChange([i]);
              else onChange(c ? [...selected, i].sort((a, b) => a - b) : selected.filter((x) => x !== i));
            }}
          />
        );
      })}
    </fieldset>
  );
}

export function FieldGrid({ lang, screenId, block, offset, values, errors, onChange, inputRef }: Common & {
  block: FieldsBlock; offset: number; values: string[]; errors: Record<number, string | undefined>;
  onChange: (i: number, v: string) => void; inputRef?: (i: number, el: HTMLInputElement | null) => void;
}) {
  const S = t(lang);
  const rows: { i: number; f: FieldsBlock["f"][number] }[][] = [];
  let row: { i: number; f: FieldsBlock["f"][number] }[] = [];
  block.f.forEach((f, j) => {
    if (f.full || row.length === 2) { if (row.length) rows.push(row); row = []; }
    row.push({ i: offset + j, f });
    if (f.full) { rows.push(row); row = []; }
  });
  if (row.length) rows.push(row);
  return (
    <div className="flex flex-col gap-5">
      {rows.map((r, ri) => (
        <div key={ri} className="flex flex-col gap-5 sm:flex-row sm:gap-4">
          {r.map(({ i, f }) => (
            <TextField
              key={i}
              ref={(el) => inputRef?.(i, el)}
              id={`${screenId}-f${i}`}
              label={digits(f.l, lang)}
              help={f.h ? digits(f.h, lang) : undefined}
              error={errors[i]}
              currency={f.pre !== false}
              value={digits(values[i] ?? "", lang)}
              placeholder={f.pre !== false ? S.ph : undefined}
              onChange={(v) => onChange(i, v)}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function Summary({ lang, block, editHref }: Common & { block: SummaryBlock; editHref?: (cardIndex: number) => string | undefined }) {
  const S = t(lang);
  return (
    <>
      {block.c.map((c, ci) => {
        const href = editHref?.(ci);
        return (
          <section key={ci} className={cn("flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line p-4", c.tint ? "bg-subtle" : "bg-card")}>
            <div className="flex items-center gap-2">
              <h2 className="flex-1 text-sm font-semibold lh-20 text-ink">{digits(c.t, lang)}</h2>
              {c.e !== false && href && (
                <Link href={href} className="inline-flex items-center gap-1 rounded-sm text-[13px] font-medium lh-20 text-brand hover:underline">
                  <Icon name="edit" size={16} />
                  {S.edit}
                  <span className="sr-only">: {digits(c.t, lang)}</span>
                </Link>
              )}
            </div>
            <dl className="flex flex-col gap-3">
              {c.r.map(([k, v, flag], ri) => (
                <div key={ri} className={cn("flex gap-4", flag === "b" && "border-t border-line pt-3")}>
                  <dt className="flex-1 text-sm lh-20 text-ink-2">{digits(k, lang)}</dt>
                  <dd className={cn("text-right text-sm lh-20", flag === "b" ? "font-semibold" : "font-medium",
                    flag === "w" ? "text-warn" : flag === "e" ? "text-err" : flag === "g" ? "text-ok" : "text-ink")}>
                    {digits(v, lang)}
                  </dd>
                </div>
              ))}
            </dl>
            {c.n && <p className="text-xs lh-16 text-ink-2">{digits(c.n, lang)}</p>}
          </section>
        );
      })}
    </>
  );
}

export function DataTable({ lang, block, label }: Common & { block: TableBlock; label: string }) {
  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line" role="region" aria-label={label} tabIndex={0}>
      <table className="w-full min-w-[560px] border-collapse text-left">
        <thead className="bg-subtle">
          <tr>
            {block.h.map((h, i) => (
              <th key={i} scope="col" className="px-4 py-2 text-xs font-medium lh-16 text-ink-2">{digits(h, lang)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.r.map((r, ri) => {
            const warn = r.some((c) => c.startsWith("⚠"));
            return (
              <tr key={ri} className={cn("border-t border-line", warn && "bg-warn-tint")}>
                {r.map((c, ci) => {
                  const Tag = ci === 0 ? "th" : "td";
                  return (
                    <Tag key={ci} scope={ci === 0 ? "row" : undefined} className={cn("px-4 py-3 align-top text-sm lh-20", ci === 0 ? "font-medium text-ink" : "font-normal text-ink")}>
                      {c.startsWith("⚠") ? (
                        <span className="inline-flex items-center gap-1 font-medium text-warn">
                          <Icon name="warning" size={16} label={lang === "en" ? "Possible duplicate" : "দ্বৈত হতে পারে"} />
                          {digits(c.replace(/^⚠\s*/, ""), lang)}
                        </span>
                      ) : digits(c, lang)}
                    </Tag>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Note({ lang, block, linkHref }: Common & { block: NoteBlock; linkHref?: (i: number) => string | undefined }) {
  return (
    <Alert tone={block.tone} title={block.t ? digits(block.t, lang) : undefined}>
      {block.d && <p>{digits(block.d, lang)}</p>}
      {block.links?.length ? (
        <ul className="mt-1 flex flex-col gap-1">
          {block.links.map((l, i) => {
            const href = linkHref?.(i);
            return (
              <li key={i}>
                {href ? <Link href={href} className="font-medium text-brand underline underline-offset-2">{digits(l, lang)}</Link> : <span className="font-medium">{digits(l, lang)}</span>}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Alert>
  );
}

export function SelectView({ lang, block, id }: Common & { block: Extract<Block, { k: "select" }>; id: string }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium lh-20 text-ink">{digits(block.l, lang)}</label>
      <div className="relative">
        <select id={id} defaultValue={block.v} aria-describedby={block.h ? `${id}-help` : undefined}
          className="h-10 w-full appearance-none rounded-[var(--radius-md)] border border-line-input bg-card pl-3 pr-10 text-sm text-ink shadow-xs focus-visible:border-brand focus-visible:shadow-ring focus-visible:outline-none">
          <option value={block.v}>{digits(block.v, lang)}</option>
        </select>
        <Icon name="expand_more" className="pointer-events-none absolute right-3 top-2.5 text-ink-2" />
      </div>
      {block.h && <p id={`${id}-help`} className="text-[13px] lh-20 text-ink-2">{digits(block.h, lang)}</p>}
    </div>
  );
}
