-- SIXER v2: Live Community Answer Rarity Schema & RPC
-- Run this script once in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query).

create table if not exists public.answer_picks (
  question_id text not null,
  entity_id text not null,
  pick_count bigint not null default 0,
  primary key (question_id, entity_id)
);

alter table public.answer_picks enable row level security;

drop policy if exists "Allow public read of answer picks" on public.answer_picks;
create policy "Allow public read of answer picks"
  on public.answer_picks
  for select
  to anon, authenticated
  using (true);

create or replace function public.record_answer_pick(
  p_question_id text,
  p_entity_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pick_count bigint;
  v_total_picks bigint;
  v_percentage numeric;
begin
  if p_question_id is null or length(trim(p_question_id)) = 0
     or p_entity_id is null or length(trim(p_entity_id)) = 0 then
    return jsonb_build_object('percentage', 0, 'total_picks', 0);
  end if;

  insert into public.answer_picks (question_id, entity_id, pick_count)
  values (p_question_id, p_entity_id, 1)
  on conflict (question_id, entity_id)
  do update set pick_count = public.answer_picks.pick_count + 1
  returning pick_count into v_pick_count;

  select coalesce(sum(pick_count), 0)
  into v_total_picks
  from public.answer_picks
  where question_id = p_question_id;

  v_percentage := round(
    (v_pick_count::numeric * 100.0) / greatest(v_total_picks, 1)::numeric,
    1
  );

  return jsonb_build_object(
    'percentage', v_percentage,
    'total_picks', v_total_picks
  );
end;
$$;

revoke all on function public.record_answer_pick(text, text) from public;
grant execute on function public.record_answer_pick(text, text) to anon, authenticated;
