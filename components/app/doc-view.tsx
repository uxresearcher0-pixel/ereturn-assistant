import type { Cell, Doc } from "@/lib/report";
import { cn } from "@/lib/format";

const norm = (c: Cell) => (typeof c === "string" ? { t: c } : c);

/** Renders the document model as an accessible HTML preview, close to the printed form. */
export function DocView({ doc }: { doc: Doc }) {
  let tableNo = 0;
  return (
    <div lang={doc.lang} className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-line bg-white p-5 text-[13px] text-ink shadow-sm sm:p-10">
      {doc.blocks.map((b, i) => {
        switch (b.k) {
          case "h":
            return (
              <div key={i} className={cn("flex flex-col gap-1 pt-2", b.center && "items-center text-center")}>
                {b.tag && <p className="self-end text-xs font-semibold">{b.tag}</p>}
                <h3 className="text-[15px] font-semibold">{b.t}</h3>
                {b.sub && <p className="text-ink-2">{b.sub}</p>}
              </div>
            );
          case "p":
            return <p key={i} className={cn(b.b && "font-semibold", b.i && "italic text-ink-2", b.center && "text-center", b.right && "text-right")}>{b.t}</p>;
          case "kv":
            return (
              <dl key={i} className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-[minmax(0,45%)_1fr]">
                {b.rows.map(([k, v], j) => (
                  <div key={j} className="contents">
                    <dt className="text-ink-2">{k.trim()}</dt>
                    <dd className={cn("font-medium", !v && "text-ink-2")}>{v || "—"}</dd>
                  </div>
                ))}
              </dl>
            );
          case "table": {
            tableNo++;
            const cap = b.caption ?? `Table ${tableNo}`;
            return (
              <div key={i} role="region" aria-label={cap} tabIndex={0} className="overflow-x-auto focus-visible:shadow-ring focus-visible:outline-none">
                <table className="w-full min-w-[520px] border-collapse">
                  <caption className={cn("pb-2 text-center font-semibold", !b.caption && "sr-only")}>{cap}</caption>
                  {b.head && (
                    <thead>
                      <tr>
                        {b.head.map((h, j) => {
                          const x = norm(h);
                          return <th key={j} scope="col" style={{ width: `${b.widths[j]}%` }} className={cn("border border-line-input bg-subtle px-2 py-1.5 font-semibold", x.r ? "text-right" : "text-left")}>{x.t || <span className="sr-only">Serial no.</span>}</th>;
                        })}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j}>
                        {r.map((c, k) => {
                          const x = norm(c);
                          return (
                            <td key={k} colSpan={x.span} style={{ paddingLeft: x.i ? `${8 + x.i * 14}px` : undefined }}
                              className={cn("border border-line-input px-2 py-1.5 align-top", x.r && "text-right tabular-nums", x.b && "font-semibold")}>
                              {x.t}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          case "sign":
            return (
              <div key={i} className="flex flex-wrap items-end justify-between gap-4 pt-4">
                <p>Place:<br />Date: {b.date}</p>
                <p className="text-right">{b.name || "……………………"}<br /><span className="text-ink-2">Signature (name in block letters)</span></p>
              </div>
            );
          case "break":
            return <hr key={i} className="my-4 border-dashed border-line" />;
        }
      })}
      <p className="border-t border-line pt-3 text-xs italic text-ink-2">{doc.note}</p>
    </div>
  );
}
