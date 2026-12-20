-- SIXER v3: Community Answer Rarity, Daily Leaderboard (Friendly Trust) & Reports Schema
-- Run this script in your Supabase SQL Editor (Dashboard -> SQL Editor -> New query).
-- Safe to re-run against an existing deployment (drops old public select policies & replaces RPCs).

-- ---------------------------------------------------------------------------
-- Shared Helpers & Rate Limiting
-- ---------------------------------------------------------------------------

create or replace function public.sanitize_display_name(raw_name text)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(
      left(
        btrim(
          regexp_replace(
            regexp_replace(
              regexp_replace(coalesce(raw_name, ''), '<[^>]*>', '', 'g'),
              '[<>[:cntrl:]]', '', 'g'
            ),
            '\s+', ' ', 'g'
          )
        ),
        18
      ),
      ''
    ),
    'Batter'
  );
$$;

create or replace function public.parse_valid_date_key(p_date_key text)
returns date
language plpgsql
immutable
as $$
declare
  v_date date;
begin
  if p_date_key is null or p_date_key !~ '^\d{4}-\d{2}-\d{2}$' then
    return null;
  end if;
  v_date := to_date(p_date_key, 'YYYY-MM-DD');
  if to_char(v_date, 'YYYY-MM-DD') <> p_date_key then
    return null;
  end if;
  return v_date;
exception
  when others then
    return null;
end;
$$;

create table if not exists public.rpc_rate_limits (
  scope text not null,
  bucket_key text not null,
  window_start timestamptz not null default now(),
  hit_count integer not null default 0,
  primary key (scope, bucket_key)
);

alter table public.rpc_rate_limits enable row level security;
revoke all on table public.rpc_rate_limits from anon, authenticated;

create or replace function public.consume_rate_limit(
  p_scope text,
  p_bucket text,
  p_window interval,
  p_max_hits integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_count integer;
begin
  if p_scope is null or p_bucket is null or length(p_bucket) = 0 then
    return false;
  end if;

  -- Opportunistic retention cleanup for stale rate-limit windows
  delete from public.rpc_rate_limits
  where window_start < (v_now - interval '2 days');

  insert into public.rpc_rate_limits (scope, bucket_key, window_start, hit_count)
  values (p_scope, p_bucket, v_now, 1)
  on conflict (scope, bucket_key)
  do update set
    hit_count = case
      when public.rpc_rate_limits.window_start + p_window <= v_now then 1
      else public.rpc_rate_limits.hit_count + 1
    end,
    window_start = case
      when public.rpc_rate_limits.window_start + p_window <= v_now then v_now
      else public.rpc_rate_limits.window_start
    end
  returning hit_count into v_count;

  return v_count <= p_max_hits;
end;
$$;

revoke all on function public.consume_rate_limit(text, text, interval, integer) from public;
revoke all on function public.consume_rate_limit(text, text, interval, integer) from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Answer Picks & Rarity Telemetry
-- ---------------------------------------------------------------------------

create table if not exists public.answer_picks (
  question_id text not null,
  entity_id text not null,
  pick_count bigint not null default 0,
  primary key (question_id, entity_id)
);

alter table public.answer_picks enable row level security;
drop policy if exists "Allow public read of answer picks" on public.answer_picks;
revoke all on table public.answer_picks from anon, authenticated;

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
  v_qid text := trim(coalesce(p_question_id, ''));
  v_eid text := trim(coalesce(p_entity_id, ''));
  v_client_ip text := '';
  v_pick_count bigint;
  v_total_picks bigint;
  v_percentage numeric;
begin
  if v_qid !~ '^[a-z0-9_]{3,80}$' or v_eid !~ '^[a-z0-9_]{2,80}$' then
    return jsonb_build_object('percentage', 0, 'total_picks', 0);
  end if;

  begin
    v_client_ip := coalesce(
      nullif(split_part(current_setting('request.headers', true)::jsonb ->> 'x-forwarded-for', ',', 1), ''),
      'anon'
    );
  exception
    when others then
      v_client_ip := 'anon';
  end;

  -- Rate-limit answer-pick telemetry per client & per answer pair to mitigate automated rarity poisoning
  if not public.consume_rate_limit('answer_pick_client', left(v_client_ip, 64), interval '1 minute', 40)
     or not public.consume_rate_limit('answer_pick_pair', v_qid || ':' || v_eid, interval '1 minute', 30) then
    return jsonb_build_object('percentage', 0, 'total_picks', 0, 'rate_limited', true);
  end if;

  insert into public.answer_picks (question_id, entity_id, pick_count)
  values (v_qid, v_eid, 1)
  on conflict (question_id, entity_id)
  do update set pick_count = public.answer_picks.pick_count + 1
  returning pick_count into v_pick_count;

  select coalesce(sum(pick_count), 0)
  into v_total_picks
  from public.answer_picks
  where question_id = v_qid;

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
-- Daily Over Leaderboard (Friendly Trust, Validated Bounds, No Raw device_id)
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
revoke all on table public.daily_scores from anon, authenticated;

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
  v_valid_date date := public.parse_valid_date_key(p_date_key);
  v_device_id text := trim(coalesce(p_device_id, ''));
  v_total_players bigint;
  v_user_runs integer;
  v_user_sixes integer;
  v_beat_count bigint;
  v_rank bigint;
  v_percentile numeric;
  v_board jsonb;
begin
  if v_valid_date is null then
    return jsonb_build_object(
      'total_players', 0,
      'rank', null,
      'percentile', null,
      'leaderboard', '[]'::jsonb
    );
  end if;

  if v_device_id !~ '^[A-Za-z0-9_-]{8,64}$' then
    v_device_id := null;
  end if;

  select count(*)
  into v_total_players
  from public.daily_scores
  where date_key = p_date_key;

  if v_device_id is not null then
    select ds.total_runs, ds.sixes_count
    into v_user_runs, v_user_sixes
    from public.daily_scores ds
    where ds.date_key = p_date_key and ds.device_id = v_device_id;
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
        'display_name', public.sanitize_display_name(t.display_name),
        'total_runs', t.total_runs,
        'sixes_count', t.sixes_count,
        'is_me', (v_device_id is not null and t.device_id = v_device_id)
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
  v_valid_date date := public.parse_valid_date_key(p_date_key);
  v_device_id text := trim(coalesce(p_device_id, ''));
  v_clean_name text;
  v_inserted boolean := false;
begin
  -- Enforce today ±1 calendar date window (accommodates all UTC-12..UTC+14 timezones)
  if v_valid_date is null
     or v_valid_date < (current_date - 1)
     or v_valid_date > (current_date + 1) then
    return jsonb_build_object(
      'accepted', false,
      'reason', 'date_out_of_window',
      'total_players', 0,
      'rank', null,
      'percentile', null,
      'leaderboard', '[]'::jsonb
    );
  end if;

  if v_device_id !~ '^[A-Za-z0-9_-]{8,64}$' then
    return public.get_daily_leaderboard(p_date_key, null) || jsonb_build_object('accepted', false, 'reason', 'invalid_device');
  end if;

  -- Enforce strict mathematical invariants: 0..36 runs, 0..6 sixes, 6S <= R <= 24 + 2S
  if p_total_runs is null or p_sixes_count is null
     or p_total_runs < 0 or p_total_runs > 36
     or p_sixes_count < 0 or p_sixes_count > 6
     or p_total_runs < (p_sixes_count * 6)
     or p_total_runs > (24 + 2 * p_sixes_count) then
    return public.get_daily_leaderboard(p_date_key, v_device_id) || jsonb_build_object('accepted', false, 'reason', 'invalid_score_bounds');
  end if;

  -- Enforce per-device rate limit
  if not public.consume_rate_limit('daily_score', v_device_id, interval '1 hour', 6) then
    return public.get_daily_leaderboard(p_date_key, v_device_id) || jsonb_build_object('accepted', false, 'reason', 'rate_limited');
  end if;

  v_clean_name := public.sanitize_display_name(p_display_name);

  insert into public.daily_scores (date_key, device_id, display_name, total_runs, sixes_count)
  values (p_date_key, v_device_id, v_clean_name, p_total_runs, p_sixes_count)
  on conflict (date_key, device_id) do nothing;

  v_inserted := found;

  return public.get_daily_leaderboard(p_date_key, v_device_id)
    || jsonb_build_object('accepted', v_inserted);
end;
$$;

revoke all on function public.get_daily_leaderboard(text, text) from public;
grant execute on function public.get_daily_leaderboard(text, text) to anon, authenticated;

revoke all on function public.record_daily_score(text, text, text, integer, integer) from public;
grant execute on function public.record_daily_score(text, text, text, integer, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Missing Answer Reports (Validated & Rate-Limited)
-- ---------------------------------------------------------------------------

create table if not exists public.missing_answer_reports (
  id bigint generated always as identity primary key,
  question_id text not null,
  prompt text not null default '',
  submitted_text text not null,
  device_id text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_missing_reports_created
  on public.missing_answer_reports (created_at desc);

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
  v_qid text := left(trim(coalesce(p_question_id, '')), 80);
  v_text text := left(trim(regexp_replace(coalesce(p_submitted_text, ''), '[[:cntrl:]]', '', 'g')), 160);
  v_prompt text := left(trim(regexp_replace(coalesce(p_prompt, ''), '[[:cntrl:]]', '', 'g')), 260);
  v_device text := left(trim(coalesce(p_device_id, '')), 64);
  v_id bigint;
begin
  if v_qid !~ '^[a-z0-9_]{3,80}$' or length(v_text) = 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_payload');
  end if;

  if length(v_device) > 0 and v_device !~ '^[A-Za-z0-9_-]{8,64}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_device');
  end if;

  if not public.consume_rate_limit(
    'report_missing',
    coalesce(nullif(v_device, ''), 'anon'),
    interval '10 minutes',
    15
  ) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;

  insert into public.missing_answer_reports (question_id, prompt, submitted_text, device_id)
  values (v_qid, v_prompt, v_text, v_device)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.report_missing_answer(text, text, text, text) from public;
grant execute on function public.report_missing_answer(text, text, text, text) to anon, authenticated;
