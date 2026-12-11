import TestDashboardClient from "./TestDashboardClient";
import type { DauToeicPartTest } from "@/types/dautoeic";
import type { ListeningMetadata } from "../listen/_components/listening-view-model";
import type { ReactNode } from "react";

export default function StudyDashboard({ skill, part, tests, error, listeningMetadata, libraryTools, initialProgressUid = null }: {
  skill: "listening" | "reading";
  part: number;
  tests: DauToeicPartTest[];
  error: boolean;
  listeningMetadata?: ListeningMetadata;
  libraryTools?: ReactNode;
  initialProgressUid?: string | null;
}) {
  return <TestDashboardClient key={`${skill}:${part}`} skill={skill} part={part} initialTests={tests} initialError={error} initialProgressUid={initialProgressUid} listeningMetadata={listeningMetadata} libraryTools={libraryTools} />;
}
