import { redirect } from "next/navigation";
import { getCurrentUserForRead } from "@/lib/auth/session";
import { getReviewSession } from "@/lib/services/vocab";
import ReviewTodayClient from "./ReviewTodayClient";
import MistakeReviewList from "./MistakeReviewList";
import { Suspense } from "react";

export default async function ReviewTodayPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const user = await getCurrentUserForRead();
  if (!user) redirect("/login?redirect=%2Fvocab%2Freview");
  const session = await getReviewSession(user.uid, 50).catch(() => null);
  const words = session?.words ?? [];
  const totalDueWords = session ? session.totalDueWords : null;
  const loadError = session === null;
  return <><ReviewTodayClient uid={user.uid} words={words} totalDueWords={totalDueWords} loadError={loadError} /><Suspense fallback={<div className="mx-auto h-40 max-w-5xl animate-pulse rounded-xl bg-surface-soft" aria-label="Đang tải câu cần ôn" />}><MistakeReviewList uid={user.uid} listeningCursor={params.listeningCursor} readingCursor={params.readingCursor} /></Suspense></>;
}
