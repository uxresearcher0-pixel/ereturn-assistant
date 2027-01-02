import ExcelJS from "exceljs";
import { model, taxpayer, firstTimeFiler, filingWindow, filingPeriodPending } from "./calc";
import { amountOf, profileOf } from "./report";
import { RULES } from "./rules";
import type { Answers } from "./store";
import { addCharts, type ChartSpec } from "./xlsx-charts";

/*
 * The tax report as a live Excel workbook. Layout, colours and logic follow the
 * reference calculator the rules came from: a guided answers sheet that drives
 * every other sheet, a dashboard, a step-by-step tax calculator, a rebate
 * optimizer, a tax-credit register and a rules and filing guide.
 * Every figure comes from the person's own answers in the app; change a yellow
 * or mint cell on the first sheet and the whole workbook recalculates.
 */

// ---------- Theme (from the reference workbook) ----------
const C = {
  navy: "FF132A3E", section: "FF1E4D5C", head: "FF2B6777", ink: "FF0F172A", muted: "FF475569", sub: "FFCBD5E1",
  rowA: "FFF8FAFC", rowB: "FFFFFFFF", linkFill: "FFEFF6FF", linkInk: "FF1D4ED8", mint: "FFE6F4F1", mintInk: "FF0F766E",
  pick: "FFFEF9C3", pickInk: "FF854D0E", total: "FFD1FAE5", subtotal: "FFE2E8F0", amber: "FFFEF3C7", teal: "FF0D9488",
  insight: "FF99F6E4", pay: "FFFFE4E6", k1: "FFE0F2FE", k2: "FFEDE9FE", k3: "FFFEF3C7", k4: "FFFFE4E6", white: "FFFFFFFF",
};
const NUM = '#,##0;(#,##0);"-"';
const FONT = "Calibri";

type WS = ExcelJS.Worksheet;
type Fill = string;

const S0 = "0_Your_Answers", S1 = "1_Dashboard", S2 = "2_Tax_Calculator", S3 = "3_Rebate_Optimizer", S4 = "4_Tax_Credits", S5 = "5_Rules_&_Guide";
const ref = (sheet: string, cell: string) => `'${sheet}'!${cell}`;

function style(c: ExcelJS.Cell, o: { fill?: Fill; bold?: boolean; size?: number; color?: string; num?: string; align?: "left" | "center" | "right"; wrap?: boolean; italic?: boolean }) {
  if (o.fill) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: o.fill } };
  c.font = { name: FONT, size: o.size ?? 10, bold: o.bold ?? false, italic: o.italic ?? false, color: { argb: o.color ?? C.ink } };
  if (o.num) c.numFmt = o.num;
  c.alignment = { vertical: "middle", horizontal: o.align, wrapText: o.wrap ?? false };
}
const thin = { style: "thin" as const, color: { argb: "FFE2E8F0" } };
function grid(c: ExcelJS.Cell) { c.border = { top: thin, left: thin, bottom: thin, right: thin }; }
const inputBorder = { style: "medium" as const, color: { argb: C.teal } };

/** Formula with a cached result, so the sheet shows numbers before Excel recalculates (e.g. in Protected View). */
const fx = (formula: string, result?: number | string) => ({ formula, result } as ExcelJS.CellFormulaValue);

function title(ws: WS, cols: string, text: string, subtitle: string | ExcelJS.CellFormulaValue) {
  ws.mergeCells(`A1:${cols}1`);
  ws.mergeCells(`A2:${cols}2`);
  const a = ws.getCell("A1"); a.value = text; style(a, { fill: C.navy, bold: true, size: 16, color: C.white });
  const b = ws.getCell("A2"); b.value = subtitle; style(b, { fill: C.navy, size: 10, color: C.sub });
  ws.getRow(1).height = 30; ws.getRow(2).height = 20;
}
function section(ws: WS, row: number, cols: string, text: string) {
  ws.mergeCells(`A${row}:${cols}${row}`);
  const c = ws.getCell(`A${row}`); c.value = text; style(c, { fill: C.section, bold: true, size: 11, color: C.white });
  ws.getRow(row).height = 24;
}
function header(ws: WS, row: number, labels: string[]) {
  labels.forEach((l, i) => { const c = ws.getRow(row).getCell(i + 1); c.value = l; style(c, { fill: C.head, bold: true, color: C.white, wrap: true }); grid(c); });
  ws.getRow(row).height = 24;
}
function footer(ws: WS, row: number, cols: string) {
  ws.mergeCells(`A${row}:${cols}${row}`);
  const c = ws.getCell(`A${row}`);
  c.value = "Prepared with e-Return Assistant from your own answers. A draft only: you file the return yourself on the NBR e-Return portal. We never ask for your NBR password or one-time code.";
  style(c, { size: 9, italic: true, color: C.muted, wrap: true });
  ws.getRow(row).height = 28;
}

// ---------- Answer choices (dropdowns) ----------
const CATS = ["General Taxpayer", "Woman / Senior Citizen (65+)", "Person with Disability / Third Gender", "Gazetted War-Wounded Freedom Fighter"];
const GUARD = ["No", "Yes (+50k Threshold)"];
const FILER = ["Existing Taxpayer (5k Min Tax)", "First-Time Filer (1k Min Tax)"];
const WIN = ["Jul 1 - Sep 30 Early Filing (-5% Max 25k)", "Oct 1 2026 - Jan 31 2027 Regular (0%)", "Feb 1 - Mar 31 Late Q3 (+2% Min 3k)", "Apr 1 - Jun 30 Late Q4 (+5% Min 5k)"];
const list = (items: string[]) => ({ type: "list" as const, allowBlank: false, formulae: [`"${items.join(",")}"`], showErrorMessage: true, errorTitle: "Choose from the list", error: "Pick one of the options in the dropdown." });

export async function toXlsx(a: Answers): Promise<Blob> {
  if (filingPeriodPending(a)) throw new Error("Confirm filing period before exporting the workbook");
  const m = model(a);
  const p = profileOf(a);
  const t = taxpayer(a);
  const amt = (id: string, i: number) => amountOf(id, i, a);

  const cat = t.categories.includes("freedomFighter") ? 3 : t.categories.includes("disabledThirdGender") ? 2 : t.categories.includes("womanSenior") ? 1 : 0;
  const win = ["early", "regular", "lateQ3", "lateQ4"].indexOf(filingWindow(a));

  // Largest rebate the rules let you use, and the investment that unlocks it
  const reachable = Math.min(Math.max(0, m.tax.gross - m.minTax), Math.round(0.03 * m.totalIncome), RULES.rebate.cap);
  const optimal = m.totalIncome > m.limit ? Math.round(reachable / RULES.rebate.investmentRate) : 0;

  const wb = new ExcelJS.Workbook();
  wb.creator = "e-Return Assistant";
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  // ======================= 0 · Your answers (drives everything) =======================
  const w0 = wb.addWorksheet(S0, { properties: { tabColor: { argb: "FF10B981" } }, views: [{ state: "frozen", ySplit: 9, showGridLines: false }] });
  w0.columns = [{ width: 7 }, { width: 46 }, { width: 34 }, { width: 40 }, { width: 3 }, { width: 34 }, { width: 18 }];
  title(w0, "G", "GUIDED TAX ANSWERS: CHANGE A YELLOW OR MINT CELL AND EVERY SHEET RECALCULATES", "Filled in from your answers in e-Return Assistant • Assessment year 2026–2027 • Finance Act 2026 rules");
  w0.getCell("A4").value = "HOW TO:"; style(w0.getCell("A4"), { bold: true });
  w0.mergeCells("B4:B4");
  w0.getCell("B4").value = "Check each answer in column C"; style(w0.getCell("B4"), { fill: C.rowA, bold: true });
  w0.getCell("C4").value = "Yellow = choose from list  |  Mint = type a value"; style(w0.getCell("C4"), { fill: C.pick, bold: true, color: C.pickInk, wrap: true });
  w0.getCell("D4").value = "Blue cells on other sheets are linked here; white cells are formulas"; style(w0.getCell("D4"), { fill: C.mint, bold: true, color: C.mintInk, wrap: true });
  w0.getRow(4).height = 30;

  // KPI tiles
  const kpis: [string, string, string, string, number][] = [
    ["A", "B", "TOTAL GROSS SALARY", ref(S2, "E22"), m.gross],
    ["C", "C", "TOTAL TAXABLE INCOME", ref(S2, "E28"), m.totalIncome],
    ["D", "D", "FINAL TAX FOR THE YEAR", ref(S2, "E58"), m.payable],
    ["F", "G", "NET PAYABLE / (REFUND)", ref(S2, "E62"), m.balance],
  ];
  const tileFill = [C.k1, C.k2, C.k3, C.k4];
  kpis.forEach(([from, to, label, f, v], i) => {
    if (from !== to) { w0.mergeCells(`${from}6:${to}6`); w0.mergeCells(`${from}7:${to}7`); }
    const l = w0.getCell(`${from}6`); l.value = label; style(l, { fill: tileFill[i], bold: true, size: 9, color: C.muted, align: "center" });
    const n = w0.getCell(`${from}7`); n.value = fx(f, v); style(n, { fill: tileFill[i], bold: true, size: 14, color: C.navy, num: NUM, align: "center" });
  });
  w0.getRow(7).height = 30;
  w0.addConditionalFormatting({ ref: "F7:G7", rules: [
    { type: "cellIs", operator: "greaterThan", formulae: ["0"], priority: 1, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.pay } } } },
    { type: "cellIs", operator: "lessThan", formulae: ["1"], priority: 2, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.total } } } },
  ] });

  type Q = { row: number; q: string; text: string; kind: "pick" | "type" | "fixed"; value: string | number; where: string; options?: string[]; money?: boolean };
  const qs: (Q | { row: number; module: string })[] = [
    { row: 10, module: "MODULE 1: ABOUT YOU AND YOUR TAX STATUS" },
    { row: 12, q: "Q01", text: "Taxpayer's full name", kind: "type", value: p.name, where: "Full return page · Name of the taxpayer" },
    { row: 13, q: "Q02", text: "12-digit e-TIN", kind: "type", value: p.tin, where: "Full return page · TIN" },
    { row: 14, q: "Q03", text: "Employer and job title", kind: "type", value: [p.employer, p.designation].filter(Boolean).join(" · "), where: "Income · Employer and designation" },
    { row: 15, q: "Q04", text: "Income year and assessment year", kind: "fixed", value: "IY 2025-2026  |  AY 2026-2027", where: "Setup · Assessment year" },
    { row: 16, q: "Q05", text: "Which taxpayer category applies to you?", kind: "pick", value: CATS[cat], options: CATS, where: "Assessment · Taxpayer benefits" },
    { row: 17, q: "Q06", text: "Parent or legal guardian of a person with disability?", kind: "pick", value: GUARD[t.guardian ? 1 : 0], options: GUARD, where: "Adds BDT 50,000 to the tax-free limit" },
    { row: 18, q: "Q07", text: "Is this your first tax return?", kind: "pick", value: FILER[firstTimeFiler(a) ? 1 : 0], options: FILER, where: "Sets the minimum tax: BDT 5,000 or BDT 1,000" },
    { row: 19, q: "Q08", text: "When will you submit your return?", kind: "pick", value: WIN[win < 0 ? 1 : win], options: WIN, where: "Early filing reduces tax; late filing adds tax" },
    { row: 21, module: "MODULE 2: SALARY FROM YOUR SALARY CERTIFICATE (JUL 2025 – JUN 2026)" },
    { row: 22, q: "Q09a", text: "Annual basic salary", kind: "type", value: amt("I03", 0), money: true, where: "Income · Salary and allowances" },
    { row: 23, q: "Q09b", text: "Annual house rent allowance", kind: "type", value: amt("I03", 1), money: true, where: "Income · Salary and allowances" },
    { row: 24, q: "Q09c", text: "Annual medical allowance", kind: "type", value: amt("I03", 2), money: true, where: "Income · Salary and allowances" },
    { row: 25, q: "Q09d", text: "Annual conveyance allowance", kind: "type", value: amt("I03", 3), money: true, where: "Income · Salary and allowances" },
    { row: 26, q: "Q10", text: "Festival bonuses in the year", kind: "type", value: amt("I03", 4), money: true, where: "Income · Salary and allowances" },
    { row: 27, q: "Q11", text: "Employer's contribution to recognized PF (in salary)", kind: "type", value: amt("I03", 5), money: true, where: "Income · Salary and allowances" },
    { row: 29, module: "MODULE 3: BANK AND DEPOSIT INCOME" },
    { row: 30, q: "Q12", text: "Gross interest or profit (before tax)", kind: "type", value: amt("I05", 3), money: true, where: "Income · Deposit details" },
    { row: 31, q: "Q13", text: "Related fees or charges", kind: "type", value: amt("I05", 4), money: true, where: "Income · Deposit details" },
    { row: 33, module: "MODULE 4: INVESTMENTS FOR THE TAX REBATE" },
    { row: 34, q: "Q14", text: "DPS deposits paid in the year", kind: "type", value: amt("R02", 0), money: true, where: "Rebate · DPS and RPF amounts (counts up to BDT 1,20,000)" },
    { row: 35, q: "Q15", text: "Your own contribution to recognized PF", kind: "type", value: amt("R02", 1), money: true, where: "Rebate · DPS and RPF amounts" },
    { row: 36, q: "Q16", text: "Employer's PF contribution counted for the rebate", kind: "type", value: amt("R02", 2), money: true, where: "Rebate · DPS and RPF amounts" },
    { row: 38, module: "MODULE 5: TAX ALREADY PAID" },
    { row: 39, q: "Q17", text: "Salary tax deducted (TDS) for the year", kind: "type", value: m.salaryTds, money: true, where: "Tax · Salary TDS ledger" },
    { row: 40, q: "Q18", text: "TDS certificate or challan numbers", kind: "type", value: p.tdsRefs, where: "Tax · Salary TDS ledger (optional)" },
    { row: 41, q: "Q19", text: "Bank tax deducted at source", kind: "type", value: m.bankTds, money: true, where: "Income · Deposit details" },
    { row: 42, q: "Q20", text: "Advance tax or other tax paid for this year", kind: "type", value: 0, money: true, where: "Tax · Bank TDS and other payments" },
  ];
  header(w0, 11, ["Q#", "Question", "Your answer (choose / type)", "Where it came from in the app"]);
  for (const item of qs) {
    if ("module" in item) {
      w0.mergeCells(`A${item.row}:D${item.row}`);
      const c = w0.getCell(`A${item.row}`); c.value = item.module; style(c, { fill: C.section, bold: true, color: C.white });
      w0.getRow(item.row).height = 22;
      continue;
    }
    const fill = item.row % 2 ? C.rowB : C.rowA;
    const r = w0.getRow(item.row);
    r.getCell(1).value = item.q; style(r.getCell(1), { fill, bold: true, color: C.section, align: "center" });
    r.getCell(2).value = item.text; style(r.getCell(2), { fill, bold: item.kind === "pick" });
    const ans = r.getCell(3);
    ans.value = item.value;
    if (item.kind === "pick") { style(ans, { fill: C.pick, bold: true, color: C.pickInk }); ans.dataValidation = list(item.options!); }
    else style(ans, { fill: item.kind === "fixed" ? C.subtotal : C.mint, bold: true, color: item.kind === "fixed" ? C.ink : C.mintInk, num: item.money ? NUM : undefined });
    if (item.kind !== "fixed") ans.border = { top: inputBorder, left: inputBorder, bottom: inputBorder, right: inputBorder };
    if (item.money) ans.dataValidation = { type: "decimal", operator: "greaterThanOrEqual", formulae: [0], allowBlank: true, showErrorMessage: true, errorTitle: "Amount", error: "Enter a whole amount in taka, 0 or more." };
    r.getCell(4).value = item.where; style(r.getCell(4), { fill, size: 9, color: C.muted, wrap: true });
    r.height = 20;
  }

  // Live preview beside the questions
  w0.mergeCells("F10:G10");
  const pv = w0.getCell("F10"); pv.value = "LIVE TAX SHEET PREVIEW"; style(pv, { fill: C.navy, bold: true, color: C.white });
  const prev: [string, string, number][] = [
    ["Tax-free limit", ref(S2, "E11"), m.limit],
    ["Gross salary", ref(S2, "E22"), m.gross],
    ["Less: salary exemption", ref(S2, "E23"), m.exemption],
    ["Net bank income", ref(S2, "E27"), m.int],
    ["Total taxable income", ref(S2, "E28"), m.totalIncome],
    ["Gross slab tax", ref(S2, "F38"), m.tax.gross],
    ["Less: investment rebate", ref(S2, "E53"), m.rebate],
    ["Minimum tax", ref(S2, "E55"), m.minTax],
    ["Assessed tax", ref(S2, "E56"), m.net],
    ["Filing time adjustment", ref(S2, "E57"), m.adjustment],
    ["Final tax for the year", ref(S2, "E58"), m.payable],
    ["Less: tax already paid", `${ref(S2, "E59")}+${ref(S2, "E60")}+${ref(S2, "E61")}`, m.credits],
    ["Net payable / (refund)", ref(S2, "E62"), m.balance],
  ];
  header(w0, 11, ["Q#", "Question", "Your answer (choose / type)", "Where it came from in the app", "", "Line", "BDT"]);
  w0.getRow(11).getCell(5).fill = { type: "pattern", pattern: "none" };
  w0.getRow(11).getCell(5).border = {};
  prev.forEach(([label, f, v], i) => {
    const r = w0.getRow(12 + i); const fill = i % 2 ? C.rowB : C.rowA; const last = i === prev.length - 1;
    r.getCell(6).value = label; style(r.getCell(6), { fill: last ? C.amber : fill, bold: last || i === 4 || i === 10 });
    r.getCell(7).value = fx(`=${f}`.slice(1), v); style(r.getCell(7), { fill: last ? C.amber : fill, bold: true, num: NUM });
  });
  w0.addConditionalFormatting({ ref: "G24", rules: [
    { type: "cellIs", operator: "greaterThan", formulae: ["0"], priority: 3, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.pay } } } },
    { type: "cellIs", operator: "lessThan", formulae: ["1"], priority: 4, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.total } } } },
  ] });
  footer(w0, 44, "G");

  // ======================= 2 · Tax calculator =======================
  const w2 = wb.addWorksheet(S2, { properties: { tabColor: { argb: "FF0D9488" } }, views: [{ state: "frozen", ySplit: 5, showGridLines: false }] });
  w2.columns = [{ width: 10 }, { width: 44 }, { width: 40 }, { width: 26 }, { width: 22 }, { width: 32 }];
  title(w2, "F", "BANGLADESH INCOME TAX & REBATE CALCULATOR (AY 2026–2027)", `Linked to '${S0}' • Change your answers there and this sheet recalculates`);
  w2.getCell("A4").value = "LEGEND:"; style(w2.getCell("A4"), { bold: true });
  w2.getCell("B4").value = "Blue = linked from your answers"; style(w2.getCell("B4"), { fill: C.linkFill, bold: true, color: C.linkInk });
  w2.getCell("C4").value = "Green = key results"; style(w2.getCell("C4"), { fill: C.total, bold: true });
  w2.mergeCells("D4:F4");
  w2.getCell("D4").value = "White / shaded = formulas (don't overwrite)"; style(w2.getCell("D4"), { size: 9, color: C.muted });

  const link = (c: ExcelJS.Cell, f: string, v: number | string, num = false) => { c.value = fx(f, v); style(c, { fill: C.linkFill, bold: true, color: C.linkInk, num: num ? NUM : undefined }); };
  const label = (c: ExcelJS.Cell, text: string, fill: Fill = C.rowA) => { c.value = text; style(c, { fill, bold: true }); };

  section(w2, 6, "F", "STEP 1: TAXPAYER PROFILE AND TAX STATUS");
  const prof: [string, string, string | number, string, string, string | number][] = [
    ["Taxpayer category", ref(S0, "C16"), CATS[cat], "Taxpayer name", ref(S0, "C12"), p.name],
    ["Guardian of a person with disability?", ref(S0, "C17"), GUARD[t.guardian ? 1 : 0], "e-TIN", ref(S0, "C13"), p.tin],
    ["Minimum tax status", ref(S0, "C18"), FILER[firstTimeFiler(a) ? 1 : 0], "Employer and job title", ref(S0, "C14"), [p.employer, p.designation].filter(Boolean).join(" · ")],
    ["Filing window", ref(S0, "C19"), WIN[win < 0 ? 1 : win], "Income year / assessment year", ref(S0, "C15"), "IY 2025-2026  |  AY 2026-2027"],
  ];
  prof.forEach(([l1, f1, v1, l2, f2, v2], i) => {
    const r = 7 + i;
    w2.mergeCells(`A${r}:B${r}`); label(w2.getCell(`A${r}`), l1);
    link(w2.getCell(`C${r}`), f1, v1);
    label(w2.getCell(`D${r}`), l2);
    link(w2.getCell(`E${r}`), `IF(${f2}="","",${f2})`, v2);
    w2.mergeCells(`E${r}:F${r}`);
  });
  w2.mergeCells("A11:B11"); label(w2.getCell("A11"), "Tax rules");
  w2.getCell("C11").value = "Finance Act 2026 (AY 2026–27)"; style(w2.getCell("C11"), { fill: C.subtotal, bold: true });
  label(w2.getCell("D11"), "Applicable tax-free limit");
  w2.getCell("E11").value = fx(`IF(C7="${CATS[0]}",${RULES.threshold.general},IF(C7="${CATS[1]}",${RULES.threshold.womanSenior},IF(C7="${CATS[2]}",${RULES.threshold.disabledThirdGender},${RULES.threshold.freedomFighter})))+IF(C8="${GUARD[1]}",${RULES.guardianBonus},0)`, m.limit);
  style(w2.getCell("E11"), { fill: C.total, bold: true, num: NUM });

  section(w2, 13, "F", "STEP 2: ANNUAL INCOME AND SALARY EXEMPTION (ITA 2023)");
  header(w2, 14, ["Code", "Income head", "Source / rule", "Basis", "Annual amount (BDT)", "Note"]);
  type Row = { code: string; name: string; src: string; basis: string; f: string; v: number; note: string; kind?: "link" | "sub" | "total" | "ex" | "grand" };
  const incRows: Row[] = [
    { code: "A1", name: "Basic salary", src: "Salary certificate", basis: "Annual", f: ref(S0, "C22"), v: amt("I03", 0), note: "Taxable", kind: "link" },
    { code: "A2", name: "House rent allowance", src: "Salary certificate", basis: "Annual", f: ref(S0, "C23"), v: amt("I03", 1), note: "Taxable (inside the 1/3 exemption)", kind: "link" },
    { code: "A3", name: "Medical allowance", src: "Salary certificate", basis: "Annual", f: ref(S0, "C24"), v: amt("I03", 2), note: "Taxable (inside the 1/3 exemption)", kind: "link" },
    { code: "A4", name: "Conveyance allowance", src: "Salary certificate", basis: "Annual", f: ref(S0, "C25"), v: amt("I03", 3), note: "Taxable (inside the 1/3 exemption)", kind: "link" },
    { code: "SUB", name: "Fixed salary (A1 to A4)", src: "Sum of the four heads", basis: "12 months", f: "SUM(E15:E18)", v: amt("I03", 0) + amt("I03", 1) + amt("I03", 2) + amt("I03", 3), note: "", kind: "sub" },
    { code: "A5", name: "Festival bonuses", src: "Salary certificate", basis: "Annual", f: ref(S0, "C26"), v: amt("I03", 4), note: "Part of gross salary", kind: "link" },
    { code: "A6", name: "Employer's contribution to recognized PF", src: "Salary certificate / PF statement", basis: "Annual", f: ref(S0, "C27"), v: amt("I03", 5), note: "Taxable, and counts for the rebate", kind: "link" },
    { code: "A", name: "GROSS SALARY", src: "A1 to A6", basis: "Annual", f: "E19+E20+E21", v: m.gross, note: "Salary in the NBR form", kind: "total" },
    { code: "EX", name: "Less: salary exemption", src: "Lower of 1/3 of gross salary or BDT 5,00,000", basis: "MIN(1/3, 5L)", f: `ROUND(MIN(E22/3,${RULES.salaryExemptionCap}),0)`, v: m.exemption, note: "Tax-free part of salary", kind: "ex" },
    { code: "TS", name: "TAXABLE SALARY", src: "Gross salary minus exemption", basis: "A − EX", f: "MAX(0,E22-E23)", v: Math.round(m.taxable), note: "", kind: "sub" },
    { code: "B1", name: "Gross bank interest or profit", src: "Bank tax certificate", basis: "Annual", f: ref(S0, "C30"), v: amt("I05", 3), note: "Before tax deducted", kind: "link" },
    { code: "B2", name: "Less: related fees or charges", src: "Bank tax certificate", basis: "Annual", f: ref(S0, "C31"), v: amt("I05", 4), note: "", kind: "link" },
    { code: "B", name: "Net income from financial assets", src: "B1 − B2", basis: "Annual", f: "E25-E26", v: m.int, note: "Added to taxable income", kind: "sub" },
    { code: "TI", name: "TOTAL TAXABLE INCOME", src: "Taxable salary + financial assets", basis: "Base for slabs", f: "E24+E27", v: m.totalIncome, note: "Feeds steps 3 and 4", kind: "grand" },
  ];
  const putRows = (ws: WS, start: number, rows: Row[], amountCol = 5) => rows.forEach((r, i) => {
    const row = ws.getRow(start + i);
    const fill = r.kind === "total" || r.kind === "grand" ? C.total : r.kind === "sub" ? C.subtotal : r.kind === "ex" ? C.amber : i % 2 ? C.rowB : C.rowA;
    const bold = r.kind !== undefined && r.kind !== "link";
    [r.code, r.name, r.src, r.basis].forEach((v, j) => { const c = row.getCell(j + 1); c.value = v; style(c, { fill, bold, size: r.kind === "grand" ? 11 : j === 2 ? 9 : 10, color: r.kind === "grand" ? C.navy : j === 2 ? C.muted : C.ink }); grid(c); });
    const amtCell = row.getCell(amountCol);
    if (r.kind === "link") link(amtCell, r.f, r.v, true);
    else { amtCell.value = fx(r.f, r.v); style(amtCell, { fill, bold: true, num: NUM, size: r.kind === "grand" ? 11 : 10, color: r.kind === "grand" ? C.navy : C.ink }); }
    grid(amtCell);
    const n = row.getCell(6); n.value = r.note; style(n, { fill, size: 9, color: C.muted, bold }); grid(n);
    row.height = r.kind === "grand" ? 25 : 20;
  });
  putRows(w2, 15, incRows);

  section(w2, 30, "F", "STEP 3: PROGRESSIVE TAX SLABS");
  header(w2, 31, ["Slab", "Income band", "Band size (BDT)", "Rate", "Your income in band", "Tax on band (BDT)"]);
  const bands: [string, string, number][] = [
    ["Slab 1", `="First BDT "&TEXT(E11,"#,##0")&" (tax-free limit)"`, 0],
    ...RULES.slabs.map(([cap, rate], i) => [`Slab ${i + 2}`, cap === Infinity ? "Remaining balance" : `Next BDT ${cap.toLocaleString("en-US")}`, rate] as [string, string, number]),
  ];
  bands.forEach(([n, desc, rate], i) => {
    const r = 32 + i; const row = w2.getRow(r); const fill = i % 2 ? C.rowB : C.rowA;
    const sb = m.tax.rows[i];
    row.getCell(1).value = n;
    row.getCell(2).value = desc.startsWith("=") ? fx(desc.slice(1), `First BDT ${m.limit.toLocaleString("en-US")} (tax-free limit)`) : desc;
    const cap = i === 0 ? null : RULES.slabs[i - 1][0];
    row.getCell(3).value = i === 0 ? fx("E11", m.limit) : cap === Infinity ? 999999999 : cap;
    row.getCell(4).value = rate;
    row.getCell(5).value = i === 0 ? fx("MIN(E28,C32)", sb?.amount ?? 0) : fx(`MAX(0,MIN(E28-SUM($C$32:C${r - 1}),C${r}))`, sb?.amount ?? 0);
    row.getCell(6).value = fx(`ROUND(E${r}*D${r},0)`, sb?.tax ?? 0);
    [1, 2, 3, 4, 5, 6].forEach((j) => { const c = row.getCell(j); style(c, { fill, bold: j === 6, num: j === 4 ? "0.0%" : j === 3 ? '[>=999999999]"Balance";#,##0' : j >= 5 ? NUM : undefined }); grid(c); });
    row.height = 20;
  });
  {
    const row = w2.getRow(38);
    ["GT", "GROSS INCOME TAX (BEFORE REBATE)", "", ""].forEach((v, j) => { const c = row.getCell(j + 1); c.value = v; style(c, { fill: C.total, bold: true }); grid(c); });
    row.getCell(4).value = fx("IF(E28>0,F38/E28,0)", m.totalIncome > 0 ? m.tax.gross / m.totalIncome : 0); style(row.getCell(4), { fill: C.total, bold: true, num: "0.0%" });
    row.getCell(5).value = fx("SUM(E32:E37)", m.totalIncome); style(row.getCell(5), { fill: C.total, bold: true, num: NUM });
    row.getCell(6).value = fx("SUM(F32:F37)", m.tax.gross); style(row.getCell(6), { fill: C.total, bold: true, num: NUM });
    [4, 5, 6].forEach((j) => grid(row.getCell(j)));
    row.height = 22;
  }

  section(w2, 40, "F", "STEP 4: INVESTMENTS AND THE TAX REBATE");
  header(w2, 41, ["Code", "Investment", "Limit / proof", "Actually paid (BDT)", "Counted for rebate (BDT)", "Note"]);
  const invRows: [string, string, string, string, number, string, number, string][] = [
    ["I1", "Deposit Pension Scheme (DPS)", "Counts up to BDT 1,20,000 a year", ref(S0, "C34"), amt("R02", 0), `MIN(D42,${RULES.dpsCap})`, Math.min(amt("R02", 0), RULES.dpsCap), "Capped automatically"],
    ["I2", "Your contribution to recognized PF", "PF statement", ref(S0, "C35"), amt("R02", 1), "D43", amt("R02", 1), "Counted in full"],
    ["I3", "Employer's contribution to recognized PF", "PF statement", ref(S0, "C36"), amt("R02", 2), "D44", amt("R02", 2), "Counted in full"],
  ];
  invRows.forEach(([code, name, src, f, v, f2, v2, note], i) => {
    const r = 42 + i; const row = w2.getRow(r); const fill = i % 2 ? C.rowB : C.rowA;
    [code, name, src].forEach((x, j) => { const c = row.getCell(j + 1); c.value = x; style(c, { fill, size: j === 2 ? 9 : 10, color: j === 2 ? C.muted : C.ink }); grid(c); });
    link(row.getCell(4), f, v, true); grid(row.getCell(4));
    row.getCell(5).value = fx(f2, v2); style(row.getCell(5), { fill, bold: true, num: NUM }); grid(row.getCell(5));
    row.getCell(6).value = note; style(row.getCell(6), { fill, size: 9, color: C.muted }); grid(row.getCell(6));
    row.height = 20;
  });
  const rebRows: Row[] = [
    { code: "INV", name: "TOTAL INVESTMENT", src: "I1 to I3", basis: "", f: "SUM(E42:E44)", v: m.allowable, note: "Feeds the three-limit test", kind: "sub" },
    { code: "R-a", name: "Limit (a): 3% of total taxable income", src: "0.03 × taxable income", basis: "3.0%", f: "0.03*E28", v: Math.round(0.03 * m.totalIncome), note: "Income-based ceiling" },
    { code: "R-b", name: "Limit (b): 10% of the investment counted", src: "Finance Act 2026", basis: "10.0%", f: "0.1*E45", v: Math.round(0.1 * m.allowable), note: "Investment-based ceiling" },
    { code: "R-c", name: "Limit (c): maximum rebate", src: "Finance Act 2026", basis: "Cap", f: `${RULES.rebate.cap}`, v: RULES.rebate.cap, note: "Statutory cap" },
    { code: "REB", name: "ALLOWABLE REBATE (LOWEST OF a, b, c)", src: "MIN(a, b, c)", basis: "Credit", f: "ROUND(MIN(E46:E48),0)", v: Math.round(Math.min(0.03 * m.totalIncome, 0.1 * m.allowable, RULES.rebate.cap)), note: "Taken off the gross tax", kind: "total" },
  ];
  putRows(w2, 45, rebRows);
  w2.getCell("D46").numFmt = "@"; w2.getCell("D47").numFmt = "@";
  w2.getCell("E46").numFmt = NUM; w2.getCell("E47").numFmt = NUM;

  section(w2, 51, "F", "STEP 5: NET TAX, MINIMUM TAX, FILING TIME AND TAX ALREADY PAID");
  const early = RULES.filing.early, q3 = RULES.filing.lateQ3, q4 = RULES.filing.lateQ4;
  const unpaid = "MAX(0,E56-E59-E60-E61)";
  const finRows: Row[] = [
    { code: "S1", name: "Gross slab tax", src: "Step 3 (F38)", basis: "BDT", f: "F38", v: m.tax.gross, note: "Before rebate" },
    { code: "S2", name: "Less: investment rebate", src: "Step 4 (E49), not more than the gross tax", basis: "BDT", f: "MIN(E49,E52)", v: m.rebate, note: "Tax credit" },
    { code: "S3", name: "Tax after rebate", src: "S1 − S2", basis: "BDT", f: "MAX(0,E52-E53)", v: Math.max(0, m.tax.gross - m.rebate), note: "Checked against minimum tax" },
    { code: "S4", name: "Minimum tax", src: "BDT 5,000, or BDT 1,000 for a first return, if income is above the limit", basis: "BDT", f: `IF(E28<=E11,0,IF(C9="${FILER[1]}",${RULES.minTax.firstTime},${RULES.minTax.existing}))`, v: m.minTax, note: "National minimum" },
    { code: "S5", name: "ASSESSED TAX", src: "Higher of S3 and S4 (if taxable)", basis: "BDT", f: "IF(E28<=E11,0,MAX(E54,E55))", v: m.net, note: "Core tax for the year", kind: "sub" },
    { code: "S6", name: "Filing time: early reduction or late addition", src: "From the filing window in C10", basis: "BDT", f: `IF(C10="${WIN[0]}",-MIN(ROUND(E56*${-early.rate},0),${early.max}),IF(C10="${WIN[2]}",IF(${unpaid}>0,MAX(${q3.min},ROUND(${unpaid}*${q3.rate},0)),0),IF(C10="${WIN[3]}",IF(${unpaid}>0,MAX(${q4.min},ROUND(${unpaid}*${q4.rate},0)),0),0)))`, v: m.adjustment, note: "Finance Act 2026; NBR order 31 Dec 2026 (regular through 31 Jan 2027)" },
    { code: "S7", name: "FINAL TAX FOR THE ASSESSMENT YEAR", src: "S5 + S6", basis: "BDT", f: "MAX(0,E56+E57)", v: m.payable, note: "Compare with the portal's Final Payable", kind: "sub" },
    { code: "S8", name: "Less: salary TDS", src: "Employer's TDS certificate / challans", basis: "BDT", f: ref(S0, "C39"), v: m.salaryTds, note: "", kind: "link" },
    { code: "S9", name: "Less: bank TDS", src: "Bank tax certificate", basis: "BDT", f: ref(S0, "C41"), v: m.bankTds, note: "Sync from Income on the portal", kind: "link" },
    { code: "S10", name: "Less: advance or other tax paid", src: "Challans", basis: "BDT", f: ref(S0, "C42"), v: 0, note: "", kind: "link" },
  ];
  putRows(w2, 52, finRows);
  {
    const row = w2.getRow(62);
    ["NET", "NET TAX TO PAY WITH THE RETURN / (EXCESS TDS)", "Positive = pay on the portal  |  Negative = excess credit", "S7 − S8 − S9 − S10"].forEach((v, j) => { const c = row.getCell(j + 1); c.value = v; style(c, { fill: C.amber, bold: true, size: 11, color: C.navy, wrap: j === 2 }); grid(c); });
    row.getCell(5).value = fx("E58-E59-E60-E61", m.balance); style(row.getCell(5), { fill: C.amber, bold: true, size: 11, color: C.navy, num: NUM }); grid(row.getCell(5));
    row.getCell(6).value = fx(`IF(E62>0,"Balance to pay when filing",IF(E62<0,"Excess TDS (credit)","Nothing to pay"))`, m.balance > 0 ? "Balance to pay when filing" : m.balance < 0 ? "Excess TDS (credit)" : "Nothing to pay");
    style(row.getCell(6), { fill: C.amber, bold: true, color: C.navy }); grid(row.getCell(6));
    row.height = 30;
  }
  w2.addConditionalFormatting({ ref: "E62", rules: [
    { type: "cellIs", operator: "greaterThan", formulae: ["0"], priority: 1, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.pay } } } },
    { type: "cellIs", operator: "lessThan", formulae: ["1"], priority: 2, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.total } } } },
  ] });
  w2.mergeCells("A63:F63");
  const ins = w2.getCell("A63");
  ins.value = fx(`IF(E62>0,"LIVE INSIGHT: Balance to pay is BDT "&TEXT(E62,"#,##0")&". See '${S3}': "&IF('${S3}'!C13>0,"investing BDT "&TEXT('${S3}'!C13,"#,##0")&" more (BDT "&TEXT('${S3}'!C11,"#,##0")&" in all) saves another BDT "&TEXT('${S3}'!C14,"#,##0")&".","your investment already earns the largest rebate the rules allow."),IF(E62<0,"LIVE INSIGHT: Tax already paid exceeds your tax by BDT "&TEXT(-E62,"#,##0")&". Claim it as a credit or refund in your e-Return.","LIVE INSIGHT: Tax already paid matches your tax exactly. Nothing to pay when filing."))`,
    m.balance > 0 ? `LIVE INSIGHT: Balance to pay is BDT ${m.balance.toLocaleString("en-US")}. See '${S3}': ` + (optimal - m.allowable > 0 ? `investing BDT ${(optimal - m.allowable).toLocaleString("en-US")} more (BDT ${optimal.toLocaleString("en-US")} in all) saves another BDT ${Math.max(0, reachable - m.rebate).toLocaleString("en-US")}.` : "your investment already earns the largest rebate the rules allow.") : m.balance < 0 ? `LIVE INSIGHT: Tax already paid exceeds your tax by BDT ${(-m.balance).toLocaleString("en-US")}.` : "LIVE INSIGHT: Nothing to pay when filing.");
  style(ins, { fill: C.navy, bold: true, color: C.insight, wrap: true });
  w2.getRow(63).height = 32;
  footer(w2, 65, "F");

  // ======================= 3 · Rebate optimizer =======================
  const w3 = wb.addWorksheet(S3, { properties: { tabColor: { argb: "FFD97706" } }, views: [{ state: "frozen", ySplit: 4, showGridLines: false }] });
  w3.columns = [{ width: 40 }, { width: 24 }, { width: 22 }, { width: 22 }, { width: 20 }, { width: 22 }];
  title(w3, "F", "INVESTMENT REBATE OPTIMIZER & WHAT-IF SIMULATOR", "Finds the investment that earns the largest rebate the rules allow, so you don't invest past the point where it stops lowering your tax");
  section(w3, 4, "F", "1. OPTIMIZATION TARGETS (LINKED TO THE TAX CALCULATOR)");
  const tgt: [string, string, number, string, boolean?][] = [
    ["Gross slab tax", ref(S2, "F38"), m.tax.gross, "Before any rebate"],
    ["Minimum tax (the floor)", ref(S2, "E55"), m.minTax, "Tax can't go below this"],
    ["Rebate needed to reach the floor", "MAX(0,C5-C6)", Math.max(0, m.tax.gross - m.minTax), "Gross tax minus minimum tax"],
    ["Income-based limit (3% of taxable income)", `ROUND(0.03*${ref(S2, "E28")},0)`, Math.round(0.03 * m.totalIncome), "Limit (a)"],
    ["Statutory cap", `${RULES.rebate.cap}`, RULES.rebate.cap, "Limit (c)"],
    ["Largest rebate you can use", `IF(${ref(S2, "E28")}<=${ref(S2, "E11")},0,MIN(C7,C8,C9))`, m.totalIncome > m.limit ? reachable : 0, "Lowest of the three"],
    ["OPTIMAL TOTAL ELIGIBLE INVESTMENT", "ROUND(C10/0.1,0)", optimal, "Investment that unlocks that rebate at 10%", true],
    ["Your eligible investment now", ref(S2, "E45"), m.allowable, "DPS (capped) + both PF contributions"],
    ["ADDITIONAL INVESTMENT NEEDED", "MAX(0,C11-C12)", Math.max(0, optimal - m.allowable), "More DPS or other approved investment", true],
    ["Possible extra tax saving", `MAX(0,C10-${ref(S2, "E53")})`, Math.max(0, reachable - m.rebate), "Compared with your rebate now", true],
  ];
  tgt.forEach(([l, f, v, note, key], i) => {
    const r = 5 + i; const row = w3.getRow(r); const fill = key ? C.total : i % 2 ? C.rowB : C.rowA;
    w3.mergeCells(`A${r}:B${r}`);
    row.getCell(1).value = l; style(row.getCell(1), { fill, bold: true });
    row.getCell(3).value = fx(f, v); style(row.getCell(3), { fill, bold: true, num: NUM });
    w3.mergeCells(`D${r}:F${r}`);
    row.getCell(4).value = note; style(row.getCell(4), { fill, size: 9, color: C.muted });
    row.height = 20;
  });
  section(w3, 16, "F", "2. WHAT-IF: HOW YOUR TAX CHANGES WITH MORE INVESTMENT");
  header(w3, 17, ["Scenario", "Total eligible investment (BDT)", "Extra beyond now (BDT)", "Allowable rebate (BDT)", "Assessed tax (BDT)", "Saving vs. now (BDT)"]);
  const TI = `'${S2}'!$E$28`, LIM = `'${S2}'!$E$11`, GT = `'${S2}'!$F$38`, MIN_ = `'${S2}'!$E$55`;
  const steps: [string, string, number][] = [
    ["Your investment now", "C12", m.allowable],
    ["Now + BDT 25,000", "C12+25000", m.allowable + 25000],
    ["Now + BDT 50,000", "C12+50000", m.allowable + 50000],
    ["Now + BDT 1,00,000", "C12+100000", m.allowable + 100000],
    ["Optimal (largest usable rebate)", "MAX(C11,C12)", Math.max(optimal, m.allowable)],
    ["25% beyond optimal (no extra saving)", "ROUND(MAX(C11,C12)*1.25,0)", Math.round(Math.max(optimal, m.allowable) * 1.25)],
  ];
  const taxAt = (inv: number) => {
    if (m.totalIncome <= m.limit) return { reb: 0, tax: 0 };
    const reb = Math.min(Math.round(Math.min(0.03 * m.totalIncome, 0.1 * inv, RULES.rebate.cap)), m.tax.gross);
    return { reb, tax: Math.max(m.tax.gross - reb, m.minTax) };
  };
  const base = taxAt(m.allowable).tax;
  steps.forEach(([l, f, inv], i) => {
    const r = 18 + i; const row = w3.getRow(r); const key = i === 4; const fill = key ? C.total : i === 0 ? C.amber : i % 2 ? C.rowB : C.rowA;
    const { reb, tax } = taxAt(inv);
    row.getCell(1).value = l;
    row.getCell(2).value = fx(f, inv);
    row.getCell(3).value = fx(`MAX(0,B${r}-$C$12)`, Math.max(0, inv - m.allowable));
    row.getCell(4).value = fx(`IF(${TI}<=${LIM},0,MIN(ROUND(MIN(0.03*${TI},0.1*B${r},${RULES.rebate.cap}),0),${GT}))`, reb);
    row.getCell(5).value = fx(`IF(${TI}<=${LIM},0,MAX(${GT}-D${r},${MIN_}))`, tax);
    row.getCell(6).value = fx(`$E$18-E${r}`, base - tax);
    [1, 2, 3, 4, 5, 6].forEach((j) => { style(row.getCell(j), { fill, bold: j === 1 || j === 5 || key, num: j > 1 ? NUM : undefined }); grid(row.getCell(j)); });
    row.height = 20;
  });
  w3.getCell("A25").value = "Only DPS (up to BDT 1,20,000) and recognized PF are tracked in the app. Other approved investments, such as savings certificates or listed shares, also count: add them to the investment total when you plan.";
  w3.mergeCells("A25:F25"); style(w3.getCell("A25"), { size: 9, italic: true, color: C.muted, wrap: true }); w3.getRow(25).height = 28;
  footer(w3, 44, "F");

  // ======================= 4 · Tax credits =======================
  const w4 = wb.addWorksheet(S4, { properties: { tabColor: { argb: "FF1E4D5C" } }, views: [{ state: "frozen", ySplit: 5, showGridLines: false }] });
  w4.columns = [{ width: 8 }, { width: 34 }, { width: 38 }, { width: 30 }, { width: 20 }, { width: 30 }];
  title(w4, "F", "TAX ALREADY PAID: CREDIT REGISTER FOR THE NBR e-RETURN", "Salary TDS, bank TDS and advance tax, ready to enter in the portal's Tax & Payment section");
  section(w4, 4, "F", "1. CREDITS TO CLAIM");
  header(w4, 5, ["SL", "Credit", "Evidence / reference", "Where it came from in the app", "Amount (BDT)", "Portal section"]);
  const credits: [string, string, string | ExcelJS.CellFormulaValue, string, string, number, string][] = [
    ["1", "Salary TDS (employer)", fx(`IF(${ref(S0, "C40")}="","Employer's TDS certificate",${ref(S0, "C40")})`, p.tdsRefs || "Employer's TDS certificate"), "Tax · Salary TDS ledger", ref(S0, "C39"), m.salaryTds, "Tax & Payment › Salary (Others)"],
    ["2", "Bank TDS on interest or profit", p.bank || "Bank tax certificate", "Income · Deposit details", ref(S0, "C41"), m.bankTds, "Tax & Payment › Bank/FI Interest (Sync from Income)"],
    ["3", "Advance or other tax paid", "Challans", "Tax · Bank TDS and other payments", ref(S0, "C42"), 0, "Tax & Payment › Advance Tax Paid"],
  ];
  credits.forEach(([sl, name, ev, where, f, v, portal], i) => {
    const r = 6 + i; const row = w4.getRow(r); const fill = i % 2 ? C.rowB : C.rowA;
    [sl, name, ev, where].forEach((x, j) => { const c = row.getCell(j + 1); c.value = x; style(c, { fill, size: j >= 2 ? 9 : 10, color: j === 3 ? C.muted : C.ink, align: j === 0 ? "center" : undefined }); grid(c); });
    link(row.getCell(5), f, v, true); grid(row.getCell(5));
    row.getCell(6).value = portal; style(row.getCell(6), { fill, size: 9, color: C.muted }); grid(row.getCell(6));
    row.height = 20;
  });
  {
    const row = w4.getRow(9);
    ["", "TOTAL TAX ALREADY PAID", "", ""].forEach((v, j) => { const c = row.getCell(j + 1); c.value = v; style(c, { fill: C.total, bold: true }); grid(c); });
    row.getCell(5).value = fx("SUM(E6:E8)", m.credits); style(row.getCell(5), { fill: C.total, bold: true, num: NUM }); grid(row.getCell(5));
    row.getCell(6).value = ""; style(row.getCell(6), { fill: C.total }); grid(row.getCell(6));
  }
  section(w4, 11, "F", "2. RECONCILIATION WITH YOUR TAX");
  const rec: [string, string, number, string?][] = [
    ["Final tax for the assessment year", ref(S2, "E58"), m.payable],
    ["Less: total tax already paid", "E9", m.credits],
    ["Net payable / (excess credit)", "C12-C13", m.balance, "status"],
  ];
  rec.forEach(([l, f, v, kind], i) => {
    const r = 12 + i; const row = w4.getRow(r); const fill = kind ? C.amber : i % 2 ? C.rowB : C.rowA;
    w4.mergeCells(`A${r}:B${r}`);
    row.getCell(1).value = l; style(row.getCell(1), { fill, bold: true });
    row.getCell(3).value = fx(f, v); style(row.getCell(3), { fill, bold: true, num: NUM });
    row.height = 22;
  });
  w4.mergeCells("D14:F14");
  w4.getCell("D14").value = fx(`IF(C14>0,"Pay this balance with the return",IF(C14<0,"Claim the excess as a credit","Fully settled"))`, m.balance > 0 ? "Pay this balance with the return" : m.balance < 0 ? "Claim the excess as a credit" : "Fully settled");
  style(w4.getCell("D14"), { fill: C.amber, bold: true, color: C.navy });
  w4.addConditionalFormatting({ ref: "C14", rules: [
    { type: "cellIs", operator: "greaterThan", formulae: ["0"], priority: 1, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.pay } } } },
    { type: "cellIs", operator: "lessThan", formulae: ["1"], priority: 2, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.total } } } },
  ] });
  footer(w4, 16, "F");

  // ======================= 5 · Rules and filing guide =======================
  const w5 = wb.addWorksheet(S5, { properties: { tabColor: { argb: "FF475569" } }, views: [{ showGridLines: false }] });
  w5.columns = [{ width: 32 }, { width: 34 }, { width: 30 }, { width: 44 }];
  title(w5, "D", "TAX RULES REFERENCE & NBR e-RETURN FILING GUIDE", "Finance Act 2026 (AY 2026–27) as used in this workbook, beside last year's rules for comparison");
  section(w5, 4, "D", "1. RULES: FINANCE ACT 2026 VS. AY 2025–26");
  header(w5, 5, ["Rule", "Finance Act 2026 (used here)", "AY 2025–26 (previous year)", "Where it applies"]);
  const rules: [string, string, string, string][] = [
    ["Tax-free limit: general", "BDT 4,00,000", "BDT 3,50,000", "Step 1 · E11"],
    ["Woman or aged 65+", "BDT 4,50,000", "BDT 4,00,000", "Answer Q05"],
    ["Disability or third gender", "BDT 5,25,000", "BDT 4,75,000", "Answer Q05"],
    ["War-wounded freedom fighter", "BDT 5,50,000", "BDT 5,00,000", "Answer Q05"],
    ["Guardian of a person with disability", "+ BDT 50,000", "+ BDT 50,000", "Answer Q06"],
    ["Slabs above the limit", "3L at 10%, 4L at 15%, 5L at 20%, 20L at 25%, rest 30%", "1L at 5%, 4L at 10%, 5L at 15%, 5L at 20%, 20L at 25%, rest 30%", "Step 3"],
    ["Salary exemption", "1/3 of gross salary, up to BDT 5,00,000", "1/3 of gross salary, up to BDT 4,50,000", "Step 2 · EX"],
    ["Investment rebate", "Lowest of 3% of income, 10% of investment, BDT 7,50,000", "Lowest of 3% of income, 15% of investment, BDT 10,00,000", "Step 4"],
    ["DPS counted for rebate", "Up to BDT 1,20,000 a year", "Up to BDT 1,20,000 a year", "Step 4 · I1"],
    ["Minimum tax (income above limit)", "BDT 5,000, or BDT 1,000 for a first return", "BDT 3,000–5,000 by location", "Step 5 · S4"],
    ["Filing early (Jul–Sep)", "5% off assessed tax, up to BDT 25,000", "Not available", "Step 5 · S6"],
    ["Filing late (Feb–Mar 2027)", "+2% of unpaid tax, at least BDT 3,000", "Late-filing rules of that year", "Step 5 · S6"],
    ["Filing late (Apr–Jun)", "+5% of unpaid tax, at least BDT 5,000", "Late-filing rules of that year", "Step 5 · S6"],
  ];
  rules.forEach((r, i) => {
    const row = w5.getRow(6 + i); const fill = i % 2 ? C.rowB : C.rowA;
    r.forEach((v, j) => { const c = row.getCell(j + 1); c.value = v; style(c, { fill, bold: j < 2, size: j === 3 ? 9 : 10, color: j === 2 || j === 3 ? C.muted : C.ink, wrap: true }); grid(c); });
    row.height = 30;
  });
  section(w5, 20, "D", "2. FILING CHECKLIST: YOU FILE ON THE NBR PORTAL YOURSELF");
  header(w5, 21, ["Step", "What to do", "Use from this workbook", "Status (choose)"]);
  const steps5: [string, string, string][] = [
    ["1. Sign in", "Open the NBR e-Return portal and sign in yourself. Nobody else needs your password or one-time code.", "—"],
    ["2. Start the return", "Choose assessment year 2026–2027 and the Self return scheme.", "Answers · Q04"],
    ["3. Salary", "Enter each salary head and the employer's PF contribution.", "Tax calculator · A1–A6"],
    ["4. Bank income", "Enter gross interest, charges and the bank's TDS.", "Tax calculator · B1–B2, S9"],
    ["5. Rebate", "Enter DPS and PF contributions under investments.", "Tax calculator · I1–I3"],
    ["6. Tax paid", "Add salary TDS and any advance tax; use Sync from Income for bank TDS.", "Tax credits · rows 1–3"],
    ["7. Check the total", "Compare the portal's Final Payable with this workbook.", "Tax calculator · S7 and NET"],
    ["8. Pay and submit", "Pay any balance on the portal, submit, and download the acknowledgement.", "Tax calculator · NET"],
  ];
  steps5.forEach((s, i) => {
    const r = 22 + i; const row = w5.getRow(r); const fill = i % 2 ? C.rowB : C.rowA;
    s.forEach((v, j) => { const c = row.getCell(j + 1); c.value = v; style(c, { fill, bold: j === 0, size: j === 2 ? 9 : 10, color: j === 2 ? C.muted : C.ink, wrap: true }); grid(c); });
    const st = row.getCell(4); st.value = "To do"; style(st, { fill: C.pick, bold: true, color: C.pickInk, align: "center" }); st.dataValidation = list(["To do", "Done"]); grid(st);
    row.height = 32;
  });
  w5.addConditionalFormatting({ ref: "D22:D29", rules: [
    { type: "containsText", operator: "containsText", text: "Done", priority: 1, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.total } }, font: { color: { argb: "FF166534" }, bold: true } } },
  ] });
  footer(w5, 31, "D");

  // ======================= 1 · Dashboard (built last so it can read the others) =======================
  const w1 = wb.addWorksheet(S1, { properties: { tabColor: { argb: C.navy } }, views: [{ state: "frozen", ySplit: 5, showGridLines: false }] });
  w1.columns = [{ width: 30 }, { width: 4 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 4 }, { width: 22 }, { width: 22 }];
  title(w1, "H", "PERSONAL INCOME TAX DASHBOARD — AY 2026–2027",
    fx(`IF(${ref(S0, "C12")}="","Your tax return",${ref(S0, "C12")})&IF(${ref(S0, "C13")}=""," "," • e-TIN: "&${ref(S0, "C13")})&" • "&${ref(S0, "C15")}`, [p.name || "Your tax return", p.tin ? `e-TIN: ${p.tin}` : "", "IY 2025-2026  |  AY 2026-2027"].filter(Boolean).join(" • ")));
  w1.getCell("A4").value = "Tax rules: Finance Act 2026"; style(w1.getCell("A4"), { fill: C.subtotal, bold: true });
  w1.mergeCells("C4:D4"); w1.getCell("C4").value = "Tax-free limit"; style(w1.getCell("C4"), { fill: C.subtotal, bold: true, align: "right" });
  w1.getCell("E4").value = fx(ref(S2, "E11"), m.limit); style(w1.getCell("E4"), { fill: C.total, bold: true, num: NUM });
  w1.getCell("G4").value = "Filing window"; style(w1.getCell("G4"), { fill: C.subtotal, bold: true, align: "right" });
  w1.getCell("H4").value = fx(ref(S0, "C19"), WIN[win < 0 ? 1 : win]); style(w1.getCell("H4"), { fill: C.pick, bold: true, color: C.pickInk, size: 9, wrap: true });
  w1.getRow(4).height = 28;
  const tiles: [string, string, string, string, number][] = [
    ["A", "A", "GROSS SALARY", ref(S2, "E22"), m.gross],
    ["C", "D", "TAXABLE INCOME", ref(S2, "E28"), m.totalIncome],
    ["E", "E", "FINAL TAX", ref(S2, "E58"), m.payable],
    ["G", "H", "BALANCE TO PAY / (REFUND)", ref(S2, "E62"), m.balance],
  ];
  tiles.forEach(([from, to, l, f, v], i) => {
    if (from !== to) { w1.mergeCells(`${from}6:${to}6`); w1.mergeCells(`${from}7:${to}7`); }
    const a1 = w1.getCell(`${from}6`); a1.value = l; style(a1, { fill: tileFill[i], bold: true, size: 9, color: C.muted, align: "center" });
    const a2 = w1.getCell(`${from}7`); a2.value = fx(f, v); style(a2, { fill: tileFill[i], bold: true, size: 15, color: C.navy, num: NUM, align: "center" });
  });
  w1.getRow(7).height = 32;

  section(w1, 9, "H", "SCENARIOS: YOUR FIGURES VS. NO INVESTMENT VS. OPTIMAL INVESTMENT (BEFORE FILING-TIME ADJUSTMENT)");
  ["Metric", "", "Your figures", "No investment", "Optimal investment"].forEach((v, j) => { const c = w1.getRow(10).getCell(j + 1); c.value = v; style(c, { fill: C.head, bold: true, color: C.white, wrap: true }); grid(c); });
  w1.mergeCells("A10:B10");
  const noInv = taxAt(0).tax, opt = taxAt(Math.max(optimal, m.allowable));
  const scen: [string, string, number, string, number, string, number, boolean?][] = [
    ["Total taxable income", ref(S2, "E28"), m.totalIncome, ref(S2, "E28"), m.totalIncome, ref(S2, "E28"), m.totalIncome],
    ["Gross slab tax", ref(S2, "F38"), m.tax.gross, ref(S2, "F38"), m.tax.gross, ref(S2, "F38"), m.tax.gross],
    ["Eligible investment", ref(S2, "E45"), m.allowable, "0", 0, ref(S3, "B22"), Math.max(optimal, m.allowable)],
    ["Allowable rebate", ref(S2, "E53"), m.rebate, "0", 0, ref(S3, "D22"), opt.reb],
    ["Assessed tax", ref(S2, "E56"), m.net, `IF(${ref(S2, "E28")}<=${ref(S2, "E11")},0,MAX(${ref(S2, "F38")},${ref(S2, "E55")}))`, noInv, ref(S3, "E22"), opt.tax, true],
    ["Tax already paid", ref(S4, "E9"), m.credits, ref(S4, "E9"), m.credits, ref(S4, "E9"), m.credits],
    ["Net payable / (refund)", "C15-C16", m.net - m.credits, "D15-D16", noInv - m.credits, "E15-E16", opt.tax - m.credits, true],
  ];
  scen.forEach(([l, f1, v1, f2, v2, f3, v3, key], i) => {
    const r = 11 + i; const row = w1.getRow(r); const fill = key ? (i === 6 ? C.amber : C.subtotal) : i % 2 ? C.rowB : C.rowA;
    w1.mergeCells(`A${r}:B${r}`);
    row.getCell(1).value = l; style(row.getCell(1), { fill, bold: true }); grid(row.getCell(1));
    [[f1, v1], [f2, v2], [f3, v3]].forEach(([f, v], j) => { const c = row.getCell(3 + j); c.value = fx(f as string, v as number); style(c, { fill: j === 0 ? C.total : fill, bold: true, num: NUM }); grid(c); });
    row.height = 20;
  });
  w1.addConditionalFormatting({ ref: "C17:E17", rules: [
    { type: "cellIs", operator: "greaterThan", formulae: ["0"], priority: 1, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.pay } } } },
    { type: "cellIs", operator: "lessThan", formulae: ["1"], priority: 2, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: C.total } } } },
  ] });
  section(w1, 19, "H", "VISUAL ANALYTICS: SALARY BREAKDOWN AND TAX BY SCENARIO");
  // Chart data (rows 38+), linked so the charts follow the answers
  header(w1, 38, ["Salary component", "", "BDT"]);
  const comp: [string, string, number][] = [
    ["Basic salary", ref(S2, "E15"), amt("I03", 0)], ["House rent", ref(S2, "E16"), amt("I03", 1)], ["Medical", ref(S2, "E17"), amt("I03", 2)],
    ["Conveyance", ref(S2, "E18"), amt("I03", 3)], ["Festival bonus", ref(S2, "E20"), amt("I03", 4)], ["Employer PF", ref(S2, "E21"), amt("I03", 5)],
  ];
  comp.forEach(([l, f, v], i) => { const row = w1.getRow(39 + i); row.getCell(1).value = l; row.getCell(3).value = fx(f, v); style(row.getCell(1), { size: 9 }); style(row.getCell(3), { size: 9, num: NUM }); });
  ["Scenario", "", "Assessed tax", "Tax already paid"].forEach((v, j) => { const c = w1.getRow(38).getCell(5 + j); if (j !== 1) { c.value = v; style(c, { fill: C.head, bold: true, color: C.white }); } });
  [["Your figures", "C15", m.net], ["No investment", "D15", noInv], ["Optimal", "E15", opt.tax]].forEach(([l, f, v], i) => {
    const row = w1.getRow(39 + i);
    row.getCell(5).value = l as string; style(row.getCell(5), { size: 9 });
    row.getCell(7).value = fx(f as string, v as number); style(row.getCell(7), { size: 9, num: NUM });
    row.getCell(8).value = fx(ref(S4, "E9"), m.credits); style(row.getCell(8), { size: 9, num: NUM });
  });
  footer(w1, 46, "H");

  // Print: landscape A4, one page wide, titles repeated
  [w0, w1, w2, w3, w4, w5].forEach((ws) => {
    ws.pageSetup = { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } };
    ws.headerFooter = { oddFooter: "&L&8e-Return Assistant · draft for AY 2026–27&R&8Page &P of &N" };
  });

  // Sheet order like the reference: answers, dashboard, calculator, optimizer, credits, guide
  const order = [S0, S1, S2, S3, S4, S5];
  // ExcelJS keeps creation order; reorder by orderNo
  order.forEach((name, i) => { (wb.getWorksheet(name) as unknown as { orderNo: number }).orderNo = i; });

  const buf = await wb.xlsx.writeBuffer();
  const charts: ChartSpec[] = [
    { sheet: S1, type: "doughnut", title: "Salary breakdown", anchor: { col: 0, row: 19, cols: 3, rows: 17 },
      series: [{ name: "BDT", cats: `'${S1}'!$A$39:$A$44`, vals: `'${S1}'!$C$39:$C$44` }] },
    { sheet: S1, type: "bar", title: "Tax by scenario (BDT)", anchor: { col: 3, row: 19, cols: 5, rows: 17 },
      series: [
        { name: "Assessed tax", cats: `'${S1}'!$E$39:$E$41`, vals: `'${S1}'!$G$39:$G$41`, color: "1E4D5C" },
        { name: "Tax already paid", cats: `'${S1}'!$E$39:$E$41`, vals: `'${S1}'!$H$39:$H$41`, color: "10B981" },
      ] },
    { sheet: S3, type: "line", title: "Assessed tax as investment grows (BDT)", anchor: { col: 0, row: 26, cols: 6, rows: 16 },
      series: [{ name: "Assessed tax", cats: `'${S3}'!$A$18:$A$23`, vals: `'${S3}'!$E$18:$E$23`, color: "D97706" }] },
  ];
  const out = await addCharts(buf as ArrayBuffer, order, charts);
  return new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
