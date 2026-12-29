import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@/components/ui/button";

const meta: Meta<typeof Button> = {
  title: "UI/Button",
  component: Button,
  args: { children: "Continue", variant: "primary" },
  argTypes: { variant: { control: "inline-radio", options: ["primary", "secondary", "outline", "ghost"] } },
};
export default meta;
type S = StoryObj<typeof Button>;

export const Primary: S = { args: { trailingIcon: "arrow_forward" } };
export const Outline: S = { args: { variant: "outline", icon: "arrow_back", children: "Back" } };
export const Ghost: S = { args: { variant: "ghost", icon: "bookmark", children: "Save draft" } };
export const Bangla: S = { args: { trailingIcon: "arrow_forward", children: "এগিয়ে যান" }, globals: { lang: "bn" } };
export const All: S = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Button trailingIcon="arrow_forward">Continue</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="outline" icon="arrow_back">Back</Button>
      <Button variant="ghost" icon="bookmark">Save draft</Button>
    </div>
  ),
};
