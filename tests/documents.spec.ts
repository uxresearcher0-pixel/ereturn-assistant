import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { deleteAccount } from "./fixtures/accounts";
import { jsPDF } from "jspdf";
import postgres from "postgres";
import { syntheticReturn } from "./fixtures/synthetic-return";

test.skip(!process.env.DATABASE_URL, "DATABASE_URL not set");
test.describe.configure({ mode: "serial" });

const email = `docs+${Date.now()}@example.com`;
const password = "documents pass phrase";
// Remove the throwaway account when the file finishes, so runs leave nothing behind.
test.afterAll(async ({ browser }) => { await deleteAccount(browser, email, [password]); });
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const pdf = (text: string) => { const d = new jsPDF(); d.text(text, 20, 20); return Buffer.from(d.output("arraybuffer")); };
// 1×1 PNG
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function signIn(page: Page) {
  await page.goto("/en/account");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your tax files" })).toBeVisible({ timeout: 20_000 });
  await page.goto("/en/files");
  await page.getByRole("button", { name: "Documents · Doc Client" }).click({ timeout: 15_000 });
  await page.waitForURL(/\/en\/documents$/);
}

test("upload, view, download; wrong types refused; stored encrypted", async ({ page }) => {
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
  await page.getByLabel("Taxpayer's full name").fill("Doc Client");
  await page.getByLabel("TIN", { exact: true }).fill("123412341234");
  await page.getByRole("button", { name: "Create and open" }).click();
  await page.waitForURL(/S01$/);
  await page.goto("/en/files");
  await page.getByRole("button", { name: "Documents · Doc Client" }).click();
  await page.waitForURL(/\/en\/documents$/);
  await expect(page.getByRole("main").getByText("Doc Client · TIN 1234 1234 1234")).toBeVisible();
  await expect(page.getByText("No documents yet.")).toBeVisible({ timeout: 15_000 });

  await page.getByLabel("Document type").selectOption("salary");
  await page.locator("#doc-file").setInputFiles([
    { name: "salary-certificate.pdf", mimeType: "application/pdf", buffer: pdf("SECRET-SALARY-MARKER 6,00,000") },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") },
    { name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("not really a pdf") },
  ]);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("notes.txt: Only PDF, JPG or PNG", { timeout: 20_000 });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("fake.pdf: Only PDF, JPG or PNG");
  await page.getByLabel("Document type").selectOption("bank");
  await page.locator("#doc-file").setInputFiles({ name: "bank photo.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("heading", { name: /^Bank statement or certificate/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: /^Salary certificate \(1\)/ })).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await page.getByRole("button", { name: "View · bank photo.png" }).click();
  await expect(page.getByRole("img", { name: "Preview of bank photo.png" })).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download · salary-certificate.pdf" }).click()]);
  expect(dl.suggestedFilename()).toBe("salary-certificate.pdf");
  const head = await new Promise<string>((ok) => dl.createReadStream().then((s) => s.once("data", (c: Buffer) => ok(c.subarray(0, 5).toString()))));
  expect(head).toBe("%PDF-");

  if (process.env.BASE_URL) return; // live run: the database isn't reachable from here
  const db = postgres(process.env.DATABASE_URL!);
  const rows = await db`select d.body, d.meta_ct from documents d join files f on f.id = d.file_id join users u on u.id = f.user_id where u.email = ${email}`;
  await db.end();
  expect(rows).toHaveLength(2);
  for (const r of rows) {
    expect(Buffer.from(r.body).includes(Buffer.from("SECRET-SALARY-MARKER"))).toBe(false);
    expect(Buffer.from(r.body).subarray(0, 4).toString()).not.toBe("%PDF");
    expect(r.meta_ct).not.toContain("salary");
  }
});

test("deleting a document needs the password", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Delete · bank photo.png" }).click({ timeout: 15_000 });
  await page.getByLabel("Enter your password to delete this document").fill("wrong password");
  await page.getByRole("button", { name: "Delete document" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "password isn't correct" })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Enter your password to delete this document").fill(password);
  await page.getByRole("button", { name: "Delete document" }).click();
  await expect(page.getByRole("heading", { name: "bank photo.png" })).toHaveCount(0, { timeout: 15_000 });
});

test("a stored last-year return can feed the importer", async ({ page }) => {
  await signIn(page);
  await page.getByLabel("Document type").selectOption("lastReturn");
  await page.locator("#doc-file").setInputFiles({ name: "Return-123412341234.pdf", mimeType: "application/pdf", buffer: syntheticReturn() });
  await page.getByRole("button", { name: "Import values from this return · Return-123412341234.pdf" }).click({ timeout: 20_000 });
  await page.waitForURL(/\/en\/report/);
  await expect(page.getByRole("heading", { name: /Found 15 values/ })).toBeVisible({ timeout: 20_000 });
});

test("Bangla documents page passes axe", async ({ page }) => {
  await signIn(page);
  await page.goto("/bn/documents");
  await expect(page.getByRole("heading", { name: "নথিপত্র" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^বেতন সনদ/ })).toBeVisible({ timeout: 15_000 });
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});
