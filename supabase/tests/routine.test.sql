-- セットのテーブルの RLS と制約のテスト。失敗すると例外で止まる。
\set ON_ERROR_STOP on

insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.routine_sets (id, title, template_ids, sort_order)
  values ('s1', '学校の日', '{go,class,class,lunch,class,home}', 0);
-- 実行中にする
update public.routine_sets set run_next_step = 1, run_activity_id = 'a1', run_started_at = now() where id = 's1';

do $$ begin
  assert (select cardinality(template_ids) from public.routine_sets where id = 's1') = 6, '同じテンプレートを何度でも入れられる';
  assert (select user_id from public.routine_sets where id = 's1') = '00000000-0000-0000-0000-00000000000a', 'user_id は自動で入る';
end $$;

-- 進み具合の列がちぐはぐなら拒否
do $$ begin
  begin
    update public.routine_sets set run_started_at = null where id = 's1';
    raise exception 'FAIL: 始めた時刻なしで実行中にできてしまった';
  exception when check_violation then null;
  end;
  begin
    insert into public.routine_sets (id, title, template_ids) values ('long', 'x', array_fill('t'::text, array[31]));
    raise exception 'FAIL: 31個の手順が入ってしまった';
  exception when check_violation then null;
  end;
end $$;

-- ほかのユーザーからは見えず、書き換えも効かない
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  assert (select count(*) from public.routine_sets) = 0, 'B から A のセットは見えない';
end $$;
update public.routine_sets set title = '乗っ取り' where id = 's1';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ begin
  assert (select title from public.routine_sets where id = 's1') = '学校の日', 'B の更新は効かない';
end $$;

reset role;
select 'routine tests passed' as result;
