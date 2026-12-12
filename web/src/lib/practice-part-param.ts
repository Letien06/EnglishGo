export type PracticePartSkill = "listening" | "reading";
export type PracticeReviewMode = "normal" | "bilingual" | "fill" | "flip";

/**
 * Parses both canonical numeric ("6") and legacy prefixed ("part6") query values
 * and clamps them to the valid TOEIC Part range for the skill.
 */
export function parsePracticePartParam(
  raw: string | undefined | null,
  skill: PracticePartSkill,
): number {
  const min = skill === "reading" ? 5 : 1;
  const max = skill === "reading" ? 7 : 4;
  if (!raw) return min;
  const cleaned = raw.trim().replace(/^part/i, "");
  const parsed = Number(cleaned);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return min;
  return parsed;
}

/**
 * Keeps `/review/practice` on canonical numeric `part=6` while preserving
 * `part=part6` on standard `/listen/practice` and `/read/practice` routes.
 */
export function formatPracticePartParam(partNum: number, pathname: string): string {
  if (pathname.startsWith("/review/practice")) return String(partNum);
  return `part${partNum}`;
}

export function parseReviewMode(
  raw: string | undefined | null,
  skill: PracticePartSkill,
): PracticeReviewMode {
  if (raw === "bilingual") return "bilingual";
  if (skill === "listening" && (raw === "fill" || raw === "flip")) return raw;
  return "normal";
}

export function parseSafeReviewIndex(raw: string | undefined | null, totalItems: number): number {
  if (totalItems <= 0 || !raw) return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(totalItems - 1, Math.trunc(parsed));
}
