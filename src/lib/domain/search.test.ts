import { describe, expect, it } from "vitest";
import type { Activity } from "./activity";
import {
  DEFAULT_SUMMARY_QUERY,
  EMPTY_FILTER,
  REVIEW_PRESETS,
  activitiesInRange,
  countConditions,
  filterActivities,
  normalizeForSearch,
  parseSummaryQuery,
  planVsActual,
  summaryQueryToParams,
} from "./search";
import type { Tag } from "./tag";

const NOW = new Date("2026-12-23T12:00:00Z");
const c = "#000";
const tags: Tag[] = [
  { id: "school", name: "学校", parentId: null, color: c },
  { id: "class", name: "授業", parentId: "school", color: c },
  { id: "fun", name: "娯楽", parentId: null, color: c },
  { id: "game", name: "ゲーム", parentId: "fun", color: c },
];
const act = (id: string, title: string, startH: number, minutes: number | null, plannedMin: number | null, tagIds: string[] = []): Activity => {
  const start = new Date(NOW.getTime() - startH * 3600_000);
  return {
    id,
    title,
    startedAt: start.toISOString(),
    endedAt: minutes === null ? null : new Date(start.getTime() + minutes * 60_000).toISOString(),
    plannedMin,
    tagIds,
  };
};
const list = [
  act("a", "授業", 10, 95, 90, ["class"]), // 超過
  act("b", "APEX", 8, 60, 45, ["game"]), // 超過
  act("c", "お風呂", 30, 1429, null), // 予定なしで23.8時間 → 止め忘れの候補
  act("d", "ＳＨＲ", 6, 20, 30), // 早く終わった・タグなし
  act("e", "動画視聴", 3, 130, 60, ["deleted-tag"]), // 2倍以上・不明なタグだけ
  act("f", "読書", 1, null, 30), // 実行中（60分経過＝超過中）
];
const ids = (xs: Activity[]) => xs.map((x) => x.id);

describe("normalizeForSearch", () => {
  it("大文字小文字・全角半角・カタカナひらがな・空白の違いをなくす", () => {
    expect(normalizeForSearch("APEX")).toBe(normalizeForSearch("apex"));
    expect(normalizeForSearch("ＳＨＲ")).toBe("shr");
    expect(normalizeForSearch("ピアノ")).toBe(normalizeForSearch("ぴあの"));
    expect(normalizeForSearch("claude　アイデア")).toBe("claudeあいであ");
  });
});

describe("filterActivities", () => {
  const f = (patch: Partial<typeof EMPTY_FILTER>) => ids(filterActivities(list, tags, { ...EMPTY_FILTER, ...patch }, NOW));
  it("条件がなければすべて", () => {
    expect(f({})).toEqual(["a", "b", "c", "d", "e", "f"]);
  });
  it("キーワードは表記の揺れを無視した部分一致", () => {
    expect(f({ keyword: "apex" })).toEqual(["b"]);
    expect(f({ keyword: "風呂" })).toEqual(["c"]);
    // 漢字と読みは結び付けられない（「ふろ」では「お風呂」は見つからない）
    expect(f({ keyword: "ふろ" })).toEqual([]);
    expect(f({ keyword: "shr" })).toEqual(["d"]);
    expect(f({ keyword: "  " })).toEqual(["a", "b", "c", "d", "e", "f"]);
  });
  it("親タグを選ぶと子タグの記録も含む。複数のタグはどれか1つ", () => {
    expect(f({ tagIds: ["school"] })).toEqual(["a"]);
    expect(f({ tagIds: ["school", "fun"] })).toEqual(["a", "b"]);
  });
  it("タグなしだけ（存在しないタグだけが付いた記録もタグなし扱い）", () => {
    expect(f({ untaggedOnly: true })).toEqual(["c", "d", "e", "f"]);
  });
  it("予定との比較", () => {
    expect(f({ plan: "over" })).toEqual(["a", "b", "e", "f"]);
    expect(f({ plan: "under" })).toEqual(["d"]);
    expect(f({ plan: "running" })).toEqual(["f"]);
    // 実行中でも、すでに予定の2倍に達していれば候補（読書：予定30分・60分経過）
    expect(f({ plan: "doubled" })).toEqual(["c", "e", "f"]);
  });
  it("長さ（分以上）と、条件の組み合わせ", () => {
    expect(f({ minMin: 120 })).toEqual(["c", "e"]);
    expect(f({ minMin: 120, untaggedOnly: true, keyword: "動画" })).toEqual(["e"]);
  });
  it("条件の数", () => {
    expect(countConditions(EMPTY_FILTER)).toBe(0);
    expect(countConditions({ ...EMPTY_FILTER, keyword: "x", tagIds: ["a"], plan: "over", minMin: 10, untaggedOnly: true })).toBe(5);
  });
});

describe("activitiesInRange / planVsActual", () => {
  it("期間にかかる記録を新しい順に返す（実行中は今まで）", () => {
    const range = { start: new Date(NOW.getTime() - 9 * 3600_000), end: NOW };
    // 授業（10時間前〜8.4時間前）とお風呂（30時間前〜6.2時間前）も期間にかかる
    expect(ids(activitiesInRange(list, range, NOW))).toEqual(["f", "e", "d", "b", "a", "c"]);
    const narrow = { start: new Date(NOW.getTime() - 2 * 3600_000), end: NOW };
    expect(ids(activitiesInRange(list, narrow, NOW))).toEqual(["f", "e"]);
  });
  it("予定と実際は、予定のある終了済みの記録だけで比べる", () => {
    expect(planVsActual(list)).toEqual({
      count: 4,
      plannedMs: (90 + 45 + 30 + 60) * 60_000,
      actualMs: (95 + 60 + 20 + 130) * 60_000,
    });
  });
});

describe("URL との相互変換", () => {
  it("既定値は空、往復で元に戻る", () => {
    expect(summaryQueryToParams(DEFAULT_SUMMARY_QUERY).toString()).toBe("");
    const q = {
      period: "month" as const,
      offset: -2,
      filter: { keyword: "授業", tagIds: ["school", "fun"], plan: "over" as const, minMin: 30, untaggedOnly: true },
    };
    expect(parseSummaryQuery(summaryQueryToParams(q))).toEqual(q);
  });
  it("おかしな値は既定値にする", () => {
    const q = parseSummaryQuery(new URLSearchParams("period=year&offset=3&plan=x&min=-5&untagged=yes"));
    expect(q).toEqual(DEFAULT_SUMMARY_QUERY);
  });
  it("全期間では offset を使わない", () => {
    expect(parseSummaryQuery(new URLSearchParams("period=all&offset=-3")).offset).toBe(0);
    expect(summaryQueryToParams({ ...DEFAULT_SUMMARY_QUERY, period: "all", offset: -3 }).toString()).toBe("period=all");
  });
  it("見直しの条件はどれも URL にできる", () => {
    for (const p of REVIEW_PRESETS) {
      expect(parseSummaryQuery(summaryQueryToParams(p.query))).toEqual(p.query);
    }
  });
});
