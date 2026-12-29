"use client";

import { type FormEvent, useState } from "react";
import { MAX_SET_STEPS, MAX_SET_TITLE_LENGTH, type RoutineSet, validateSetInput } from "@/lib/domain/routine";
import type { Template } from "@/lib/domain/template";
import { useAppData } from "@/lib/hooks/use-app-data";
import { formatMinutes } from "@/lib/format";
import { DeleteButton, Modal, closeEnclosingDialog, inputClass } from "./modal";

type DialogState = { kind: "create" } | { kind: "edit"; set: RoutineSet };

/** セットの一覧と編集（テンプレート画面に置く） */
export function SetManager() {
  const { data, actions } = useAppData();
  const { sets, templates } = data;
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const byId = new Map(templates.map((t) => [t.id, t]));

  return (
    <section aria-labelledby="sets-heading" className="flex flex-col gap-3">
      <div>
        <h2 id="sets-heading" className="text-lg font-bold">
          セット
        </h2>
        <p className="text-sm text-zinc-500">
          テンプレートを決まった順番に並べたものです。ホームから開始すると、ワンタップで次の作業へ進めます。
        </p>
      </div>
      {sets.length === 0 ? (
        <p className="text-sm text-zinc-500">セットはまだありません</p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {sets.map((s, i) => {
            const steps = s.templateIds.map((id) => byId.get(id)?.title ?? "（削除済み）");
            const total = s.templateIds.reduce((sum, id) => sum + (byId.get(id)?.plannedMin ?? 0), 0);
            return (
              <li key={s.id} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">
                    {s.title}
                    {s.run && <span className="ml-2 text-xs font-normal text-blue-600">実行中</span>}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {steps.length}個・予定 {formatMinutes(total)}
                  </p>
                  <p className="truncate text-xs text-zinc-600 dark:text-zinc-400">{steps.join(" → ")}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => actions.moveSet(s.id, -1)}
                    disabled={i === 0}
                    aria-label={`セット「${s.title}」を上へ`}
                    className="rounded-lg px-2 py-1 disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => actions.moveSet(s.id, 1)}
                    disabled={i === sets.length - 1}
                    aria-label={`セット「${s.title}」を下へ`}
                    className="rounded-lg px-2 py-1 disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => setDialog({ kind: "edit", set: s })}
                    aria-label={`セット「${s.title}」を編集`}
                    className="rounded-lg border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700"
                  >
                    編集
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        onClick={() => setDialog({ kind: "create" })}
        disabled={templates.length === 0}
        className="self-start rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
      >
        ＋ セットを追加
      </button>
      {templates.length === 0 && <p className="text-xs text-zinc-500">先にテンプレートを作ってください</p>}

      {dialog && (
        <SetDialog
          key={dialog.kind === "edit" ? dialog.set.id : "new"}
          set={dialog.kind === "edit" ? dialog.set : null}
          templates={templates}
          onClose={() => setDialog(null)}
          onSave={(input) => (dialog.kind === "edit" ? actions.updateSet(dialog.set.id, input) : actions.createSet(input))}
          onDelete={dialog.kind === "edit" ? () => actions.deleteSet(dialog.set.id) : undefined}
        />
      )}
    </section>
  );
}

function SetDialog({
  set,
  templates,
  onSave,
  onDelete,
  onClose,
}: {
  set: RoutineSet | null;
  templates: readonly Template[];
  onSave: (input: { title: string; templateIds: string[] }) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(set?.title ?? "");
  const [steps, setSteps] = useState<string[]>(set?.templateIds ?? []);
  const [adding, setAdding] = useState(templates[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const byId = new Map(templates.map((t) => [t.id, t]));

  const move = (i: number, delta: number) =>
    setSteps((s) => {
      const j = i + delta;
      if (j < 0 || j >= s.length) return s;
      const next = [...s];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const r = validateSetInput({ title, templateIds: steps }, templates);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onSave(r.value);
    closeEnclosingDialog(e);
  };

  return (
    <Modal title={set ? "セットを編集" : "セットを追加"} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          セットの名前
          <input
            type="text"
            value={title}
            maxLength={MAX_SET_TITLE_LENGTH}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例：学校の日"
            className={inputClass}
          />
        </label>

        <div className="flex flex-col gap-2 text-sm">
          <span>順番（上から順に進みます）</span>
          {steps.length === 0 ? (
            <p className="text-zinc-500">下からテンプレートを追加してください</p>
          ) : (
            <ol className="flex max-h-64 flex-col overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
              {steps.map((id, i) => {
                const t = byId.get(id);
                return (
                  <li key={`${id}-${i}`} className="flex items-center gap-2 border-b border-zinc-100 px-2 py-1.5 last:border-b-0 dark:border-zinc-900">
                    <span className="w-5 text-right text-xs text-zinc-500 tabular-nums">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {t?.title ?? "（削除済み）"}
                      {t?.plannedMin != null && <span className="ml-1 text-xs text-zinc-500">{formatMinutes(t.plannedMin)}</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => move(i, -1)}
                      disabled={i === 0}
                      aria-label={`${i + 1}番目を上へ`}
                      className="px-1.5 disabled:opacity-30"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, 1)}
                      disabled={i === steps.length - 1}
                      aria-label={`${i + 1}番目を下へ`}
                      className="px-1.5 disabled:opacity-30"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => setSteps((s) => s.filter((_, j) => j !== i))}
                      aria-label={`${i + 1}番目を外す`}
                      className="px-1.5 text-red-600 dark:text-red-400"
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="flex gap-2">
            <select
              value={adding}
              onChange={(e) => setAdding(e.target.value)}
              aria-label="追加するテンプレート"
              className={inputClass}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                  {t.plannedMin != null ? `（${formatMinutes(t.plannedMin)}）` : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => adding && setSteps((s) => [...s, adding])}
              disabled={!adding || steps.length >= MAX_SET_STEPS}
              className="shrink-0 rounded-xl border border-zinc-300 px-3 py-2 disabled:opacity-40 dark:border-zinc-700"
            >
              ＋ 追加
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          {onDelete ? (
            <DeleteButton
              confirming={confirmingDelete}
              onClick={(e) => {
                if (!confirmingDelete) {
                  setConfirmingDelete(true);
                  return;
                }
                onDelete();
                closeEnclosingDialog(e);
              }}
            />
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={closeEnclosingDialog} className="rounded-xl px-4 py-2 text-sm">
              キャンセル
            </button>
            <button type="submit" className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white">
              保存
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
