-- Onboarding intake: the answers a user gives Via during setup. The app writes them as the user, exactly as entered;
-- no agent writes here. Adults only: an under-18 year of birth cannot be saved.

create table public.intake_profile (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  status       text not null default 'in_progress' check (status in ('in_progress', 'completed', 'skipped')),
  step         text not null default 'hello' check (length(step) <= 32),   -- where to resume
  answers      jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object' and length(answers::text) <= 4000),
  completed_at timestamptz,
  updated_at   timestamptz not null default now()
);

alter table public.intake_profile enable row level security;
create policy intake_profile_read on public.intake_profile for select to authenticated using (user_id = (select auth.uid()));
create policy intake_profile_create on public.intake_profile for insert to authenticated
  with check (user_id = (select auth.uid()) and case
    when not (answers ? 'birth_year') then true
    when jsonb_typeof(answers -> 'birth_year') = 'number' then (answers ->> 'birth_year')::numeric <= extract(year from now())::int - 18
    else false end);
create policy intake_profile_edit on public.intake_profile for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and case
    when not (answers ? 'birth_year') then true
    when jsonb_typeof(answers -> 'birth_year') = 'number' then (answers ->> 'birth_year')::numeric <= extract(year from now())::int - 18
    else false end);
create policy intake_profile_delete on public.intake_profile for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.intake_profile from anon;

-- People who already have an account are not sent into setup; they see a card offering it.
insert into public.intake_profile (user_id, status) select id, 'skipped' from auth.users on conflict (user_id) do nothing;

-- Via keeps its own chat history beside the Coach's and the Nutrition agent's.
alter table public.coach_messages
  drop constraint coach_messages_agent_check,
  add constraint coach_messages_agent_check check (agent in ('coach', 'nutrition', 'via'));
