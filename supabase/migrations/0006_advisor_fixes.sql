-- Clears the Supabase advisor warnings reported on 15 Dec 2026.
--
-- 1) "Signed-in users can execute SECURITY DEFINER function" (3 warnings)
-- 2) "Auth RLS initialization plan" (10 warnings)
-- 3) "Unindexed foreign keys" (4 info notices)
--
-- Nothing here changes who can see or change which rows.

-- ---------------------------------------------------------------------------
-- 1) Move the RLS helper functions out of the API.
--
--    is_project_member, can_manage_project and shares_project_with must stay
--    SECURITY DEFINER (they read project_members, whose own policies call them,
--    so SECURITY INVOKER would recurse) and signed-in users must keep EXECUTE
--    (policies run them as the querying role). What the linter objects to is
--    that, living in `public`, they are also callable directly at
--    /rest/v1/rpc/<name>. A schema that is not in the API's exposed schemas
--    keeps them working for RLS but unreachable over HTTP.
--
--    Policies store functions by OID, so every existing policy keeps pointing
--    at the same function after the move; grants move with the function too.
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

alter function public.is_project_member(uuid)   set schema private;
alter function public.can_manage_project(uuid)  set schema private;
alter function public.shares_project_with(uuid) set schema private;

-- ---------------------------------------------------------------------------
-- 2) Evaluate auth.uid() once per query instead of once per row.
--    `(select auth.uid())` returns the same value; Postgres just caches it.
-- ---------------------------------------------------------------------------
alter policy "profiles: insert self" on public.profiles
  with check (id = (select auth.uid()));

alter policy "profiles: read self or teammates" on public.profiles
  using (id = (select auth.uid()) or private.shares_project_with(id));

alter policy "profiles: update self" on public.profiles
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

alter policy "projects: members read" on public.projects
  using (owner_id = (select auth.uid()) or private.is_project_member(id));

alter policy "projects: owner creates" on public.projects
  with check (owner_id = (select auth.uid()));

alter policy "projects: owner deletes" on public.projects
  using (owner_id = (select auth.uid()));

alter policy "app_tasks: members create" on public.app_tasks
  with check (private.is_project_member(project_id) and creator_id = (select auth.uid()));

alter policy "app_tasks: creator or manager deletes" on public.app_tasks
  using (
    private.is_project_member(project_id)
    and (creator_id = (select auth.uid()) or private.can_manage_project(project_id))
  );

alter policy "messages: members post" on public.messages
  with check (private.is_project_member(project_id) and author_id = (select auth.uid()));

alter policy "messages: author or manager deletes" on public.messages
  using (author_id = (select auth.uid()) or private.can_manage_project(project_id));

-- ---------------------------------------------------------------------------
-- 3) Cover the four foreign keys that had no index, so deleting a profile
--    (which cascades or nulls these columns) doesn't scan whole tables.
-- ---------------------------------------------------------------------------
create index if not exists activity_actor_idx         on public.activity (actor_id);
create index if not exists app_tasks_creator_idx      on public.app_tasks (creator_id);
create index if not exists issue_workflow_updated_by_idx on public.issue_workflow (updated_by);
create index if not exists messages_author_idx        on public.messages (author_id);
