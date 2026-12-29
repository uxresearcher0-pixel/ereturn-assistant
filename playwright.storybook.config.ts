import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/storybook",
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:6006",
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: { command: "npx vite preview --outDir storybook-static --port 6006 --strictPort", url: "http://localhost:6006/index.json", reuseExistingServer: true },
});
