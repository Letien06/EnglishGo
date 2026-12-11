import { getReadIdentity } from "@/lib/auth/session";
import { applyTestProgress } from "@/lib/services/listening";
import { listTestParts } from "@/lib/services/test-part-practice";
import StudyDashboard from "../_components/StudyDashboard";
import { listDifficultyLevels, listTests } from "@/lib/services/dautoeic";
import { listeningMetadata } from "./_components/listening-view-model";
import Link from "@/components/IntentLink";

export default async function ListenPage({ searchParams }: { searchParams: Promise<{ part?: string }> }) {
  const params = await searchParams;
  const parsed = Number(params.part?.replace(/^part/, ""));
  const part = Number.isInteger(parsed) && parsed >= 1 && parsed <= 4 ? parsed : 1;
  const [identity, entriesResult, metadata, levels] = await Promise.all([
    getReadIdentity().catch(() => null),
    listTestParts(part).then((entries) => ({ entries, error: false })).catch(() => ({ entries: [], error: true })),
    listTests().then(listeningMetadata).catch(() => ({})),
    listDifficultyLevels(part).catch(() => []),
  ]);

  let tests = entriesResult.entries.map((entry) => entry.test);
  let initialProgressUid: string | null = null;
  if (!entriesResult.error && identity?.uid) {
    const hydrated = await applyTestProgress(identity.uid, entriesResult.entries).catch(() => null);
    if (hydrated) {
      tests = hydrated;
      initialProgressUid = identity.uid;
    }
  }

  const libraryTools = (
    <div className="my-5 space-y-3">
      <Link href="/listen/audio-dictation" className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface px-5 py-4 transition-colors hover:bg-surface-soft">
        <span><strong className="block text-ink">Nghe chép</strong><span className="text-sm text-muted">Nghe từng câu · Điền từ và chép lại</span></span>
        <span aria-hidden="true" className="font-bold text-teal-ink">→</span>
      </Link>
      {levels.some((level) => (level.total ?? 0) > 0) && (
        <nav aria-label={`Kho câu luyện Part ${part}`} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-5 py-4">
          <span className="mr-2 text-sm font-bold text-ink">Kho câu luyện Part {part}</span>
          {levels.filter((level) => (level.total ?? 0) > 0).map((level) => (
            <Link key={level.level} href={`/listen/practice?part=part${part}&level=${level.level}&mode=normal`} className="rounded-xl border border-line px-3 py-2 text-sm font-bold text-teal-ink transition-colors hover:bg-surface-soft">
              Nhóm {level.level} · {level.total} bài
            </Link>
          ))}
        </nav>
      )}
    </div>
  );

  return (
    <StudyDashboard
      skill="listening"
      part={part}
      listeningMetadata={metadata}
      libraryTools={libraryTools}
      initialProgressUid={initialProgressUid}
      tests={tests}
      error={entriesResult.error}
    />
  );
}
