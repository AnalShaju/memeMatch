import type { ExpressionLabel } from "@/lib/types";

const FALLBACK = "The Internet's Favourite Disaster";

const TITLES: Record<ExpressionLabel, string> = {
  happy: "The Laughing Menace",
  shocked: "The Main Character",
  confused: "The Confused Legend",
  smug: "The Smug Menace",
  neutral: "The Professional Overthinker",
  judging: "The Professional Overthinker",
  cringe: FALLBACK,
  tired: FALLBACK,
};

export const LABELS = Object.keys(TITLES) as ExpressionLabel[];

export function titleFor(label: ExpressionLabel | string): string {
  return TITLES[label as ExpressionLabel] ?? FALLBACK;
}

/** Score (0 to 1) as a whole percent. */
export function toPercent(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.round(Math.min(1, Math.max(0, score)) * 100);
}
