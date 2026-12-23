import type { Metadata } from "next";
import { Suspense } from "react";
import { SummaryView } from "@/components/summary-view";

export const metadata: Metadata = { title: "集計 | What did you do" };

export default function SummaryPage() {
  return (
    <>
      <h1 className="text-xl font-bold">集計</h1>
      {/* 絞り込みの条件を URL から読むため（useSearchParams）、Suspense で囲む */}
      <Suspense fallback={<p className="text-sm text-zinc-500">読み込み中…</p>}>
        <SummaryView />
      </Suspense>
    </>
  );
}
