import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { deleteAccount } from "./fixtures/accounts";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("sign-in is its own page, without the app's side panel", async ({ page }) => {
  await page.goto("/en/account");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tax files" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Continue without an account" })).toHaveAttribute("href", "/en/S01");
  await page.getByRole("tab", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Create account" })).toBeVisible();
  await page.getByRole("tab", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Forgot your password? Use your recovery code" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Use recovery code" })).toBeVisible();
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
});

test("pages that need an account send signed-out visitors to sign in", async ({ page }) => {
  await page.goto("/en/files");
  await expect(page).toHaveURL(/\/en\/account\?next=files$/);
  await page.goto("/en/documents");
  await expect(page).toHaveURL(/\/en\/account\?next=documents$/);
  await page.goto("/bn/account?next=files");
  await page.getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/account\?next=files$/);
});

for (const lang of ["en", "bn"]) {
  test(`axe · ${lang}/account (signed out)`, async ({ page }) => {
    await page.goto(`/${lang}/account`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
}

test.describe("locked in a new tab", () => {
  test.skip(!process.env.DATABASE_URL, "DATABASE_URL not set");
  const email = `lock+${Date.now()}@example.com`;
  const password = "lock screen phrase 1";
  test.afterAll(async ({ browser }) => { await deleteAccount(browser, email, [password]); });

  test("home sends a locked account to the unlock screen and back", async ({ page: first, context }) => {
    let page = first;
    await page.goto("/en/account");
    await page.getByRole("tab", { name: "Create account" }).click();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByLabel("I've saved my recovery code").check({ timeout: 20_000 });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForURL(/\/en\/home$/);
    // The key stays in the tab that unlocked it; a new tab starts locked.
    page = await context.newPage();
    await page.goto("/en/home");
    await expect(page).toHaveURL(/\/en\/account\?next=home$/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Unlock your backups" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Tax files" })).toHaveCount(0);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Unlock" }).click();
    await expect(page).toHaveURL(/\/en\/home$/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "Your tax files" })).toBeVisible({ timeout: 20_000 });
  });
});
