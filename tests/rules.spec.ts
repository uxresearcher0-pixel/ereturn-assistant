import { expect, test } from "@playwright/test";
import { allowableInvestment, filingAdjustment, minimumTax, rebate, salaryExemption, slabTax, threshold } from "../lib/rules";

// Synthetic figures only. Expected values are worked by hand from the AY 2026–2027 rules.

test("tax-free limit by taxpayer category", () => {
  expect(threshold([], false)).toBe(400000);
  expect(threshold(["womanSenior"], false)).toBe(450000);
  expect(threshold(["disabledThirdGender"], false)).toBe(525000);
  expect(threshold(["freedomFighter"], false)).toBe(550000);
  expect(threshold([], true)).toBe(450000); // guardian of a person with disability: +50,000
  expect(threshold(["womanSenior", "disabledThirdGender"], false)).toBe(525000); // the highest applies
});

test("slab tax", () => {
  expect(slabTax(400000, 400000).gross).toBe(0);
  // 0 on 4,00,000 + 10% of 3,00,000 + 15% of 85,167
  expect(slabTax(785167, 400000).gross).toBe(30000 + 12775);
  // every band: 0 + 30,000 + 60,000 + 1,00,000 + 5,00,000 + 30% of 4,00,000
  expect(slabTax(4000000, 400000).gross).toBe(810000);
});

test("salary exemption is the lower of one-third and ৳5,00,000", () => {
  expect(salaryExemption(1150000)).toBe(383333);
  expect(salaryExemption(1800000)).toBe(500000);
});

test("rebate is the lowest of 3% of income, 10% of allowable investment and ৳7,50,000", () => {
  expect(allowableInvestment(150000, 60000)).toBe(180000); // DPS counts up to 1,20,000
  expect(rebate(785167, 192000)).toBe(19200); // investment limb
  expect(rebate(500000, 1000000)).toBe(15000); // income limb
  expect(rebate(40000000, 9000000)).toBe(750000); // cap
});

test("minimum tax applies only above the tax-free limit", () => {
  expect(minimumTax(400000, 400000, false)).toBe(0);
  expect(minimumTax(400001, 400000, false)).toBe(5000);
  expect(minimumTax(400001, 400000, true)).toBe(1000);
});

test("filing window adjustment", () => {
  expect(filingAdjustment("regular", 50000, 10000)).toBe(0);
  expect(filingAdjustment("early", 100000, 0)).toBe(-5000);
  expect(filingAdjustment("early", 600000, 0)).toBe(-25000);
  expect(filingAdjustment("lateQ3", 50000, 50000)).toBe(3000);
  expect(filingAdjustment("lateQ3", 500000, 500000)).toBe(10000);
  expect(filingAdjustment("lateQ4", 50000, 0)).toBe(0);
  expect(filingAdjustment("lateQ4", 500000, 200000)).toBe(10000);
});
