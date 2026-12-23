import { type Activity, toTimed } from "./activity";
import { type Range, clip } from "./period";
import { type Tag, descendantIds } from "./tag";

/** 予定時間との比べ方 */
export type PlanCondition =
  | "any"
  | "over" // 予定を超過した（実行中で超過中も含む）
  | "doubled" // 予定の2倍以上かかった（予定なしなら3時間以上）＝止め忘れの候補
  | "under" // 予定より早く終わった
  | "running"; // 実行中

export type ActivityFilter = {
  /** 作業名の一部（表記の揺れは無視する） */
  keyword: string;
  /** いずれかのタグ（子タグを含む）が付いている */
  tagIds: string[];
  plan: PlanCondition;
  /** かかった時間がこの分数以上 */
  minMin: number | null;
  /** タグが1つも付いていない */
  untaggedOnly: boolean;
};

export const EMPTY_FILTER: ActivityFilter = { keyword: "", tagIds: [], plan: "any", minMin: null, untaggedOnly: false };

/** 予定なしの記録を「止め忘れの候補」とみなす長さ（分） */
export const LONG_WITHOUT_PLAN_MIN = 180;

/**
 * 検索用に文字列をそろえる：全角・半角（NFKC）、大文字・小文字、カタカナ→ひらがな、空白を除く。
 * 「APEX」と「apex」、「ピアノ」と「ぴあの」、「ＳＨＲ」と「shr」が同じに扱われる。
 * 漢字と読みは結び付けない（「ふろ」で「お風呂」は見つからない）。
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, "");
}

/** かかった時間（分）。実行中なら now まで */
export function durationMin(a: Activity, now: Date): number {
  const t = toTimed(a);
  return ((t.endedAt ?? now).getTime() - t.startedAt.getTime()) / 60_000;
}

function matchesPlan(a: Activity, cond: PlanCondition, now: Date): boolean {
  const minutes = durationMin(a, now);
  switch (cond) {
    case "any":
      return true;
    case "running":
      return a.endedAt === null;
    case "over":
      return a.plannedMin !== null && minutes > a.plannedMin;
    case "under":
      return a.endedAt !== null && a.plannedMin !== null && minutes < a.plannedMin;
    case "doubled":
      return a.plannedMin === null ? minutes >= LONG_WITHOUT_PLAN_MIN : minutes >= a.plannedMin * 2;
  }
}

export function isFilterActive(f: ActivityFilter): boolean {
  return countConditions(f) > 0;
}

export function countConditions(f: ActivityFilter): number {
  return (
    (f.keyword.trim() !== "" ? 1 : 0) +
    (f.tagIds.length > 0 ? 1 : 0) +
    (f.plan !== "any" ? 1 : 0) +
    (f.minMin !== null ? 1 : 0) +
    (f.untaggedOnly ? 1 : 0)
  );
}

/** 条件に合う記録だけを返す（順番は変えない） */
export function filterActivities(
  activities: readonly Activity[],
  tags: readonly Tag[],
  f: ActivityFilter,
  now: Date,
): Activity[] {
  if (!isFilterActive(f)) return [...activities];
  const keyword = normalizeForSearch(f.keyword);
  const known = new Set(tags.map((t) => t.id));
  // 選んだタグと、その子孫のどれかが付いていればよい
  const wanted = new Set(f.tagIds.flatMap((id) => [id, ...descendantIds(tags, id)]));
  return activities.filter((a) => {
    if (keyword !== "" && !normalizeForSearch(a.title).includes(keyword)) return false;
    if (wanted.size > 0 && !a.tagIds.some((id) => wanted.has(id))) return false;
    if (f.untaggedOnly && a.tagIds.some((id) => known.has(id))) return false;
    if (f.minMin !== null && durationMin(a, now) < f.minMin) return false;
    return matchesPlan(a, f.plan, now);
  });
}

/** 期間に一部でもかかる記録を、開始の新しい順に返す */
export function activitiesInRange(activities: readonly Activity[], range: Range, now: Date): Activity[] {
  return activities
    .filter((a) => {
      const t = toTimed(a);
      return clip(t.startedAt, t.endedAt ?? now, range) !== null;
    })
    .sort((x, y) => y.startedAt.localeCompare(x.startedAt));
}

export type PlanVsActual = {
  /** 予定時間がある終了済みの記録の数 */
  count: number;
  plannedMs: number;
  actualMs: number;
};

/** 予定と実際の比較（予定時間がある終了済みの記録だけ。期間で切り取らず、記録の長さそのもので比べる） */
export function planVsActual(activities: readonly Activity[]): PlanVsActual {
  const target = activities.filter((a) => a.endedAt !== null && a.plannedMin !== null);
  return {
    count: target.length,
    plannedMs: target.reduce((s, a) => s + a.plannedMin! * 60_000, 0),
    actualMs: target.reduce((s, a) => s + (Date.parse(a.endedAt!) - Date.parse(a.startedAt)), 0),
  };
}

// ---- URL との相互変換（集計画面の状態をブックマーク・共有できるように） ----

export type SummaryPeriod = "day" | "week" | "month" | "all";

export type SummaryQuery = {
  period: SummaryPeriod;
  /** 0 = 今日・今週・今月、負 = 過去 */
  offset: number;
  filter: ActivityFilter;
};

export const DEFAULT_SUMMARY_QUERY: SummaryQuery = { period: "day", offset: 0, filter: EMPTY_FILTER };

const PERIODS: readonly SummaryPeriod[] = ["day", "week", "month", "all"];
const PLANS: readonly PlanCondition[] = ["any", "over", "doubled", "under", "running"];

export function parseSummaryQuery(params: URLSearchParams): SummaryQuery {
  const period = PERIODS.find((p) => p === params.get("period")) ?? DEFAULT_SUMMARY_QUERY.period;
  const offsetRaw = Number(params.get("offset") ?? "0");
  const offset = period !== "all" && Number.isInteger(offsetRaw) && offsetRaw <= 0 ? offsetRaw : 0;
  const minRaw = params.get("min");
  const minMin = minRaw !== null && /^\d+$/.test(minRaw) ? Number(minRaw) : null;
  return {
    period,
    offset,
    filter: {
      keyword: (params.get("q") ?? "").slice(0, 100),
      tagIds: (params.get("tags") ?? "").split(",").filter((s) => s !== "").slice(0, 20),
      plan: PLANS.find((p) => p === params.get("plan")) ?? "any",
      minMin,
      untaggedOnly: params.get("untagged") === "1",
    },
  };
}

/** 既定値と同じ項目は書かない（URL を短く保つ） */
export function summaryQueryToParams(q: SummaryQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (q.period !== "day") p.set("period", q.period);
  if (q.period !== "all" && q.offset !== 0) p.set("offset", String(q.offset));
  if (q.filter.keyword.trim() !== "") p.set("q", q.filter.keyword);
  if (q.filter.tagIds.length > 0) p.set("tags", q.filter.tagIds.join(","));
  if (q.filter.plan !== "any") p.set("plan", q.filter.plan);
  if (q.filter.minMin !== null) p.set("min", String(q.filter.minMin));
  if (q.filter.untaggedOnly) p.set("untagged", "1");
  return p;
}

/** よく使う見直しの条件（ワンタップで呼び出す） */
export const REVIEW_PRESETS: { id: string; label: string; description: string; query: SummaryQuery }[] = [
  {
    id: "forgot",
    label: "止め忘れの候補",
    description: "予定の2倍以上かかった記録（予定なしなら3時間以上）",
    query: { period: "all", offset: 0, filter: { ...EMPTY_FILTER, plan: "doubled" } },
  },
  {
    id: "untagged",
    label: "タグなし",
    description: "タグが1つも付いていない記録",
    query: { period: "all", offset: 0, filter: { ...EMPTY_FILTER, untaggedOnly: true } },
  },
  {
    id: "over-month",
    label: "今月の超過",
    description: "今月、予定時間を超えた記録",
    query: { period: "month", offset: 0, filter: { ...EMPTY_FILTER, plan: "over" } },
  },
];
