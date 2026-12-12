"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useAuthenticatedSession } from "@/components/AuthenticatedSessionContext";
import { ACTIVE_LEARNER_UPDATED_EVENT, LEARNING_LEVELS_UPDATED_EVENT, activeLearnerId, isLearningLevelsDirty, setActiveLearnerId } from "@/lib/client-learning-progress-cache";
import type { DauToeicPartTest } from "@/types/dautoeic";
import ListeningDashboard from "../listen/_components/ListeningDashboard";
import { summarizeTests, studyParts, type ListeningMetadata, type PartProgress } from "../listen/_components/listening-view-model";

const progressCache = new Map<string, DauToeicPartTest[]>();

function stripPersonalProgress(tests: DauToeicPartTest[]): DauToeicPartTest[] {
  return tests.map((test) => ({ ...test, done: 0, correct: 0, wrong: 0, nextIndex: 0 }));
}

export default function TestDashboardClient({ skill, part, initialTests, initialError, initialProgressUid = null, listeningMetadata, libraryTools }: {
  skill: "listening" | "reading";
  part: number;
  initialTests: DauToeicPartTest[];
  initialError: boolean;
  initialProgressUid?: string | null;
  listeningMetadata?: ListeningMetadata;
  libraryTools?: ReactNode;
}) {
  const authenticated = useAuthenticatedSession();
  const [clientUid, setClientUid] = useState<string | null>(null);
  const [partProgress, setPartProgress] = useState<Partial<Record<number, PartProgress>>>({});
  const [view, setView] = useState<{ uid: string | null; tests: DauToeicPartTest[]; resolved: boolean }>(() => {
    if (authenticated && initialProgressUid && !initialError) {
      return { uid: initialProgressUid, tests: initialTests, resolved: true };
    }
    return { uid: null, tests: initialTests, resolved: false };
  });
  const [progressError, setProgressError] = useState(false);

  useEffect(() => {
    let controller: AbortController | undefined;
    let disposed = false;

    const computeCachedPartProgress = (uid: string | null) => {
      const next: Partial<Record<number, PartProgress>> = {};
      if (authenticated && uid) {
        for (const { number } of studyParts(skill)) {
          const cached = progressCache.get(`${skill}:${number}:${uid}`);
          if (cached && !isLearningLevelsDirty(skill, number, uid)) next[number] = summarizeTests(cached);
        }
      }
      setPartProgress(next);
    };

    if (authenticated && initialProgressUid && !activeLearnerId()) {
      setActiveLearnerId(initialProgressUid);
    }

    const refresh = async (forceNetwork = false) => {
      if (disposed) return;
      controller?.abort();
      const storedUid = activeLearnerId();
      setClientUid(storedUid);
      const uid = authenticated ? (storedUid ?? initialProgressUid ?? null) : null;
      const key = `${skill}:${part}:${uid}`;
      const dirty = isLearningLevelsDirty(skill, part, uid);
      if (dirty) progressCache.delete(key);

      if (!forceNetwork && !dirty && uid && uid === initialProgressUid && !initialError) {
        if (progressCache.size >= 32) progressCache.delete(progressCache.keys().next().value!);
        progressCache.set(key, initialTests);
        setView({ uid, tests: initialTests, resolved: true });
        computeCachedPartProgress(uid);
        setProgressError(false);
        return;
      }

      const cached = uid ? progressCache.get(key) : undefined;
      const fallbackTests = initialProgressUid && uid !== initialProgressUid ? stripPersonalProgress(initialTests) : initialTests;
      // Refresh the same learner in place; replacing their progress with public
      // metadata would reset filters and move the visible cards while fetching.
      setView((previous) => cached
        ? { uid, tests: cached, resolved: true }
        : uid && previous.uid === uid
          ? previous
          : { uid, tests: fallbackTests, resolved: false });
      computeCachedPartProgress(uid);
      setProgressError(false);
      if (!uid) return;
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch(`/api/${skill}/tests?part=${part}`, { cache: "no-store", signal: request.signal });
        const payload = await response.json();
        const latestUid = activeLearnerId() ?? initialProgressUid ?? null;
        if (disposed || request.signal.aborted || latestUid !== uid) return;
        if (!response.ok || !payload.success || payload.data?.uid !== uid || !Array.isArray(payload.data.tests)) throw new Error("Progress unavailable");
        if (progressCache.size >= 32) progressCache.delete(progressCache.keys().next().value!);
        progressCache.set(key, payload.data.tests);
        setView({ uid, tests: payload.data.tests, resolved: true });
        computeCachedPartProgress(uid);
      } catch {
        const latestUid = activeLearnerId() ?? initialProgressUid ?? null;
        if (!disposed && !request.signal.aborted && latestUid === uid) setProgressError(true);
      }
    };
    const onProgress = (event: Event) => {
      const detail = (event as CustomEvent<{ skill?: string; parts?: number[] }>).detail;
      if (detail?.skill === skill && detail.parts?.includes(part)) {
        const uid = activeLearnerId() ?? initialProgressUid ?? null;
        progressCache.delete(`${skill}:${part}:${uid}`);
        void refresh(true);
      }
    };
    const onIdentity = () => {
      progressCache.clear();
      const nextStored = activeLearnerId();
      setClientUid(nextStored);
      setPartProgress({});
      const nextUid = authenticated ? (nextStored ?? initialProgressUid ?? null) : null;
      const fallbackTests = initialProgressUid && nextUid !== initialProgressUid ? stripPersonalProgress(initialTests) : initialTests;
      setView({ uid: nextUid, tests: fallbackTests, resolved: false });
      void refresh(true);
    };
    void Promise.resolve().then(() => refresh(false));
    window.addEventListener(ACTIVE_LEARNER_UPDATED_EVENT, onIdentity);
    window.addEventListener(LEARNING_LEVELS_UPDATED_EVENT, onProgress);
    return () => {
      disposed = true;
      controller?.abort();
      window.removeEventListener(ACTIVE_LEARNER_UPDATED_EVENT, onIdentity);
      window.removeEventListener(LEARNING_LEVELS_UPDATED_EVENT, onProgress);
    };
  }, [authenticated, initialError, initialProgressUid, initialTests, part, skill]);

  const effectiveUid = authenticated ? (clientUid ?? initialProgressUid) : null;
  const safeFallbackTests = initialProgressUid && effectiveUid !== initialProgressUid ? stripPersonalProgress(initialTests) : initialTests;
  const tests = authenticated && effectiveUid && view.uid === effectiveUid ? view.tests : safeFallbackTests;
  // When the server hydrated personal progress (`initialProgressUid`) before AppShell's
  // client bootstrap resolves `authenticated`, show loading state rather than flashing 0 done.
  const waitingAuthBootstrap = !authenticated && Boolean(initialProgressUid);
  const progressReady = !waitingAuthBootstrap && (!authenticated || (view.resolved && Boolean(effectiveUid) && view.uid === effectiveUid));
  return <ListeningDashboard skill={skill} tests={tests} part={part} initialError={initialError} progressError={progressError} progressReady={progressReady} authenticated={authenticated} partProgress={partProgress} metadata={listeningMetadata} libraryTools={libraryTools} />;
}
