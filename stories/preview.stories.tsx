import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LivePreview } from "@/components/app/live-preview";
import { PreviewRow } from "@/components/app/preview-row";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";

const meta: Meta = { title: "App/Live preview" };
export default meta;

export const Rows: StoryObj = {
  render: () => (
    <ul className="flex max-w-sm flex-col gap-1">
      <PreviewRow state="C" field="Assessment Year" value="2026-2027" statusLabel="Confirmed" />
      <PreviewRow state="U" field="Basic Salary" value="6,00,000" statusLabel="Just updated" />
      <PreviewRow state="P" field="Festival, Travel and Other Special Expenses" value="Not known yet" statusLabel="Pending" />
      <PreviewRow state="E" field="Employment Type" value="—" statusLabel="Not yet" />
    </ul>
  ),
};
export const Panel: StoryObj = {
  render: () => (
    <LivePreview lang="en" total={["Gross wealth (provisional)", "4,85,000"]} groups={[{ g: "ASSETS ON 30 JUNE 2026", rows: [
      { state: "E", field: "Bank Balances", value: "—" },
      { state: "C", field: "Cash in Hand", value: "25,000" },
      { state: "U", field: "Provident Fund Closing Balance", value: "3,10,000" },
    ] }]} />
  ),
};
export const BadgesAndAlerts: StoryObj = {
  render: () => (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="flex gap-2"><Badge>Neutral</Badge><Badge tone="brand" icon="bolt">Live</Badge><Badge tone="success">Confirmed</Badge><Badge tone="warning">Pending</Badge><Badge tone="outline" icon="calendar_month">AY 2026–2027</Badge></div>
      <Alert tone="info" title="Portal names stay in English">Exactly as you'll type them on NBR e-Return.</Alert>
      <Alert tone="warn" title="Using a shared computer?">Delete the draft when you finish.</Alert>
      <Alert tone="error" title="There is a problem">Enter your bank balances, or type 0.</Alert>
      <Alert tone="success" title="Draft ready">You can now file on NBR.</Alert>
    </div>
  ),
};
