import { type Activity, parseActivities } from "./activity";
import { type Tag, deleteTag, parseTags } from "./tag";
import { type RoutineSet, parseSets, removeTemplateFromSets } from "./routine";
import { type Template, deleteTemplate, parseTemplates } from "./template";

/** アプリの全データ */
export type AppData = {
  activities: Activity[];
  tags: Tag[];
  templates: Template[];
  /** セット（テンプレートを決まった順番に並べたもの） */
  sets: RoutineSet[];
};

export const EMPTY_APP_DATA: AppData = Object.freeze({
  activities: [],
  tags: [],
  templates: [],
  sets: [],
}) as AppData;

export function parseAppData(raw: unknown): AppData {
  if (typeof raw !== "object" || raw === null) return EMPTY_APP_DATA;
  const r = raw as Record<string, unknown>;
  return {
    activities: parseActivities(r.activities),
    tags: parseTags(r.tags),
    templates: parseTemplates(r.templates),
    sets: parseSets(r.sets),
  };
}

/** テンプレートを削除し、セットの手順からも外す */
export function deleteTemplateEverywhere(data: AppData, templateId: string): AppData {
  return {
    ...data,
    templates: deleteTemplate(data.templates, templateId),
    sets: removeTemplateFromSets(data.sets, templateId),
  };
}

/** タグを削除し、作業記録・テンプレートからも取り外す */
export function deleteTagEverywhere(data: AppData, tagId: string): AppData {
  const strip = <T extends { tagIds: string[] }>(x: T): T =>
    x.tagIds.includes(tagId) ? { ...x, tagIds: x.tagIds.filter((id) => id !== tagId) } : x;
  return {
    ...data,
    activities: data.activities.map(strip),
    tags: deleteTag(data.tags, tagId),
    templates: data.templates.map(strip),
  };
}
