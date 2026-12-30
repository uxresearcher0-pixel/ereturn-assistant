import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { deleteAccount, live } from "./fixtures/accounts";

// Tax files for agents: several taxpayers per account, one per tab, stages, archive lock, protected deletion.
test.skip(!process.env.DATABASE_URL, "DATABASE_URL not set");
test.describe.configure({ mode: "serial" });

const email = `agent+${Date.now()}@example.com`;
const password = "agent pass phrase 1";
// Remove the throwaway account when the file finishes, so runs leave nothing behind.
test.afterAll(async ({ browser }) => { await deleteAccount(browser, email, [password]); });
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
// Synthetic taxpayers only.
const A = { name: "Rahim Uddin", tin: "111122223333" };
const B = { name: "Karima Begum", tin: "444455556666" };

async function signIn(page: Page) {
  await page.goto("/en/account");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/en\/home$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Your tax files" })).toBeVisible({ timeout: 20_000 });
}

async function newFile(page: Page, p: { name: string; tin: string }) {
  await page.goto("/en/files");
  await page.getByRole("button", { name: "New tax file" }).click();
  await page.getByLabel("Taxpayer's full name").fill(p.name);
  await page.getByLabel("TIN", { exact: true }).fill(p.tin);
  await page.getByRole("button", { name: "Create and open" }).click();
  await page.waitForURL(/\/en\/S01$/);
}

test("signed out, the files page opens the sign-in screen", async ({ page }) => {
  await page.goto("/en/files");
  await expect(page).toHaveURL(/\/en\/account\?next=files$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test("create two client files; validation; duplicate TIN refused", async ({ page }) => {
  await page.goto("/en/account");
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("I've saved my recovery code").check({ timeout: 20_000 });
  await page.getByRole("button", { name: "Continue" }).click();

  await page.goto("/en/files");
  await expect(page.getByText("No tax files yet")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "New tax file" }).click();
  await page.getByRole("button", { name: "Create and open" }).click();
  await expect(page.getByText("Enter the taxpayer's name.")).toBeVisible();
  await expect(page.getByLabel("Taxpayer's full name")).toBeFocused();
  await page.getByLabel("Taxpayer's full name").fill(A.name);
  await page.getByLabel("TIN", { exact: true }).fill("12345");
  await page.getByRole("button", { name: "Create and open" }).click();
  await expect(page.getByText("Enter a 12-digit TIN.")).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  // Bangla digits and spaces are accepted.
  await page.getByLabel("TIN", { exact: true }).fill("১১১১ ২২২২ ৩৩৩৩");
  await page.getByRole("button", { name: "Create and open" }).click();
  await page.waitForURL(/\/en\/S01$/);
  await expect(page.getByRole("link", { name: `${A.name} · TIN 1111 2222 3333` })).toBeVisible();

  await page.goto("/en/I01");
  await page.getByLabel("Name of the employer").fill("Rahim Employer Ltd");
  await expect(page.getByRole("link", { name: /Backed up/ })).toBeVisible({ timeout: 15_000 });

  await newFile(page, B);
  await expect(page.getByRole("link", { name: `${B.name} · TIN 4444 5555 6666` })).toBeVisible();
  await page.goto("/en/I01");
  await expect(page.getByLabel("Name of the employer")).not.toHaveValue("Rahim Employer Ltd");

  await page.goto("/en/files");
  await page.getByRole("button", { name: "New tax file" }).click();
  await page.getByLabel("Taxpayer's full name").fill("Someone Else");
  await page.getByLabel("TIN", { exact: true }).fill(A.tin);
  await page.getByRole("button", { name: "Create and open" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "already exists" })).toBeVisible();
});

test("two clients open in two tabs at once stay separate; search by name and TIN", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/en/files");
  await expect(page.getByRole("heading", { name: A.name })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Search by name or TIN").fill("4444 5555");
  await expect(page.getByRole("heading", { name: B.name })).toBeVisible();
  await expect(page.getByRole("heading", { name: A.name })).toHaveCount(0);
  await page.getByLabel("Search by name or TIN").fill("rahim");
  await expect(page.getByRole("heading", { name: A.name })).toBeVisible();
  await page.getByLabel("Search by name or TIN").fill("");
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await page.getByRole("button", { name: `Open · ${A.name}` }).click();
  await page.waitForURL(/\/en\/S01$/);
  const [tab2] = await Promise.all([context.waitForEvent("page"), (async () => {
    await page.goto("/en/files");
    await page.getByRole("link", { name: new RegExp(`Open in new tab · ${B.name}`) }).click();
  })()]);
  await tab2.waitForURL(/\/en\/S01$/);
  await expect(tab2.getByRole("link", { name: `${B.name} · TIN 4444 5555 6666` })).toBeVisible({ timeout: 15_000 });

  await page.goto("/en/I01");
  await expect(page.getByLabel("Name of the employer")).toHaveValue("Rahim Employer Ltd", { timeout: 15_000 });
  await tab2.goto("/en/I01");
  await tab2.getByLabel("Name of the employer").fill("Karima Employer Ltd");
  await expect(tab2.getByRole("link", { name: /Backed up/ })).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(page.getByLabel("Name of the employer")).toHaveValue("Rahim Employer Ltd");
  await expect(page.getByRole("link", { name: `${A.name} · TIN 1111 2222 3333` })).toBeVisible();
});

test("the same file edited in two tabs: nothing is overwritten, the user chooses", async ({ page, context }) => {
  await signIn(page);
  await page.goto("/en/files");
  await page.getByRole("button", { name: `Open · ${A.name}` }).click({ timeout: 15_000 });
  await page.goto("/en/I01");
  await expect(page.getByLabel("Name of the employer")).toHaveValue("Rahim Employer Ltd", { timeout: 15_000 });

  // A second tab saves first (it shares this browser's draft storage, so simulate another device by
  // saving straight through the API with the stale base version this tab doesn't know about).
  // Opened from this tab (like a link), so it shares the unlocked session; a fresh tab would ask for the password.
  const [tab2] = await Promise.all([context.waitForEvent("page"), page.evaluate(() => void window.open("/en/files"))]);
  await tab2.getByRole("button", { name: `Open · ${A.name}` }).click({ timeout: 15_000 });
  await tab2.goto("/en/I01");
  await tab2.getByLabel("Name of the employer").fill("Changed in tab two");
  await expect(tab2.getByRole("link", { name: /Backed up/ })).toBeVisible({ timeout: 15_000 });
  // Tab one still holds the old base version; its next edit must not overwrite tab two's save.
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith("ereturn-assistant:sync:file:"))!;
    const m = JSON.parse(localStorage.getItem(k)!);
    localStorage.setItem(k, JSON.stringify({ ...m, base: m.base - 1 }));
  });
  await page.getByLabel("Name of the employer").fill("Changed in tab one");
  const alert = page.getByRole("alert").filter({ hasText: "changed in another tab or device" });
  await expect(alert).toBeVisible({ timeout: 15_000 });
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("button", { name: "Use the saved copy" }).click();
  await expect(page.getByLabel("Name of the employer")).toHaveValue("Changed in tab two");
  await expect(alert).toHaveCount(0);
});

test("edit a file's details: duplicate TIN refused, the open file's chip updates", async ({ page }) => {
  await signIn(page);
  await newFile(page, { name: "Edit Me", tin: "777788889999" });
  await page.goto("/en/files");
  await page.getByRole("button", { name: "Manage · Edit Me" }).click({ timeout: 15_000 });
  await page.getByRole("button", { name: "Edit details · Edit Me" }).click();
  const name = page.getByRole("main").getByLabel("Taxpayer's full name");
  await expect(name).toHaveValue("Edit Me");
  await page.getByRole("main").getByLabel("TIN", { exact: true }).fill(A.tin);
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "already exists" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("main").getByLabel("TIN", { exact: true }).fill("7777 8888 0000");
  await name.fill("Edited Name");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByRole("heading", { name: "Edited Name" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("main").getByText("TIN 7777 8888 0000").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Edited Name · TIN 7777 8888 0000/ })).toBeVisible();
});

test("stages, close and archive with a retention lock; deletion needs the password and TIN; restore", async ({ page }) => {
  // Archiving sets a 2-year retention lock, so the account can no longer be deleted; never do that on a live site.
  test.skip(live, "creates a retention-locked file that a live site must keep");
  await signIn(page);
  await page.goto("/en/files");
  const cardA = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: A.name }) });
  await cardA.getByRole("button", { name: /^Manage/ }).click({ timeout: 15_000 });
  await cardA.getByLabel("Stage").selectOption("closed");
  await cardA.getByRole("button", { name: "Save stage" }).click();
  await expect(cardA.getByText("Keep this file in the archive?")).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await cardA.getByLabel("Keep for").selectOption("2");
  await cardA.getByRole("button", { name: "Archive file" }).click();

  const archived = page.getByRole("region", { name: /Archived/ }).or(page.locator("section").filter({ has: page.getByRole("heading", { name: /^Archived/ }) }));
  await expect(archived.getByRole("heading", { name: A.name })).toBeVisible();
  const cardA2 = archived.getByRole("listitem").filter({ has: page.getByRole("heading", { name: A.name }) });
  await cardA2.getByRole("button", { name: /^Manage/ }).click();
  await expect(cardA2.getByText(/locked until .*30 Jun/)).toBeVisible();
  await expect(cardA2.getByRole("button", { name: "Delete file" })).toHaveCount(0);

  // Archived file is read-only.
  await cardA2.getByRole("button", { name: `Open · ${A.name}` }).click();
  await expect(page.getByText("This file is archived and read-only.")).toBeVisible({ timeout: 15_000 });

  // Delete B: wrong password, wrong TIN, then right.
  await page.goto("/en/files");
  const cardB = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: B.name }) });
  await cardB.getByRole("button", { name: /^Manage/ }).click({ timeout: 15_000 });
  await cardB.getByLabel("Your password").fill("not my password");
  await cardB.getByLabel("Type the TIN to confirm").fill(B.tin);
  await cardB.getByRole("button", { name: "Delete file" }).click();
  await expect(cardB.getByRole("alert")).toHaveText(/password isn't correct/, { timeout: 15_000 });
  await cardB.getByLabel("Your password").fill(password);
  await cardB.getByLabel("Type the TIN to confirm").fill("999999999999");
  await cardB.getByRole("button", { name: "Delete file" }).click();
  await expect(cardB.getByRole("alert")).toHaveText(/doesn't match/, { timeout: 15_000 });
  await cardB.getByLabel("Your password").fill(password);
  await cardB.getByLabel("Type the TIN to confirm").fill(B.tin);
  await cardB.getByRole("button", { name: "Delete file" }).click();
  const pending = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Pending deletion/ }) });
  await expect(pending.getByRole("heading", { name: B.name })).toBeVisible({ timeout: 15_000 });
  await expect(pending.getByText(/Will be deleted on/)).toBeVisible();
  await pending.getByRole("button", { name: `Restore · ${B.name}` }).click();
  await expect(page.locator("section").filter({ has: page.getByRole("heading", { name: /^In progress/ }) }).getByRole("heading", { name: B.name })).toBeVisible({ timeout: 15_000 });
});

test("the account can't be deleted while an archived file is locked", async ({ page }) => {
  // Archiving sets a 2-year retention lock, so the account can no longer be deleted; never do that on a live site.
  test.skip(live, "creates a retention-locked file that a live site must keep");
  await signIn(page);
  await page.goto("/en/account");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("I understand this deletes all my tax files").check();
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /locked until/ })).toBeVisible({ timeout: 15_000 });
});

test("signing in lands on the welcome page, and the side panel navigates", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "At a glance" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Open · / }).first()).toBeVisible({ timeout: 15_000 });
  const r = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  const nav = page.getByRole("navigation", { name: "Main menu" });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "Tax files" }).click();
  await expect(page).toHaveURL(/\/en\/files$/);
  await expect(page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Tax files" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Account & backups" }).click();
  await expect(page).toHaveURL(/\/en\/account$/);
});

test("Bangla files page passes axe", async ({ page }) => {
  await signIn(page);
  await page.goto("/bn/files");
  await expect(page.getByRole("heading", { name: "ট্যাক্স ফাইল" })).toBeVisible();
  await expect(page.getByRole("heading", { name: A.name })).toBeVisible({ timeout: 15_000 });
  const axe = await new AxeBuilder({ page }).withTags(axeTags).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});
