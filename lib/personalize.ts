import { computePreview, fieldValue, model } from "./calc";
import { getScreen } from "./content";
import { formatAmount, parseAmount } from "./format";
import type { Answers } from "./store";
import type { Screen, ScreenContent, SummaryBlock } from "./types";

/** Values exactly as they appear in the demo copy. */
const DEMO = {
  employer: "Nodi Tech Ltd.",
  designation: "Product Designer",
  bankLong: "Shapla Bank PLC",
  bankShort: "Shapla Bank",
};

const num = (id: string, i: number, a: Answers) => parseAmount(fieldValue(getScreen(id)!, "en", i, a)) ?? 0;
const touched = (a: Answers, ...ids: string[]) => ids.some((id) => a[id] && (a[id].fields || a[id].opts));

type Rule = { from: string; to: string; numeric?: boolean };

function rules(a: Answers): Rule[] {
  const out: Rule[] = [];
  const text = (from: string, id: string, i: number, pick = (v: string) => v) => {
    const v = a[id]?.fields?.[i];
    if (v !== undefined && v.trim()) out.push({ from, to: pick(v.trim()) });
  };
  text(DEMO.employer, "I01", 0);
  text(DEMO.designation, "I01", 1);
  const bankName = (v: string) => v.split(" · ")[0];
  text(DEMO.bankLong, "I05", 0, bankName);
  text(DEMO.bankShort, "I05", 0, bankName);

  const m = model(a);
  const n = (from: string, value: number, ...sources: string[]) => {
    if (touched(a, ...sources)) out.push({ from, to: formatAmount(value), numeric: true });
  };
  n("11,50,000", m.gross, "I03");
  n("3,83,333", m.exemption, "I03");
  n("7,66,667", m.taxable, "I03");
  n("18,500", m.int, "I05");
  n("7,85,167", m.totalIncome, "I03", "I05");
  n("1,80,000", m.investment, "R02");
  n("23,555", m.rebate, "I03", "I05", "R02");
  n("46,525", m.tax.gross, "I03", "I05");
  n("22,970", m.net, "I03", "I05", "R02");
  n("1,850", m.bankTds, "I05");
  n("19,850", m.credits, "I05");
  n("3,120", m.balance, "I03", "I05", "R02");
  n("6,24,000", m.expenditure - [0, 1, 2, 3].reduce((x, i) => x + num("X02", i, a), 0), "X01");
  n("6,52,500", m.expenditure, "X01", "X02");
  n("7,25,000", m.wealth, "W01");
  return out;
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function apply(str: string, rs: Rule[]): string {
  // One pass with all patterns, so a replaced value is never replaced again.
  if (!rs.length) return str;
  const parts = rs.map((r) => (r.numeric ? `(?<![\\d,])${escape(r.from)}(?![\\d,])` : escape(r.from)));
  const re = new RegExp(parts.join("|"), "g");
  return str.replace(re, (hit) => rs.find((r) => r.from === hit)!.to);
}

function walk<T>(v: T, rs: Rule[], key?: string): T {
  if (typeof v === "string") return (key === "v" ? v : apply(v, rs)) as T; // field defaults stay as demo defaults
  if (Array.isArray(v)) return v.map((x) => walk(x, rs)) as T;
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) o[k] = walk(x, rs, k);
    return o as T;
  }
  return v;
}

/** Rebuilds the slab rows of the tax screen for the user's own income. */
function taxCard(c: ScreenContent, a: Answers, lang: "en" | "bn"): ScreenContent {
  if (c.id !== "T01" || !touched(a, "I03", "I05")) return c;
  const { tax } = model(a);
  const b = c.b?.[0] as SummaryBlock | undefined;
  if (!b || b.k !== "summary") return c;
  const rows: [string, string, string?][] = tax.rows.map((r, i) => {
    const pct = `${Math.round(r.rate * 100)}%`;
    const amt = `৳${formatAmount(r.amount)}`;
    const last = i === tax.rows.length - 1 && r.amount < r.cap;
    const label =
      lang === "en"
        ? `${i === 0 ? "First" : last ? "Remaining" : "Next"} ${amt} at ${pct}`
        : `${i === 0 ? "প্রথম" : last ? "অবশিষ্ট" : "পরের"} ${amt}-এ ${pct}`;
    return [label, formatAmount(r.tax)];
  });
  const old = b.c[1];
  rows.push([old.r[old.r.length - 1][0], formatAmount(tax.gross), "b"]);
  const c2 = [...b.c];
  c2[1] = { ...old, r: rows };
  return { ...c, b: [{ ...b, c: c2 }, ...(c.b ?? []).slice(1)] };
}

/** The screen with demo names and figures replaced by what the user entered. */
export function personalize(screen: Screen, a: Answers): Screen {
  const rs = rules(a);
  if (!rs.length) return screen;
  return {
    id: screen.id,
    en: taxCard(walk(screen.en, rs), a, "en"),
    bn: taxCard(walk(screen.bn, rs), a, "bn"),
  };
}

/** Plain-text checklist for "Export checklist" on the review screen. */
export function checklist(screens: Screen[], answers: Answers): string {
  const lines = ["e-Return Assistant · NBR e-Return field checklist · AY 2026–2027", "Demo data only. Check every value against your own documents.", ""];
  for (const s of screens) {
    const { groups, total } = computePreview(personalize(s, answers), "en", answers);
    if (!groups.length) continue;
    lines.push(`## ${s.id} · ${s.en.n}`);
    for (const g of groups) {
      if (g.g) lines.push(`  ${g.g}`);
      for (const r of g.rows) lines.push(`    [${({ C: "x", U: "x", P: "!", E: " " } as const)[r.state]}] ${r.field}: ${r.value}`);
    }
    if (total) lines.push(`  ${total[0]}: ${total[1]}`);
    lines.push("");
  }
  return lines.join("\n");
}
