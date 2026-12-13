-- Security hardening, from the Supabase database linter.

-- ---------------------------------------------------------------------------
-- 1) Trigger-only functions must not be callable through the API.
--    Triggers still fire: EXECUTE is only checked when the trigger is created.
-- ---------------------------------------------------------------------------
revoke execute on function public.handle_new_user()    from public, anon, authenticated;
revoke execute on function public.handle_new_project() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) Access-control helpers: logged-out users have no reason to call them.
--    Signed-in users keep EXECUTE because every RLS policy calls these as the
--    querying role. They only answer questions about the caller's own
--    membership (auth.uid()), so exposing them to `authenticated` leaks nothing.
-- ---------------------------------------------------------------------------
revoke execute on function public.is_project_member(uuid)   from public, anon;
revoke execute on function public.can_manage_project(uuid)  from public, anon;
revoke execute on function public.shares_project_with(uuid) from public, anon;

-- Every policy here is keyed on auth.uid(), so none can ever match a
-- logged-out request. Scope them to `authenticated` so anon queries get empty
-- results instead of evaluating (now-revoked) helper functions.
do $$
declare p record;
begin
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public' and roles = '{public}'
  loop
    execute format('alter policy %I on public.%I to authenticated',
                   p.policyname, p.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3) Pin search_path on the one function that didn't set it.
-- ---------------------------------------------------------------------------
alter function public.set_updated_at() set search_path = '';

-- ---------------------------------------------------------------------------
-- 4) pg_net out of the public schema. It isn't relocatable, so drop and
--    recreate it in `extensions` (its functions stay in the `net` schema, so
--    the cron job's net.http_get call is unaffected). Any queued, unsent
--    requests are discarded.
-- ---------------------------------------------------------------------------
create schema if not exists extensions;
do $$
begin
  if exists (
    select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_net' and n.nspname <> 'extensions'
  ) then
    drop extension pg_net;
  end if;
end $$;
create extension if not exists pg_net schema extensions;
