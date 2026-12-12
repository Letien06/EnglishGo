"use client";

import { useEffect, useState } from "react";
import { ACTIVE_LEARNER_UPDATED_EVENT, LEARNING_LEVELS_UPDATED_EVENT, activeLearnerId, isLearningLevelsDirty } from "@/lib/client-learning-progress-cache";
import type { DauToeicPartTest } from "@/types/dautoeic";
import { summarizeTests, studyParts, type StudySkill, type PartProgress } from "./listening-view-model";

const cache = new Map<string, { savedAt: number; progress: PartProgress }>();

export default function useListeningPartProgress(part: number, enabled: boolean, skill: StudySkill = "listening") {
  const [view, setView] = useState<{ uid: string; parts: Partial<Record<number, PartProgress>> } | null>(null);
  const [currentUid, setCurrentUid] = useState<string | null>(null);

  useEffect(() => {
    let controller: AbortController | undefined;
    let disposed = false;
    const load = async () => {
      if (disposed || !enabled) return;
      controller?.abort();
      const uid = activeLearnerId();
      setCurrentUid(uid);
      if (!uid) return;
      const request = new AbortController();
      controller = request;
      const parts: Partial<Record<number, PartProgress>> = {};
      const freshParts = new Set<number>();
      for (const { number } of studyParts(skill)) {
        const saved = cache.get(`${skill}:${uid}:${number}`);
        if (saved) {
          parts[number] = saved.progress;
          if (Date.now() - saved.savedAt < 300_000 && !isLearningLevelsDirty(skill, number, uid)) freshParts.add(number);
        }
      }
      setView({ uid, parts: { ...parts } });
      const pendingParts = studyParts(skill)
        .map(({ number }) => number)
        .filter((number) => number !== part && !freshParts.has(number));
      const loadPart = async (number: number) => {
        if (disposed || request.signal.aborted) return;
        try {
          const response = await fetch(`/api/${skill}/tests?part=${number}`, { cache: "no-store", signal: request.signal });
          const payload = await response.json();
          if (disposed || request.signal.aborted || activeLearnerId() !== uid) return;
          if (!response.ok || !payload.success || payload.data?.uid !== uid || !Array.isArray(payload.data.tests)
            || !payload.data.tests.every((test: DauToeicPartTest) => test.part === number)) return;
          const progress = summarizeTests(payload.data.tests);
          if (cache.size >= 16) cache.delete(cache.keys().next().value!);
          cache.set(`${skill}:${uid}:${number}`, { savedAt: Date.now(), progress });
          parts[number] = progress;
          setView({ uid, parts: { ...parts } });
        } catch {
          if (request.signal.aborted) return;
        }
      };
      // Each worker starts the next Part as soon as a slot becomes available.
      let nextPart = 0;
      const worker = async () => {
        while (!disposed && !request.signal.aborted && nextPart < pendingParts.length) {
          await loadPart(pendingParts[nextPart++]);
        }
      };
      await Promise.all(Array.from({ length: Math.min(2, pendingParts.length) }, worker));
    };
    const onIdentity = () => { cache.clear(); setCurrentUid(activeLearnerId()); setView(null); void load(); };
    const onProgress = (event: Event) => {
      if ((event as CustomEvent<{ skill?: string }>).detail?.skill === skill) void load();
    };
    void Promise.resolve().then(load);
    window.addEventListener(ACTIVE_LEARNER_UPDATED_EVENT, onIdentity);
    window.addEventListener(LEARNING_LEVELS_UPDATED_EVENT, onProgress);
    return () => {
      disposed = true;
      controller?.abort();
      window.removeEventListener(ACTIVE_LEARNER_UPDATED_EVENT, onIdentity);
      window.removeEventListener(LEARNING_LEVELS_UPDATED_EVENT, onProgress);
    };
  }, [enabled, part, skill]);
  return enabled && currentUid && view?.uid === currentUid ? view.parts : {};
}
