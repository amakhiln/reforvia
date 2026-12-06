-- Lets a signed-in user delete their own account (the app stores require it). Surveyed before writing: every table with a
-- user_id (and exercises.owner_id) has a foreign key to auth.users with ON DELETE CASCADE, so deleting the auth user removes
-- all of that user's data in one statement. Only the caller's own row can be named: the id comes from the JWT, not an argument.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
