-- Via, the setup guide, gets its own daily message count, so talking during setup never uses up the Coach's messages.

alter table public.agent_usage add column via_messages integer not null default 0;

-- Atomically counts one message to Via for today and says whether the user is still under the cap.
create or replace function public.agent_register_via_message(p_day date, p_limit integer)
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
  insert into public.agent_usage (user_id, day, via_messages) values (uid, p_day, 1)
  on conflict (user_id, day) do update set via_messages = public.agent_usage.via_messages + 1
  returning via_messages into n;
  return query select (n <= p_limit), n;
end;
$$;

revoke all on function public.agent_register_via_message(date, integer) from public, anon;
grant execute on function public.agent_register_via_message(date, integer) to authenticated;
