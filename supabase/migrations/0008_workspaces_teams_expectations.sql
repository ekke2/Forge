-- Step 1 of the roles, teams and KPI plan.
--
-- Adds a workspace above projects, teams inside a workspace, team lead and
-- developer roles, and resolution expectations (a due date plus conditions)
-- on Forge tasks.
--
-- Existing data: every project owner gets a workspace that holds their
-- projects. Project roles map to workspace roles (owner -> admin, admin ->
-- project manager, member -> member, viewer -> viewer). project_members is
-- not changed and stays the gate for project data, so nobody loses access.
-- No rows are deleted.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type workspace_role     as enum ('admin', 'project_manager', 'member', 'viewer');
create type team_role          as enum ('lead', 'developer');
create type expectation_status as enum ('open', 'overdue', 'met', 'waived');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.workspaces (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(name) between 1 and 80),
  owner_id           uuid references public.profiles (id) on delete set null,
  -- Who may connect new projects (admins always can).
  pms_can_connect    boolean not null default true,
  leads_can_connect  boolean not null default false,
  setup_completed_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index workspaces_owner_idx on public.workspaces (owner_id);

create trigger workspaces_set_updated_at
  before update on public.workspaces
  for each row execute function public.set_updated_at();

create table public.workspace_members (
  id                   uuid primary key default gen_random_uuid(),
  workspace_id         uuid not null references public.workspaces (id) on delete cascade,
  user_id              uuid not null references public.profiles (id) on delete cascade,
  role                 public.workspace_role not null default 'member',
  -- Per-person exception for connecting projects: null = the role's default.
  can_connect_projects boolean,
  created_at           timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create index workspace_members_user_idx on public.workspace_members (user_id);

create table public.teams (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 60),
  reports_to_id uuid references public.profiles (id) on delete set null,
  works_in_code boolean not null default true,
  wip_limit     integer not null default 3 check (wip_limit between 1 and 20),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (workspace_id, name)
);

create index teams_reports_to_idx on public.teams (reports_to_id);

create trigger teams_set_updated_at
  before update on public.teams
  for each row execute function public.set_updated_at();

create table public.team_members (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       public.team_role not null default 'developer',
  created_at timestamptz not null default now(),
  unique (team_id, user_id)
);

create index team_members_user_idx on public.team_members (user_id);
-- One lead per team.
create unique index team_members_one_lead on public.team_members (team_id) where role = 'lead';

create table public.team_projects (
  team_id    uuid not null references public.teams (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, project_id)
);

create index team_projects_project_idx on public.team_projects (project_id);

-- Audit trail for workspace and team role changes.
create table public.role_changes (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  team_id      uuid references public.teams (id) on delete set null,
  user_id      uuid references public.profiles (id) on delete set null,
  from_role    text,
  to_role      text,
  changed_by   uuid references public.profiles (id) on delete set null,
  changed_at   timestamptz not null default now()
);

create index role_changes_workspace_idx on public.role_changes (workspace_id, changed_at);
create index role_changes_team_idx      on public.role_changes (team_id);
create index role_changes_user_idx      on public.role_changes (user_id);
create index role_changes_changed_by_idx on public.role_changes (changed_by);

alter table public.projects  add column workspace_id uuid references public.workspaces (id) on delete restrict;
create index projects_workspace_idx on public.projects (workspace_id);

alter table public.app_tasks add column team_id uuid references public.teams (id) on delete set null;
create index app_tasks_team_idx on public.app_tasks (team_id);

create table public.work_expectations (
  id                        uuid primary key default gen_random_uuid(),
  project_id                uuid not null references public.projects (id) on delete cascade,
  task_id                   uuid not null unique references public.app_tasks (id) on delete cascade,
  assignee_id               uuid references public.profiles (id) on delete set null,
  set_by                    uuid references public.profiles (id) on delete set null,
  due_date                  date not null,
  original_due_date         date not null,
  status                    public.expectation_status not null default 'open',
  acknowledged_at           timestamptz,
  concern                   text check (char_length(concern) <= 500),
  concern_at                timestamptz,
  extension_requested_date  date,
  extension_request_reason  text check (char_length(extension_request_reason) <= 500),
  extension_requested_at    timestamptz,
  extension_count           integer not null default 0,
  -- True once any extension was agreed after the due date had passed.
  extended_late             boolean not null default false,
  last_extension_reason     text check (char_length(last_extension_reason) <= 500),
  waived_reason             text check (char_length(waived_reason) <= 500),
  done_at                   timestamptz,
  met_at                    timestamptz,
  signed_off_by             uuid references public.profiles (id) on delete set null,
  signed_off_at             timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

create index work_expectations_project_idx    on public.work_expectations (project_id);
create index work_expectations_assignee_idx   on public.work_expectations (assignee_id);
create index work_expectations_due_idx        on public.work_expectations (status, due_date);
create index work_expectations_set_by_idx     on public.work_expectations (set_by);
create index work_expectations_signed_off_idx on public.work_expectations (signed_off_by);

create trigger work_expectations_set_updated_at
  before update on public.work_expectations
  for each row execute function public.set_updated_at();

create table public.expectation_conditions (
  id             uuid primary key default gen_random_uuid(),
  expectation_id uuid not null references public.work_expectations (id) on delete cascade,
  body           text not null check (char_length(body) between 1 and 200),
  position       integer not null default 0,
  ticked_by      uuid references public.profiles (id) on delete set null,
  ticked_at      timestamptz,
  created_at     timestamptz not null default now()
);

create index expectation_conditions_expectation_idx on public.expectation_conditions (expectation_id, position);
create index expectation_conditions_ticked_by_idx   on public.expectation_conditions (ticked_by);

-- ---------------------------------------------------------------------------
-- Move existing data into workspaces (no deletes; project_members unchanged)
-- ---------------------------------------------------------------------------
insert into public.workspaces (name, owner_id)
select left(coalesce(nullif(trim(pr.display_name), ''), 'My') || '''s workspace', 80), o.owner_id
from (select distinct owner_id from public.projects) o
left join public.profiles pr on pr.id = o.owner_id;

update public.projects p
set workspace_id = w.id
from public.workspaces w
where w.owner_id = p.owner_id and p.workspace_id is null;

insert into public.workspace_members (workspace_id, user_id, role)
select distinct on (p.workspace_id, m.user_id)
  p.workspace_id,
  m.user_id,
  case m.role
    when 'owner'  then 'admin'::public.workspace_role
    when 'admin'  then 'project_manager'::public.workspace_role
    when 'member' then 'member'::public.workspace_role
    else 'viewer'::public.workspace_role
  end
from public.project_members m
join public.projects p on p.id = m.project_id
order by p.workspace_id, m.user_id,
  case m.role when 'owner' then 1 when 'admin' then 2 when 'member' then 3 else 4 end
on conflict (workspace_id, user_id) do nothing;

alter table public.projects alter column workspace_id set not null;

-- ---------------------------------------------------------------------------
-- Access helpers (private schema; each checks the caller's own rows only)
-- ---------------------------------------------------------------------------
create or replace function private.workspace_role_of(ws uuid)
returns public.workspace_role language sql stable security definer set search_path = '' as $$
  select m.role from public.workspace_members m
  where m.workspace_id = ws and m.user_id = (select auth.uid());
$$;

create or replace function private.is_workspace_member(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_workspace_admin(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = 'admin'
  );
$$;

create or replace function private.shares_workspace_with(target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.workspace_members a
    join public.workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = (select auth.uid()) and b.user_id = target
  );
$$;

create or replace function private.team_workspace(t uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select workspace_id from public.teams where id = t;
$$;

create or replace function private.leads_team(t uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members m
    where m.team_id = t and m.user_id = (select auth.uid()) and m.role = 'lead'
  );
$$;

create or replace function private.in_team(t uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members m
    where m.team_id = t and m.user_id = (select auth.uid())
  );
$$;

-- Lead of the team, or an admin of the team's workspace.
create or replace function private.can_lead_team(t uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.leads_team(t) or private.is_workspace_admin(private.team_workspace(t));
$$;

create or replace function private.workspace_on_team_plan(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p where p.workspace_id = ws and p.plan = 'team'
  );
$$;

-- Volatile on purpose: a first project creates its workspace in the same
-- statement, and the insert rule must see that new membership.
create or replace function private.can_connect_projects(ws uuid)
returns boolean language sql volatile security definer set search_path = '' as $$
  select coalesce((
    select case
      when m.role = 'admin' then true
      when m.can_connect_projects is not null then m.can_connect_projects
      when m.role = 'project_manager' then w.pms_can_connect
      when m.role = 'member' then w.leads_can_connect and exists (
        select 1 from public.team_members tm
        join public.teams t on t.id = tm.team_id
        where tm.user_id = m.user_id and tm.role = 'lead' and t.workspace_id = ws
      )
      else false
    end
    from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  ), false);
$$;

-- Can the caller lead this task: lead of its team, or a workspace admin.
create or replace function private.can_lead_task(task uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.app_tasks t
    join public.projects p on p.id = t.project_id
    where t.id = task
      and (
        (t.team_id is not null and private.leads_team(t.team_id))
        or private.is_workspace_admin(p.workspace_id)
      )
  );
$$;

create or replace function private.can_see_expectation(e uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.work_expectations x
    where x.id = e
      and (
        x.assignee_id = (select auth.uid())
        or x.set_by = (select auth.uid())
        or private.can_lead_task(x.task_id)
      )
  );
$$;

create or replace function private.is_expectation_assignee(e uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.work_expectations x
    where x.id = e and x.assignee_id = (select auth.uid())
  );
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'workspace_role_of(uuid)', 'is_workspace_member(uuid)', 'is_workspace_admin(uuid)',
    'shares_workspace_with(uuid)', 'team_workspace(uuid)', 'leads_team(uuid)', 'in_team(uuid)',
    'can_lead_team(uuid)', 'workspace_on_team_plan(uuid)', 'can_connect_projects(uuid)',
    'can_lead_task(uuid)', 'can_see_expectation(uuid)', 'is_expectation_assignee(uuid)'
  ] loop
    execute format('revoke all on function private.%s from public, anon', f);
    execute format('grant execute on function private.%s to authenticated, service_role', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Keeping projects, workspaces and teams in step (triggers)
-- ---------------------------------------------------------------------------

-- New projects go into a workspace: the one given, or the creator's own
-- (created on first use).
create or replace function private.project_default_workspace()
returns trigger language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  if new.workspace_id is null then
    select m.workspace_id into ws
    from public.workspace_members m
    join public.workspaces w on w.id = m.workspace_id
    where m.user_id = new.owner_id and m.role = 'admin'
    order by (w.owner_id = new.owner_id) desc, m.created_at
    limit 1;

    if ws is null then
      insert into public.workspaces (name, owner_id)
      select left(coalesce(nullif(trim(pr.display_name), ''), 'My') || '''s workspace', 80), new.owner_id
      from public.profiles pr where pr.id = new.owner_id
      returning id into ws;
      if ws is null then
        insert into public.workspaces (name, owner_id) values ('My workspace', new.owner_id)
        returning id into ws;
      end if;
      insert into public.workspace_members (workspace_id, user_id, role)
      values (ws, new.owner_id, 'admin');
    end if;
    new.workspace_id := ws;
  end if;
  return new;
end;
$$;

create trigger projects_default_workspace
  before insert on public.projects
  for each row execute function private.project_default_workspace();

-- Signed-in users can't move a project to another workspace.
create or replace function private.guard_project_workspace()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.workspace_id is distinct from old.workspace_id
     and current_user in ('authenticated', 'anon') then
    raise exception 'A project can''t be moved to another workspace here.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger projects_guard_workspace
  before update of workspace_id on public.projects
  for each row execute function private.guard_project_workspace();

-- Workspace admins can see and look after every project in their workspace.
create or replace function private.project_add_workspace_admins()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.project_members (project_id, user_id, role)
  select new.id, m.user_id, 'admin'
  from public.workspace_members m
  where m.workspace_id = new.workspace_id and m.role = 'admin' and m.user_id <> new.owner_id
  on conflict (project_id, user_id) do nothing;
  return null;
end;
$$;

create trigger projects_add_workspace_admins
  after insert on public.projects
  for each row execute function private.project_add_workspace_admins();

-- Anyone added to a project also joins its workspace (as a member, or a
-- viewer if they are a project viewer). Never as admin or project manager.
create or replace function private.project_member_joins_workspace()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  select p.workspace_id, new.user_id,
         case when new.role = 'viewer' then 'viewer'::public.workspace_role else 'member'::public.workspace_role end
  from public.projects p where p.id = new.project_id
  on conflict (workspace_id, user_id) do nothing;
  return null;
end;
$$;

create trigger project_members_join_workspace
  after insert on public.project_members
  for each row execute function private.project_member_joins_workspace();

-- A new workspace admin gets admin access to every project in the workspace.
create or replace function private.workspace_admin_gets_projects()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'admin' and (tg_op = 'INSERT' or old.role is distinct from 'admin') then
    insert into public.project_members (project_id, user_id, role)
    select p.id, new.user_id, 'admin'
    from public.projects p where p.workspace_id = new.workspace_id
    on conflict (project_id, user_id) do update
      set role = 'admin'
      where public.project_members.role in ('member', 'viewer');
  end if;
  return null;
end;
$$;

create trigger workspace_members_admin_projects
  after insert or update of role on public.workspace_members
  for each row execute function private.workspace_admin_gets_projects();

-- At least one admin per workspace, always.
create or replace function private.guard_last_admin()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and old.role = 'admin'
     and (tg_op = 'DELETE' or new.role <> 'admin')
     and not exists (
       select 1 from public.workspace_members m
       where m.workspace_id = old.workspace_id and m.role = 'admin' and m.id <> old.id
     ) then
    raise exception 'A workspace needs at least one admin.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger workspace_members_guard_last_admin
  before update of role or delete on public.workspace_members
  for each row execute function private.guard_last_admin();

-- Record every workspace and team role change.
create or replace function private.record_workspace_role_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.role is not distinct from old.role then
    return null;
  end if;
  insert into public.role_changes (workspace_id, user_id, from_role, to_role, changed_by)
  values (
    coalesce(new.workspace_id, old.workspace_id),
    coalesce(new.user_id, old.user_id),
    case when tg_op <> 'INSERT' then old.role::text end,
    case when tg_op <> 'DELETE' then new.role::text end,
    (select auth.uid())
  );
  return null;
end;
$$;

create trigger workspace_members_record_role
  after insert or update of role or delete on public.workspace_members
  for each row execute function private.record_workspace_role_change();

create or replace function private.record_team_role_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  if tg_op = 'UPDATE' and new.role is not distinct from old.role then
    return null;
  end if;
  select workspace_id into ws from public.teams where id = coalesce(new.team_id, old.team_id);
  if ws is null then
    return null; -- the team itself is being deleted
  end if;
  insert into public.role_changes (workspace_id, team_id, user_id, from_role, to_role, changed_by)
  values (
    ws,
    coalesce(new.team_id, old.team_id),
    coalesce(new.user_id, old.user_id),
    case when tg_op <> 'INSERT' then 'team ' || old.role::text end,
    case when tg_op <> 'DELETE' then 'team ' || new.role::text end,
    (select auth.uid())
  );
  return null;
end;
$$;

create trigger team_members_record_role
  after insert or update of role or delete on public.team_members
  for each row execute function private.record_team_role_change();

-- Team members must be in the team's workspace, and not as viewers.
create or replace function private.check_team_member()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.workspace_role;
begin
  select m.role into r
  from public.workspace_members m
  join public.teams t on t.workspace_id = m.workspace_id
  where t.id = new.team_id and m.user_id = new.user_id;
  if r is null then
    raise exception 'Add this person to the workspace before adding them to a team.';
  end if;
  if r = 'viewer' then
    raise exception 'Viewers can''t join a team.';
  end if;
  return new;
end;
$$;

create trigger team_members_check
  before insert or update of user_id, team_id on public.team_members
  for each row execute function private.check_team_member();

-- Leads may add or remove developers; only admins choose the lead.
create or replace function private.guard_team_member_role()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and not private.is_workspace_admin(private.team_workspace(coalesce(new.team_id, old.team_id)))
     and ((tg_op <> 'DELETE' and new.role = 'lead') or (tg_op <> 'INSERT' and old.role = 'lead')) then
    raise exception 'Only a workspace admin can choose or change a team lead.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger team_members_guard_role
  before insert or update or delete on public.team_members
  for each row execute function private.guard_team_member_role();

-- Linked projects must be in the team's workspace.
create or replace function private.check_team_project()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.teams t join public.projects p on p.workspace_id = t.workspace_id
    where t.id = new.team_id and p.id = new.project_id
  ) then
    raise exception 'That project is in another workspace.';
  end if;
  -- Teams are a Team plan feature: link them only to Team plan projects.
  if not exists (select 1 from public.projects p where p.id = new.project_id and p.plan = 'team') then
    raise exception 'Teams can only work on projects on the Team plan.';
  end if;
  return new;
end;
$$;

create trigger team_projects_check
  before insert on public.team_projects
  for each row execute function private.check_team_project();

-- Team members get access to the team's projects. Rows are only added (or a
-- viewer raised to member); removing someone from a team never removes
-- their project access.
create or replace function private.grant_team_project_access()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'team_members' then
    insert into public.project_members (project_id, user_id, role)
    select tp.project_id, new.user_id, 'member'
    from public.team_projects tp where tp.team_id = new.team_id
    on conflict (project_id, user_id) do update
      set role = 'member' where public.project_members.role = 'viewer';
  else
    insert into public.project_members (project_id, user_id, role)
    select new.project_id, tm.user_id, 'member'
    from public.team_members tm where tm.team_id = new.team_id
    on conflict (project_id, user_id) do update
      set role = 'member' where public.project_members.role = 'viewer';
  end if;
  return null;
end;
$$;

create trigger team_members_grant_access
  after insert on public.team_members
  for each row execute function private.grant_team_project_access();

create trigger team_projects_grant_access
  after insert on public.team_projects
  for each row execute function private.grant_team_project_access();

-- Leads can change their team's work-in-progress limit; everything else on a
-- team is for admins.
create or replace function private.guard_team_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon')
     and not private.is_workspace_admin(old.workspace_id)
     and (new.name, new.reports_to_id, new.works_in_code, new.workspace_id)
         is distinct from (old.name, old.reports_to_id, old.works_in_code, old.workspace_id) then
    raise exception 'Only a workspace admin can change this team setting.' using errcode = '42501';
  end if;
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'A team can''t move to another workspace.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger teams_guard_update
  before update on public.teams
  for each row execute function private.guard_team_update();

-- A membership row can't be moved to another person or workspace. Only
-- admins can update memberships at all (see the row rules below).
create or replace function private.guard_workspace_member_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.workspace_id is distinct from old.workspace_id or new.user_id is distinct from old.user_id then
    raise exception 'A membership can''t be moved.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger workspace_members_guard_update
  before update on public.workspace_members
  for each row execute function private.guard_workspace_member_update();

-- ---------------------------------------------------------------------------
-- Tasks: lead-only assignment on team tasks
-- ---------------------------------------------------------------------------
create or replace function private.guard_team_task()
returns trigger language plpgsql set search_path = '' as $$
declare
  is_lead boolean;
  me uuid := (select auth.uid());
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.team_id is not null then
      if not private.can_lead_team(new.team_id) then
        raise exception 'Only the team lead or an admin can add work for this team.' using errcode = '42501';
      end if;
      if not exists (select 1 from public.team_projects tp
                     where tp.team_id = new.team_id and tp.project_id = new.project_id) then
        raise exception 'This team doesn''t work on this project.';
      end if;
    end if;
    return new;
  end if;

  if new.project_id is distinct from old.project_id then
    raise exception 'A task can''t move to another project.' using errcode = '42501';
  end if;

  if old.team_id is null and new.team_id is null then
    return new;  -- tasks outside a team work as before
  end if;

  is_lead := (old.team_id is not null and private.can_lead_team(old.team_id))
          or (old.team_id is null and private.can_lead_team(new.team_id));

  if new.team_id is distinct from old.team_id then
    if not is_lead or (new.team_id is not null and not private.can_lead_team(new.team_id)) then
      raise exception 'Only the team lead or an admin can move work between teams.' using errcode = '42501';
    end if;
    if new.team_id is not null and not exists (
      select 1 from public.team_projects tp where tp.team_id = new.team_id and tp.project_id = new.project_id
    ) then
      raise exception 'This team doesn''t work on this project.';
    end if;
  end if;

  if is_lead then
    return new;
  end if;

  if (new.assignee_id, new.due_date) is distinct from (old.assignee_id, old.due_date) then
    raise exception 'Only the team lead can assign this task or change its date.' using errcode = '42501';
  end if;
  if (new.title, new.description, new.priority, new.linked_issue_number)
     is distinct from (old.title, old.description, old.priority, old.linked_issue_number) then
    raise exception 'Only the team lead can edit this task.' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and old.assignee_id is distinct from me then
    raise exception 'Only the person assigned can change this task''s status.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger app_tasks_guard_team
  before insert or update on public.app_tasks
  for each row execute function private.guard_team_task();

alter policy "app_tasks: creator or manager deletes" on public.app_tasks
  using (
    private.can_edit_project(project_id)
    and (
      (team_id is null and (creator_id = (select auth.uid()) or private.can_manage_project(project_id)))
      or (team_id is not null and private.can_lead_team(team_id))
    )
  );

-- Task changes flow into its expectation.
create or replace function private.sync_expectation_from_task()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee_id is distinct from old.assignee_id then
    update public.work_expectations
    set assignee_id = new.assignee_id, acknowledged_at = null, concern = null, concern_at = null
    where task_id = new.id;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'done' then
      update public.work_expectations x
      set done_at = now(),
          -- No conditions: finishing the task is enough.
          status = case when not exists (select 1 from public.expectation_conditions c where c.expectation_id = x.id)
                        and x.status in ('open', 'overdue') then 'met'::public.expectation_status else x.status end,
          met_at = case when not exists (select 1 from public.expectation_conditions c where c.expectation_id = x.id)
                        and x.status in ('open', 'overdue') then now() else x.met_at end
      where x.task_id = new.id;
    elsif old.status = 'done' then
      update public.work_expectations set done_at = null where task_id = new.id and status <> 'met';
    end if;
  end if;
  return null;
end;
$$;

create trigger app_tasks_sync_expectation
  after update of assignee_id, status on public.app_tasks
  for each row execute function private.sync_expectation_from_task();

-- ---------------------------------------------------------------------------
-- Expectations: who may change what
-- ---------------------------------------------------------------------------
create or replace function private.guard_expectation()
returns trigger language plpgsql set search_path = '' as $$
declare
  lead boolean;
  task_status public.workflow_status;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not exists (select 1 from public.app_tasks t
                   where t.id = new.task_id and t.team_id is not null and t.project_id = new.project_id) then
      raise exception 'Expectations are set on team tasks.';
    end if;
    new.set_by := (select auth.uid());
    new.original_due_date := new.due_date;
    new.assignee_id := (select t.assignee_id from public.app_tasks t where t.id = new.task_id);
    new.status := 'open';
    new.extension_count := 0;
    new.extended_late := false;
    new.acknowledged_at := null;
    new.done_at := null;
    new.met_at := null;
    new.signed_off_by := null;
    new.signed_off_at := null;
    return new;
  end if;

  if (new.id, new.project_id, new.task_id, new.original_due_date, new.set_by, new.created_at)
     is distinct from (old.id, old.project_id, old.task_id, old.original_due_date, old.set_by, old.created_at) then
    raise exception 'These details of an expectation can''t be changed.' using errcode = '42501';
  end if;
  -- Kept in step by the task itself.
  new.assignee_id := old.assignee_id;
  new.done_at := old.done_at;

  lead := private.can_lead_task(old.task_id);

  if not lead then
    -- The assignee may acknowledge, flag a concern and ask for more time.
    if old.assignee_id is distinct from (select auth.uid()) then
      raise exception 'Only the assignee or the team lead can change this expectation.' using errcode = '42501';
    end if;
    if (new.due_date, new.status, new.extension_count, new.extended_late, new.last_extension_reason,
        new.waived_reason, new.met_at, new.signed_off_by, new.signed_off_at)
       is distinct from
       (old.due_date, old.status, old.extension_count, old.extended_late, old.last_extension_reason,
        old.waived_reason, old.met_at, old.signed_off_by, old.signed_off_at) then
      raise exception 'Only the team lead can change the date or sign off.' using errcode = '42501';
    end if;
    if new.extension_requested_date is distinct from old.extension_requested_date
       and new.extension_requested_date is not null then
      if new.extension_requested_date <= old.due_date then
        raise exception 'Ask for a date after the current due date.';
      end if;
      new.extension_requested_at := now();
    end if;
    if new.concern is distinct from old.concern then
      new.concern_at := case when new.concern is null then null else now() end;
    end if;
    if new.acknowledged_at is distinct from old.acknowledged_at then
      new.acknowledged_at := case when new.acknowledged_at is null then null else now() end;
    end if;
    return new;
  end if;

  -- Lead or admin. Sign-off details are only set by signing off below.
  new.met_at := old.met_at;
  new.signed_off_by := old.signed_off_by;
  new.signed_off_at := old.signed_off_at;
  if new.due_date is distinct from old.due_date then
    if old.status in ('met', 'waived') then
      raise exception 'This expectation is already closed.';
    end if;
    new.extension_count := old.extension_count + 1;
    new.extended_late := old.extended_late or current_date > old.due_date;
    new.extension_requested_date := null;
    new.extension_request_reason := null;
    new.extension_requested_at := null;
    if old.status = 'overdue' and new.due_date >= current_date then
      new.status := 'open';
    end if;
  else
    new.extension_count := old.extension_count;
    new.extended_late := old.extended_late;
  end if;

  if new.status is distinct from old.status and not (old.status = 'overdue' and new.status = 'open' and new.due_date >= current_date) then
    if new.status = 'met' then
      select t.status into task_status from public.app_tasks t where t.id = old.task_id;
      if task_status <> 'done' then
        raise exception 'The task needs to be done before you sign it off.';
      end if;
      if exists (select 1 from public.expectation_conditions c
                 where c.expectation_id = old.id and c.ticked_at is null) then
        raise exception 'Every condition needs to be ticked before you sign it off.';
      end if;
      new.met_at := now();
      new.signed_off_by := (select auth.uid());
      new.signed_off_at := now();
    elsif new.status = 'waived' then
      if coalesce(trim(new.waived_reason), '') = '' then
        raise exception 'Give a reason for waiving this expectation.';
      end if;
    else
      raise exception 'That change of status isn''t allowed.';
    end if;
  end if;
  return new;
end;
$$;

create trigger work_expectations_guard
  before insert or update on public.work_expectations
  for each row execute function private.guard_expectation();

-- Conditions: leads write them (up to 5); the assignee or lead ticks them.
create or replace function private.guard_condition()
returns trigger language plpgsql set search_path = '' as $$
declare
  x_task uuid;
  x_status public.expectation_status;
begin
  select task_id, status into x_task, x_status
  from public.work_expectations where id = coalesce(new.expectation_id, old.expectation_id);

  if tg_op = 'INSERT' then
    if (select count(*) from public.expectation_conditions where expectation_id = new.expectation_id) >= 5 then
      raise exception 'An expectation can have up to 5 conditions.';
    end if;
  end if;

  if current_user not in ('authenticated', 'anon') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if x_status in ('met', 'waived') then
    raise exception 'This expectation is already closed.';
  end if;

  if tg_op = 'UPDATE' then
    if new.expectation_id is distinct from old.expectation_id then
      raise exception 'A condition can''t move.' using errcode = '42501';
    end if;
    if new.ticked_at is distinct from old.ticked_at then
      new.ticked_at := case when new.ticked_at is null then null else now() end;
      new.ticked_by := case when new.ticked_at is null then null else (select auth.uid()) end;
    else
      new.ticked_by := old.ticked_by;
    end if;
    if (new.body, new.position) is distinct from (old.body, old.position)
       and not private.can_lead_task(x_task) then
      raise exception 'Only the team lead can change a condition.' using errcode = '42501';
    end if;
  elsif tg_op = 'INSERT' then
    new.ticked_by := null;
    new.ticked_at := null;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger expectation_conditions_guard
  before insert or update or delete on public.expectation_conditions
  for each row execute function private.guard_condition();

do $$
declare f text;
begin
  foreach f in array array[
    'project_default_workspace()', 'guard_project_workspace()', 'project_add_workspace_admins()',
    'project_member_joins_workspace()', 'workspace_admin_gets_projects()', 'guard_last_admin()',
    'record_workspace_role_change()', 'record_team_role_change()', 'check_team_member()',
    'guard_team_member_role()', 'check_team_project()', 'grant_team_project_access()',
    'guard_team_update()', 'guard_workspace_member_update()', 'guard_team_task()',
    'sync_expectation_from_task()', 'guard_expectation()', 'guard_condition()'
  ] loop
    execute format('revoke all on function private.%s from public, anon, authenticated', f);
  end loop;
end;
$$;

-- The guard triggers that are not SECURITY DEFINER run as the caller, under
-- the caller's own row rules, and use the private helpers above.

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.workspaces             enable row level security;
alter table public.workspace_members      enable row level security;
alter table public.teams                  enable row level security;
alter table public.team_members           enable row level security;
alter table public.team_projects          enable row level security;
alter table public.role_changes           enable row level security;
alter table public.work_expectations      enable row level security;
alter table public.expectation_conditions enable row level security;

create policy "workspaces: members read" on public.workspaces
  for select to authenticated using (private.is_workspace_member(id));
create policy "workspaces: admins update" on public.workspaces
  for update to authenticated
  using (private.is_workspace_admin(id)) with check (private.is_workspace_admin(id));

create policy "workspace_members: members read" on public.workspace_members
  for select to authenticated using (private.is_workspace_member(workspace_id));
create policy "workspace_members: admins add" on public.workspace_members
  for insert to authenticated with check (private.is_workspace_admin(workspace_id));
create policy "workspace_members: admins update" on public.workspace_members
  for update to authenticated
  using (private.is_workspace_admin(workspace_id)) with check (private.is_workspace_admin(workspace_id));
create policy "workspace_members: admins remove" on public.workspace_members
  for delete to authenticated using (private.is_workspace_admin(workspace_id));

create policy "teams: workspace members read" on public.teams
  for select to authenticated using (private.is_workspace_member(workspace_id));
create policy "teams: admins create on Team plan" on public.teams
  for insert to authenticated
  with check (private.is_workspace_admin(workspace_id) and private.workspace_on_team_plan(workspace_id));
create policy "teams: admins or lead update" on public.teams
  for update to authenticated
  using (private.is_workspace_admin(workspace_id) or private.leads_team(id))
  with check (private.is_workspace_admin(workspace_id) or private.leads_team(id));
create policy "teams: admins delete" on public.teams
  for delete to authenticated using (private.is_workspace_admin(workspace_id));

create policy "team_members: workspace members read" on public.team_members
  for select to authenticated using (private.is_workspace_member(private.team_workspace(team_id)));
create policy "team_members: admins or lead add" on public.team_members
  for insert to authenticated with check (private.can_lead_team(team_id));
create policy "team_members: admins change roles" on public.team_members
  for update to authenticated
  using (private.is_workspace_admin(private.team_workspace(team_id)))
  with check (private.is_workspace_admin(private.team_workspace(team_id)));
create policy "team_members: admins or lead remove" on public.team_members
  for delete to authenticated using (private.can_lead_team(team_id));

create policy "team_projects: workspace members read" on public.team_projects
  for select to authenticated using (private.is_workspace_member(private.team_workspace(team_id)));
create policy "team_projects: admins link" on public.team_projects
  for insert to authenticated with check (private.is_workspace_admin(private.team_workspace(team_id)));
create policy "team_projects: admins unlink" on public.team_projects
  for delete to authenticated using (private.is_workspace_admin(private.team_workspace(team_id)));

create policy "role_changes: admins read" on public.role_changes
  for select to authenticated using (private.is_workspace_admin(workspace_id));
revoke insert, update, delete, truncate on public.role_changes from anon, authenticated;

create policy "work_expectations: involved read" on public.work_expectations
  for select to authenticated using (
    assignee_id = (select auth.uid()) or set_by = (select auth.uid()) or private.can_lead_task(task_id)
  );
create policy "work_expectations: lead creates" on public.work_expectations
  for insert to authenticated with check (private.can_lead_task(task_id));
create policy "work_expectations: lead or assignee updates" on public.work_expectations
  for update to authenticated
  using (assignee_id = (select auth.uid()) or private.can_lead_task(task_id))
  with check (assignee_id = (select auth.uid()) or private.can_lead_task(task_id));
create policy "work_expectations: lead deletes" on public.work_expectations
  for delete to authenticated using (private.can_lead_task(task_id));

create policy "expectation_conditions: involved read" on public.expectation_conditions
  for select to authenticated using (private.can_see_expectation(expectation_id));
create policy "expectation_conditions: lead adds" on public.expectation_conditions
  for insert to authenticated with check (
    exists (select 1 from public.work_expectations x
            where x.id = expectation_id and private.can_lead_task(x.task_id))
  );
create policy "expectation_conditions: lead or assignee ticks" on public.expectation_conditions
  for update to authenticated
  using (
    private.is_expectation_assignee(expectation_id)
    or exists (select 1 from public.work_expectations x
               where x.id = expectation_id and private.can_lead_task(x.task_id))
  )
  with check (
    private.is_expectation_assignee(expectation_id)
    or exists (select 1 from public.work_expectations x
               where x.id = expectation_id and private.can_lead_task(x.task_id))
  );
create policy "expectation_conditions: lead removes" on public.expectation_conditions
  for delete to authenticated using (
    exists (select 1 from public.work_expectations x
            where x.id = expectation_id and private.can_lead_task(x.task_id))
  );

-- New projects: the caller must be allowed to connect projects in the
-- workspace (the default workspace is one they administer).
alter policy "projects: owner creates" on public.projects
  with check (
    owner_id = (select auth.uid())
    and private.can_connect_projects(workspace_id)
  );

-- Colleagues in the same workspace can see each other's names and avatars.
alter policy "profiles: read self or teammates" on public.profiles
  using (
    id = (select auth.uid())
    or private.shares_project_with(id)
    or private.shares_workspace_with(id)
  );

-- ---------------------------------------------------------------------------
-- Nightly: mark expectations overdue the day after their due date
-- ---------------------------------------------------------------------------
select cron.schedule(
  'forge-expectations-overdue',
  '10 0 * * *',
  $$
  update public.work_expectations
  set status = 'overdue'
  where status = 'open' and due_date < current_date;
  $$
);
