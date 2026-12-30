import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { deleteAccount } from "./fixtures/accounts";
import postgres from "postgres";

// Needs DATABASE_URL (a throwaway local Postgres is fine).
test.skip(!process.env.DATABASE_URL, "DATABASE_URL not set");
test.describe.configure({ mode: "serial" });

const email = `tester+${Date.now()}@example.com`;
const password = "correct horse battery";
// Remove the throwaway account when the file finishes, so runs leave nothing behind.
test.afterAll(async ({ browser }) => { await deleteAccount(browser, email, ["a brand new passphrase", password]); });
let recoveryCode = "";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

test("create account, get recovery code; the draft becomes the first tax file and backs up", async ({ page }) => {
  await page.goto("/en/account");
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Save your recovery code" })).toBeVisible({ timeout: 20_000 });
  recoveryCode = (await page.locator("p.font-mono").textContent())!.trim();
  expect(recoveryCode).toMatch(/^([A-Z2-9]{4}-){4}[A-Z2-9]{4}$/);
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await page.getByLabel("I've saved my recovery code").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Your tax files" })).toBeVisible();
  const axe2 = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe2.violations.map((v) => v.id)).toEqual([]);

  await page.goto("/en/I01");
  await page.getByLabel("Name of the employer").fill("Example Works Ltd.");
  await expect(page.getByRole("link", { name: /Backed up/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("link", { name: "My return" })).toBeVisible();
});

test("the server stores only ciphertext", async () => {
  const db = postgres(process.env.DATABASE_URL!);
  const rows = await db`select r.ciphertext, f.ciphertext as profile, u.auth_hash, u.wrapped_key from file_returns r
    join files f on f.id = r.file_id join users u on u.id = f.user_id where u.email = ${email}`;
  await db.end();
  expect(rows).toHaveLength(1);
  const blob = JSON.stringify(rows);
  expect(blob).not.toContain("Example Works");
  expect(blob).not.toContain("My return");
  expect(blob).not.toContain(password);
});

test("sign in on a new device: open the file and get the return back; recover with the code", async ({ page }) => {
  await page.goto("/en/account");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("wrong password!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "not correct" })).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your tax files" })).toBeVisible({ timeout: 20_000 });

  await page.getByRole("link", { name: "Go to tax files" }).click();
  await expect(page.getByRole("heading", { name: "My return" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Open · My return" }).click();
  await page.goto("/en/I01");
  await expect(page.getByLabel("Name of the employer")).toHaveValue("Example Works Ltd.", { timeout: 15_000 });

  // Forgot password → recovery code. Signing out removes cached client drafts from this browser.
  await page.goto("/en/account");
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Forgot your password? Use your recovery code" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(":file:")))).toEqual([]);
  await page.getByRole("button", { name: "Forgot your password? Use your recovery code" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Recovery code" }).fill(recoveryCode.toLowerCase());
  await page.getByLabel("New password").fill("a brand new passphrase");
  await page.getByLabel("Confirm password").fill("a brand new passphrase");
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByRole("heading", { name: "Your tax files" })).toBeVisible({ timeout: 30_000 });
  await page.goto("/en/files");
  await expect(page.getByRole("heading", { name: "My return" })).toBeVisible({ timeout: 20_000 });
});
