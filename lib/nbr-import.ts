/**
 * Reads last year's NBR e-Return PDF (the "Return-<TIN>.pdf" the portal lets you print) and suggests
 * values for this year's file. Pure functions: text in, suggestions out. Nothing here touches the network.
 *
 * The parser follows the printed layout of IT-11GA (2023), IT-10B and the portal's annex pages. Every value
 * is a suggestion that the user confirms; anything not found is simply left for manual entry.
 */
import { DETAILS_ID } from "./report";

export type TextItem = { str: string; x: number; y: number; w: number; h: number };
export type Line = { page: number; text: string };

/** Rebuilds visual lines from positioned text items (one page). Wide gaps become 3 spaces, like a column break. */
export function linesOf(items: TextItem[], page: number): Line[] {
  const rows: TextItem[][] = [];
  for (const it of [...items].filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.find((r) => Math.abs(r[0].y - it.y) <= Math.max(2, it.h * 0.35));
    if (row) row.push(it);
    else rows.push([it]);
  }
  return rows
    .sort((a, b) => b[0].y - a[0].y)
    .map((r) => {
      r.sort((a, b) => a.x - b.x);
      let text = "";
      let end = -Infinity;
      for (const it of r) {
        const gap = it.x - end;
        text += end === -Infinity ? "" : gap > Math.max(6, it.h * 0.9) ? "   " : gap > it.h * 0.12 ? " " : "";
        text += it.str;
        end = it.x + it.w;
      }
      return { page, text: text.replace(/\s+$/, "") };
    });
}

export type Target = { screen: string; field: number };
export type Suggestion = {
  key: string;
  target: Target;
  value: string;
  page: number;
  /** "carry" = last year's closing figure used as this year's opening; "check" = may have changed since. */
  kind: "profile" | "carry" | "check";
};
export type Parsed = {
  ay: string | null;
  name: string | null;
  tin: string | null;
  suggestions: Suggestion[];
  /** Different TINs printed on different pages of the same PDF. */
  tinsSeen: string[];
  textFound: boolean;
};

const D = (screen: string, field: number): Target => ({ screen, field });
const amount = (s: string) => s.replace(/[^\d]/g, "").replace(/^0+(?=\d)/, "");
const spacedDigits = (s: string) => s.replace(/[^\d]/g, "");
const clean = (s: string) => s.replace(/\s{2,}/g, " ").trim();
const AMT = String.raw`(\d{1,3}(?:,\d{2,3})*(?:,\d{3})?|\d+)`;

type Rule = { key: string; target: Target; kind: Suggestion["kind"]; re: RegExp; map?: (m: RegExpMatchArray, lines: Line[], i: number) => string | null };

const RULES: Rule[] = [
  { key: "name", target: D(DETAILS_ID, 0), kind: "profile", re: /^\s*1\.\s*Name of the Taxpayer:\s*(.+)$/i },
  { key: "nid", target: D(DETAILS_ID, 1), kind: "profile", re: /National ID No\..*?\s{2,}([A-Z0-9]{8,17})\s*$/i },
  { key: "tin", target: D(DETAILS_ID, 2), kind: "profile", re: /^\s*3\.\s*TIN:\s*([\d\s]{12,80})$/i, map: (m) => (spacedDigits(m[1]).length === 12 ? spacedDigits(m[1]) : null) },
  { key: "circle", target: D(DETAILS_ID, 3), kind: "profile", re: /\(a\)\s*Circle\s+(.+?)\s{2,}\(b\)\s*Taxes Zone/i },
  { key: "zone", target: D(DETAILS_ID, 4), kind: "profile", re: /\(b\)\s*Taxes Zone:\s*(.+)$/i },
  {
    key: "dob",
    target: D(DETAILS_ID, 5),
    kind: "profile",
    re: /Date of Birth \(DD MM YYYY\):\s*([\d\s]*)$/i,
    map: (m, lines, i) => {
      let d = spacedDigits(m[1]);
      if (d.length !== 8) d = spacedDigits(lines[i + 1]?.text ?? "");
      return d.length === 8 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : null;
    },
  },
  { key: "father", target: D(DETAILS_ID, 6), kind: "profile", re: /father\s*\/\s*husband:\s*(.+?)\s*TIN\b/i },
  { key: "spouse", target: D(DETAILS_ID, 7), kind: "profile", re: /Wife\/Husband['’ʼ]s Name:\s*(.*)$/i },
  { key: "spouseTin", target: D(DETAILS_ID, 8), kind: "profile", re: /^\s*TIN \(if spouse is a Taxpayer\):\s*([\d\s]{12,80})$/i, map: (m) => (spacedDigits(m[1]).length === 12 ? spacedDigits(m[1]) : null) },
  { key: "address", target: D(DETAILS_ID, 9), kind: "profile", re: /^\s*1\d\.\s*Address:\s*(.+)$/i },
  { key: "mobile", target: D(DETAILS_ID, 10), kind: "profile", re: /Mobile:\s*(\+?\d[\d-]{6,16})/i },
  { key: "email", target: D(DETAILS_ID, 11), kind: "profile", re: /e-mail:\s*([^\s@]+@[^\s@]+\.[^\s@]+)/i },
  { key: "netWealth", target: D(DETAILS_ID, 12), kind: "carry", re: new RegExp(String.raw`Net Wealth at the Last Date of this Financial Year.*?\s${AMT}\s*$`, "i"), map: (m) => amount(m[1]) },
  { key: "instLoans", target: D(DETAILS_ID, 13), kind: "check", re: new RegExp(String.raw`^\s*\(a\)\s*Institutional Liabilities\s+${AMT}\s*$`, "i"), map: (m) => amount(m[1]) },
  { key: "otherLiab", target: D(DETAILS_ID, 14), kind: "check", re: new RegExp(String.raw`^\s*\(c\)\s*Other Liabilities\s+${AMT}\s*$`, "i"), map: (m) => amount(m[1]) },
  { key: "employer", target: D("I01", 0), kind: "check", re: /employer['’ʼ]s name \(latest[^)]*\):\s*(.+)$/i },
  { key: "designation", target: D("I01", 1), kind: "check", re: /Designation:\s*(.+)$/i },
];

export function parseReturn(lines: Line[]): Parsed {
  const out: Suggestion[] = [];
  for (const rule of RULES) {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].text.match(rule.re);
      if (!m) continue;
      const raw = rule.map ? rule.map(m, lines, i) : clean(m[1] ?? "");
      if (raw && raw !== "0") {
        out.push({ key: rule.key, target: rule.target, value: raw, page: lines[i].page, kind: rule.kind });
        break;
      }
      if (raw === "0" && rule.kind !== "profile") {
        out.push({ key: rule.key, target: rule.target, value: "0", page: lines[i].page, kind: rule.kind });
        break;
      }
    }
  }
  const ay = lines.map((l) => l.text.match(/Assessment Year:\s*(\d{4}-\d{4})/i)?.[1]).find(Boolean) ?? null;
  const tinsSeen = [...new Set(lines.map((l) => l.text.match(/\bTIN:?\s+((?:\d\s*){12})(?!\d)/)?.[1]).filter(Boolean).map((t) => spacedDigits(t!)))];
  return {
    ay,
    name: out.find((s) => s.key === "name")?.value ?? null,
    tin: out.find((s) => s.key === "tin")?.value ?? tinsSeen[0] ?? null,
    suggestions: out,
    tinsSeen,
    textFound: lines.some((l) => l.text.trim().length > 0),
  };
}

/** The assessment year before "2026-2027" is "2025-2026". */
export function previousYear(ay: string) {
  const [a, b] = ay.split("-").map(Number);
  return `${a - 1}-${b - 1}`;
}
