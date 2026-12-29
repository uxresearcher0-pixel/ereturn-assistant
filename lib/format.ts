import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Lang } from "./types";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Bangla UI shows Bangla numerals; NBR portal values (preview) always stay Latin. */
export function digits(s: string | number, lang: Lang): string {
  const str = String(s);
  return lang === "bn" ? str.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]) : str;
}

export function toLatin(s: string): string {
  return s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

/** Parses "6,00,000" / "৬,০০,০০০" → 600000. Returns null for empty or non-numeric input. */
export function parseAmount(s: string | undefined): number | null {
  if (s == null) return null;
  const clean = toLatin(s).replace(/[,\s৳]/g, "");
  if (clean === "") return null;
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  return Number(clean);
}

/** Indian digit grouping used by NBR: 7,85,167 */
export function formatAmount(n: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(n));
}

export function cn(...parts: ClassValue[]): string {
  return twMerge(clsx(parts));
}
