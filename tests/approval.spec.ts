import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { deleteAccount } from "./fixtures/accounts";
import postgres from "postgres";

test.skip(!process.env.DATABASE_URL, "DATABASE_URL not set");
test.describe.configure({ mode: "serial" });

const email = `approve+${Date.now()}@example.com`;
const password = "approval pass phrase";
// Remove the throwaway account when the file finishes, so runs leave nothing behind.
test.afterAll(async ({ browser }) => { await deleteAccount(browser, email, [password]); });
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
let firstLink = "";

async function signIn(page: Page) {
  await page.goto("/en/account");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your tax files" })).toBeVisible({ timeout: 20_000 });
  await page.goto("/en/files");
  await page.getByRole("button", { name: "Open · Client Approver" }).click({ timeout: 15_000 });
  await page.waitForURL(/S01$/);
  await page.goto("/en/report");
}
async function asClient(browser: Browser, link: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(link);
  return { page, close: () => ctx.close() };
}
const linkOf = (page: Page) => page.getByLabel("Approval link").inputValue();

test("agent sends a link; the taxpayer asks for changes; the agent sees the note", async ({ page, browser }) => {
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
  await page.getByLabel("Taxpayer's full name").fill("Client Approver");
  await page.getByLabel("TIN", { exact: true }).fill("246824682468");
  await page.getByRole("button", { name: "Create and open" }).click();
  await page.waitForURL(/S01$/);
  await page.goto("/en/report");
  await page.getByLabel("Name of the taxpayer", { exact: true }).fill("CLIENT APPROVER");

  const card = page.locator("#approval");
  await card.getByRole("button", { name: "Create approval link" }).click({ timeout: 15_000 });
  await expect(card.getByText(/Waiting for the taxpayer/)).toBeVisible({ timeout: 15_000 });
  firstLink = await linkOf(page);
  expect(firstLink).toMatch(/\/en\/review#t=[\w-]{43}&k=[\w-]{43}$/);

  const c = await asClient(browser, firstLink);
  await expect(c.page.getByText("Client Approver · TIN 2468 2468 2468")).toBeVisible({ timeout: 15_000 });
  await expect(c.page.getByText("CLIENT APPROVER").first()).toBeVisible();
  const axe = await new AxeBuilder({ page: c.page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await c.page.getByRole("button", { name: "Send answer" }).click();
  await expect(c.page.getByText("Enter your name.")).toBeVisible();
  await expect(c.page.getByLabel("Your full name")).toBeFocused();
  await c.page.getByLabel("Your full name").fill("Client Approver");
  await c.page.getByLabel("Ask for changes").check();
  await c.page.getByRole("button", { name: "Send answer" }).click();
  await expect(c.page.getByText("Say what needs to change.")).toBeVisible();
  await c.page.getByLabel("What needs to change?").fill("PRIVATE-NOTE: my mobile number is wrong");
  await c.page.getByRole("button", { name: "Send answer" }).click();
  await expect(c.page.getByText(/Your adviser has your notes/)).toBeVisible({ timeout: 15_000 });
  await c.close();

  await page.reload();
  await expect(card.getByText("Client Approver asked for changes on")).toBeVisible({ timeout: 15_000 });
  await expect(card.getByText("PRIVATE-NOTE: my mobile number is wrong")).toBeVisible();
  await page.goto("/en/files");
  await expect(page.getByText("Changes requested")).toBeVisible({ timeout: 15_000 });

  if (process.env.BASE_URL) return; // live run: the database isn't reachable from here
  const db = postgres(process.env.DATABASE_URL!);
  const rows = await db`select s.ciphertext, s.note_ct from shares s join files f on f.id = s.file_id join users u on u.id = f.user_id where u.email = ${email}`;
  await db.end();
  for (const r of rows) {
    expect(r.ciphertext).not.toContain("CLIENT APPROVER");
    expect(String(r.note_ct)).not.toContain("PRIVATE-NOTE");
  }
});

test("a new link; the taxpayer approves; the stage becomes approved; later edits are flagged", async ({ page, browser }) => {
  await signIn(page);
  const card = page.locator("#approval");
  await card.getByRole("button", { name: "Create a new link" }).click({ timeout: 15_000 });
  await expect(card.getByText(/Waiting for the taxpayer/)).toBeVisible({ timeout: 15_000 });
  const link = await linkOf(page);
  expect(link).not.toBe(firstLink);

  const old = await asClient(browser, firstLink);
  await expect(old.page.getByText(/already answered \(Ask for changes\)/)).toBeVisible({ timeout: 15_000 });
  await old.close();

  const c = await asClient(browser, link);
  await c.page.getByLabel("Your full name").fill("Client Approver", { timeout: 15_000 });
  await c.page.getByRole("button", { name: "Send answer" }).click();
  await expect(c.page.getByText("Tick the box to confirm you've checked the figures.")).toBeVisible();
  await c.page.getByLabel(/I've checked the figures/).check();
  await c.page.getByRole("button", { name: "Send answer" }).click();
  await expect(c.page.getByText(/told you approved this draft/)).toBeVisible({ timeout: 15_000 });
  await c.page.reload();
  await expect(c.page.getByText(/already answered \(Approve this draft\)/)).toBeVisible({ timeout: 15_000 });
  await c.close();

  await page.reload();
  await expect(card.getByText(/^Approved by Client Approver on/)).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Mobile", { exact: true }).fill("01900000000");
  await expect(card.getByText(/The draft has changed since this link was made/)).toBeVisible();
  await page.goto("/en/files");
  await expect(page.getByText("Client approved", { exact: true })).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByText("Changes requested")).toHaveCount(0);
});

test("a revoked link stops working; a broken link says so; Bangla review page passes axe", async ({ page, browser }) => {
  await signIn(page);
  const card = page.locator("#approval");
  await card.getByRole("button", { name: "Create a new link" }).click({ timeout: 15_000 });
  const link = await linkOf(page);
  await card.getByRole("button", { name: "Revoke link" }).click();
  await expect(card.getByText("The last link was revoked.")).toBeVisible({ timeout: 15_000 });

  const c = await asClient(browser, link);
  await expect(c.page.getByRole("main").getByRole("alert")).toContainText("isn't working", { timeout: 15_000 });
  await c.page.goto(link.replace(/&k=.*/, ""));
  await c.page.reload();
  await expect(c.page.getByRole("main").getByRole("alert")).toContainText("incomplete", { timeout: 15_000 });
  await c.close();

  await card.getByRole("button", { name: "Create a new link" }).click();
  const bn = (await linkOf(page)).replace("/en/review", "/bn/review");
  const b = await asClient(browser, bn);
  await expect(b.page.getByRole("heading", { name: "আপনার উত্তর" })).toBeVisible({ timeout: 15_000 });
  const axe = await new AxeBuilder({ page: b.page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await b.close();
});
