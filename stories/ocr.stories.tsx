import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { jsPDF } from "jspdf";
import { userEvent, waitFor, within } from "storybook/test";
import { OcrPanel } from "@/components/app/ocr-panel";
import type { Lang } from "@/lib/types";
import { done, withApp } from "./providers";

const meta: Meta = { title: "App/Read values (OCR)", decorators: [withApp] };
export default meta;

function salaryPdf() {
  const d = new jsPDF({ unit: "pt", format: "a4" });
  d.setFontSize(11);
  ["Example Software Ltd", "SALARY CERTIFICATE (synthetic)", "Designation: Senior Analyst", "Basic Pay   6,00,000", "House Rent Allowance   3,00,000",
    "Medical Allowance   1,20,000", "Conveyance   30,000", "Festival Bonus   1,50,000", "Tax deducted at source   18,000"].forEach((r, i) => d.text(r, 60, 80 + i * 22));
  return new Blob([d.output("arraybuffer")], { type: "application/pdf" });
}
const panel = (lang: Lang, getBlob: () => Promise<Blob>) => (
  <div className="max-w-6xl"><OcrPanel lang={lang} name="salary-certificate.pdf" category="salary" type="application/pdf" getBlob={getBlob} onClose={() => {}} /></div>
);
const ready = (el: HTMLElement) => waitFor(() => { if (!el.querySelector("[aria-label^='Value for'], [aria-label$='-এর মান']") || el.querySelector("[role=status]")?.textContent?.match(/Reading|পড়া হচ্ছে/)) throw new Error("waiting"); }, { timeout: 20_000 });

/** A text PDF: values read exactly, shown with the line they came from. */
export const Suggested: StoryObj = { render: (_a, { globals }) => panel(globals.lang, async () => salaryPdf()), play: async ({ canvasElement }) => { await ready(canvasElement); done(); } };
/** Picking a field: words on the page become clickable, and a list of lines offers the keyboard route. */
export const Picking: StoryObj = {
  render: (_a, { globals }) => panel(globals.lang, async () => salaryPdf()),
  play: async ({ canvasElement }) => {
    await ready(canvasElement);
    const c = within(canvasElement);
    await userEvent.click(c.getAllByRole("button", { pressed: false })[0]);
    done();
  },
};
/** Nothing readable: the user types the values. */
export const Unreadable: StoryObj = { render: (_a, { globals }) => panel(globals.lang, async () => { throw new Error("unreadable"); }), play: async ({ canvasElement }) => { await ready(canvasElement); done(); } };
export const Bangla: StoryObj = { render: () => panel("bn", async () => salaryPdf()), globals: { lang: "bn" }, play: async ({ canvasElement }) => { await ready(canvasElement); done(); } };
