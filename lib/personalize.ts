import { computePreview, fieldValue, filingPeriodPending, model, signed } from "./calc";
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
  n("1,92,000", m.investment, "R02");
  n("19,200", m.rebate, "I03", "I05", "R02", "A07");
  n("42,775", m.tax.gross, "I03", "I05", "A07");
  n("23,575", m.net, "I03", "I05", "R02", "A07", "A00");
  n("1,850", m.bankTds, "I05");
  n("18,000", m.salaryTds, "T02");
  n("19,850", m.credits, "I05", "T02");
  n("3,725", m.balance, "I03", "I05", "R02", "T02", "A07", "A00", "T00");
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

/** T01: the early or late filing row follows the filing time chosen on T00. */
function filingRow(c: ScreenContent, a: Answers): ScreenContent {
  if (c.id !== "T01" || !touched(a, "T00")) return c;
  const b = c.b?.[0] as SummaryBlock | undefined;
  if (!b || b.k !== "summary") return c;
  const value = filingPeriodPending(a) ? "—" : signed(model(a).adjustment);
  const cards = b.c.map((card) => ({
    ...card,
    r: card.r.map((r): [string, string, string?] => (/Early or late filing|আগাম বা বিলম্বে/.test(r[0]) ? [r[0], value, r[2]] : r)),
  }));
  return { ...c, b: [{ ...b, c: cards }, ...(c.b ?? []).slice(1)] };
}

/** Rebuilds the slab rows of the tax screen for the user's own income. */
function taxCard(c: ScreenContent, a: Answers, lang: "en" | "bn"): ScreenContent {
  if (c.id !== "T01" || !touched(a, "I03", "I05", "A07")) return c;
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

export type Issue = { target: string; en: string; bn: string };

const blank = (id: string, i: number, a: Answers) => !fieldValue(getScreen(id)!, "en", i, a).trim();

/** What still needs the user's attention before the draft is ready. Empty when nothing is left. */
export function issues(a: Answers): Issue[] {
  const out: Issue[] = [];
  if (filingPeriodPending(a)) out.push({ target: "T00", en: "Filing period changed: confirm January or February–March before using the estimate", bn: "দাখিলের সময় বদলেছে: হিসাব ব্যবহারের আগে জানুয়ারি বা ফেব্রুয়ারি–মার্চ নিশ্চিত করুন" });
  if (blank("X01", 5, a))
    out.push({ target: "X01", en: "Travel and festivals: no amount yet · enter 0 if you spent nothing", bn: "ভ্রমণ ও উৎসব: অঙ্ক দেওয়া হয়নি · খরচ না হলে 0 লিখুন" });
  if (!touched(a, "T02"))
    out.push({ target: "T02", en: "Salary TDS: still the sample ledger (it lists challan Ch-0042 twice) · enter your own total", bn: "বেতনের উৎসে কর: এখনো নমুনা লেজার (চালান Ch-0042 দুবার আছে) · নিজের মোট অঙ্ক দিন" });
  if (blank("W01", 0, a))
    out.push({ target: "W01", en: "Bank balances: required · enter 0 if you have none", bn: "ব্যাংক স্থিতি: আবশ্যক · না থাকলে 0 লিখুন" });
  return out;
}

/** T02: once the user enters their own TDS total, the sample ledger and its duplicate warning go away. */
function salaryLedger(c: ScreenContent, a: Answers): ScreenContent {
  if (c.id !== "T02" || !touched(a, "T02")) return c;
  const v = (i: number) => fieldValue(getScreen("T02")!, "en", i, a).trim();
  const tds = parseAmount(v(0));
  const employer = a.I01?.fields?.[0]?.trim() || DEMO.employer;
  return {
    ...c,
    b: c.b?.slice(0, 1),
    p: c.p?.map((g) => ({
      ...g,
      r: [`U|Employer|${employer}`, `U|Certificate or Challan No.|${v(1) || "—"}`, `U|Claimed Amount|${tds === null ? v(0) : formatAmount(tds)}`, "C|Duplicate check|Done"],
    })),
  };
}

/** V01: the "needs attention" box, readiness rows and pending marks follow the user's answers. */
function review(c: ScreenContent, a: Answers, lang: "en" | "bn"): ScreenContent {
  if (c.id !== "V01") return c;
  const list = issues(a);
  const n = list.length;
  const en = lang === "en";
  const note =
    n > 0
      ? {
          k: "note" as const,
          tone: "warn" as const,
          t: en ? `${n} ${n === 1 ? "item needs" : "items need"} attention before the draft is ready` : `খসড়া প্রস্তুত হওয়ার আগে ${n}টি বিষয় দেখতে হবে`,
          d: en
            ? "The form starts with sample figures. These still show sample data or are empty. Open each one, enter your own figure (0 is fine), and it clears."
            : "ফর্মটি নমুনা অঙ্ক দিয়ে শুরু হয়। এগুলোতে এখনো নমুনা তথ্য আছে বা ঘর ফাঁকা। প্রতিটি খুলে নিজের অঙ্ক দিন (0 দেওয়া যায়), তাহলেই এটি সরে যাবে।",
          links: list.map((x) => x[lang]),
        }
      : {
          k: "note" as const,
          tone: "success" as const,
          t: en ? "Nothing left to fix" : "ঠিক করার মতো কিছু বাকি নেই",
          d: en ? "Every key field has your own figure. Download your checklist and full return below." : "সব জরুরি ঘরে আপনার নিজের অঙ্ক আছে। নিচ থেকে চেকলিস্ট ও পূর্ণ রিটার্ন ডাউনলোড করুন।",
        };
  const xDone = !blank("X01", 5, a);
  const tDone = touched(a, "T02");
  const b = (c.b ?? []).map((blk) => {
    if (blk.k === "note") return note;
    if (blk.k === "summary")
      return {
        ...blk,
        c: blk.c.map((card) => ({
          ...card,
          r: card.r.map((r): [string, string, string?] => {
            if (r[2] === "w" && xDone) return [r[0].replace(/\s*\(.*\)/, ""), r[1]];
            // A negative balance means more tax was paid than is due.
            if (r[2] === "b" && r[1].startsWith("-")) return [en ? "Estimated excess payment (refund due)" : "আনুমানিক অতিরিক্ত পরিশোধ (ফেরতযোগ্য)", r[1].slice(1), "b"];
            return r;
          }),
        })),
      };
    return blk;
  });
  const p = c.p?.map((g) => ({
    ...g,
    r: g.r.map((row) => {
      const [, field] = row.split("|");
      if (/Items to review|যাচাই বাকি/.test(field)) return n ? `P|${field}|${n}` : `C|${field}|${en ? "None" : "নেই"}`;
      if (/Draft status|খসড়ার অবস্থা/.test(field))
        return n ? row : `C|${field}|${en ? "Ready to file" : "দাখিলের জন্য প্রস্তুত"}`;
      if (field === "Expenditure" && xDone) return `C|Expenditure|Complete`;
      if (field.includes("Salary (Others)") && tDone) return `C|${field}|Confirmed`;
      return row;
    }),
  }));
  return { ...c, b, p, alt: undefined };
}

/** The screen with demo names and figures replaced by what the user entered. */
export function personalize(screen: Screen, a: Answers): Screen {
  const rs = rules(a);
  const fix = (c: ScreenContent, lang: "en" | "bn") => {
    const pending = filingPeriodPending(a);
    const rulesForScreen = pending ? rs.map((r) => r.from === "3,725" ? { ...r, to: lang === "en" ? "Pending filing period" : "দাখিলের সময় বাকি" } : r) : rs;
    // The actual amount entered by the user in V02 remains intact.
    return review(salaryLedger(filingRow(taxCard(walk(c, rulesForScreen), a, lang), a), a), a, lang);
  };
  return { id: screen.id, en: fix(screen.en, "en"), bn: fix(screen.bn, "bn") };
}
