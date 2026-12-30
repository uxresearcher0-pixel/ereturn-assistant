import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AppShell } from "@/components/app/app-shell";
import { CloudSync } from "@/components/app/cloud-sync";
import { HomeDashboard } from "@/components/app/home-view";
import { SideNavList } from "@/components/app/side-nav";
import type { Lang } from "@/lib/types";
import type { TaxFile } from "@/lib/vault";
import { withApp } from "./providers";

const meta: Meta = { title: "App/Home and navigation", decorators: [withApp] };
export default meta;
type S = StoryObj;

// Synthetic taxpayers only.
const day = (d: number) => new Date(Date.UTC(2026, 11, 29) - d * 864e5).toISOString();
const base: TaxFile = {
  id: "00000000-0000-4000-8000-000000000001", profile: { name: "Test Taxpayer One", tin: "123412341234" }, stage: "draft",
  archivedAt: null, retainUntil: null, deleteRequestedAt: null, updatedAt: day(0), returns: [], approval: null,
};
const files: TaxFile[] = [
  base,
  { ...base, id: "00000000-0000-4000-8000-000000000002", profile: { name: "Test Taxpayer Two", tin: "222233334444" }, stage: "ready", updatedAt: day(1), approval: { state: "waiting", decidedAt: null } },
  { ...base, id: "00000000-0000-4000-8000-000000000003", profile: { name: "Test Taxpayer Three", tin: "333344445555" }, stage: "approved", updatedAt: day(2) },
  { ...base, id: "00000000-0000-4000-8000-000000000004", profile: { name: "Test Taxpayer Four", tin: "444455556666" }, stage: "filed", updatedAt: day(4) },
  { ...base, id: "00000000-0000-4000-8000-000000000005", profile: { name: "Test Taxpayer Five", tin: "555566667777" }, stage: "archived", updatedAt: day(40) },
];
const active = { id: base.id, name: base.profile.name, tin: base.profile.tin, stage: "draft" };
const dash = (lang: Lang, f: TaxFile[] | null, a: typeof active | null) => (
  <main className="flex max-w-4xl flex-col gap-6 p-6">
    <HomeDashboard lang={lang} email="agent@example.com" files={f} loadErr={false} active={a} onOpen={() => {}} />
  </main>
);

export const Welcome: S = { render: () => dash("en", files, active) };
export const NoFileOpen: S = { render: () => dash("en", files, null) };
export const FirstVisit: S = { render: () => dash("en", [], null) };
export const WelcomeBangla: S = { render: () => dash("bn", files, active), globals: { lang: "bn" } };
export const SidePanel: S = {
  render: () => <aside className="h-[640px] w-64 border-r border-line bg-card px-4 py-6"><SideNavList lang="en" current="files" /></aside>,
};
export const SidePanelBangla: S = {
  render: () => <aside className="h-[640px] w-64 border-r border-line bg-card px-4 py-6"><SideNavList lang="bn" current="home" /></aside>,
  globals: { lang: "bn" },
};

/** The whole signed-in home page: top bar, side panel and dashboard, as the app shows it. */
export const DashboardPage: S = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <CloudSync>
    <AppShell lang="en" current="home" savedAt="21:15" hrefFor={(l) => `/${l}/home`}>
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-8">
        <HomeDashboard lang="en" email="agent@example.com" files={files} loadErr={false} active={active} onOpen={() => {}} />
      </main>
    </AppShell>
    </CloudSync>
  ),
};
