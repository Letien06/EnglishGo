export type PracticeDraftStatus = "ACTIVE" | "EXPIRED";

export function practiceDraftExpiresAt(startedAtMillis: number, durationMinutes: number): number {
  return startedAtMillis + Math.max(1, durationMinutes) * 60_000;
}

export function getPracticeDraftStatus(
  startedAtMillis: number,
  durationMinutes: number,
  nowMillis: number,
): PracticeDraftStatus {
  return nowMillis >= practiceDraftExpiresAt(startedAtMillis, durationMinutes) ? "EXPIRED" : "ACTIVE";
}

export function remainingPracticeMillis(
  startedAtMillis: number,
  durationMinutes: number,
  nowMillis: number,
): number {
  return Math.max(0, practiceDraftExpiresAt(startedAtMillis, durationMinutes) - nowMillis);
}

export function formatRemainingShort(remainingMillis: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMillis / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
