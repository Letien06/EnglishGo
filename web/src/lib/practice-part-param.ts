export type PracticePartSkill = "listening" | "reading";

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
