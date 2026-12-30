import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { FileCard } from "@/components/app/files-view";
import type { Lang } from "@/lib/types";
import type { TaxFile } from "@/lib/vault";
import { withApp } from "./providers";

const meta: Meta = { title: "App/Tax files", decorators: [withApp] };
export default meta;

const day = (d: number) => new Date(Date.now() - d * 864e5).toISOString();
const base: TaxFile = {
  id: "00000000-0000-4000-8000-000000000001", profile: { name: "Test Taxpayer One", tin: "123412341234" }, stage: "draft",
  archivedAt: null, retainUntil: null, deleteRequestedAt: null, updatedAt: day(1), returns: [], approval: null,
};
const files: TaxFile[] = [
  base,
  { ...base, id: "00000000-0000-4000-8000-000000000002", profile: { name: "Test Taxpayer Two", tin: "222233334444" }, stage: "ready",
    returns: [{ year: "2026-2027", status: "draft", version: 4, updatedAt: day(0) }], approval: { state: "waiting", decidedAt: null } },
  { ...base, id: "00000000-0000-4000-8000-000000000003", profile: { name: "Test Taxpayer Three", tin: "333344445555" }, stage: "draft",
    approval: { state: "changes", decidedAt: day(0) } },
  { ...base, id: "00000000-0000-4000-8000-000000000004", profile: { name: "Test Taxpayer Four", tin: "444455556666" }, stage: "filed",
    returns: [{ year: "2026-2027", status: "submitted", version: 9, updatedAt: day(3) }], approval: { state: "approved", decidedAt: day(5) } },
  { ...base, id: "00000000-0000-4000-8000-000000000005", profile: { name: "Test Taxpayer Five", tin: "555566667777" }, stage: "archived",
    archivedAt: day(30), retainUntil: "2031-06-30" },
  { ...base, id: "00000000-0000-4000-8000-000000000006", profile: { name: "Test Taxpayer Six", tin: "666677778888" }, deleteRequestedAt: day(2) },
];
const noop = async () => {};
const list = (lang: Lang) => (
  <ul className="flex max-w-3xl flex-col gap-4">
    {files.map((f, i) => (
      <FileCard key={f.id} lang={lang} f={f} isOpen={i === 1} undoDays={30} onOpen={() => {}} onImport={() => {}} onDocs={() => {}} onChanged={noop} onEdited={() => {}} />
    ))}
  </ul>
);

/** Every stage and approval state a client's file can be in. */
export const Cards: StoryObj = { render: (_a, { globals }) => list(globals.lang) };
export const Bangla: StoryObj = { render: () => list("bn"), globals: { lang: "bn" } };
