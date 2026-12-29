import type { Preview } from "@storybook/nextjs-vite";
import "../app/[lang]/globals.css";
import "./fonts.css";

const preview: Preview = {
  globalTypes: {
    lang: {
      description: "Language",
      toolbar: { title: "Language", items: [{ value: "en", title: "English" }, { value: "bn", title: "বাংলা" }], dynamicTitle: true },
    },
  },
  initialGlobals: { lang: "en" },
  decorators: [
    (Story, ctx) => (
      <div lang={ctx.globals.lang} className="bg-page p-6" style={{ fontFamily: "var(--font-sans)" }}>
        <Story />
      </div>
    ),
  ],
  parameters: {
    // Fail the a11y panel (and the test runner) on any violation.
    a11y: { test: "error" },
    layout: "fullscreen",
  },
};
export default preview;
