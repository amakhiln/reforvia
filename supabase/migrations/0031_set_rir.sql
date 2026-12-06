-- Reps in reserve for every set. It used to be one number per exercise (workout_exercises.rir_last_set), for the last set.

alter table public.set_logs add column rir smallint check (rir between 0 and 10);

-- Keep what was recorded: the old figure goes onto the exercise's last logged set.
update public.set_logs sl set rir = we.rir_last_set
  from public.workout_exercises we
 where sl.workout_exercise_id = we.id and we.rir_last_set is not null and sl.rir is null
   and sl.set_number = (select max(x.set_number) from public.set_logs x where x.workout_exercise_id = we.id);

-- The workout screen's "last time" note reads each set's value. rir_last_set stays in the result for older app versions.
-- A function cannot gain a result column in place, so it is replaced (nothing in the database depends on it).
drop function public.previous_sets(uuid[], uuid);
create function public.previous_sets(p_exercise_ids uuid[], p_exclude_workout uuid)
returns table (
  exercise_id  uuid,
  set_number   smallint,
  load_kg      numeric,
  reps         smallint,
  duration_sec smallint,
  performed_on date,
  rir_last_set smallint,
  rir          smallint
)
language sql
stable
security invoker
set search_path = public
as $$
  with latest as (
    select distinct on (we.exercise_id)
           we.id, we.exercise_id, w.performed_on, we.rir_last_set
    from public.workout_exercises we
    join public.workouts w on w.id = we.workout_id
    where we.exercise_id = any (p_exercise_ids)
      and we.workout_id <> p_exclude_workout
      and exists (select 1 from public.set_logs s where s.workout_exercise_id = we.id)
    order by we.exercise_id, w.started_at desc
  )
  select l.exercise_id, s.set_number, s.load_kg, s.reps, s.duration_sec, l.performed_on, l.rir_last_set, s.rir
  from latest l
  join public.set_logs s on s.workout_exercise_id = l.id
  order by l.exercise_id, s.set_number;
$$;

revoke all on function public.previous_sets(uuid[], uuid) from public, anon;
grant execute on function public.previous_sets(uuid[], uuid) to authenticated;
