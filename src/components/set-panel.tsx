"use client";

import { type RoutineData, type RoutineProgress, routineProgress } from "@/lib/domain/routine";
import { toTimed } from "@/lib/domain/activity";
import { elapsedMs, formatDuration } from "@/lib/domain/time";
import type { AppActions } from "@/lib/hooks/use-app-data";
import { formatMinutes } from "@/lib/format";

/** ホームの「セット」欄：実行中のセットの進み具合と、セットを始めるボタン */
export function SetPanel({ data, now, actions }: { data: RoutineData; now: Date | null; actions: AppActions }) {
  const { sets } = data;
  if (sets.length === 0) return null;
  const running = sets.flatMap((s) => routineProgress(data, s) ?? []);
  const idle = sets.filter((s) => !s.run);

  return (
    <section aria-labelledby="sets-heading" className="flex flex-col gap-3">
      <h2 id="sets-heading" className="text-sm font-bold text-zinc-500">
        セット
      </h2>
      {running.map((p) => (
        <RunningSet key={p.set.id} progress={p} now={now} actions={actions} />
      ))}
      {idle.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {idle.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => actions.startSet(s.id)}
                aria-label={`セット「${s.title}」を開始`}
                className="rounded-xl border border-blue-300 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-800 active:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200"
              >
                ▶ {s.title}
                <span className="ml-1.5 text-xs font-normal">{s.templateIds.length}個</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RunningSet({ progress, now, actions }: { progress: RoutineProgress; now: Date | null; actions: AppActions }) {
  const { set, current, currentStep, next, nextStep, total } = progress;
  const resting = current === null;
  // 進み具合：今の手順（休み中なら次の手順）を何番目として見せるか
  const position = resting ? Math.min(nextStep + 1, total) : (currentStep ?? 0) + 1;
  const nextLabel = next ? `次へ（${next.title}）` : "終了してセット完了";

  return (
    <div className="flex flex-col gap-3 rounded-2xl border-2 border-blue-500 p-4" aria-label={`セット「${set.title}」の進み具合`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-bold">
          {set.title}
          <span className="ml-2 text-sm font-normal text-zinc-500 tabular-nums">
            {position}/{total}
          </span>
        </p>
        <button type="button" onClick={() => actions.stopSet(set.id)} className="text-xs text-zinc-500 underline">
          セットをやめる
        </button>
      </div>

      <ol className="flex gap-1" aria-hidden>
        {Array.from({ length: total }, (_, i) => {
          const done = resting ? i < nextStep : i < (currentStep ?? 0);
          const now_ = !resting && i === currentStep;
          return (
            <li
              key={i}
              className={`h-1.5 flex-1 rounded-full ${now_ ? "bg-blue-600" : done ? "bg-blue-300 dark:bg-blue-800" : "bg-zinc-200 dark:bg-zinc-800"}`}
            />
          );
        })}
      </ol>

      {resting ? (
        <p className="text-sm">
          休み中{next ? <>・次は <span className="font-bold">{next.title}</span>（{next.plannedMin != null && formatMinutes(next.plannedMin)}）</> : "・残りの手順はありません"}
        </p>
      ) : (
        <p className="text-sm">
          今：<span className="font-bold">{current.title}</span>
          {now && <span className="ml-2 font-mono tabular-nums">{formatDuration(elapsedMs(toTimed(current), now))}</span>}
          {next && <span className="ml-2 text-zinc-500">次は {next.title}</span>}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {resting ? (
          next && (
            <button
              type="button"
              onClick={() => actions.nextInSet(set.id)}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white active:bg-blue-700"
            >
              ▶ {next.title}を開始
            </button>
          )
        ) : (
          <>
            <button
              type="button"
              onClick={() => actions.nextInSet(set.id)}
              className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white active:bg-blue-700"
            >
              {nextLabel}
            </button>
            {next && (
              <button
                type="button"
                onClick={() => actions.restInSet(set.id)}
                className="rounded-xl border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
              >
                終了して休む
              </button>
            )}
          </>
        )}
        {next && (
          <button
            type="button"
            onClick={() => actions.skipInSet(set.id)}
            aria-label={`次の「${next.title}」を飛ばす`}
            className="rounded-xl px-3 py-2 text-sm text-zinc-600 dark:text-zinc-400"
          >
            スキップ
          </button>
        )}
      </div>
    </div>
  );
}
