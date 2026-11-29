-- Plan huddle: a user can approve a whole new plan the huddle built. The old plan is kept but no longer active, so
-- everything that reads "the plan" must read the active one. Nothing here lets an agent write plan data: the new plan is
-- written by apply_new_plan, which approve_proposal runs as the user, under row-level security.

alter table public.programs
  add column source text not null default 'default' check (source in ('default', 'huddle'));

-- One active plan per user. Should two exist already, the newest stays active.
update public.programs set is_active = false
 where user_id is not null and is_active
   and id not in (select distinct on (user_id) id from public.programs
                   where user_id is not null and is_active order by user_id, created_at desc);
create unique index programs_one_active on public.programs (user_id) where is_active and user_id is not null;

alter table public.agent_proposals
  drop constraint agent_proposals_kind_check,
  add constraint agent_proposals_kind_check check (kind in ('plan_change', 'memory', 'new_plan'));

-- The huddle has its own daily count of agent turns, so it never uses up the Coach's messages.
alter table public.agent_usage add column huddle_turns integer not null default 0;

-- Counts p_turns for today only if they fit under the cap. A refused request is not counted.
create or replace function public.agent_register_huddle_turns(p_day date, p_turns integer, p_limit integer)
returns table (allowed boolean, used integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  n   integer;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if p_turns is null or p_turns not between 1 and 3 then
    raise exception 'A huddle step is 1 to 3 turns.';
  end if;
  insert into public.agent_usage (user_id, day) values (uid, p_day) on conflict (user_id, day) do nothing;
  update public.agent_usage u set huddle_turns = u.huddle_turns + p_turns
   where u.user_id = uid and u.day = p_day and u.huddle_turns + p_turns <= p_limit
  returning u.huddle_turns into n;
  if found then
    return query select true, n;
  else
    return query select false, u.huddle_turns from public.agent_usage u where u.user_id = uid and u.day = p_day;
  end if;
end;
$$;

revoke all on function public.agent_register_huddle_turns(date, integer, integer) from public, anon;
grant execute on function public.agent_register_huddle_turns(date, integer, integer) to authenticated;

-- payload: { "program_name", "sessions": [ 2 to 6 of
--   { "day_of_week", "name", "exercises": [ 3 to 10 of
--       { "exercise_id", "planned_sets", "rep_target", "rep_min", "rep_max", "per_side", "is_timed" } ] } ] }
-- Any error rolls everything back and approve_proposal marks the proposal failed.
create or replace function public.apply_new_plan(p public.agent_proposals)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid   uuid := auth.uid();
  s     jsonb;
  ex    jsonb;
  prog  uuid;
  sess  uuid;
  d     int;
  days  int[] := '{}';
  names text[] := '{}';
  title text;
  sets  int;
  lo    int;
  hi    int;
  i     int := 0;
  j     int;
begin
  if uid is null or p.user_id is distinct from uid then
    raise exception 'Not your proposal';
  end if;
  -- the health answers as they are now, not as they were when the plan was drawn up
  perform 1 from public.intake_profile
    where user_id = uid and status = 'completed' and answers -> 'training_caution' = 'false'::jsonb;
  if not found then
    raise exception 'Check your health answers in My details before taking a new plan.';
  end if;
  if jsonb_typeof(p.payload -> 'sessions') is distinct from 'array' then
    raise exception 'The plan has no sessions.';
  end if;
  if jsonb_array_length(p.payload -> 'sessions') not between 2 and 6 then
    raise exception 'A plan holds 2 to 6 sessions.';
  end if;

  update public.programs set is_active = false where user_id = uid and is_active;
  insert into public.programs (user_id, name, is_template, is_active, source)
  values (uid, left(coalesce(nullif(btrim(p.payload ->> 'program_name'), ''), 'Your plan'), 60), false, true, 'huddle')
  returning id into prog;

  for s in select * from jsonb_array_elements(p.payload -> 'sessions') loop
    d := (s ->> 'day_of_week')::int;
    title := btrim(s ->> 'name');
    if d is null or d not between 1 and 7 or d = any (days) then
      raise exception 'Each session needs its own weekday.';
    end if;
    if title is null or length(title) not between 1 and 60 or title = any (names) then
      raise exception 'Each session needs its own name.';
    end if;
    days := days || d;
    names := names || title;
    if jsonb_typeof(s -> 'exercises') is distinct from 'array' then
      raise exception 'A session has no exercises.';
    end if;
    if jsonb_array_length(s -> 'exercises') not between 3 and 10 then
      raise exception 'A session holds 3 to 10 exercises.';
    end if;
    insert into public.program_sessions (program_id, user_id, day_of_week, name, kind, is_optional, sort_order)
    values (prog, uid, d, title, 'strength', false, i)
    returning id into sess;
    i := i + 1;

    j := 0;
    for ex in select * from jsonb_array_elements(s -> 'exercises') loop
      sets := (ex ->> 'planned_sets')::int;
      lo := (ex ->> 'rep_min')::int;
      hi := (ex ->> 'rep_max')::int;
      if sets is null or sets not between 1 and 10 then
        raise exception 'Sets must be between 1 and 10.';
      end if;
      if lo is null or hi is null or lo < 1 or hi < lo or hi > 999 or coalesce(length(ex ->> 'rep_target'), 0) not between 1 and 40 then
        raise exception 'The rep range is not valid.';
      end if;
      perform 1 from public.exercises where id = (ex ->> 'exercise_id')::uuid;
      if not found then
        raise exception 'That exercise is no longer available.';
      end if;
      insert into public.planned_exercises
        (session_id, user_id, exercise_id, sort_order, planned_sets, rep_target, rep_min, rep_max, per_side, is_timed)
      values
        (sess, uid, (ex ->> 'exercise_id')::uuid, j, sets, ex ->> 'rep_target', lo, hi,
         coalesce((ex ->> 'per_side')::boolean, false), coalesce((ex ->> 'is_timed')::boolean, false));
      j := j + 1;
    end loop;
  end loop;

  -- a Coach change still waiting was drawn up for the old plan
  update public.agent_proposals set status = 'rejected', decided_at = now()
   where user_id = uid and kind = 'plan_change' and status = 'pending';
end;
$$;

revoke all on function public.apply_new_plan(public.agent_proposals) from public, anon;
grant execute on function public.apply_new_plan(public.agent_proposals) to authenticated;

-- As in 0001, but hands back the active plan now that a user can have several.
create or replace function public.ensure_my_program()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  existing uuid;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  select id into existing from public.programs where user_id = uid order by is_active desc, created_at desc limit 1;
  if existing is not null then
    return existing;
  end if;
  return public.clone_default_program(uid);
end;
$$;

-- As in 0007, but "Restore default plan" replaces only the active plan; earlier plans stay.
create or replace function public.reset_my_program()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid      uuid := auth.uid();
  new_prog uuid;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if not exists (select 1 from public.programs where is_template) then
    raise exception 'no default program template found';  -- checked first so nothing is deleted
  end if;

  -- Cascades to sessions and planned exercises; workouts keep their rows (session_id and
  -- planned_exercise_id are set null by their foreign keys).
  delete from public.programs where user_id = uid and is_active;
  new_prog := public.clone_default_program(uid);

  update public.workouts w
     set session_id = s.id
    from public.program_sessions s
   where w.user_id = uid and w.session_id is null
     and s.program_id = new_prog and s.name = w.session_name;

  update public.workout_exercises we
     set planned_exercise_id = pe.id
    from public.workouts w, public.planned_exercises pe
   where we.user_id = uid and we.planned_exercise_id is null
     and w.id = we.workout_id and pe.session_id = w.session_id and pe.exercise_id = we.exercise_id;

  return new_prog;
end;
$$;

-- The plan a week should be judged against: the newest one made by the end of that week, else the active one.
create or replace function public.program_for_week(p_user uuid, p_week_start date)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select id from public.programs where user_id = p_user and created_at < p_week_start + 7
      order by created_at desc, is_active desc limit 1),
    (select id from public.programs where user_id = p_user and is_active limit 1)
  );
$$;

revoke all on function public.program_for_week(uuid, date) from public, anon, authenticated;

-- The weekly stats (0026) judged every week against the active plan. Only those two conditions change, so the function is
-- rewritten from its own definition instead of being copied here; its grants are kept. Stops if it is not as expected.
do $$
declare
  def text := pg_get_functiondef('public.analyst_week_stats(uuid, date)'::regprocedure);
begin
  if (length(def) - length(replace(def, 'p.is_active', ''))) / length('p.is_active') <> 2 then
    raise exception 'analyst_week_stats is not the version this migration expects';
  end if;
  execute replace(def, 'p.is_active', 'p.id = public.program_for_week(p_user, p_week_start)');
end;
$$;
