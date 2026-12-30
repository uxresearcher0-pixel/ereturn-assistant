import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { deleteAccount } from "./fixtures/accounts";
import { notAReturn, SYN, syntheticReturn } from "./fixtures/synthetic-return";

const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const pick = (page: Page, buffer: Buffer, name = "Return-123412341234.pdf") =>
  page.locator("#imp-file").setInputFiles({ name, mimeType: "application/pdf", buffer });

test("import last year's return: review every value, apply the ticked ones", async ({ page }) => {
  await page.goto("/en/report");
  // A value already typed that differs from the PDF is flagged and not ticked.
  await page.getByLabel("Mobile", { exact: true }).fill("01811111111");
  await pick(page, syntheticReturn());
  const heading = page.getByRole("heading", { name: /Found 15 values in the return for assessment year 2025–2026/ });
  await expect(heading).toBeFocused({ timeout: 20_000 });
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  const imp = page.locator("#import");
  await expect(imp.getByLabel("Value for Name of the taxpayer")).toHaveValue(SYN.name);
  await expect(imp.getByLabel("Value for TIN")).toHaveValue(SYN.tin);
  await expect(imp.getByLabel("Value for Date of birth (DD/MM/YYYY)")).toHaveValue(SYN.dob);
  await expect(imp.getByLabel("Value for Net wealth at the end of last income year")).toHaveValue(SYN.netWealth);
  await expect(imp.getByText("Last year's closing figure, used as this year's opening")).toBeVisible();
  await expect(imp.getByLabel("Mobile", { exact: true })).not.toBeChecked();
  await expect(imp.getByText("Different from what's entered now: 01811111111")).toBeVisible();

  // The user corrects one value and leaves one out.
  await imp.getByLabel("Value for Designation").fill("Lead Analyst");
  await imp.getByLabel("Email", { exact: true }).uncheck();
  await imp.getByRole("button", { name: /^Apply 13 selected values/ }).click();
  await expect(imp.getByText("13 values filled in.")).toBeVisible();

  await expect(page.getByLabel("Name of the taxpayer", { exact: true })).toHaveValue(SYN.name);
  await expect(page.getByLabel("Circle", { exact: true })).toHaveValue(SYN.circle);
  await expect(page.getByLabel("Father's or husband's name")).toHaveValue(SYN.father);
  await expect(page.getByLabel("Loans from banks or institutions (balance)")).toHaveValue(SYN.inst);
  await expect(page.getByLabel("Mobile", { exact: true })).toHaveValue("01811111111");
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("");
  await page.goto("/en/I01");
  await expect(page.getByLabel("Name of the employer")).toHaveValue(SYN.employer);
  await expect(page.getByLabel("Designation")).toHaveValue("Lead Analyst");
});

test("warnings: wrong year; not a return", async ({ page }) => {
  await page.goto("/en/report");
  await pick(page, syntheticReturn({ ay: "2024-2025" }));
  await expect(page.locator("#import").getByText(/This is the return for assessment year 2024–2025/)).toBeVisible({ timeout: 20_000 });
  await pick(page, notAReturn(), "newsletter.pdf");
  await expect(page.getByRole("alert").filter({ hasText: "doesn't look like an NBR e-Return" })).toBeVisible({ timeout: 20_000 });
});

test("Bangla import panel passes axe", async ({ page }) => {
  await page.goto("/bn/report");
  await pick(page, syntheticReturn());
  await expect(page.getByRole("heading", { name: /১৫টি মান পাওয়া গেছে/ })).toBeVisible({ timeout: 20_000 });
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test.describe("with a tax file open", () => {
  test.skip(!process.env.DATABASE_URL, "DATABASE_URL not set");
  const email = `imp+${Date.now()}@example.com`, pw = "import pass phrase";
  test.afterAll(async ({ browser }) => { await deleteAccount(browser, email, [pw]); });
  test("a return for a different TIN is flagged and nothing is ticked", async ({ page }) => {
    await page.goto("/en/account");
    await page.getByRole("tab", { name: "Create account" }).click();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(pw);
    await page.getByLabel("Confirm password").fill(pw);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByLabel("I've saved my recovery code").check({ timeout: 20_000 });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.goto("/en/files");
    await page.getByRole("button", { name: "New tax file" }).click({ timeout: 15_000 });
    await page.getByLabel("Taxpayer's full name").fill("Other Person");
    await page.getByLabel("TIN", { exact: true }).fill("999988887777");
    await page.getByRole("button", { name: "Create and open" }).click();
    await page.waitForURL(/S01$/);
    await page.goto("/en/report");
    await pick(page, syntheticReturn());
    await expect(page.getByRole("alert").filter({ hasText: "but the open file is TIN 9999 8888 7777" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /^Apply 0 selected values/ })).toBeDisabled();
  });
});
