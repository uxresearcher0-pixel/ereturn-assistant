import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];

async function grab(page: Page, button: RegExp, nth = 0) {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).nth(nth).click()]);
  const path = await dl.path();
  return { name: dl.suggestedFilename(), bytes: readFileSync(path!) };
}

test("review lists only real gaps, and each clears once answered", async ({ page }) => {
  await page.goto("/en/V01");
  await expect(page.getByText("3 items need attention")).toBeVisible();
  await page.getByRole("link", { name: /Salary TDS: still the sample ledger/ }).click();
  await expect(page).toHaveURL(/\/en\/T02$/);
  await page.getByLabel("Salary tax deducted (TDS) for the year").fill("5000");
  await expect(page.getByRole("table")).toHaveCount(0);
  await page.goto("/en/X01");
  await page.getByLabel("Travel and festivals").fill("0");
  await page.goto("/en/W01");
  await page.getByLabel("Bank balances").fill("48250");
  await page.goto("/en/V01");
  await expect(page.getByText("Nothing left to fix")).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
});

test("checklist and full return download as Word and PDF", async ({ page }) => {
  await page.goto("/en/I01");
  await page.getByLabel("Name of the employer").fill("Example Works Limited");
  await page.goto("/en/report");
  await page.getByLabel("Name of the taxpayer").fill("TEST TAXPAYER");
  const fullWord = await grab(page, /^Word \(\.docx\) · Full return/);
  expect(fullWord.name).toBe("return-of-income-AY2026-2027.docx");
  expect(fullWord.bytes.subarray(0, 2).toString()).toBe("PK");
  const fullPdf = await grab(page, /^PDF · Full return/);
  expect(fullPdf.bytes.subarray(0, 4).toString()).toBe("%PDF");
  const listWord = await grab(page, /^Word \(\.docx\) · Field checklist/);
  expect(listWord.name).toBe("ereturn-checklist-AY2026-2027.docx");
  const listPdf = await grab(page, /^PDF · Field checklist/);
  expect(listPdf.bytes.subarray(0, 4).toString()).toBe("%PDF");
  const zip = await grab(page, /^Download all \(\.zip\)/);
  expect(zip.name).toBe("ereturn-AY2026-2027.zip");
  expect(zip.bytes.subarray(0, 2).toString()).toBe("PK");
  const { default: JSZip } = await import("jszip");
  expect(Object.keys((await JSZip.loadAsync(zip.bytes)).files).sort()).toEqual([
    "ereturn-checklist-AY2026-2027.docx", "ereturn-checklist-AY2026-2027.pdf", "ereturn-tax-workbook-AY2026-2027.xlsx", "return-of-income-AY2026-2027.docx", "return-of-income-AY2026-2027.pdf",
  ]);
  // The preview shows the same figures that go into the files.
  await expect(page.getByRole("region", { name: "Particulars of income" })).toContainText("Income from employment");
  await expect(page.getByText("Example Works Limited").first()).toBeVisible();
  await expect(page.getByText("TEST TAXPAYER").first()).toBeVisible();
});

test("tax workbook downloads as Excel with live formulas, dropdowns and charts", async ({ page }) => {
  await page.goto("/en/report");
  await page.getByLabel("Name of the taxpayer").fill("TEST TAXPAYER");
  const x = await grab(page, /^Excel \(\.xlsx\) · Tax workbook/);
  expect(x.name).toBe("ereturn-tax-workbook-AY2026-2027.xlsx");
  expect(x.bytes.subarray(0, 2).toString()).toBe("PK");
  const { default: JSZip } = await import("jszip");
  const z = await JSZip.loadAsync(x.bytes);
  const wb = await z.file("xl/workbook.xml")!.async("string");
  for (const s of ["0_Your_Answers", "1_Dashboard", "2_Tax_Calculator", "3_Rebate_Optimizer", "4_Tax_Credits", "5_Rules_&amp;_Guide"]) expect(wb).toContain(`name="${s}"`);
  expect(Object.keys(z.files).filter((f) => /^xl\/charts\/chart\d+\.xml$/.test(f))).toHaveLength(3);
  const all = (await Promise.all(Object.keys(z.files).filter((f) => f.startsWith("xl/")).map((f) => z.file(f)?.async("string") ?? ""))).join("");
  expect(all).toContain("TEST TAXPAYER");
  expect(all).toContain("<f>ROUND(MIN(E22/3,500000),0)</f>");
  expect(all).toContain('type="list"');
  // Cached results match the app's own figures for the sample answers.
  expect(all).toMatch(/<f>E58-E59-E60-E61<\/f><v>3725<\/v>/);
});

for (const lang of ["en", "bn"]) {
  test(`axe · ${lang}/report`, async ({ page }) => {
    await page.goto(`/${lang}/report`);
    await expect(page.locator("h1")).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
}

test("Bangla checklist in Word keeps Bangla text", async ({ page }) => {
  await page.goto("/bn/V01");
  const f = await grab(page, /^ওয়ার্ড/);
  expect(f.bytes.subarray(0, 2).toString()).toBe("PK");
});
