import { formatAmount, toLatin } from "./format";

export type OcrWord = { text: string; x0: number; y0: number; x1: number; y1: number; conf: number };
export type OcrLine = { text: string; words: OcrWord[]; page: number };
export type OcrTarget = { key: string; screen: string; field: number; amount: boolean; match?: RegExp };
export type OcrSuggestion = { key: string; value: string; from: string; page: number };

/** Form fields each kind of document can fill. Keywords cover English and Bangla certificates. */
export const OCR_TARGETS: Record<string, OcrTarget[]> = {
  salary: [
    { key: "employer", screen: "I01", field: 0, amount: false },
    { key: "designation", screen: "I01", field: 1, amount: false, match: /designation|পদবি/i },
    { key: "basic", screen: "I03", field: 0, amount: true, match: /basic|মূল\s*বেতন/i },
    { key: "hra", screen: "I03", field: 1, amount: true, match: /house\s*rent|বাড়ি\s*ভাড়া|বাড়িভাড়া/i },
    { key: "medical", screen: "I03", field: 2, amount: true, match: /medical|চিকিৎসা/i },
    { key: "conveyance", screen: "I03", field: 3, amount: true, match: /conveyance|transport|যাতায়াত/i },
    { key: "bonus", screen: "I03", field: 4, amount: true, match: /festival|bonus|উৎসব/i },
    { key: "erpf", screen: "I03", field: 5, amount: true, match: /employer.{0,6}contribution|employer.{0,12}provident|নিয়োগকর্তার\s*অংশ/i },
    { key: "tds", screen: "T02", field: 0, amount: true, match: /tax\s*deducted|\btds\b|income\s*tax|উৎসে|কর\s*কর্তন/i },
  ],
  bank: [
    { key: "bank", screen: "I05", field: 0, amount: false },
    { key: "account", screen: "I05", field: 2, amount: false, match: /a\/?c\s*(no|number)|account\s*(no|number)|হিসাব\s*নং/i },
    { key: "interest", screen: "I05", field: 3, amount: true, match: /interest|profit|মুনাফা|সুদ/i },
    { key: "fees", screen: "I05", field: 4, amount: true, match: /excise|charge|fee|শুল্ক|চার্জ/i },
    { key: "btds", screen: "I05", field: 5, amount: true, match: /tax\s*deducted|\btds\b|withholding|\bait\b|উৎসে|কর\s*কর্তন/i },
    { key: "balance", screen: "I05", field: 6, amount: true, match: /balance|স্থিতি/i },
  ],
  investment: [
    { key: "dps", screen: "R02", field: 0, amount: true, match: /\bdps\b|deposit\s*pension|ডিপিএস/i },
    { key: "ownpf", screen: "R02", field: 1, amount: true, match: /(employee|own|your).{0,6}contribution|কর্মচারীর\s*অংশ/i },
    { key: "erpf2", screen: "R02", field: 2, amount: true, match: /employer.{0,6}contribution|নিয়োগকর্তার\s*অংশ/i },
  ],
  tds: [
    { key: "tds2", screen: "T02", field: 0, amount: true, match: /tax\s*deducted|\btds\b|amount|উৎসে|কর্তনকৃত/i },
    { key: "cert", screen: "T02", field: 1, amount: false, match: /certificate\s*no|challan\s*no|serial\s*no|সনদ\s*নং|চালান\s*নং/i },
  ],
  acknowledgement: [
    { key: "payable", screen: "V02", field: 0, amount: true, match: /payable|tax\s*paid|প্রদেয়/i },
    { key: "date", screen: "V02", field: 1, amount: false, match: /date|তারিখ/i },
    { key: "ackref", screen: "V02", field: 2, amount: false, match: /acknowledg|reference|ref\.?\s*no|serial|প্রাপ্তিস্বীকার/i },
  ],
};

const AMOUNT = /(?:৳|tk\.?|bdt)?\s*([0-9০-৯]{1,3}(?:,[0-9০-৯]{2,3})+|[0-9০-৯]{3,9})(?:\.([0-9০-৯]{1,2}))?(?!\s*[/-]\s*[0-9])/gi;

/** Amounts in a piece of text, largest-looking last; skips years and dates. */
export function amountsIn(text: string): number[] {
  const out: number[] = [];
  for (const m of toLatin(text).matchAll(AMOUNT)) {
    const raw = m[1].replace(/,/g, "");
    const n = Number(m[2] ? `${raw}.${m[2]}` : raw);
    if (!Number.isFinite(n)) continue;
    if (/^(19|20)\d\d$/.test(raw) && !m[1].includes(",")) continue; // a year
    out.push(n);
  }
  return out;
}

export const amountOf = (text: string) => {
  const a = amountsIn(text);
  return a.length ? formatAmount(a[a.length - 1]) : "";
};

/** Text after "Label:" on the line, for text fields. */
function textAfter(line: string, re: RegExp) {
  const m = line.match(re);
  if (!m) return "";
  return line.slice((m.index ?? 0) + m[0].length).replace(/^[\s:：.\-–]+/, "").replace(/\s{2,}.*/, "").trim().slice(0, 80);
}

/** First-pass suggestions by keyword. Every one is shown to the user to check; nothing is applied automatically. */
export function suggest(category: string, lines: OcrLine[]): OcrSuggestion[] {
  const out: OcrSuggestion[] = [];
  for (const t of OCR_TARGETS[category] ?? []) {
    if (!t.match) continue;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!t.match.test(l.text)) continue;
      let value = t.amount ? amountOf(l.text.replace(t.match, " ")) : textAfter(l.text, t.match);
      if (!value && i + 1 < lines.length) value = t.amount ? amountOf(lines[i + 1].text) : lines[i + 1].text.trim().slice(0, 80);
      if (value) {
        out.push({ key: t.key, value, from: l.text.trim().slice(0, 120), page: l.page });
        break;
      }
    }
  }
  return out;
}
