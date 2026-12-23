"use client";

import { useState } from "react";
import {
  type ActivityFilter,
  EMPTY_FILTER,
  type PlanCondition,
  REVIEW_PRESETS,
  type SummaryQuery,
  countConditions,
} from "@/lib/domain/search";
import type { Tag } from "@/lib/domain/tag";
import { inputClass } from "./modal";
import { TagPicker } from "./tag-picker";

const PLAN_OPTIONS: { value: PlanCondition; label: string }[] = [
  { value: "any", label: "指定しない" },
  { value: "over", label: "予定を超過した" },
  { value: "doubled", label: "予定の2倍以上（止め忘れの候補）" },
  { value: "under", label: "予定より早く終わった" },
  { value: "running", label: "実行中" },
];

const LENGTH_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: "指定しない" },
  { value: 30, label: "30分以上" },
  { value: 60, label: "1時間以上" },
  { value: 180, label: "3時間以上" },
  { value: 360, label: "6時間以上" },
];

/** 集計画面の絞り込み。条件はすぐ反映され、集計と記録の一覧が絞り込まれる */
export function SummaryFilter({
  filter,
  tags,
  onChange,
  onPreset,
}: {
  filter: ActivityFilter;
  tags: readonly Tag[];
  onChange: (filter: ActivityFilter) => void;
  onPreset: (query: SummaryQuery) => void;
}) {
  const count = countConditions(filter);
  const [open, setOpen] = useState(count > 0);
  const set = (patch: Partial<ActivityFilter>) => onChange({ ...filter, ...patch });

  return (
    <section aria-label="絞り込み" className="flex flex-col gap-3 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex items-center gap-2">
        <input
          type="search"
          value={filter.keyword}
          onChange={(e) => set({ keyword: e.target.value })}
          placeholder="作業名で探す"
          aria-label="作業名で探す"
          enterKeyHint="search"
          className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-transparent px-3 py-2 text-base outline-none focus:border-blue-500 dark:border-zinc-700"
        />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={`shrink-0 rounded-xl border px-3 py-2 text-sm ${
            count > 0 ? "border-blue-600 font-bold text-blue-600" : "border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400"
          }`}
        >
          絞り込み{count > 0 && `（${count}）`}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs text-zinc-500">見直し:</span>
        {REVIEW_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              onPreset(p.query);
              setOpen(true);
            }}
            title={p.description}
            className="rounded-full border border-zinc-300 px-3 py-1 dark:border-zinc-700"
          >
            {p.label}
          </button>
        ))}
        {count > 0 && (
          <button type="button" onClick={() => onChange(EMPTY_FILTER)} className="ml-auto text-sm text-blue-600">
            条件をクリア
          </button>
        )}
      </div>

      {open && (
        <div className="flex flex-col gap-3 border-t border-zinc-200 pt-3 text-sm dark:border-zinc-800">
          <div className="flex flex-col gap-1">
            <span>タグ（親タグを選ぶと子タグも含む）</span>
            <TagPicker tags={tags} value={filter.tagIds} onChange={(tagIds) => set({ tagIds, untaggedOnly: false })} />
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={filter.untaggedOnly}
              onChange={(e) => set({ untaggedOnly: e.target.checked, tagIds: e.target.checked ? [] : filter.tagIds })}
              className="size-4"
            />
            タグなしの記録だけ
          </label>
          <label className="flex flex-col gap-1">
            予定との比較
            <select
              value={filter.plan}
              onChange={(e) => set({ plan: e.target.value as PlanCondition })}
              className={inputClass}
            >
              {PLAN_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            かかった時間
            <select
              value={filter.minMin ?? ""}
              onChange={(e) => set({ minMin: e.target.value === "" ? null : Number(e.target.value) })}
              className={inputClass}
            >
              {LENGTH_OPTIONS.map((o) => (
                <option key={o.label} value={o.value ?? ""}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </section>
  );
}
