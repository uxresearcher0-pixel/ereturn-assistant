import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { deleteAccount } from "./fixtures/accounts";
import { jsPDF } from "jspdf";

test.skip(!process.env.DATABASE_URL, "DATABASE_URL not set");
test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

const email = `ocr+${Date.now()}@example.com`;
const password = "ocr pass phrase one";
// Remove the throwaway account when the file finishes, so runs leave nothing behind.
test.afterAll(async ({ browser }) => { await deleteAccount(browser, email, [password]); });
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

function salaryPdf() {
  const d = new jsPDF({ unit: "pt", format: "a4" });
  d.setFontSize(11);
  const rows = ["Example Software Ltd", "SALARY CERTIFICATE (synthetic test document)", "Designation: Senior Analyst",
    "Basic Pay   6,00,000", "House Rent Allowance   3,00,000", "Medical Allowance   1,20,000", "Conveyance   30,000",
    "Festival Bonus   1,50,000", "Tax deducted at source   18,000"];
  rows.forEach((r, i) => d.text(r, 60, 80 + i * 22));
  return Buffer.from(d.output("arraybuffer"));
}
/** A "scanned" bank certificate: real text rendered by the browser, saved as a PNG image. */
async function bankScan(browser: Browser) {
  const p = await browser.newPage({ viewport: { width: 900, height: 520 } });
  await p.setContent(`<body style="margin:0;background:#fff;font:28px Arial,sans-serif;color:#111;padding:40px;line-height:1.7">
    <div>Example Bank PLC, Test Branch</div><div>Account No: 0123456789</div><div>Interest   12,345</div>
    <div>Tax deducted   1,234</div><div>Closing balance   3,45,678</div></body>`);
  const png = await p.screenshot();
  await p.close();
  return png;
}
async function blankPng(browser: Browser) {
  const p = await browser.newPage({ viewport: { width: 400, height: 300 } });
  await p.setContent(`<body style="margin:0;background:#fff"></body>`);
  const png = await p.screenshot();
  await p.close();
  return png;
}
async function upload(page: Page, cat: string, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByLabel("Document type").selectOption(cat);
  await page.locator("#doc-file").setInputFiles(file);
  await expect(page.getByRole("button", { name: `Read values · ${file.name}` })).toBeVisible({ timeout: 20_000 });
}

test("a text PDF is read exactly; the user checks, unticks one and applies", async ({ page }) => {
  await page.goto("/en/account");
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("I've saved my recovery code").check({ timeout: 20_000 });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.goto("/en/files");
  await page.getByRole("button", { name: "New tax file" }).click({ timeout: 15_000 });
  await page.getByLabel("Taxpayer's full name").fill("Ocr Client");
  await page.getByLabel("TIN", { exact: true }).fill("135713571357");
  await page.getByRole("button", { name: "Create and open" }).click();
  await page.waitForURL(/S01$/);
  await page.goto("/en/documents");

  await upload(page, "salary", { name: "salary.pdf", mimeType: "application/pdf", buffer: salaryPdf() });
  await page.getByRole("button", { name: "Read values · salary.pdf" }).click();
  const panel = page.locator("section", { has: page.getByRole("heading", { name: "Read values from salary.pdf" }) });
  await expect(panel.getByText(/This PDF has real text/)).toBeVisible({ timeout: 30_000 });
  await expect(panel.getByLabel("Value for Basic salary")).toHaveValue("6,00,000");
  await expect(panel.getByLabel("Value for House rent allowance")).toHaveValue("3,00,000");
  await expect(panel.getByLabel("Value for Designation")).toHaveValue("Senior Analyst");
  await expect(panel.getByText(/Found on page 1: “Basic Pay/)).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await panel.getByLabel("Use Festival bonus").uncheck();
  await panel.getByLabel("Value for Conveyance allowance").fill("32,000");
  await panel.getByRole("button", { name: /^Apply 6 values/ }).click();
  await expect(page.getByText("6 values filled in.")).toBeAttached();
  await page.goto("/en/I03");
  await expect(page.getByLabel("Basic salary", { exact: true })).toHaveValue("6,00,000");
  await expect(page.getByLabel("Conveyance allowance", { exact: true })).toHaveValue("32,000");
  await expect(page.getByLabel("Festival bonus", { exact: true })).not.toHaveValue("1,50,000");
});

test("a scanned image goes through OCR; point-and-pick fills a field", async ({ page, browser }) => {
  await page.goto("/en/account");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your tax files" })).toBeVisible({ timeout: 20_000 });
  await page.goto("/en/files");
  await page.getByRole("button", { name: "Documents · Ocr Client" }).click({ timeout: 15_000 });
  await page.waitForURL(/documents$/);

  await upload(page, "bank", { name: "bank-scan.png", mimeType: "image/png", buffer: await bankScan(browser) });
  await page.getByRole("button", { name: "Read values · bank-scan.png" }).click();
  const panel = page.locator("section", { has: page.getByRole("heading", { name: "Read values from bank-scan.png" }) });
  await expect(panel.getByText(/Read from a scan or photo/)).toBeVisible({ timeout: 90_000 });
  await expect(panel.getByLabel("Value for Gross interest or profit")).toHaveValue("12,345");
  await expect(panel.getByLabel("Value for Year-end balance, 30 June 2026")).toHaveValue("3,45,678");

  // Point-and-pick, keyboard path: choose a line for a field that wasn't recognised.
  await panel.getByRole("button", { name: "Pick from document · Bank and branch" }).click();
  await expect(panel.getByText(/Picking for Bank and branch/)).toBeVisible();
  const line = panel.getByLabel("Choose a line of text for Bank and branch");
  const opt = await line.locator("option", { hasText: "Example Bank" }).first().getAttribute("value");
  await line.selectOption(opt!);
  await expect(panel.getByLabel("Value for Bank and branch")).toHaveValue(/Example Bank/);
  // Mouse path: click the number on the image.
  await panel.getByRole("button", { name: "Pick from document · Related fees or charges" }).click();
  await panel.locator('button[title="1,234"]').first().click();
  await expect(panel.getByLabel("Value for Related fees or charges")).toHaveValue("1,234");
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await panel.getByRole("button", { name: /^Apply \d+ values/ }).click();
  await page.goto("/en/I05");
  await expect(page.getByLabel("Gross interest or profit", { exact: true })).toHaveValue("12,345");
  await expect(page.getByLabel("Bank and branch", { exact: true })).toHaveValue(/Example Bank/);
});

test("when nothing can be read, the user types the values", async ({ page, browser }) => {
  await page.goto("/en/account");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your tax files" })).toBeVisible({ timeout: 20_000 });
  await page.goto("/en/files");
  await page.getByRole("button", { name: "Documents · Ocr Client" }).click({ timeout: 15_000 });
  await page.waitForURL(/documents$/);
  await upload(page, "tds", { name: "blank.png", mimeType: "image/png", buffer: await blankPng(browser) });
  await page.getByRole("button", { name: "Read values · blank.png" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Couldn't read text", { timeout: 90_000 });
  await page.getByLabel("Value for Salary tax deducted (TDS) for the year").fill("20,000");
  await page.getByRole("button", { name: /^Apply 1 value/ }).click();
  await page.goto("/en/T02");
  await expect(page.getByLabel("Salary tax deducted (TDS) for the year", { exact: true })).toHaveValue("20,000");
});
