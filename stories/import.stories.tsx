import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { waitFor } from "storybook/test";
import { ImportReturn } from "@/components/app/import-return";
import { syntheticReturnBytes } from "../tests/fixtures/synthetic-return";
import { done, pickFile, withApp } from "./providers";

const meta: Meta = { title: "App/Import last year's return", decorators: [withApp] };
export default meta;

export const Empty: StoryObj = { render: (_a, { globals }) => <div className="max-w-3xl"><ImportReturn lang={globals.lang} /></div> };

/** A synthetic NBR return PDF (made-up data) picked and parsed in the browser: every value waits for review. */
export const Review: StoryObj = {
  render: (_a, { globals }) => <div className="max-w-3xl"><ImportReturn lang={globals.lang} /></div>,
  play: async ({ canvasElement }) => {
    const input = canvasElement.querySelector<HTMLInputElement>("#imp-file")!;
    pickFile(input, new File([syntheticReturnBytes() as BlobPart], "Return-123412341234.pdf", { type: "application/pdf" }));
    await waitFor(() => { if (!canvasElement.querySelector("#import li")) throw new Error("waiting"); }, { timeout: 20_000 });
    done();
  },
};
export const WrongYear: StoryObj = {
  render: (_a, { globals }) => <div className="max-w-3xl"><ImportReturn lang={globals.lang} /></div>,
  play: async ({ canvasElement }) => {
    pickFile(canvasElement.querySelector<HTMLInputElement>("#imp-file")!, new File([syntheticReturnBytes({ ay: "2024-2025" }) as BlobPart], "old.pdf", { type: "application/pdf" }));
    await waitFor(() => { if (!canvasElement.querySelector("#import li")) throw new Error("waiting"); }, { timeout: 20_000 });
    done();
  },
};
