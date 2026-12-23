"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Activity } from "@/lib/domain/activity";
import { addDays } from "@/lib/domain/datetime-local";
import { periodRange } from "@/lib/domain/period";
import {
  type ActivityFilter,
  type SummaryPeriod,
  type SummaryQuery,
  activitiesInRange,
  filterActivities,
  isFilterActive,
  parseSummaryQuery,
  planVsActual,
  summaryQueryToParams,
} from "@/lib/domain/search";
import { summarize } from "@/lib/domain/summary";
import { useAppData } from "@/lib/hooks/use-app-data";
import { useNow } from "@/lib/hooks/use-now";
import { formatDay, formatHm, formatMonth } from "@/lib/format";
import { EditDialog } from "./edit-dialog";
import { PeriodNav } from "./period-nav";
import { RecordList } from "./record-list";
import { SummaryFilter } from "./summary-filter";

const PERIODS: { period: SummaryPeriod; label: string }[] = [
  { period: "day", label: "日" },
  { period: "week", label: "週" },
  { period: "month", label: "月" },
  { period: "all", label: "全期間" },
];
const NEUTRAL = "#94a3b8";
const TITLE_LIMIT = 10;
/** 入力が止まってから URL に書き込むまでの時間（入力中に毎回書き換えない） */
const URL_WRITE_DELAY_MS = 400;

/**
 * 集計画面。期間と絞り込みの条件で記録を絞り、集計と記録の一覧を出す。
 * 条件は URL（?period=month&q=授業 など）に保存され、ブックマークや集計の行からの移動に使える。
 */
export function SummaryView() {
  const { data, actions } = useAppData();
  const now = useNow();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  // 画面の状態の正は手元に持ち、URL には少し遅れて書き込む（日本語入力を邪魔しないため）
  const [query, setQuery] = useState<SummaryQuery>(() => parseSummaryQuery(new URLSearchParams(searchParams.toString())));
  const [showAllTitles, setShowAllTitles] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const qs = summaryQueryToParams(query).toString();
      window.history.replaceState(null, "", qs === "" ? pathname : `${pathname}?${qs}`);
    }, URL_WRITE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query, pathname]);

  if (!now) return null;

  const { period, offset, filter } = query;
  const setFilter = (f: ActivityFilter) => setQuery((q) => ({ ...q, filter: f }));
  const range =
    period === "all"
      ? {
          start: new Date(Math.min(now.getTime(), ...data.activities.map((a) => Date.parse(a.startedAt)))),
          end: addDays(now, 1),
        }
      : periodRange(period, now, offset);
  const filtered = filterActivities(data.activities, data.tags, filter, now);
  const s = summarize(filtered, data.tags, range, now);
  const records = activitiesInRange(filtered, range, now);
  const pva = planVsActual(records);
  const filtering = isFilterActive(filter);

  const label =
    period === "all"
      ? "全期間"
      : period === "day"
        ? `${offset === 0 ? "今日 " : ""}${formatDay(range.start)}`
        : period === "week"
          ? `${formatDay(range.start)}〜${formatDay(addDays(range.end, -1))}`
          : formatMonth(range.start);
  // バーの長さは「記録の合計」に対する割合
  const pct = (ms: number) => (s.totalMs === 0 ? 0 : (ms / s.totalMs) * 100);
  const titles = showAllTitles ? s.byTitle : s.byTitle.slice(0, TITLE_LIMIT);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="集計の単位" className="flex rounded-xl bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
          {PERIODS.map((k) => (
            <button
              key={k.period}
              type="button"
              aria-pressed={period === k.period}
              onClick={() => setQuery((q) => ({ ...q, period: k.period, offset: 0 }))}
              className={`rounded-lg px-3 py-1 ${
                period === k.period ? "bg-white font-bold shadow-sm dark:bg-zinc-950" : "text-zinc-500"
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>
        {period === "all" ? (
          <span className="text-sm font-bold">全期間</span>
        ) : (
          <PeriodNav label={label} offset={offset} onChange={(o) => setQuery((q) => ({ ...q, offset: o }))} />
        )}
      </div>

      <SummaryFilter filter={filter} tags={data.tags} onChange={setFilter} onPreset={setQuery} />

      <dl className="grid grid-cols-2 gap-3">
        <Stat label="記録の合計" value={formatHm(s.totalMs)} note={`${s.activityCount}件`} />
        <Stat
          label="1回あたり"
          value={s.activityCount === 0 ? "—" : formatHm(s.totalMs / s.activityCount)}
          note={filtering ? "絞り込んだ記録の平均" : "平均"}
        />
        <Stat
          label="予定と実際"
          value={pva.plannedMs === 0 ? "—" : `${(pva.actualMs / pva.plannedMs).toFixed(1)}倍`}
          note={pva.count === 0 ? "予定のある記録なし" : `予定 ${formatHm(pva.plannedMs)} → 実際 ${formatHm(pva.actualMs)}`}
          alert={pva.plannedMs > 0 && pva.actualMs > pva.plannedMs * 1.2}
        />
        <Stat
          label="予定超過"
          value={`${s.overruns.length}回`}
          note={s.overruns.length > 0 ? `合計 ${formatHm(s.overrunTotalMs)}` : undefined}
          alert={s.overruns.length > 0}
        />
        <Stat label="実時間（重なりを除く）" value={formatHm(s.coveredMs)} />
        <Stat label="並行作業" value={formatHm(s.totalMs - s.coveredMs)} note="重なっていた時間" />
      </dl>

      {s.activityCount === 0 ? (
        <p className="text-sm text-zinc-500">{filtering ? "条件に合う記録はありません" : "この期間の記録はありません"}</p>
      ) : (
        <>
          <section aria-labelledby="by-tag" className="flex flex-col gap-2">
            <h2 id="by-tag" className="text-sm font-bold text-zinc-500">
              タグ別（子タグは親にも合算・タップで絞り込み）
            </h2>
            <ul className="flex flex-col gap-2">
              {s.byTag.map((row) => (
                <BarRow
                  key={row.tag.id}
                  label={row.tag.name}
                  indent={row.depth}
                  color={row.tag.color}
                  ms={row.totalMs}
                  percent={pct(row.totalMs)}
                  onSelect={() => setFilter({ ...filter, tagIds: [row.tag.id], untaggedOnly: false })}
                  selectLabel={`タグ「${row.tag.name}」で絞り込む`}
                />
              ))}
              {s.untaggedMs > 0 && (
                <BarRow
                  label="タグなし"
                  indent={0}
                  color={NEUTRAL}
                  ms={s.untaggedMs}
                  percent={pct(s.untaggedMs)}
                  muted
                  onSelect={() => setFilter({ ...filter, tagIds: [], untaggedOnly: true })}
                  selectLabel="タグなしの記録で絞り込む"
                />
              )}
            </ul>
          </section>

          <section aria-labelledby="by-title" className="flex flex-col gap-2">
            <h2 id="by-title" className="text-sm font-bold text-zinc-500">
              作業別（タップで絞り込み）
            </h2>
            <ul className="flex flex-col gap-2">
              {titles.map((row) => (
                <BarRow
                  key={row.title}
                  label={row.title}
                  sublabel={`${row.count}回`}
                  indent={0}
                  color="#2563eb"
                  ms={row.totalMs}
                  percent={pct(row.totalMs)}
                  showDot={false}
                  onSelect={() => setFilter({ ...filter, keyword: row.title })}
                  selectLabel={`作業名「${row.title}」で絞り込む`}
                />
              ))}
            </ul>
            {s.byTitle.length > TITLE_LIMIT && (
              <button
                type="button"
                onClick={() => setShowAllTitles((v) => !v)}
                className="self-start text-sm text-blue-600"
              >
                {showAllTitles ? "上位だけ表示" : `すべて表示（${s.byTitle.length}件）`}
              </button>
            )}
          </section>

          <section aria-labelledby="records" className="flex flex-col gap-2">
            <h2 id="records" className="text-sm font-bold text-zinc-500">
              記録（{records.length}件・タップで編集）
            </h2>
            <RecordList activities={records} tags={data.tags} now={now} onEdit={setEditing} />
          </section>
        </>
      )}

      {editing && (
        <EditDialog
          key={editing.id}
          target={{ kind: "edit", activity: editing }}
          tags={data.tags}
          onClose={() => setEditing(null)}
          onSave={(draft) => actions.updateActivity(editing.id, draft)}
          onDelete={() => actions.deleteActivity(editing.id)}
          onSaveAsTemplate={actions.createTemplate}
        />
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  note,
  alert = false,
}: {
  label: string;
  value: string;
  note?: string;
  alert?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-0.5 rounded-2xl border p-3 ${
        alert ? "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40" : "border-zinc-200 dark:border-zinc-800"
      }`}
    >
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className={`text-xl font-bold tabular-nums ${alert ? "text-red-600 dark:text-red-400" : ""}`}>{value}</dd>
      {note && <dd className="text-xs text-zinc-500">{note}</dd>}
    </div>
  );
}

function BarRow({
  label,
  sublabel,
  indent,
  color,
  ms,
  percent,
  muted = false,
  showDot = true,
  onSelect,
  selectLabel,
}: {
  label: string;
  sublabel?: string;
  indent: number;
  color: string;
  ms: number;
  percent: number;
  muted?: boolean;
  showDot?: boolean;
  /** タップしたとき（この行で絞り込む） */
  onSelect?: () => void;
  /** 読み上げ用の名前（例：「タグ「授業」で絞り込む」） */
  selectLabel?: string;
}) {
  return (
    <li style={{ paddingLeft: `${indent * 1.25}rem` }}>
      <button
        type="button"
        onClick={onSelect}
        disabled={!onSelect}
        aria-label={onSelect ? (selectLabel ?? `「${label}」で絞り込む`) : undefined}
        className="flex w-full flex-col gap-1 rounded-lg text-left active:bg-zinc-100 disabled:active:bg-transparent dark:active:bg-zinc-800"
      >
        <div className="flex w-full items-baseline justify-between gap-2 text-sm">
          <span className={`flex min-w-0 items-center gap-1.5 ${muted ? "text-zinc-500" : ""}`}>
            {indent > 0 && <span className="text-zinc-400">└</span>}
            {showDot && <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
            <span className="truncate">{label}</span>
            {sublabel && <span className="shrink-0 text-xs text-zinc-500">{sublabel}</span>}
          </span>
          <span className="shrink-0 tabular-nums">
            {formatHm(ms)}
            <span className="ml-1.5 inline-block w-10 text-right text-xs text-zinc-500">{Math.round(percent)}%</span>
          </span>
        </div>
        <div className="h-2 w-full rounded-r bg-zinc-100 dark:bg-zinc-800" aria-hidden>
          <div className="h-full rounded-r" style={{ width: `${Math.min(100, percent)}%`, backgroundColor: color }} />
        </div>
      </button>
    </li>
  );
}
