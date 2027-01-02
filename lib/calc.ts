import { getScreen } from "./content";
import { formatAmount, parseAmount } from "./format";
import { STR } from "./i18n";
import { allowableInvestment, filingAdjustment, rebate as rebateOf, minimumTax, RULES, salaryExemption, slabTax, threshold, type Category, type FilingWindow } from "./rules";
import type { Answers } from "./store";
import type { FieldsBlock, Lang, OptionBlock, RowState, Screen, ScreenContent } from "./types";

export type PreviewRowData = { state: RowState; field: string; value: string };
export type PreviewGroupData = { g: string; rows: PreviewRowData[] };

/** Which preview row each input field feeds (group index, row index per field). */
export const FIELD_MAP: Record<string, { g: number; rows: (number | null)[]; short?: number[] }> = {
  I01: { g: 0, rows: [0, 1] },
  I03: { g: 0, rows: [0, 1, 2, 3, 4, 5] },
  I05: { g: 0, rows: [1, 2, null, 3, 4, 5, 6], short: [0, 1] },
  R02: { g: 0, rows: [0, 1, 2, null] },
  X01: { g: 0, rows: [0, 1, 2, 3, 4, 5] },
  X02: { g: 0, rows: [1, 2, 3, 4] },
  W01: { g: 1, rows: [0, 1, 2, 3, 4, 5] },
  V02: { g: 0, rows: [1, null, null] },
};


export function fieldsOf(c: ScreenContent): FieldsBlock["f"] {
  return (c.b ?? []).filter((b): b is FieldsBlock => b.k === "fields").flatMap((b) => b.f);
}

export function defaultOptions(block: OptionBlock): number[] {
  return block.o.map((o, i) => (o.startsWith("s|") ? i : -1)).filter((i) => i >= 0);
}

/** Current raw value of field i: user's edit, else the screen's demo default in that language. */
export function fieldValue(screen: Screen, lang: Lang, i: number, answers: Answers): string {
  const edited = answers[screen.id]?.fields?.[i];
  if (edited !== undefined) return edited;
  return fieldsOf(screen[lang])[i]?.v ?? "";
}

function num(screen: Screen, i: number, answers: Answers): number | null {
  return parseAmount(fieldValue(screen, "en", i, answers));
}
const n0 = (x: number | null) => x ?? 0;

export function salary(answers: Answers) {
  const s = getScreen("I03")!;
  const gross = [0, 1, 2, 3, 4, 5].reduce((a, i) => a + n0(num(s, i, answers)), 0);
  const exemption = salaryExemption(gross);
  return { gross, exemption, taxable: gross - exemption };
}
export function interest(answers: Answers) {
  const s = getScreen("I05")!;
  return n0(num(s, 3, answers)) - n0(num(s, 4, answers));
}
export function living(answers: Answers) {
  const s = getScreen("X01")!;
  return [0, 1, 2, 3, 4, 5].reduce((a, i) => a + n0(num(s, i, answers)), 0);
}

function displayValue(screen: Screen, i: number, answers: Answers): string {
  const spec = fieldsOf(screen.en)[i];
  const raw = fieldValue(screen, "en", i, answers);
  if (FIELD_MAP[screen.id]?.short?.includes(i)) return raw.split(" · ")[0];
  if (spec?.pre === false) return raw;
  const n = parseAmount(raw);
  return n === null ? raw : formatAmount(n);
}

export function computePreview(
  screen: Screen,
  lang: Lang,
  answers: Answers,
  opts: { showErrors?: boolean } = {}
): { groups: PreviewGroupData[]; total?: [string, string] } {
  const c = screen[lang];
  const S = STR[lang];
  const groups: PreviewGroupData[] = (c.p ?? []).map((g) => ({
    g: g.g,
    rows: g.r.map((r) => {
      const [state, field, value] = r.split("|");
      return { state: state as RowState, field, value };
    }),
  }));
  let total = c.tot ? ([...c.tot] as [string, string]) : undefined;

  // 1) Fields → their preview rows
  const map = FIELD_MAP[screen.id];
  if (map) {
    const specEn = fieldsOf(screen.en);
    map.rows.forEach((ri, fi) => {
      if (ri == null || !groups[map.g]?.rows[ri]) return;
      const row = groups[map.g].rows[ri];
      const raw = fieldValue(screen, "en", fi, answers).trim();
      const changed = answers[screen.id]?.fields?.[fi] !== undefined && raw !== (specEn[fi]?.v ?? "");
      if (raw === "") {
        if (screen.id === "W01") Object.assign(row, opts.showErrors ? { state: "P", value: S.required } : { state: "E", value: "—" });
        else Object.assign(row, { state: "P", value: S.notKnown });
      } else {
        row.value = displayValue(screen, fi, answers);
        row.state = changed ? "U" : row.state === "E" || row.state === "P" ? "U" : row.state;
      }
    });
  }

  // 2) Derived totals
  switch (screen.id) {
    case "I03": {
      const { exemption, taxable } = salary(answers);
      if (total) total = [total[0].replace(/৳[\d,]+/, `৳${formatAmount(exemption)}`), formatAmount(taxable)];
      break;
    }
    case "I05":
      if (total) total = [total[0], formatAmount(interest(answers))];
      break;
    case "R02": {
      const s = getScreen("R02")!;
      const inv = [0, 1, 2].reduce((a, i) => a + n0(num(s, i, answers)), 0);
      const allowable = allowableInvestment(n0(num(s, 0, answers)), n0(num(s, 1, answers)) + n0(num(s, 2, answers)));
      const ti = salary(answers).taxable + interest(answers);
      const rebate = rebateOf(ti, allowable);
      const g = groups[1];
      if (g) {
        g.rows[0].value = formatAmount(inv);
        g.rows[1].value = formatAmount(allowable);
        g.rows[2].field = g.rows[2].field.replace(/\([\d,]+\)/, `(${formatAmount(ti)})`);
        g.rows[2].value = `${formatAmount(rebate)} · estimate`;
      }
      if (total) total = [total[0], formatAmount(rebate)];
      break;
    }
    case "X01":
      if (total) total = [total[0], formatAmount(living(answers))];
      break;
    case "X02": {
      const s = getScreen("X02")!;
      const l = living(answers);
      if (groups[0]) groups[0].rows[0].value = formatAmount(l);
      const sum = l + [0, 1, 2, 3].reduce((a, i) => a + n0(num(s, i, answers)), 0);
      if (total) total = [total[0], formatAmount(sum)];
      break;
    }
    case "W01": {
      const s = getScreen("W01")!;
      const vals = [0, 1, 2, 3, 4, 5].map((i) => num(s, i, answers));
      const missing = vals.filter((v) => v === null).length;
      const sum = vals.reduce<number>((a, v) => a + n0(v), 0);
      const v = c.validation!;
      if (groups[0]) groups[0].rows[0] = missing
        ? { ...groups[0].rows[0], state: "P", value: S.provisional(missing) }
        : { ...groups[0].rows[0], state: "U", value: formatAmount(sum) };
      total = [missing ? v.totalPending : v.totalDone, formatAmount(sum)];
      break;
    }
    case "A00": {
      const row = groups[0]?.rows[1];
      if (row) row.value = formatAmount(firstTimeFiler(answers) ? RULES.minTax.firstTime : RULES.minTax.existing);
      break;
    }
    case "T00": {
      const row = groups[0]?.rows[1];
      if (filingPeriodPending(answers)) {
        for (const r of groups[0]?.rows ?? []) Object.assign(r, { state: "P", value: lang === "en" ? "Confirm filing period" : "দাখিলের সময় নিশ্চিত করুন" });
      } else if (row) row.value = signed(model(answers).adjustment);
      break;
    }
    case "V02": {
      const s = getScreen("V02")!;
      const nbr = num(s, 0, answers);
      if (groups[0]) groups[0].rows[2].value = filingPeriodPending(answers) || nbr === null ? "—" : formatAmount(nbr - model(answers).balance);
      break;
    }
  }

  // 3) Radio answers that differ from the default replace the first "updated" row.
  (c.b ?? []).forEach((b, bi) => {
    if (b.k !== "radio" || (screen.id === "T00" && filingPeriodPending(answers))) return;
    const sel = answers[screen.id]?.opts?.[bi];
    if (!sel) return;
    const def = defaultOptions(b);
    if (sel.join() === def.join()) return;
    const enBlock = (screen.en.b ?? [])[bi] as OptionBlock;
    const label = sel.map((i) => enBlock.o[i].split("|")[1]).join(", ");
    for (const g of groups) {
      const row = g.rows.find((r) => r.state === "U");
      if (row) {
        row.value = label;
        break;
      }
    }
  });

  return { groups, total };
}

/** Salary TDS comes from the employer ledger (T02), which has no editable fields yet. */
export const SALARY_TDS = 18000;
export const MIN_TAX = RULES.minTax.existing;

const amt = (id: string, i: number, a: Answers) => parseAmount(fieldValue(getScreen(id)!, "en", i, a)) ?? 0;

/** A07 options, by position: freedom fighter, disability or third gender, guardian, woman or 65+, none. */
export function taxpayer(a: Answers) {
  const block = getScreen("A07")?.en.b?.[0] as OptionBlock | undefined;
  const sel = a.A07?.opts?.[0] ?? (block ? defaultOptions(block) : []);
  const cats: Category[] = [];
  if (sel.includes(0)) cats.push("freedomFighter");
  if (sel.includes(1)) cats.push("disabledThirdGender");
  if (sel.includes(3)) cats.push("womanSenior");
  return { categories: cats, guardian: sel.includes(2), limit: threshold(cats, sel.includes(2)) };
}

const pick = (a: Answers, id: string) => {
  const block = getScreen(id)?.en.b?.[0] as OptionBlock | undefined;
  return a[id]?.opts?.[0] ?? (block ? defaultOptions(block) : []);
};

/** A00: "No, this is my first return" (option 1) lowers the minimum tax. */
export function firstTimeFiler(a: Answers) {
  return pick(a, "A00").includes(1);
}

/** T00 options, by position. */
const WINDOWS: FilingWindow[] = ["early", "regular", "lateQ3", "lateQ4"];
/** Old option 2 covered both January and February–March. Only those drafts need reconfirmation. */
export function filingPeriodPending(a: Answers): boolean {
  return a.T00?.opts?.[0]?.includes(2) === true && a.T00.filingPeriodVersion !== 2;
}
export function filingWindow(a: Answers): FilingWindow {
  // Base estimate only while the old period is unresolved. Consumers must mark it pending.
  if (filingPeriodPending(a)) return "regular";
  return WINDOWS[pick(a, "T00")[0] ?? 1] ?? "regular";
}

/** "− 5,000" for a reduction, "5,000" for extra tax, "0" for none. */
export function signed(n: number) {
  return n < 0 ? `− ${formatAmount(-n)}` : formatAmount(n);
}

export function taxBreakdown(totalIncome: number, limit: number = RULES.threshold.general) {
  return slabTax(totalIncome, limit);
}

/** Every figure the later screens show, computed from the user's answers (or the demo defaults). */
export function model(a: Answers) {
  const s = salary(a);
  const int = interest(a);
  const totalIncome = Math.round(s.taxable) + int;
  const investment = amt("R02", 0, a) + amt("R02", 1, a) + amt("R02", 2, a);
  const allowable = allowableInvestment(amt("R02", 0, a), amt("R02", 1, a) + amt("R02", 2, a));
  const { limit } = taxpayer(a);
  const tax = taxBreakdown(totalIncome, limit);
  const rebate = Math.min(rebateOf(totalIncome, allowable), tax.gross);
  const minTax = minimumTax(totalIncome, limit, firstTimeFiler(a));
  const net = totalIncome > limit ? Math.max(tax.gross - rebate, minTax) : 0;
  const bankTds = amt("I05", 5, a);
  const salaryTds = getScreen("T02") ? amt("T02", 0, a) : SALARY_TDS;
  const credits = salaryTds + bankTds;
  const window = filingWindow(a);
  const adjustment = filingAdjustment(window, net, Math.max(0, net - credits));
  const payable = Math.max(0, net + adjustment);
  const expenditure = living(a) + [0, 1, 2, 3].reduce((x, i) => x + amt("X02", i, a), 0);
  const wealth = [0, 1, 2, 3, 4, 5].reduce((x, i) => x + amt("W01", i, a), 0);
  return { ...s, int, totalIncome, investment, allowable, limit, rebate, tax, minTax, net, salaryTds, bankTds, credits, window, filingPeriodPending: filingPeriodPending(a), adjustment, payable, balance: payable - credits, expenditure, wealth };
}

