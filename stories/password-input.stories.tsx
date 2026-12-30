import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import type { Lang } from "@/lib/types";
import { done } from "./providers";

const meta: Meta<typeof PasswordInput> = { title: "UI/Password input", component: PasswordInput };
export default meta;
type S = StoryObj<typeof PasswordInput>;

function Controlled({ lang = "en", label = "Password", value = "", invalid }: { lang?: Lang; label?: string; value?: string; invalid?: boolean }) {
  const [v, setV] = useState(value);
  return (
    <div className="flex max-w-sm flex-col gap-2">
      <label htmlFor="pw" className="text-sm font-medium lh-20 text-ink">{label}</label>
      <PasswordInput id="pw" lang={lang} value={v} invalid={invalid} autoComplete="current-password" onChange={(e) => setV(e.target.value)} />
    </div>
  );
}
export const Hidden: S = { render: () => <Controlled value="synthetic secret" /> };
export const Shown: S = {
  render: () => <Controlled value="synthetic secret" />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Show password" }));
    await expect(c.getByLabelText("Password", { selector: "input" })).toHaveAttribute("type", "text");
    done();
  },
};
export const Invalid: S = { render: () => <Controlled value="wrong" invalid /> };
export const Bangla: S = { render: () => <Controlled lang="bn" label="পাসওয়ার্ড" value="synthetic secret" />, globals: { lang: "bn" } };
