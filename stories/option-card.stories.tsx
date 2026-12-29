import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { OptionCard } from "@/components/ui/option-card";

const meta: Meta<typeof OptionCard> = { title: "UI/Answer option", component: OptionCard };
export default meta;
type S = StoryObj<typeof OptionCard>;

function RadioGroup() {
  const [v, setV] = useState(0);
  const opts = [["Resident", "Lived in Bangladesh 183 days or more in the income year"], ["Non-resident", "Specialist route · guidance provided"]];
  return (
    <fieldset className="flex max-w-xl flex-col gap-3">
      <legend className="mb-3 text-lg font-semibold">What was your resident status?</legend>
      {opts.map(([l, h], i) => (
        <OptionCard key={i} type="radio" name="res" id={`res-${i}`} label={l} hint={h} checked={v === i} onChange={() => setV(i)} />
      ))}
    </fieldset>
  );
}
function CheckGroup() {
  const [v, setV] = useState<number[]>([0]);
  const opts = ["Employment (salary)", "Financial assets", "Rent from house or property"];
  return (
    <fieldset className="flex max-w-xl flex-col gap-3">
      <legend className="mb-3 text-lg font-semibold">Which kinds of taxable income did you have?</legend>
      {opts.map((l, i) => (
        <OptionCard key={i} type="checkbox" name="heads" id={`h-${i}`} label={l} checked={v.includes(i)}
          onChange={(c) => setV(c ? [...v, i] : v.filter((x) => x !== i))} />
      ))}
    </fieldset>
  );
}
export const Radio: S = { render: () => <RadioGroup /> };
export const Checkbox: S = { render: () => <CheckGroup /> };
