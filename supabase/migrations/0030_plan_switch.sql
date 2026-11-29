-- Switch back to an earlier plan. Earlier plans have been kept since 0029; this lets the user turn one on again.

-- When each plan was last switched on. Until now a plan was switched on only when it was made.
alter table public.programs add column activated_at timestamptz not null default now();
update public.programs set activated_at = created_at;

-- Makes one of the caller's own plans the active one, in a single step. Security invoker: row-level security applies.
create or replace function public.activate_program(p_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  uid    uuid := auth.uid();
  active boolean;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  -- the shared template is readable by everyone, so ownership is checked here; the lock makes two taps take turns
  select is_active into active from public.programs where id = p_id and user_id = uid for update;
  if not found then
    raise exception 'That plan was not found.';
  end if;
  if active then
    return p_id;
  end if;
  update public.programs set is_active = false where user_id = uid and is_active;
  update public.programs set is_active = true, activated_at = now() where id = p_id;
  -- a Coach change still waiting was drawn up for the other plan
  update public.agent_proposals set status = 'rejected', decided_at = now()
   where user_id = uid and kind = 'plan_change' and status = 'pending';
  return p_id;
end;
$$;

revoke all on function public.activate_program(uuid) from public, anon;
grant execute on function public.activate_program(uuid) to authenticated;

-- The plan a week should be judged against: the one last switched on by the end of that week, else the active one.
-- shortcut: only the latest switch-on is kept, so switching away and back before last week's review is written can
-- make it use an earlier plan. A history table would fix that.
create or replace function public.program_for_week(p_user uuid, p_week_start date)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select id from public.programs where user_id = p_user and activated_at < p_week_start + 7
      order by activated_at desc, is_active desc limit 1),
    (select id from public.programs where user_id = p_user and is_active limit 1)
  );
$$;

-- As in 0029, but a plan made in a huddle is only switched off, never deleted. A default plan in use is still replaced.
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

  -- Deleting cascades to sessions and planned exercises; workouts keep their rows (session_id and
  -- planned_exercise_id are set null by their foreign keys).
  delete from public.programs where user_id = uid and is_active and source = 'default';
  update public.programs set is_active = false where user_id = uid and is_active;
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
