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
