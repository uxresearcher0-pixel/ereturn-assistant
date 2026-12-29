import { SCREENS, SCREEN_IDS } from "./content";
import type { Answers } from "./store";

export const NBR_PORTAL = "https://etaxnbr.gov.bd";
export const NBR_GUIDANCE = "https://nbr.gov.bd";

export function indexOf(id: string) {
  return SCREEN_IDS.indexOf(id);
}

/** First screen of each step (sidebar targets). */
export const STEP_START: string[] = Array.from({ length: 8 }, (_, step) => SCREENS.find((s) => s.en.step === step)!.id);

export function nextId(id: string, answers: Answers): string | null {
  if (id === "S03") {
    const sel = answers.S03?.opts?.[0] ?? [0];
    return sel.includes(1) ? "S03G" : "S04";
  }
  if (id === "S03G") return "S04";
  if (id === "V02") return null;
  return SCREEN_IDS[indexOf(id) + 1] ?? null;
}

export function prevId(id: string): string | null {
  if (id === "S04" || id === "S03G") return "S03";
  return SCREEN_IDS[indexOf(id) - 1] ?? null;
}

/** Review screen: each summary card's Edit goes to the start of that section. */
export const REVIEW_EDIT_TARGETS = ["A01", "I01", "R01", "X01", "W01", "T01"];
/** Review screen: the two "needs attention" links. */
export const REVIEW_ISSUE_TARGETS = ["X01", "T02"];
