"use client";

import { useState } from "react";
import { type Activity, toTimed } from "@/lib/domain/activity";
import { startOfLocalDay } from "@/lib/domain/datetime-local";
import type { Tag } from "@/lib/domain/tag";
import { elapsedMs, formatDuration, overrunMs } from "@/lib/domain/time";
import { formatClock, formatDay, formatHm } from "@/lib/format";
import { TagChips } from "./tag-chips";

const PAGE = 50;

/** 絞り込んだ記録の一覧。開始日ごとにまとめ、タップで編集する */
export function RecordList({
  activities,
  tags,
  now,
  onEdit,
}: {
  /** 開始の新しい順 */
  activities: readonly Activity[];
  tags: readonly Tag[];
  now: Date;
  onEdit: (activity: Activity) => void;
}) {
  const [limit, setLimit] = useState(PAGE);
  const shown = activities.slice(0, limit);

  const groups: { day: Date; items: Activity[]; totalMs: number }[] = [];
  for (const a of shown) {
    const day = startOfLocalDay(new Date(a.startedAt));
    const last = groups.at(-1);
    const ms = elapsedMs(toTimed(a), now);
    if (last && last.day.getTime() === day.getTime()) {
      last.items.push(a);
      last.totalMs += ms;
    } else {
      groups.push({ day, items: [a], totalMs: ms });
    }
  }

  if (activities.length === 0) return <p className="text-sm text-zinc-500">条件に合う記録はありません</p>;

  return (
    <div className="flex flex-col gap-3">
      {groups.map((g) => (
        <section key={g.day.getTime()} aria-label={formatDay(g.day)}>
          <h3 className="flex justify-between border-b border-zinc-200 pb-1 text-xs font-bold text-zinc-500 dark:border-zinc-800">
            <span>{formatDay(g.day)}</span>
            <span className="tabular-nums">
              {g.items.length}件・{formatHm(g.totalMs)}
            </span>
          </h3>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
            {g.items.map((a) => {
              const timed = toTimed(a);
              const over = overrunMs(timed, now);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => onEdit(a)}
                    aria-label={`「${a.title}」を編集`}
                    className="flex w-full items-center justify-between gap-3 py-2 text-left active:bg-zinc-100 dark:active:bg-zinc-800"
                  >
                    <div className="min-w-0">
                      <p className="truncate">{a.title}</p>
                      <p className="text-xs text-zinc-500">
                        {formatClock(a.startedAt)} – {a.endedAt ? formatClock(a.endedAt) : "実行中"}
                        {a.plannedMin !== null && `・予定 ${formatHm(a.plannedMin * 60_000)}`}
                      </p>
                      <div className="mt-1">
                        <TagChips tags={tags} tagIds={a.tagIds} />
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono tabular-nums">{formatDuration(elapsedMs(timed, now))}</p>
                      {over > 0 && (
                        <p className="font-mono text-xs text-red-600 tabular-nums dark:text-red-400">+{formatDuration(over)}</p>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {activities.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="self-start text-sm text-blue-600">
          さらに表示（残り {activities.length - limit}件）
        </button>
      )}
    </div>
  );
}
