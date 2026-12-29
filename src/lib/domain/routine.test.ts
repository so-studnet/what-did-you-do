import { describe, expect, it } from "vitest";
import {
  type RoutineData,
  type RoutineSet,
  advanceSet,
  createSet,
  moveSet,
  parseSets,
  removeTemplateFromSets,
  routineProgress,
  skipStep,
  startSet,
  stopSet,
  updateSet,
  validateSetInput,
} from "./routine";
import type { Template } from "./template";

const tpl = (id: string, title: string, plannedMin: number): Template => ({ id, title, plannedMin, tagIds: [`tag-${id}`] });
const templates = [tpl("go", "登校", 80), tpl("class", "授業", 90), tpl("lunch", "昼休み", 60), tpl("home", "帰宅", 100)];
const school: RoutineSet = { id: "s", title: "学校の日", templateIds: ["go", "class", "class", "lunch", "class", "home"], run: null };
const base: RoutineData = { activities: [], templates, sets: [school] };
const t = (hhmm: string) => new Date(`2026-12-29T${hhmm}:00+09:00`);
const titles = (d: RoutineData) => d.activities.map((a) => `${a.title}${a.endedAt ? "" : "*"}`);
const progress = (d: RoutineData) => routineProgress(d, d.sets[0])!;

describe("validateSetInput / createSet / updateSet", () => {
  it("名前の空白を取り除き、存在しないテンプレートは外す", () => {
    expect(validateSetInput({ title: " 学校 ", templateIds: ["go", "none", "class"] }, templates)).toEqual({
      ok: true,
      value: { title: "学校", templateIds: ["go", "class"] },
    });
  });
  it.each([
    ["名前が空", { title: " ", templateIds: ["go"] }],
    ["手順がない", { title: "x", templateIds: [] }],
    ["使えるテンプレートがない", { title: "x", templateIds: ["none"] }],
    ["手順が多すぎる", { title: "x", templateIds: Array(31).fill("go") }],
  ])("%s はエラー", (_, input) => {
    expect(validateSetInput(input, templates).ok).toBe(false);
  });
  it("作成すると実行していない状態で追加される", () => {
    expect(createSet([], templates, { title: "夜", templateIds: ["home"] }, "n")).toEqual([
      { id: "n", title: "夜", templateIds: ["home"], run: null },
    ]);
  });
  it("実行中に手順を減らすと、次の位置を新しい長さに収める", () => {
    const running = { ...school, run: { nextStep: 5, currentActivityId: "a", startedAt: "x" } };
    const next = updateSet([running], templates, "s", { title: "学校の日", templateIds: ["go", "class"] });
    expect(next[0].run?.nextStep).toBe(2);
  });
});

describe("学校の日を最後まで進める", () => {
  it("開始 → 次へ → 終了して休む → 次を開始 → … → 最後の次へでセットを終える", () => {
    let d = startSet(base, "s", t("07:40"), "a1");
    expect(titles(d)).toEqual(["登校*"]);
    expect(d.activities[0]).toMatchObject({ plannedMin: 80, tagIds: ["tag-go"] });
    expect(progress(d)).toMatchObject({ currentStep: 0, nextStep: 1, total: 6 });
    expect(progress(d).current?.id).toBe("a1");
    expect(progress(d).next?.title).toBe("授業");

    // 次へ：登校を終了して授業を開始
    d = advanceSet(d, "s", t("09:15"), "a2", { startNext: true });
    expect(titles(d)).toEqual(["登校", "授業*"]);
    expect(d.activities[0].endedAt).toBe(t("09:15").toISOString());

    // 終了して休む：授業を終了し、次の授業は待たせる
    d = advanceSet(d, "s", t("10:45"), "unused", { startNext: false });
    expect(titles(d)).toEqual(["登校", "授業"]);
    expect(progress(d)).toMatchObject({ current: null, nextStep: 2 });
    expect(progress(d).next?.title).toBe("授業");

    // 休み明け：次の手順を開始（休んでいるときの「次へ」）
    d = advanceSet(d, "s", t("11:00"), "a3", { startNext: true });
    expect(titles(d)).toEqual(["登校", "授業", "授業*"]);
    // 休み中の「次へ」は、終了する作業がないので記録を増やすだけ
    expect(d.activities[1].endedAt).toBe(t("10:45").toISOString());

    d = advanceSet(d, "s", t("12:30"), "a4", { startNext: true }); // 昼休み
    d = advanceSet(d, "s", t("13:30"), "a5", { startNext: true }); // 授業
    d = advanceSet(d, "s", t("15:00"), "a6", { startNext: true }); // 帰宅
    expect(titles(d)).toEqual(["登校", "授業", "授業", "昼休み", "授業", "帰宅*"]);
    expect(progress(d).next).toBeNull();

    // 最後の手順で次へ → 帰宅を終了してセットを終える
    d = advanceSet(d, "s", t("16:40"), "unused", { startNext: true });
    expect(titles(d)).toEqual(["登校", "授業", "授業", "昼休み", "授業", "帰宅"]);
    expect(d.sets[0].run).toBeNull();
  });

  it("実行中のセットはもう一度開始できない", () => {
    const d = startSet(base, "s", t("07:40"), "a1");
    expect(() => startSet(d, "s", t("07:41"), "a2")).toThrow();
  });
});

describe("スキップ・やめる・ほかの画面での終了", () => {
  it("スキップは次の手順を飛ばす（今の作業は続く）", () => {
    let d = startSet(base, "s", t("07:40"), "a1");
    d = skipStep(d, "s");
    expect(titles(d)).toEqual(["登校*"]);
    expect(progress(d).nextStep).toBe(2);
    d = advanceSet(d, "s", t("09:15"), "a2", { startNext: true });
    expect(progress(d).currentStep).toBe(2);
  });
  it("休んでいるとき、残りをすべて飛ばすとセットを終える", () => {
    const one: RoutineSet = { id: "s", title: "x", templateIds: ["go", "home"], run: null };
    let d: RoutineData = { ...base, sets: [one] };
    d = startSet(d, "s", t("07:40"), "a1");
    d = advanceSet(d, "s", t("09:00"), "x", { startNext: false });
    d = skipStep(d, "s");
    expect(d.sets[0].run).toBeNull();
  });
  it("やめると、今の作業は続けたままセットだけ終える", () => {
    let d = startSet(base, "s", t("07:40"), "a1");
    d = stopSet(d, "s");
    expect(d.sets[0].run).toBeNull();
    expect(titles(d)).toEqual(["登校*"]);
  });
  it("今の作業をカードの「終了」で止めていたら、休んでいる扱いになる", () => {
    let d = startSet(base, "s", t("07:40"), "a1");
    d = { ...d, activities: d.activities.map((a) => ({ ...a, endedAt: t("09:00").toISOString() })) };
    expect(progress(d).current).toBeNull();
    d = advanceSet(d, "s", t("09:15"), "a2", { startNext: true });
    expect(titles(d)).toEqual(["登校", "授業*"]);
    expect(d.activities[0].endedAt).toBe(t("09:00").toISOString()); // 終了時刻は変わらない
  });
});

describe("テンプレートの削除・並べ替え・読み込み", () => {
  it("消したテンプレートを手順から外し、実行中の位置をずらす", () => {
    const running = { ...school, run: { nextStep: 3, currentActivityId: "a", startedAt: "x" } };
    const [after] = removeTemplateFromSets([running], "class");
    expect(after.templateIds).toEqual(["go", "lunch", "home"]);
    expect(after.run?.nextStep).toBe(1); // 次は昼休み
  });
  it("手順のテンプレートがほかで消えていたら、飛ばして次を探す", () => {
    const d: RoutineData = { ...base, templates: templates.filter((x) => x.id !== "go") };
    const started = startSet(d, "s", t("07:40"), "a1");
    expect(titles(started)).toEqual(["授業*"]);
  });
  it("並べ替え", () => {
    const sets = [school, { ...school, id: "n" }];
    expect(moveSet(sets, "n", -1).map((s) => s.id)).toEqual(["n", "s"]);
  });
  it("parseSets は壊れた要素を捨て、壊れた進み具合は「実行していない」にする", () => {
    expect(parseSets([school, { id: 1 }, { ...school, id: "b", run: { nextStep: "x" } }, null])).toEqual([
      school,
      { ...school, id: "b", run: null },
    ]);
  });
});
