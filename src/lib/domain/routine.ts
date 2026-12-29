import { type Activity, startActivity, stopActivity } from "./activity";
import { type Template, templateToStartInput } from "./template";

/** セットの進み具合。null なら実行していない */
export type RoutineRun = {
  /** 次に開始する手順の位置（0 始まり） */
  nextStep: number;
  /** 今の手順で開始した作業。null なら「終了して休む」で次を待っている */
  currentActivityId: string | null;
  startedAt: string;
};

/** セット：テンプレートを決まった順番に並べたもの。並び順は配列の順 */
export type RoutineSet = {
  id: string;
  title: string;
  /** 手順（テンプレートの ID）。同じテンプレートを何度入れてもよい */
  templateIds: string[];
  run: RoutineRun | null;
};

export type RoutineSetInput = { title: string; templateIds: string[] };

export const MAX_SET_TITLE_LENGTH = 50;
export const MAX_SET_STEPS = 30;

/** セットを扱う操作に必要なデータ */
export type RoutineData = {
  activities: Activity[];
  templates: Template[];
  sets: RoutineSet[];
};

export type SetValidationResult = { ok: true; value: RoutineSetInput } | { ok: false; error: string };

export function validateSetInput(input: RoutineSetInput, templates: readonly Template[]): SetValidationResult {
  const title = input.title.trim();
  if (title === "") return { ok: false, error: "セットの名前を入力してください" };
  if (title.length > MAX_SET_TITLE_LENGTH) {
    return { ok: false, error: `セットの名前は${MAX_SET_TITLE_LENGTH}文字以内にしてください` };
  }
  const known = new Set(templates.map((t) => t.id));
  const templateIds = input.templateIds.filter((id) => known.has(id));
  if (templateIds.length === 0) return { ok: false, error: "テンプレートを1つ以上追加してください" };
  if (templateIds.length > MAX_SET_STEPS) {
    return { ok: false, error: `セットに入れられるのは${MAX_SET_STEPS}個までです` };
  }
  return { ok: true, value: { title, templateIds } };
}

export function createSet(
  sets: readonly RoutineSet[],
  templates: readonly Template[],
  input: RoutineSetInput,
  id: string,
): RoutineSet[] {
  const r = validateSetInput(input, templates);
  if (!r.ok) throw new Error(r.error);
  return [...sets, { id, ...r.value, run: null }];
}

/** セットを編集する。実行中なら、次の手順の位置を新しい長さに収める */
export function updateSet(
  sets: readonly RoutineSet[],
  templates: readonly Template[],
  id: string,
  input: RoutineSetInput,
): RoutineSet[] {
  if (!sets.some((s) => s.id === id)) throw new Error("セットが見つかりません");
  const r = validateSetInput(input, templates);
  if (!r.ok) throw new Error(r.error);
  return sets.map((s) => {
    if (s.id !== id) return s;
    const run = s.run && { ...s.run, nextStep: Math.min(s.run.nextStep, r.value.templateIds.length) };
    return { ...s, ...r.value, run };
  });
}

export function deleteSet(sets: readonly RoutineSet[], id: string): RoutineSet[] {
  return sets.filter((s) => s.id !== id);
}

export function moveSet(sets: readonly RoutineSet[], id: string, delta: number): RoutineSet[] {
  const from = sets.findIndex((s) => s.id === id);
  if (from === -1) return [...sets];
  const to = Math.max(0, Math.min(sets.length - 1, from + delta));
  const next = [...sets];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** テンプレートを消したとき、セットの手順からも外す（実行中の位置もずらす） */
export function removeTemplateFromSets(sets: readonly RoutineSet[], templateId: string): RoutineSet[] {
  return sets.map((s) => {
    if (!s.templateIds.includes(templateId)) return s;
    const removedBefore = s.run ? s.templateIds.slice(0, s.run.nextStep).filter((id) => id === templateId).length : 0;
    const templateIds = s.templateIds.filter((id) => id !== templateId);
    const run = s.run && { ...s.run, nextStep: s.run.nextStep - removedBefore };
    return { ...s, templateIds, run };
  });
}

// ---- 進み具合 ----

export type RoutineProgress = {
  set: RoutineSet;
  /** 今の手順の作業（実行中のときだけ） */
  current: Activity | null;
  /** 今の手順の位置（0 始まり）。休んでいるときは直前に終えた手順 */
  currentStep: number | null;
  /** 次に開始する手順のテンプレート（もうなければ null） */
  next: Template | null;
  nextStep: number;
  total: number;
};

/**
 * 実行中のセットの進み具合。今の作業がほかの画面で終了・削除されていたら「休んでいる」扱いにする。
 * テンプレートが消えた手順は飛ばして次を探す。
 */
export function routineProgress(data: RoutineData, set: RoutineSet): RoutineProgress | null {
  if (!set.run) return null;
  const currentRaw = set.run.currentActivityId
    ? (data.activities.find((a) => a.id === set.run!.currentActivityId) ?? null)
    : null;
  const current = currentRaw && currentRaw.endedAt === null ? currentRaw : null;
  const nextStep = findNextStep(set, data.templates, set.run.nextStep);
  return {
    set,
    current,
    currentStep: set.run.nextStep > 0 ? set.run.nextStep - 1 : null,
    next: nextStep === null ? null : templateAt(set, data.templates, nextStep),
    nextStep: nextStep ?? set.templateIds.length,
    total: set.templateIds.length,
  };
}

function templateAt(set: RoutineSet, templates: readonly Template[], step: number): Template | null {
  const id = set.templateIds[step];
  return templates.find((t) => t.id === id) ?? null;
}

function findNextStep(set: RoutineSet, templates: readonly Template[], from: number): number | null {
  for (let i = from; i < set.templateIds.length; i++) {
    if (templateAt(set, templates, i)) return i;
  }
  return null;
}

function replaceSet(sets: readonly RoutineSet[], set: RoutineSet): RoutineSet[] {
  return sets.map((s) => (s.id === set.id ? set : s));
}

function findSet(data: RoutineData, setId: string): RoutineSet {
  const set = data.sets.find((s) => s.id === setId);
  if (!set) throw new Error("セットが見つかりません");
  return set;
}

/** 手順 step のテンプレートで作業を開始し、進み具合を1つ進める。手順がもうなければセットを終える */
function startStep(data: RoutineData, set: RoutineSet, from: number, now: Date, activityId: string): RoutineData {
  const step = findNextStep(set, data.templates, from);
  if (step === null) {
    return { ...data, sets: replaceSet(data.sets, { ...set, run: null }) };
  }
  const template = templateAt(set, data.templates, step)!;
  const activities = startActivity(data.activities, templateToStartInput(template), now, activityId);
  const run: RoutineRun = {
    nextStep: step + 1,
    currentActivityId: activityId,
    startedAt: set.run?.startedAt ?? now.toISOString(),
  };
  return { ...data, activities, sets: replaceSet(data.sets, { ...set, run }) };
}

/** セットを始める（最初の手順の作業を開始する） */
export function startSet(data: RoutineData, setId: string, now: Date, activityId: string): RoutineData {
  const set = findSet(data, setId);
  if (set.run) throw new Error("このセットはすでに実行中です");
  if (findNextStep(set, data.templates, 0) === null) throw new Error("セットに使えるテンプレートがありません");
  return startStep(data, { ...set, run: null }, 0, now, activityId);
}

/**
 * 今の作業を終了する。
 * - startNext: true（次へ）… すぐ次の手順を開始する。最後の手順ならセットを終える
 * - startNext: false（終了して休む）… 次の手順は待たせておく。最後の手順ならセットを終える
 */
export function advanceSet(
  data: RoutineData,
  setId: string,
  now: Date,
  activityId: string,
  { startNext }: { startNext: boolean },
): RoutineData {
  const set = findSet(data, setId);
  if (!set.run) throw new Error("このセットは実行していません");
  const activities = set.run.currentActivityId
    ? stopActivity(data.activities, set.run.currentActivityId, now)
    : data.activities;
  const stopped: RoutineData = { ...data, activities };
  const hasNext = findNextStep(set, data.templates, set.run.nextStep) !== null;
  if (!hasNext) return { ...stopped, sets: replaceSet(data.sets, { ...set, run: null }) };
  if (startNext) return startStep(stopped, set, set.run.nextStep, now, activityId);
  const run = { ...set.run, currentActivityId: null };
  return { ...stopped, sets: replaceSet(data.sets, { ...set, run }) };
}

/** 次の手順を飛ばす（今の作業はそのまま）。飛ばして手順がなくなればセットを終える */
export function skipStep(data: RoutineData, setId: string): RoutineData {
  const set = findSet(data, setId);
  if (!set.run) throw new Error("このセットは実行していません");
  const step = findNextStep(set, data.templates, set.run.nextStep);
  const after = step === null ? null : findNextStep(set, data.templates, step + 1);
  if (after === null && set.run.currentActivityId === null) {
    return { ...data, sets: replaceSet(data.sets, { ...set, run: null }) };
  }
  const run = { ...set.run, nextStep: after ?? set.templateIds.length };
  return { ...data, sets: replaceSet(data.sets, { ...set, run }) };
}

/** セットをやめる（今の作業は続ける） */
export function stopSet(data: RoutineData, setId: string): RoutineData {
  const set = findSet(data, setId);
  return { ...data, sets: replaceSet(data.sets, { ...set, run: null }) };
}

export function parseSets(raw: unknown): RoutineSet[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is Record<string, unknown> => typeof v === "object" && v !== null)
    .filter((s) => typeof s.id === "string" && typeof s.title === "string" && Array.isArray(s.templateIds))
    .map((s) => {
      const r = s.run as Record<string, unknown> | null | undefined;
      const run: RoutineRun | null =
        r && typeof r === "object" && typeof r.nextStep === "number" && typeof r.startedAt === "string"
          ? {
              nextStep: r.nextStep,
              currentActivityId: typeof r.currentActivityId === "string" ? r.currentActivityId : null,
              startedAt: r.startedAt,
            }
          : null;
      return {
        id: s.id as string,
        title: s.title as string,
        templateIds: (s.templateIds as unknown[]).filter((x): x is string => typeof x === "string"),
        run,
      };
    });
}
