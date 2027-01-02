import { expect, test } from "@playwright/test";
import { filingPeriodPending, model, computePreview } from "../lib/calc";
import { getScreen } from "../lib/content";
import { personalize, issues } from "../lib/personalize";
import { buildReturn } from "../lib/report";
import type { Answers } from "../lib/store";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import AxeBuilder from "@axe-core/playwright";

const draftKey = "ereturn-assistant:draft:v1";
const old: Answers = { T00: { opts: { 0: [2] } }, I01: { fields: { 0: "Fictional Works" } } };
const fresh = (index: number): Answers => ({ T00: { opts: { 0: [index] }, filingPeriodVersion: 2 } });
const row18 = (answers: Answers) => buildReturn(answers).blocks
  .flatMap(b => b.k === "table" && b.caption === "Tax computation" ? b.rows : [])
  .find(r => r[0] === "18.")?.[2];

test("AY 2026–27 extension: Dec 31, Jan 1 and Jan 31 belong to regular; Feb 1 is late", () => {
  for (const lang of ["en", "bn"] as const) {
    const o = getScreen("T00")![lang].b![0];
    if (o.k !== "radio") throw new Error("expected filing radio");
    expect(o.o[1]).toContain(lang === "en" ? "31 January 2027" : "31 জানুয়ারি 2027");
    expect(o.o[2]).toContain(lang === "en" ? "1 February" : "1 ফেব্রুয়ারি");
  }
  expect(model(fresh(1)).adjustment).toBe(0);
  expect(model(fresh(1)).balance).toBe(3725);
  expect(model(fresh(2)).adjustment).toBe(3000);
  expect(model(fresh(2)).balance).toBe(6725);
  expect(row18(fresh(1))).toMatchObject({ t: "0" });
  expect(row18(fresh(2))).toMatchObject({ t: "3,000" });
});

test("only ambiguous pre-update choices need reconfirmation", () => {
  expect(filingPeriodPending(old)).toBe(true);
  expect(issues(old).find(x => x.target === "T00")).toBeTruthy();
  expect(row18(old)).toMatchObject({ t: "Pending filing period" });
  for (const i of [0, 1, 3]) expect(filingPeriodPending({ T00: { opts: { 0: [i] } } })).toBe(false);
  expect(filingPeriodPending(fresh(2))).toBe(false);
  expect(old.I01.fields?.[0]).toBe("Fictional Works");
  const p = computePreview(personalize(getScreen("T01")!, old), "en", old);
  expect(p.total?.[1]).toBe("Pending filing period");
});

test("legacy draft: no silent selection, keyboard reconfirmation, export and reload", async ({ page }) => {
  await page.addInitScript(({ key, answers }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ answers, savedAt: "10:00" }));
  }, { key: draftKey, answers: old });
  await page.goto("/en/T00");
  await expect(page.locator("main").getByRole("alert")).toContainText("Your saved January–March choice");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("main").getByRole("alert")).toBeFocused();
  await page.goto("/bn/T00");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(audit.violations.map(v => v.id)).toEqual([]);
  await page.goto("/en/report");
  await expect(page.getByRole("button", { name: /Excel \(\.xlsx\)/ })).toBeDisabled();
  await expect(page.getByRole("region", { name: "Tax computation" })).toContainText("Pending filing period");
  await page.goto("/en/T00");
  const regular = page.getByRole("radio", { name: /1 October 2026/ });
  await regular.focus();
  await page.keyboard.press("Space");
  await expect(regular).toBeChecked();
  await page.reload();
  await expect(regular).toBeChecked();
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).answers, draftKey);
  expect(saved.I01.fields[0]).toBe("Fictional Works");
  expect(saved.T00.filingPeriodVersion).toBe(2);
  await page.goto("/en/T01");
  await expect(page.getByRole("complementary", { name: "Live preview" }).getByText("3,725")).toBeVisible();
  await page.goto("/en/report");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Excel \(\.xlsx\)/ }).click()]);
  const z = await JSZip.loadAsync(readFileSync((await dl.path())!));
  const all = (await Promise.all(Object.keys(z.files).filter(f => f.startsWith("xl/")).map(f => z.file(f)?.async("string") ?? ""))).join("");
  expect(all).toContain("Oct 1 2026 - Jan 31 2027 Regular (0%)");
  expect(all).toContain("Feb 1 - Mar 31 Late Q3");
  expect(all).toMatch(/<f>E58-E59-E60-E61<\/f><v>3725<\/v>/);
  await page.goto("/en/T00");
  await page.getByRole("radio", { name: /1 February/ }).check({ force: true });
  await page.goto("/bn/T00");
  await expect(page.getByRole("radio").nth(2)).toBeChecked();
  await page.goto("/en/T01");
  await expect(page.getByRole("complementary", { name: "Live preview" }).getByText("6,725")).toBeVisible();
});

test("generated workbook and report files reflect the updated window", async () => {
  const { toXlsx } = await import("../lib/export-xlsx");
  const { toDocx } = await import("../lib/export-docx");
  const { toPdf } = await import("../lib/export-pdf");
  await expect(toXlsx(old)).rejects.toThrow("Confirm filing period");
  for (const [index, adjustment, balance] of [[1, 0, 3725], [2, 3000, 6725]]) {
    const answers = fresh(index);
    const workbook = await toXlsx(answers);
    const z = await JSZip.loadAsync(await workbook.arrayBuffer());
    const all = (await Promise.all(Object.keys(z.files).filter(f => f.startsWith("xl/")).map(f => z.file(f)?.async("string") ?? ""))).join("");
    expect(all).toContain("Oct 1 2026 - Jan 31 2027 Regular (0%)");
    expect(all).toContain("Feb 1 - Mar 31 Late Q3");
    expect(all).toContain(`<f>E58-E59-E60-E61</f><v>${balance}</v>`);
    // Formula references must use the updated exact option text.
    expect(all).toMatch(/IF\(C10=&quot;Feb 1 - Mar 31 Late Q3/);
    expect(model(answers).adjustment).toBe(adjustment);
    const doc = buildReturn(answers);
    const word = await JSZip.loadAsync(await (await toDocx(doc)).arrayBuffer());
    expect(await word.file("word/document.xml")!.async("string")).toContain("Tax computation");
    const pdf = Buffer.from(await toPdf(doc).arrayBuffer());
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  }
});
