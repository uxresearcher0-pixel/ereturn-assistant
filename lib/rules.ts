/**
 * Tax rules for AY 2026–2027 (income year 1 July 2025 – 30 June 2026).
 *
 * Source: the product owner's reference calculator ("BD Income Tax Calculator AY 2026–27",
 * Finance Act 2026 regime). Every figure the tax engine uses comes from here, so a change in
 * the law is a change to this one file. Check each figure against the current NBR guide
 * before relying on it for filing.
 */

export type Category = "general" | "womanSenior" | "disabledThirdGender" | "freedomFighter";

export type FilingWindow = "early" | "regular" | "lateQ3" | "lateQ4";

export const RULES = {
  label: "AY 2026–2027 · Finance Act 2026",

  /** Tax-free limit (first slab at 0%) by taxpayer category. */
  threshold: { general: 400000, womanSenior: 450000, disabledThirdGender: 525000, freedomFighter: 550000 } as Record<Category, number>,
  /** Added to the limit for a parent or legal guardian of a person with disability. */
  guardianBonus: 50000,

  /** Slabs above the tax-free limit: [band size, rate]. */
  slabs: [
    [300000, 0.1],
    [400000, 0.15],
    [500000, 0.2],
    [2000000, 0.25],
    [Infinity, 0.3],
  ] as [number, number][],

  /** Employment exemption: the lower of one-third of gross salary and this cap. */
  salaryExemptionCap: 500000,

  /** Investment rebate: the lowest of these three limbs. */
  rebate: { incomeRate: 0.03, investmentRate: 0.1, cap: 750000 },
  /** Most a DPS can count towards the rebate in one year. */
  dpsCap: 120000,

  /** Minimum tax, charged only when total income is above the tax-free limit. */
  minTax: { existing: 5000, firstTime: 1000 },

  /** Adjustment for when the return is filed. */
  filing: {
    early: { rate: -0.05, max: 25000 }, // 1 Jul – 30 Sep: 5% off assessed tax, up to ৳25,000
    regular: { rate: 0 }, // 1 Oct 2026 – 31 Jan 2027 (NBR order 31 Dec 2026, AY 2026–27)
    lateQ3: { rate: 0.02, min: 3000 }, // 1 Feb – 31 Mar 2027: 2% of tax still unpaid, at least ৳3,000
    lateQ4: { rate: 0.05, min: 5000 }, // 1 Apr – 30 Jun: 5% of tax still unpaid, at least ৳5,000
  },
} as const;

export function threshold(categories: Category[], guardian: boolean): number {
  const base = Math.max(RULES.threshold.general, ...categories.map((c) => RULES.threshold[c]));
  return base + (guardian ? RULES.guardianBonus : 0);
}

/** Slab-by-slab tax on total income, starting with the 0% band up to the tax-free limit. */
export function slabTax(totalIncome: number, limit: number) {
  const bands: [number, number][] = [[limit, 0], ...RULES.slabs];
  let left = totalIncome;
  const rows: { cap: number; rate: number; amount: number; tax: number }[] = [];
  for (const [cap, rate] of bands) {
    if (left <= 0) break;
    const amount = Math.min(left, cap);
    rows.push({ cap, rate, amount, tax: Math.round(amount * rate) });
    left -= amount;
  }
  return { rows, gross: rows.reduce((s, r) => s + r.tax, 0) };
}

export function salaryExemption(gross: number) {
  return Math.round(Math.min(gross / 3, RULES.salaryExemptionCap));
}

/** Investment counted for the rebate: DPS capped, provident fund in full. */
export function allowableInvestment(dps: number, rpf: number) {
  return Math.min(dps, RULES.dpsCap) + rpf;
}

export function rebate(totalIncome: number, allowable: number) {
  const r = RULES.rebate;
  return Math.round(Math.min(r.incomeRate * totalIncome, r.investmentRate * allowable, r.cap));
}

export function minimumTax(totalIncome: number, limit: number, firstTime: boolean) {
  if (totalIncome <= limit) return 0;
  return firstTime ? RULES.minTax.firstTime : RULES.minTax.existing;
}

/** Positive = extra tax for filing late; negative = incentive for filing early. */
export function filingAdjustment(window: FilingWindow, assessed: number, unpaid: number) {
  const f = RULES.filing;
  if (window === "early") return -Math.min(Math.round(assessed * -f.early.rate), f.early.max);
  if (window === "lateQ3") return unpaid > 0 ? Math.max(f.lateQ3.min, Math.round(unpaid * f.lateQ3.rate)) : 0;
  if (window === "lateQ4") return unpaid > 0 ? Math.max(f.lateQ4.min, Math.round(unpaid * f.lateQ4.rate)) : 0;
  return 0;
}
