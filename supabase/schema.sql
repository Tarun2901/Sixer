-- SIXER v3: Community Answer Rarity + Daily Leaderboard Schema & RPCs
-- Run this script in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query).
-- Safe to re-run against an existing v2 deployment (uses IF NOT EXISTS / CREATE OR REPLACE).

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

-- ---------------------------------------------------------------------------
-- Daily Over Global Leaderboard & Percentile Rank
-- ---------------------------------------------------------------------------

create table if not exists public.daily_scores (
  date_key text not null,
  device_id text not null,
  display_name text not null,
  total_runs integer not null check (total_runs >= 0 and total_runs <= 36),
  sixes_count integer not null check (sixes_count >= 0 and sixes_count <= 6),
  created_at timestamptz not null default now(),
  primary key (date_key, device_id)
);

create index if not exists idx_daily_scores_board
  on public.daily_scores (date_key, total_runs desc, sixes_count desc, created_at asc);

alter table public.daily_scores enable row level security;

drop policy if exists "Allow public read of daily scores" on public.daily_scores;
create policy "Allow public read of daily scores"
  on public.daily_scores
  for select
  to anon, authenticated
  using (true);

create or replace function public.get_daily_leaderboard(
  p_date_key text,
  p_device_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total_players bigint;
  v_user_runs integer;
  v_user_sixes integer;
  v_beat_count bigint;
  v_rank bigint;
  v_percentile numeric;
  v_board jsonb;
begin
  if p_date_key is null or p_date_key !~ '^\d{4}-\d{2}-\d{2}$' then
    return jsonb_build_object(
      'total_players', 0,
      'rank', null,
      'percentile', null,
      'leaderboard', '[]'::jsonb
    );
  end if;

  select count(*)
  into v_total_players
  from public.daily_scores
  where date_key = p_date_key;

  if p_device_id is not null and length(trim(p_device_id)) > 0 then
    select ds.total_runs, ds.sixes_count
    into v_user_runs, v_user_sixes
    from public.daily_scores ds
    where ds.date_key = p_date_key and ds.device_id = trim(p_device_id);
  end if;

  if v_user_runs is not null and v_total_players > 0 then
    select count(*)
    into v_beat_count
    from public.daily_scores ds
    where ds.date_key = p_date_key
      and (
        ds.total_runs < v_user_runs
        or (ds.total_runs = v_user_runs and ds.sixes_count < v_user_sixes)
      );

    select 1 + count(*)
    into v_rank
    from public.daily_scores ds
    where ds.date_key = p_date_key
      and (
        ds.total_runs > v_user_runs
        or (ds.total_runs = v_user_runs and ds.sixes_count > v_user_sixes)
      );

    v_percentile := case
      when v_total_players <= 1 then 100.0
      else round((v_beat_count::numeric * 100.0) / greatest(v_total_players - 1, 1)::numeric, 1)
    end;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'device_id', t.device_id,
        'display_name', t.display_name,
        'total_runs', t.total_runs,
        'sixes_count', t.sixes_count
      )
      order by t.total_runs desc, t.sixes_count desc, t.created_at asc
    ),
    '[]'::jsonb
  )
  into v_board
  from (
    select ds.device_id, ds.display_name, ds.total_runs, ds.sixes_count, ds.created_at
    from public.daily_scores ds
    where ds.date_key = p_date_key
    order by ds.total_runs desc, ds.sixes_count desc, ds.created_at asc
    limit 10
  ) t;

  return jsonb_build_object(
    'total_players', coalesce(v_total_players, 0),
    'rank', v_rank,
    'percentile', v_percentile,
    'leaderboard', coalesce(v_board, '[]'::jsonb)
  );
end;
$$;

create or replace function public.record_daily_score(
  p_date_key text,
  p_device_id text,
  p_display_name text,
  p_total_runs integer,
  p_sixes_count integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_name text;
  v_runs integer;
  v_sixes integer;
begin
  if p_date_key is null or p_date_key !~ '^\d{4}-\d{2}-\d{2}$'
     or p_device_id is null or length(trim(p_device_id)) < 4 then
    return public.get_daily_leaderboard(p_date_key, null);
  end if;

  v_clean_name := coalesce(nullif(left(trim(p_display_name), 18), ''), 'Batter');
  v_runs := greatest(0, least(36, coalesce(p_total_runs, 0)));
  v_sixes := greatest(0, least(6, coalesce(p_sixes_count, 0)));

  insert into public.daily_scores (date_key, device_id, display_name, total_runs, sixes_count)
  values (p_date_key, trim(p_device_id), v_clean_name, v_runs, v_sixes)
  on conflict (date_key, device_id) do nothing;

  return public.get_daily_leaderboard(p_date_key, trim(p_device_id));
end;
$$;

revoke all on function public.get_daily_leaderboard(text, text) from public;
grant execute on function public.get_daily_leaderboard(text, text) to anon, authenticated;

revoke all on function public.record_daily_score(text, text, text, integer, integer) from public;
grant execute on function public.record_daily_score(text, text, text, integer, integer) to anon, authenticated;

-- 6. Missing answer reports table (P0-1 audit feedback pipeline)
create table if not exists public.missing_answer_reports (
  id bigint generated always as identity primary key,
  question_id text not null,
  prompt text not null default '',
  submitted_text text not null,
  device_id text not null default '',
  created_at timestamptz not null default now()
);

alter table public.missing_answer_reports enable row level security;

revoke all on table public.missing_answer_reports from anon, authenticated;

create or replace function public.report_missing_answer(
  p_question_id text,
  p_submitted_text text,
  p_prompt text default '',
  p_device_id text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qid text;
  v_text text;
  v_prompt text;
  v_device text;
  v_id bigint;
begin
  v_qid := left(trim(coalesce(p_question_id, '')), 120);
  v_text := left(trim(coalesce(p_submitted_text, '')), 160);
  v_prompt := left(trim(coalesce(p_prompt, '')), 260);
  v_device := left(trim(coalesce(p_device_id, '')), 80);

  if length(v_qid) = 0 or length(v_text) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  insert into public.missing_answer_reports (question_id, prompt, submitted_text, device_id)
  values (v_qid, v_prompt, v_text, v_device)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.report_missing_answer(text, text, text, text) from public;
grant execute on function public.report_missing_answer(text, text, text, text) to anon, authenticated;
