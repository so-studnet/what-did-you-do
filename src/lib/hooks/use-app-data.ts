"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  type ActivityDraft,
  type StartInput,
  addActivity,
  deleteActivity,
  extendActivity,
  startActivity,
  stopActivityAtPlanned,
  stopActivity,
  updateActivity,
} from "@/lib/domain/activity";
import { type AppData, deleteTagEverywhere, deleteTemplateEverywhere } from "@/lib/domain/app-data";
import {
  type RoutineSetInput,
  advanceSet,
  createSet,
  deleteSet,
  moveSet,
  skipStep,
  startSet,
  stopSet,
  updateSet,
} from "@/lib/domain/routine";
import { type TagInput, createTag, normalizeTagIds, updateTag } from "@/lib/domain/tag";
import { createTemplate, moveTemplate, updateTemplate } from "@/lib/domain/template";
import { newId } from "@/lib/id";
import { appStore } from "@/lib/store/app-store";

/** 存在しないタグを入力から取り除く */
function withKnownTags<T extends { tagIds: string[] }>(data: AppData, input: T): T {
  return { ...input, tagIds: normalizeTagIds(data.tags, input.tagIds) };
}

const actions = {
  // 作業記録
  start: (input: StartInput) =>
    appStore.update((d) => ({
      ...d,
      activities: startActivity(d.activities, withKnownTags(d, input), new Date(), newId()),
    })),
  stop: (id: string) =>
    appStore.update((d) => ({ ...d, activities: stopActivity(d.activities, id, new Date()) })),
  /** 予定時刻（開始 + 予定時間）で終了したことにする（止め忘れの記録を正しくする） */
  stopAtPlanned: (id: string) =>
    appStore.update((d) => ({ ...d, activities: stopActivityAtPlanned(d.activities, id, new Date()) })),
  /** 予定を「今から minutes 分後」まで延ばす */
  extend: (id: string, minutes: number) =>
    appStore.update((d) => ({ ...d, activities: extendActivity(d.activities, id, new Date(), minutes) })),
  updateActivity: (id: string, draft: ActivityDraft) =>
    appStore.update((d) => ({
      ...d,
      activities: updateActivity(d.activities, id, withKnownTags(d, draft), new Date()),
    })),
  addActivity: (draft: ActivityDraft) =>
    appStore.update((d) => ({
      ...d,
      activities: addActivity(d.activities, withKnownTags(d, draft), new Date(), newId()),
    })),
  deleteActivity: (id: string) =>
    appStore.update((d) => ({ ...d, activities: deleteActivity(d.activities, id) })),

  // タグ
  createTag: (input: TagInput) => {
    const id = newId();
    appStore.update((d) => ({ ...d, tags: createTag(d.tags, input, id) }));
    return id;
  },
  updateTag: (id: string, input: TagInput) =>
    appStore.update((d) => ({ ...d, tags: updateTag(d.tags, id, input) })),
  deleteTag: (id: string) => appStore.update((d) => deleteTagEverywhere(d, id)),

  // テンプレート
  createTemplate: (input: StartInput) =>
    appStore.update((d) => ({
      ...d,
      templates: createTemplate(d.templates, withKnownTags(d, input), newId()),
    })),
  updateTemplate: (id: string, input: StartInput) =>
    appStore.update((d) => ({
      ...d,
      templates: updateTemplate(d.templates, id, withKnownTags(d, input)),
    })),
  deleteTemplate: (id: string) =>
    appStore.update((d) => deleteTemplateEverywhere(d, id)),
  moveTemplate: (id: string, delta: number) =>
    appStore.update((d) => ({ ...d, templates: moveTemplate(d.templates, id, delta) })),

  // セット
  createSet: (input: RoutineSetInput) =>
    appStore.update((d) => ({ ...d, sets: createSet(d.sets, d.templates, input, newId()) })),
  updateSet: (id: string, input: RoutineSetInput) =>
    appStore.update((d) => ({ ...d, sets: updateSet(d.sets, d.templates, id, input) })),
  deleteSet: (id: string) => appStore.update((d) => ({ ...d, sets: deleteSet(d.sets, id) })),
  moveSet: (id: string, delta: number) => appStore.update((d) => ({ ...d, sets: moveSet(d.sets, id, delta) })),
  startSet: (id: string) => appStore.update((d) => ({ ...d, ...startSet(d, id, new Date(), newId()) })),
  /** 今の作業を終了して、次の手順をすぐ開始する（最後ならセットを終える） */
  nextInSet: (id: string) =>
    appStore.update((d) => ({ ...d, ...advanceSet(d, id, new Date(), newId(), { startNext: true }) })),
  /** 今の作業だけ終了して、次の手順は待たせる */
  restInSet: (id: string) =>
    appStore.update((d) => ({ ...d, ...advanceSet(d, id, new Date(), newId(), { startNext: false }) })),
  skipInSet: (id: string) => appStore.update((d) => ({ ...d, ...skipStep(d, id) })),
  stopSet: (id: string) => appStore.update((d) => ({ ...d, ...stopSet(d, id) })),
};

export type AppActions = typeof actions;

export function useAppData() {
  const data = useSyncExternalStore(
    appStore.subscribe,
    appStore.getSnapshot,
    appStore.getServerSnapshot,
  );
  return useMemo(() => ({ data, actions }), [data]);
}
