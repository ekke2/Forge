-- Step 0 of the roles, teams and KPI plan (15 Dec 2026).
--
-- 1) Viewers become read only on tasks, board status and messages.
-- 2) Role changes are locked down in the database, not only in the app:
--    only the project owner can change a member's role, nobody can make
--    anyone an owner through the API, and the project owner can't be swapped.
-- 3) Status changes are recorded in a new status_events table by triggers,
--    so history builds up before the KPI dashboards exist.
--
-- No existing rows are changed or removed.

-- ---------------------------------------------------------------------------
-- Helpers (private schema: usable by RLS, not callable over the API)
-- ---------------------------------------------------------------------------

-- Members who may change project data: everyone except viewers.
create or replace function private.can_edit_project(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_members m
    where m.project_id = pid
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin', 'member')
  );
$$;

create or replace function private.is_project_owner(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_members m
    where m.project_id = pid
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  );
$$;

revoke all on function private.can_edit_project(uuid) from public, anon;
revoke all on function private.is_project_owner(uuid) from public, anon;
grant execute on function private.can_edit_project(uuid) to authenticated, service_role;
grant execute on function private.is_project_owner(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1) Viewers are read only
-- ---------------------------------------------------------------------------
alter policy "app_tasks: members create" on public.app_tasks
  with check (private.can_edit_project(project_id) and creator_id = (select auth.uid()));

alter policy "app_tasks: members update" on public.app_tasks
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

alter policy "app_tasks: creator or manager deletes" on public.app_tasks
  using (
    private.can_edit_project(project_id)
    and (creator_id = (select auth.uid()) or private.can_manage_project(project_id))
  );

alter policy "issue_workflow: members write" on public.issue_workflow
  with check (private.can_edit_project(project_id));

alter policy "issue_workflow: members update" on public.issue_workflow
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

alter policy "issue_workflow: members delete" on public.issue_workflow
  using (private.can_edit_project(project_id));

alter policy "messages: members post" on public.messages
  with check (private.can_edit_project(project_id) and author_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 2) Role changes
-- ---------------------------------------------------------------------------

-- Owners and admins can still add people, but never as an owner.
alter policy "members: managers add" on public.project_members
  with check (private.can_manage_project(project_id) and role <> 'owner');

-- Only the owner changes roles; the owner's own row can't be changed and
-- nobody can be promoted to owner.
drop policy "members: managers update" on public.project_members;
create policy "members: owner changes roles" on public.project_members
  for update to authenticated
  using (
    private.is_project_owner(project_id)
    and user_id <> (select p.owner_id from public.projects p where p.id = project_id)
  )
  with check (
    private.is_project_owner(project_id)
    and role <> 'owner'
  );

-- Signed-in users may update the role column only, so a membership row can't
-- be moved to another person or project.
revoke update on public.project_members from authenticated, anon;
grant update (role) on public.project_members to authenticated;

-- An admin could otherwise make themselves the project owner by updating
-- projects.owner_id through the API. Only the server (service role) may.
create or replace function private.guard_project_owner()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.owner_id is distinct from old.owner_id
     and current_user in ('authenticated', 'anon') then
    raise exception 'The project owner can''t be changed here.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_project_owner() from public, anon, authenticated;

create trigger projects_guard_owner
  before update of owner_id on public.projects
  for each row execute function private.guard_project_owner();

-- ---------------------------------------------------------------------------
-- 3) Status history
-- ---------------------------------------------------------------------------
create table public.status_events (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  task_id      uuid references public.app_tasks (id) on delete cascade,
  issue_number integer,
  from_status  workflow_status,            -- null when the item is first created
  to_status    workflow_status not null,
  changed_by   uuid references public.profiles (id) on delete set null,
  changed_at   timestamptz not null default now(),
  check ((task_id is null) <> (issue_number is null))
);

create index status_events_project_time_idx on public.status_events (project_id, changed_at);
create index status_events_task_idx         on public.status_events (task_id) where task_id is not null;
create index status_events_issue_idx        on public.status_events (project_id, issue_number) where issue_number is not null;
create index status_events_changed_by_idx   on public.status_events (changed_by);

alter table public.status_events enable row level security;

-- Readable by project members. Written only by the triggers below.
create policy "status_events: members read" on public.status_events
  for select to authenticated
  using (private.is_project_member(project_id));

revoke insert, update, delete, truncate on public.status_events from anon, authenticated;

create or replace function private.record_task_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.status_events (project_id, task_id, from_status, to_status, changed_by)
    values (
      new.project_id,
      new.id,
      case when tg_op = 'UPDATE' then old.status end,
      new.status,
      (select auth.uid())
    );
  end if;
  return null;
end;
$$;

create or replace function private.record_issue_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.status_events (project_id, issue_number, from_status, to_status, changed_by)
    values (
      new.project_id,
      new.issue_number,
      case when tg_op = 'UPDATE' then old.status end,
      new.status,
      coalesce((select auth.uid()), new.updated_by)
    );
  end if;
  return null;
end;
$$;

revoke all on function private.record_task_status()  from public, anon, authenticated;
revoke all on function private.record_issue_status() from public, anon, authenticated;

create trigger app_tasks_record_status
  after insert or update of status on public.app_tasks
  for each row execute function private.record_task_status();

create trigger issue_workflow_record_status
  after insert or update of status on public.issue_workflow
  for each row execute function private.record_issue_status();
