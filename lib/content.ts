import data from "@/content/screens.json";
import type { Screen, Lang } from "./types";

export const SCREENS = data as unknown as Screen[];
export const SCREEN_IDS = SCREENS.map((s) => s.id);
export const LANGS: Lang[] = ["en", "bn"];

export function getScreen(id: string): Screen | undefined {
  return SCREENS.find((s) => s.id === id);
}
