-- What did you do: セット（テンプレートを決まった順番に並べたもの）
--
-- 手順はテンプレートの ID の配列で持つ。同じテンプレートを何度入れてもよい。
-- 実行中の進み具合（次の手順・今の作業・始めた時刻）も同じ行に持ち、端末間で同期する。

create table public.routine_sets (
  id               text primary key check (char_length(id) between 1 and 64),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 50),
  template_ids     text[] not null default '{}' check (cardinality(template_ids) <= 30),
  sort_order       integer not null default 0,
  run_next_step    integer check (run_next_step >= 0),
  run_activity_id  text,
  run_started_at   timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- 実行していないときは進み具合の列がすべて空
  constraint routine_sets_run_consistent check (
    (run_next_step is null and run_activity_id is null and run_started_at is null)
    or (run_next_step is not null and run_started_at is not null)
  )
);

create index routine_sets_user_idx on public.routine_sets (user_id, sort_order);

create trigger routine_sets_updated_at before update on public.routine_sets
  for each row execute function public.set_updated_at();

alter table public.routine_sets enable row level security;
create policy "own routine sets" on public.routine_sets for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

alter publication supabase_realtime add table public.routine_sets;
