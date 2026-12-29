import { expect, test } from "@playwright/test";

test("one question at a time, with branching and language switch", async ({ page }) => {
  await page.goto("/en/S01");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/S02$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/S03$/);
  // Choosing "revised" goes to the support route.
  await page.getByRole("radio").nth(1).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/S03G$/);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/en\/S03$/);
  // Language toggle keeps the same question and the draft.
  await page.getByRole("link", { name: "বাংলা" }).click();
  await expect(page).toHaveURL(/\/bn\/S03$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
});

test("live preview follows typed amounts and announces changes", async ({ page }) => {
  await page.goto("/en/I03");
  const preview = page.getByRole("complementary", { name: "Live preview" });
  await page.getByLabel("Festival bonus").fill("150000");
  await expect(preview.getByText("1,50,000")).toBeVisible();
  // gross 12,00,000 → exemption min(1/3, 4,50,000) = 4,00,000 → taxable 8,00,000
  await expect(preview.getByText("8,00,000")).toBeVisible();
  await expect(preview.getByRole("status")).toContainText("Festival Bonus");
});

test("W01 needs a bank balance; 0 is accepted", async ({ page }) => {
  await page.goto("/en/W01");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/W01$/);
  const field = page.getByLabel("Bank balances");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("link", { name: /Enter your bank balances/ }).click();
  await expect(field).toBeFocused();
  await field.fill("0");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/W02$/);
});

test("draft survives a reload (stored on this device only)", async ({ page }) => {
  await page.goto("/en/X01");
  await page.getByLabel("Travel and festivals").fill("40000");
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.reload();
  await expect(page.getByLabel("Travel and festivals")).toHaveValue("40000");
});
