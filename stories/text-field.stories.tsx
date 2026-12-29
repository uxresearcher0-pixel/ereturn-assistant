import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { TextField } from "@/components/ui/text-field";

const meta: Meta<typeof TextField> = { title: "UI/Text field", component: TextField };
export default meta;
type S = StoryObj<typeof TextField>;

function Controlled(props: Partial<React.ComponentProps<typeof TextField>>) {
  const [v, setV] = useState(props.value ?? "");
  return <div className="max-w-sm"><TextField id="f" label="Basic salary" placeholder="Enter amount" {...props} value={v} onChange={setV} /></div>;
}
export const Default: S = { render: () => <Controlled /> };
export const Filled: S = { render: () => <Controlled value="6,00,000" help="From your salary certificate" /> };
export const Error: S = { render: () => <Controlled label="Bank balances" error="Enter your bank balances, or type 0 if you had none" /> };
export const Bangla: S = { render: () => <Controlled label="মূল বেতন" value="৬,০০,০০০" help="বেতন সনদ থেকে" />, globals: { lang: "bn" } };
