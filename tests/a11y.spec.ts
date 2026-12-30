import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import screens from "../content/screens.json";

const ids = (screens as { id: string }[]).map((s) => s.id);

for (const lang of ["en", "bn"]) {
  for (const id of ids) {
    test(`axe WCAG 2.2 AA · ${lang}/${id}`, async ({ page }) => {
      await page.goto(`/${lang}/${id}`);
      await expect(page.locator("h1")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
      const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
      expect(summary, summary.join("\n")).toEqual([]);
    });
  }
}

for (const lang of ["en", "bn"]) {
  test(`axe · ${lang}/account (signed out)`, async ({ page }) => {
    await page.goto(`/${lang}/account`);
    await expect(page.locator("h1")).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
}

test("W01 error state is accessible", async ({ page }) => {
  await page.goto("/en/W01");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("error-summary")).toBeFocused();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("password fields have a show/hide toggle that keyboard and screen readers can use", async ({ page }) => {
  await page.goto("/en/account");
  const pw = page.getByLabel("Password", { exact: true });
  await pw.fill("synthetic secret");
  await expect(pw).toHaveAttribute("type", "password");
  const toggle = page.getByRole("button", { name: "Show password" }).first();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(pw).toHaveAttribute("type", "text");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(pw).toHaveValue("synthetic secret");
  await toggle.click();
  await expect(pw).toHaveAttribute("type", "password");
  // Every password-capable input on the page has its own toggle (sign-up adds "Confirm password").
  await page.getByRole("tab", { name: /create account/i }).click();
  const inputs = page.locator('input[type="password"], input[autocomplete$="-password"]');
  await expect(page.getByRole("button", { name: "Show password" })).toHaveCount(await inputs.count());
  await page.goto("/bn/account");
  await expect(page.getByRole("button", { name: "পাসওয়ার্ড দেখান" }).first()).toBeVisible();
});

for (const lang of ["en", "bn"]) {
  test(`welcome page (signed out) passes axe · ${lang}`, async ({ page }) => {
    await page.goto(`/${lang}`);
    await expect(page).toHaveURL(new RegExp(`/${lang}/home$`));
    await expect(page.locator("h1")).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
}

test("the menu opens the main navigation as a drawer from a question screen", async ({ page }) => {
  await page.goto("/en/I03");
  await page.getByRole("button", { name: "Menu" }).click();
  const drawer = page.getByRole("dialog", { name: "Menu" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Return draft" })).toHaveAttribute("aria-current", "page");
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await drawer.getByRole("link", { name: "Home" }).click();
  await expect(page).toHaveURL(/\/en\/home$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome to e-Return Assistant");
});
