import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ApprovalCard, ShareStatus } from "@/components/app/approval";
import type { ShareInfo } from "@/lib/review";
import type { Lang } from "@/lib/types";
import { withApp } from "./providers";

const meta: Meta = { title: "App/Client approval", decorators: [withApp] };
export default meta;

const s: ShareInfo = { id: "s", createdAt: "2026-12-28T10:00:00Z", expiresAt: "2099-01-11T10:00:00Z", revokedAt: null, decision: null, decidedAt: null, note: null, link: null, fp: "x" };
const states = (lang: Lang) => (
  <div className="flex max-w-2xl flex-col gap-4">
    <ShareStatus lang={lang} s={s} edited={false} />
    <ShareStatus lang={lang} s={s} edited />
    <ShareStatus lang={lang} s={{ ...s, decision: "approved", decidedAt: "2026-12-29T09:00:00Z", note: { name: "Test Taxpayer One", note: "" } }} edited={false} />
    <ShareStatus lang={lang} s={{ ...s, decision: "approved", decidedAt: "2026-12-29T09:00:00Z", note: { name: "Test Taxpayer One", note: "" } }} edited />
    <ShareStatus lang={lang} s={{ ...s, decision: "changes", decidedAt: "2026-12-29T09:00:00Z", note: { name: "Test Taxpayer One", note: "The mobile number is wrong.\nThe DPS amount should be 60,000." } }} edited={false} />
    <ShareStatus lang={lang} s={{ ...s, revokedAt: "2026-12-29T09:00:00Z" }} edited={false} />
    <ShareStatus lang={lang} s={{ ...s, expiresAt: "2026-01-01T00:00:00Z" }} edited={false} />
  </div>
);

/** What the agent sees after sending a link: waiting, approved, changes asked, revoked, expired; and the "draft changed" warning. */
export const Statuses: StoryObj = { render: (_a, { globals }) => states(globals.lang) };
export const StatusesBangla: StoryObj = { render: () => states("bn"), globals: { lang: "bn" } };
/** The card before a tax file is open (signed out). */
export const CardSignedOut: StoryObj = { render: (_a, { globals }) => <div className="max-w-3xl"><ApprovalCard lang={globals.lang} /></div> };
