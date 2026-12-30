import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DocRow } from "@/components/app/documents-view";
import { Alert } from "@/components/ui/alert";
import { DS } from "@/lib/docs-i18n";
import type { Lang } from "@/lib/types";
import type { DocItem } from "@/lib/vault";
import { withApp } from "./providers";

const meta: Meta = { title: "App/Documents", decorators: [withApp] };
export default meta;

const doc = (id: string, name: string, type: string, size: number, category: DocItem["meta"]["category"]): DocItem =>
  ({ id, size, createdAt: "2026-12-28T10:00:00Z", meta: { name, type, size, category } });
const docs = [
  doc("1", "salary-certificate-2026.pdf", "application/pdf", 182_000, "salary"),
  doc("2", "bank-statement-photo.jpg", "image/jpeg", 1_450_000, "bank"),
  doc("3", "Return-123412341234.pdf", "application/pdf", 410_000, "lastReturn"),
];
const rows = (lang: Lang, readOnly = false) => (
  <div className="flex max-w-3xl flex-col gap-4">
    <Alert tone="info">{DS[lang].e2e}</Alert>
    {readOnly && <Alert tone="neutral">{DS[lang].readOnly}</Alert>}
    <ul className="flex flex-col gap-3">
      {docs.map((d) => (
        <DocRow key={d.id} lang={lang} d={d} readOnly={readOnly} onView={() => {}} onDownload={() => {}}
          onRead={!readOnly && d.meta.category !== "lastReturn" ? () => {} : undefined}
          onImport={!readOnly && d.meta.category === "lastReturn" ? () => {} : undefined} onDelete={async () => {}} />
      ))}
    </ul>
  </div>
);

export const List: StoryObj = { render: (_a, { globals }) => rows(globals.lang) };
export const ReadOnly: StoryObj = { render: (_a, { globals }) => rows(globals.lang, true) };
export const Bangla: StoryObj = { render: () => rows("bn"), globals: { lang: "bn" } };
