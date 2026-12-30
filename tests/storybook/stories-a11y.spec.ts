import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import fs from "node:fs";

// Runs axe on every story of the built Storybook (npm run build-storybook first).
const index = JSON.parse(fs.readFileSync("storybook-static/index.json", "utf8")) as { entries: Record<string, { id: string; type: string }> };
const stories = Object.values(index.entries).filter((e) => e.type === "story") as { id: string; type: string; tags?: string[] }[];

for (const s of stories) {
  test(`axe · story ${s.id}`, async ({ page }) => {
    await page.goto(`/iframe.html?id=${s.id}&viewMode=story`);
    await page.locator("#storybook-root > *").first().waitFor();
    // Stories with a play function (a picked file, a click) are checked once it has finished.
    if (s.tags?.includes("play-fn")) await page.locator("body[data-play-done]").waitFor({ timeout: 30_000 });
    const r = await new AxeBuilder({ page }).include("#storybook-root").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    const v = r.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
    expect(v, v.join("\n")).toEqual([]);
  });
}
