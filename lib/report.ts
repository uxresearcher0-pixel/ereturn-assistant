import { computePreview, fieldValue, model } from "./calc";
import { SCREENS, getScreen } from "./content";
import { formatAmount, parseAmount } from "./format";
import { STR } from "./i18n";
import { issues, personalize } from "./personalize";
import type { Answers } from "./store";
import type { Lang, OptionBlock } from "./types";

/* ---------- A small document model rendered to HTML, Word and PDF ---------- */

export type Cell = string | { t: string; b?: boolean; r?: boolean; i?: number; span?: number };
export type DocBlock =
  | { k: "h"; t: string; sub?: string; tag?: string; center?: boolean }
  | { k: "p"; t: string; i?: boolean; b?: boolean; center?: boolean; right?: boolean }
  | { k: "kv"; rows: [string, string][] }
  | { k: "table"; head?: Cell[]; widths: number[]; rows: Cell[][]; caption?: string }
  | { k: "sign"; name: string; date: string }
  | { k: "break" };
export type Doc = { title: string; file: string; lang: Lang; note: string; blocks: DocBlock[] };

export const AY = "2026-2027";
const INCOME_YEAR_END = "30/06/2026";

/** Optional details for the full return. Kept in the draft under this key (fields 0–14). */
export const DETAILS_ID = "REPORT";
export const DETAILS = [
  { en: "Name of the taxpayer", bn: "করদাতার নাম", text: true },
  { en: "National ID or passport number", bn: "জাতীয় পরিচয়পত্র বা পাসপোর্ট নম্বর", text: true },
  { en: "TIN", bn: "টিআইএন", text: true },
  { en: "Circle", bn: "সার্কেল", text: true },
  { en: "Taxes zone", bn: "কর অঞ্চল", text: true },
  { en: "Date of birth (DD/MM/YYYY)", bn: "জন্মতারিখ (দিন/মাস/বছর)", text: true },
  { en: "Father's or husband's name", bn: "পিতা বা স্বামীর নাম", text: true },
  { en: "Spouse's name", bn: "স্বামী/স্ত্রীর নাম", text: true },
  { en: "Spouse's TIN (if a taxpayer)", bn: "স্বামী/স্ত্রীর টিআইএন (করদাতা হলে)", text: true },
  { en: "Address", bn: "ঠিকানা", text: true, full: true },
  { en: "Mobile", bn: "মোবাইল", text: true },
  { en: "Email", bn: "ইমেইল", text: true },
  { en: "Net wealth at the end of last income year", bn: "গত আয়বর্ষ শেষে নিট সম্পদ", text: false, help: { en: "From last year's IT-10B. Needed for the wealth reconciliation.", bn: "গত বছরের আইটি-১০বি থেকে। সম্পদ মিলিয়ে দেখতে লাগবে।" } },
  { en: "Loans from banks or institutions (balance)", bn: "ব্যাংক বা প্রতিষ্ঠান থেকে ঋণ (স্থিতি)", text: false },
  { en: "Other liabilities, e.g. credit card (balance)", bn: "অন্যান্য দায়, যেমন ক্রেডিট কার্ড (স্থিতি)", text: false },
] as const;

const val = (id: string, i: number, a: Answers) => fieldValue(getScreen(id)!, "en", i, a).trim();
const amt = (id: string, i: number, a: Answers) => parseAmount(val(id, i, a)) ?? 0;
const detail = (a: Answers, i: number) => (a[DETAILS_ID]?.fields?.[i] ?? "").trim();
const detailAmt = (a: Answers, i: number) => parseAmount(detail(a, i));
const f = (n: number) => formatAmount(Math.round(n));
const R = (n: number | string): Cell => ({ t: typeof n === "number" ? f(n) : n, r: true });
const B = (t: string): Cell => ({ t, b: true });
const RB = (n: number | string): Cell => ({ t: typeof n === "number" ? f(n) : n, r: true, b: true });
const I = (t: string, i = 1): Cell => ({ t, i });

function picked(id: string, block: number, a: Answers): string[] {
  const s = getScreen(id)!;
  const b = s.en.b?.[block] as OptionBlock | undefined;
  if (!b) return [];
  const sel = a[id]?.opts?.[block] ?? b.o.map((o, i) => (o.startsWith("s|") ? i : -1)).filter((i) => i >= 0);
  return sel.map((i) => b.o[i]?.split("|")[1]).filter(Boolean);
}

function today() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

/* ---------- Full return in the NBR IT-11GA (2023) layout ---------- */

export function buildReturn(a: Answers): Doc {
  const m = model(a);
  const name = detail(a, 0);
  const tin = detail(a, 2);
  const employer = val("I01", 0, a);
  const who: DocBlock = { k: "kv", rows: [["Name of the taxpayer", name], ["TIN", tin], ["Assessment year", AY]] };

  // Statement of income and tax
  const grossTax = m.tax.gross;
  const rebate = Math.min(m.rebate, grossTax);
  const afterRebate = grossTax - rebate;
  const minTax = m.minTax;
  const payable = Math.max(afterRebate, minTax);
  const pending = m.filingPeriodPending;
  const adjustment = m.adjustment; // early filing reduces, late filing adds
  const total = Math.max(payable + adjustment, 0);
  const tds = m.credits;
  const paidWithReturn = Math.max(total - tds, 0);
  const totalPaid = tds + paidWithReturn;
  const excess = Math.max(totalPaid - total, 0);

  // Salary (Schedule 1, part b)
  const basic = amt("I03", 0, a);
  const allowances = amt("I03", 1, a) + amt("I03", 2, a) + amt("I03", 3, a) + amt("I03", 4, a);
  const employerRpf = amt("I03", 5, a);

  // Rebate (Schedule 5)
  const dps = amt("R02", 0, a);
  const rpf = amt("R02", 1, a) + amt("R02", 2, a);

  // Lifestyle expenses (IT-10BB)
  const lastYearTax = amt("X02", 2, a);
  const bb = [
    ["Personal and family fooding, clothing and other essentials", amt("X01", 0, a), ""],
    ["Housing expense", amt("X01", 1, a), ""],
    ["Personal transport expense", amt("X01", 2, a), ""],
    ["Utility expense (electricity, gas, water, telephone, mobile, internet etc. bills)", amt("X01", 3, a), ""],
    ["Education expense", amt("X01", 4, a), ""],
    ["Personal expense for local and foreign travel, vacation etc.", amt("X01", 5, a), "Travel and festivals"],
    ["Festival and other special expense", amt("X02", 0, a) + amt("X02", 3, a), amt("X02", 0, a) ? "Medical expenses" : ""],
    ["Tax deducted / collected at source and tax & surcharge paid based on tax return of last year", tds + lastYearTax, ""],
    ["Interest paid on personal loan received from institution and other source", amt("X02", 1, a), ""],
  ] as const;
  const bbTotal = bb.reduce((x, r) => x + r[1], 0);

  // Assets and liabilities (IT-10B)
  const w = [0, 1, 2, 3, 4, 5].map((i) => amt("W01", i, a));
  const assets = w.reduce((x, y) => x + y, 0);
  const instLoan = detailAmt(a, 13) ?? 0;
  const otherLiab = detailAmt(a, 14) ?? 0;
  const liabilities = instLoan + otherLiab;
  const netWealth = assets - liabilities;
  const prevNet = detailAmt(a, 12);
  const sources = m.totalIncome + m.exemption;
  const blankIfNull = (n: number | null) => (n === null ? "" : n);
  const sum3 = prevNet === null ? null : sources + prevNet;
  const diff = sum3 === null ? null : sum3 - bbTotal - netWealth;

  const benefits = picked("A07", 0, a).filter((x) => x !== "None of these");
  const resident = picked("A01", 0, a)[0] ?? "Resident";
  const empType = picked("I02", 0, a)[0] ?? "";

  const verify = (form: string): DocBlock[] => [
    { k: "h", t: "Verification" },
    { k: "p", t: `I solemnly declare that to the best of my knowledge and belief the information given in this ${form} is correct and complete.` },
    { k: "sign", name, date: today() },
  ];

  const blocks: DocBlock[] = [
    { k: "h", t: "Form of return of income for individual person", sub: "Section 180 [Self]", tag: "IT-11GA (2023)", center: true },
    {
      k: "kv",
      rows: [
        ["1. Name of the taxpayer", name],
        ["2. National ID no. / passport no. (if no NID)", detail(a, 1)],
        ["3. TIN", tin],
        ["4. (a) Circle", detail(a, 3)],
        ["    (b) Taxes zone", detail(a, 4)],
        ["5. Assessment year", AY],
        ["6. Residential status", resident.startsWith("Non") ? "Non-resident" : "Resident"],
        ["7. Taxpayer's status", "Individual"],
        ["8. Special benefit", benefits.join("; ") || "None"],
        ["9. Date of birth (DD MM YYYY)", detail(a, 5)],
        ["10. Wife / husband's name", detail(a, 7)],
        ["      TIN (if spouse is a taxpayer)", detail(a, 8)],
        ["11. Address", detail(a, 9)],
        ["      Mobile · email", [detail(a, 10), detail(a, 11)].filter(Boolean).join(" · ")],
        ["12. If employed, employer's name (latest employer's name in case of multiple employment)", employer],
        ["13. (a) Name of organization · (b) BIN", ""],
        ["14. Name and TIN of partners / members in case of firm / association of persons", ""],
      ],
    },
    { k: "break" },
    { k: "h", t: `Statement of income and tax during the income year ended on ${INCOME_YEAR_END}`, center: true },
    who,
    {
      k: "table",
      caption: "Particulars of income",
      head: ["", "Particulars of income", R("Amount in Taka")],
      widths: [8, 64, 28],
      rows: [
        ["1.", "Income from employment (annex Schedule 1)", R(m.taxable)],
        ["2.", "Income from rent (annex Schedule 2)", R(0)],
        ["3.", "Income from agriculture (annex Schedule 3)", R(0)],
        ["4.", "Income from business (annex Schedule 4)", R(0)],
        ["5.", "Income from capital gain", R(0)],
        ["6.", "Income from financial assets (bank interest, dividend, securities profit etc.)", R(m.int)],
        ["7.", "Income from other sources (royalty, license fees, honorarium, govt. incentive etc.)", R(0)],
        ["8.", "Share of income from firm or AoP", R(0)],
        ["9.", "Income of minor or spouse (if not taxpayer)", R(0)],
        ["10.", "Taxable income from abroad", R(0)],
        ["11.", B("Total income (aggregate of serial 1 to 10)"), RB(m.totalIncome)],
      ],
    },
    {
      k: "table",
      caption: "Tax computation",
      head: ["", "Tax computation", R("Amount in Taka")],
      widths: [8, 64, 28],
      rows: [
        ["12.", "Gross tax on taxable income", R(grossTax)],
        ["13.", "Tax rebate (annex Schedule 5)", R(rebate)],
        ["14.", "Net tax after rebate (12 − 13)", R(afterRebate)],
        ["15.", "Minimum tax", R(minTax)],
        ["16.", "Tax payable (higher of 14 and 15)", R(payable)],
        ["17.", "(a) Net wealth surcharge · (b) tobacco surcharge · (c) environmental surcharge (if applicable)", R(0)],
        ["18.", adjustment < 0 ? "Reduction for filing early (Finance Act 2026)" : "Delay interest, penalty or any other amount under Income Tax Act (if any)", R(pending ? "Pending filing period" : adjustment < 0 ? `− ${f(-adjustment)}` : adjustment)],
        ["19.", B("Total amount payable (16 + 17 + 18)"), RB(pending ? "Pending" : total)],
      ],
    },
    {
      k: "table",
      caption: "Particulars of tax payment",
      head: ["", "Particulars of tax payment", R("Amount in Taka")],
      widths: [8, 64, 28],
      rows: [
        ["20.", "Tax deducted or collected at source (attach proof)", R(tds)],
        ["21.", "Advance tax paid (attach proof)", R(0)],
        ["22.", "Adjustment of tax refund (mention assessment year(s) of refund)", R(0)],
        ["23.", "Tax paid with this return (attach proof)", R(pending ? "Pending" : paidWithReturn)],
        ["24.", B("Total tax paid and adjusted (20 + 21 + 22 + 23)"), RB(pending ? "Pending" : totalPaid)],
        ["25.", "Excess payment (24 − 19)", R(pending ? "Pending" : excess)],
        ["26.", "Tax exempted / tax free income (attach proof)", R(m.exemption)],
      ],
    },
    { k: "h", t: "List of documents furnished with this return" },
    { k: "p", t: "Online submission requires no attachment.", i: true },
    { k: "h", t: "Verification" },
    {
      k: "p",
      t: `I ${name || "……………………"} father / husband: ${detail(a, 6) || "……………………"} TIN ${tin || "……………………"} solemnly declare that to the best of my knowledge and belief the information given in this return and statements and documents annexed herewith is correct and complete.`,
    },
    { k: "sign", name, date: today() },
    { k: "break" },

    { k: "h", t: "Schedule 1", sub: "Particulars of income from employment · b. employees other than government pay scale", center: true },
    who,
    {
      k: "table",
      head: ["Particulars", R("Income (Taka)"), R("Income (Taka)")],
      widths: [60, 20, 20],
      rows: [
        ["1. Basic pay", R(basic), ""],
        ["2. Allowances", R(allowances), ""],
        ["3. Advance / arrear salary", R(0), ""],
        ["4. Gratuity, annuity, pension or similar benefit", R(0), ""],
        ["5. Perquisites", "", ""],
        ["6. Receipt in lieu of or in addition to salary or wages", "", ""],
        ["7. Income from employee's share scheme", R(0), ""],
        ["8. Accommodation facility", R(0), ""],
        ["9. Transport facility", R(0), ""],
        ["10. Any other facility provided by employer", R(0), ""],
        ["11. Employer's contribution to recognized provident fund", R(employerRpf), ""],
        ["12. Others, if any (provide detail)", R(0), ""],
        ["13. Total salary received (aggregate of 1 to 12)", "", R(m.gross)],
        ["14. Exempted amount (as per Part 1 of 6th Schedule)", "", R(m.exemption)],
        [B("15. Total income from salary (13 − 14)"), "", RB(m.taxable)],
      ],
    },
    { k: "h", t: "Schedule 5", sub: "Particulars of investment tax credit", center: true },
    who,
    {
      k: "table",
      head: ["", "Particulars of rebatable investment", R("Amount in Taka")],
      widths: [8, 64, 28],
      rows: [
        ["1.", "Life insurance premium or contractual deferred annuity paid in Bangladesh", ""],
        ["2.", "Contribution to deposit pension scheme", R(dps)],
        ["3.", "Investment in government securities, unit certificate, mutual fund, ETF or joint investment scheme unit certificate", R(0)],
        ["4.", "Investment in securities listed with approved stock exchange", ""],
        ["5.", "Contribution to provident fund to which Provident Fund Act, 1925 applies", ""],
        ["6.", "Self and employer's contribution to recognized provident fund", R(rpf)],
        ["7.", "Contribution to super annuation fund", ""],
        ["8.", "Contribution to benevolent fund / group insurance premium", ""],
        ["9.", "Contribution to zakat fund", ""],
        ["10.", "Others, if any (provide detail)", R(0)],
        ["11.", B("Total investment (aggregate of 1 to 10)"), RB(m.investment)],
        ["12.", B("Amount of tax rebate"), RB(rebate)],
      ],
    },
    { k: "break" },

    { k: "h", t: "Statement of expenses relating to lifestyle", sub: "For individual person", tag: "IT-10BB (2023)", center: true },
    who,
    {
      k: "table",
      head: ["Serial", "Particulars of expenditure", R("Amount of Taka"), "Comments"],
      widths: [8, 54, 18, 20],
      rows: [...bb.map((r, i) => [`${i + 1}.`, r[0], R(r[1]), r[2]] as Cell[]), ["", RB("Total:"), RB(bbTotal), ""]],
    },
    ...verify("IT-10BB (2023)"),
    { k: "break" },

    { k: "h", t: `Statement of assets, liabilities and expenses (as on ${INCOME_YEAR_END})`, tag: "IT-10B (2023)", center: true },
    who,
    {
      k: "table",
      head: ["Particulars", R("Amount (Tk)"), R("Amount (Tk)")],
      widths: [60, 20, 20],
      rows: [
        ["1. Sources of fund:", "", ""],
        [I("(a) Total income shown in return (Sl. no. 11 of statement of total income)"), R(m.totalIncome), ""],
        [I("(b) Tax exempted income"), R(m.exemption), ""],
        [I("(c) Receipt of gift and others"), "", ""],
        [{ t: "Total source of fund:", r: true }, "", R(sources)],
        ["2. Net wealth as on last date of previous income year", "", R(blankIfNull(prevNet))],
        ["3. Sum of source of fund and previous year's net wealth (1 + 2)", "", R(blankIfNull(sum3))],
        [I("4. (a) Expense relating to lifestyle (as per IT-10BB)"), R(bbTotal), ""],
        [I("    (b) Gift / expenses / loss not mentioned in IT-10BB"), R(0), ""],
        [{ t: "Total expense and loss:", r: true }, "", R(bbTotal)],
        ["5. Net wealth at the last date of this financial year", "", R(netWealth)],
        ["6. Personal liabilities outside business", "", ""],
        [I("(a) Institutional liabilities"), R(instLoan || ""), ""],
        [I("(b) Non-institutional liabilities"), "", ""],
        [I("(c) Other liabilities"), R(otherLiab || ""), ""],
        [{ t: "Total liabilities outside business:", r: true }, "", R(liabilities)],
        [B("7. Gross wealth (5 + 6)"), "", RB(assets)],
        ["8. Particulars of assets", "", ""],
        [I("(a)–(e) Business assets, shareholdings, partnership capital, non-agricultural and agricultural property"), "", ""],
        [I("(f) Financial assets:"), "", ""],
        [I("(v) Provident fund or other fund", 2), R(w[3]), ""],
        [I("(vi) Other investment", 2), R(w[5]), ""],
        [{ t: "Total financial assets:", r: true }, R(w[3] + w[5]), ""],
        [I("(g) Motor vehicle(s) · (h) ornaments"), "", ""],
        [I("(i) Furniture and electronic items"), R(w[4]), ""],
        [I("(k) Cash in hand and fund outside business"), "", ""],
        [I("(i) Bank balance", 2), R(w[0]), ""],
        [I("(ii) Cash in hand", 2), R(w[1]), ""],
        [I("(iii) Others (mobile wallets)", 2), R(w[2]), ""],
        [{ t: "Total cash in hand and fund outside business:", r: true }, R(w[0] + w[1] + w[2]), ""],
        [{ t: "Total assets inside Bangladesh", r: true }, "", R(assets)],
        ["9. Assets outside Bangladesh", "", ""],
        [B("10. Total assets in Bangladesh and outside Bangladesh (8 + 9)"), "", RB(assets)],
      ],
    },
    {
      k: "table",
      caption: "Summary",
      head: ["Particulars", R("Amount")],
      widths: [72, 28],
      rows: [
        ["Gross wealth", R(assets)],
        ["Total liabilities outside business", R(liabilities)],
        ["Net wealth", R(netWealth)],
        ["Net wealth at the last date of previous income year", R(blankIfNull(prevNet))],
        ["Change in net wealth", R(prevNet === null ? "" : netWealth - prevNet)],
        ["Other fund outflow during income year", R(bbTotal)],
        ["Source of fund", R(sources)],
        [B("Difference"), RB(diff === null ? "Add last year's net wealth" : diff)],
      ],
    },
    ...verify("IT-10B (2023)"),
    { k: "break" },

    { k: "h", t: "Particulars of income from employment", center: true },
    who,
    { k: "kv", rows: [["Employer", employer], ["Employment type", empType], ["Designation", val("I01", 1, a)]] },
    {
      k: "table",
      head: ["Particulars", R("Amount")],
      widths: [72, 28],
      rows: [
        ["Basic pay", R(basic)],
        ["House rent allowance", R(amt("I03", 1, a))],
        ["Medical allowance", R(amt("I03", 2, a))],
        ["Conveyance allowance", R(amt("I03", 3, a))],
        ["Festival allowance / festival bonus", R(amt("I03", 4, a))],
        ["Employer's contribution to recognized provident fund", R(employerRpf)],
        [B("Total"), RB(m.gross)],
      ],
    },
    { k: "h", t: "Particulars of income from financial assets", center: true },
    {
      k: "table",
      caption: "Interest / profit (bank / FI)",
      head: ["Bank / FI", "Account type", "Account no.", R("Gross interest"), R("Fees"), R("Net income"), R("TDS"), R("Year-end balance")],
      widths: [20, 14, 12, 11, 8, 11, 10, 14],
      rows: [[val("I05", 0, a), val("I05", 1, a), val("I05", 2, a), R(amt("I05", 3, a)), R(amt("I05", 4, a)), R(m.int), R(m.bankTds), R(amt("I05", 6, a))]],
    },
    { k: "h", t: "Particulars of investment for tax rebate", center: true },
    {
      k: "table",
      head: ["Investment", R("Amount"), R("Allowable amount")],
      widths: [52, 24, 24],
      rows: [
        ["Deposit pension scheme (DPS)", R(dps), R(m.allowable - rpf)],
        ["Recognized provident fund · your contribution", R(amt("R02", 1, a)), R(amt("R02", 1, a))],
        ["Recognized provident fund · employer's contribution", R(amt("R02", 2, a)), R(amt("R02", 2, a))],
        [B("Total"), RB(m.investment), RB(m.allowable)],
      ],
    },
    { k: "h", t: "Source tax, AIT and regular tax claim", sub: "Attachment for serial no 20, 21, 22, 23 of IT-11GA (2023)", center: true },
    {
      k: "table",
      caption: "Salary (others)",
      head: ["Depositing authority", "Certificate or challan no.", R("Claimed amount")],
      widths: [40, 36, 24],
      rows: [[employer, val("T02", 1, a), R(m.salaryTds)]],
    },
    {
      k: "table",
      caption: "Bank TDS",
      head: ["Name", "Account no.", R("Interest amount"), R("TDS")],
      widths: [40, 24, 18, 18],
      rows: [[val("I05", 0, a), val("I05", 2, a), R(amt("I05", 3, a)), R(m.bankTds)], [B("Total TDS claimed"), "", "", RB(tds)]],
    },
  ];

  return {
    title: `Return of income · AY ${AY}`,
    file: `return-of-income-AY${AY}`,
    lang: "en",
    note: (pending ? "Filing period unconfirmed after the January deadline extension. Tax totals are pending; do not use to file. " : "") + "Draft prepared with e-Return Assistant from your own entries, in the layout of NBR's IT-11GA (2023) return. Not an NBR document: check every figure against your documents, then file on NBR e-Return.",
    blocks,
  };
}

/* ---------- Field-by-field checklist ---------- */

export function buildChecklist(a: Answers, lang: Lang): Doc {
  const en = lang === "en";
  const status = { ...STR[lang].sl, U: en ? "Entered" : "দেওয়া হয়েছে" };
  const open = issues(a);
  const blocks: DocBlock[] = [
    { k: "h", t: en ? "NBR e-Return field checklist" : "এনবিআর ই-রিটার্ন ঘরভিত্তিক চেকলিস্ট", sub: `${en ? "Assessment year" : "করবর্ষ"} ${AY}`, center: true },
    open.length
      ? { k: "p", b: true, t: (en ? `Incomplete · ${open.length} item(s) still need attention: ` : `অসম্পূর্ণ · ${open.length}টি বিষয় এখনো দেখতে হবে: `) + open.map((x) => x[lang]).join("; ") }
      : { k: "p", b: true, t: en ? "Ready · nothing left to fix." : "প্রস্তুত · ঠিক করার মতো কিছু বাকি নেই।" },
    { k: "p", t: en ? "Portal field names stay in English, exactly as you'll see them on NBR e-Return." : "পোর্টালের ঘরের নাম ইংরেজিতেই থাকছে, এনবিআর ই-রিটার্নে যেমন দেখবেন।", i: true },
  ];
  for (const s of SCREENS) {
    const { groups, total } = computePreview(personalize(s, a), lang, a);
    if (!groups.length) continue;
    const rows: Cell[][] = [];
    for (const g of groups) {
      if (g.g) rows.push([{ t: g.g, b: true, span: 3 }]);
      for (const r of g.rows) rows.push([status[r.state], r.field, R(r.value)]);
    }
    if (total) rows.push(["", B(total[0]), RB(total[1])]);
    blocks.push({ k: "table", caption: `${s.id} · ${s[lang].n}`, head: [en ? "Status" : "অবস্থা", en ? "NBR field" : "এনবিআর ঘর", R(en ? "Value" : "মান")], widths: [16, 52, 32], rows });
  }
  return {
    title: en ? `NBR e-Return checklist · AY ${AY}` : `এনবিআর ই-রিটার্ন চেকলিস্ট · করবর্ষ ${AY}`,
    file: `ereturn-checklist-AY${AY}`,
    lang,
    note: en ? "Prepared with e-Return Assistant from your own entries. Check every value against your documents." : "আপনার দেওয়া তথ্য থেকে ই-রিটার্ন সহায়ক দিয়ে তৈরি। প্রতিটি অঙ্ক নিজের কাগজপত্রের সঙ্গে মিলিয়ে নিন।",
    blocks,
  };
}

/** Plain values for the Excel workbook: who the return is for, and each amount by screen and field. */
export function profileOf(a: Answers) {
  return {
    name: detail(a, 0),
    tin: detail(a, 2),
    employer: val("I01", 0, a),
    designation: val("I01", 1, a),
    bank: val("I05", 0, a),
    tdsRefs: val("T02", 1, a),
  };
}
export const amountOf = (id: string, i: number, a: Answers) => amt(id, i, a);
