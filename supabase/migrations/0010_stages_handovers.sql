-- Step 3 of the roles, teams and KPI plan: handovers between teams.
--
-- 1. Stages: each project can have stages in order (for example Design,
--    Development, QA, Release). Each stage belongs to one team that works on
--    the project. Workspace admins and project managers set them up.
-- 2. One task moves from stage to stage. Its status (Todo to Done) is the
--    status within its current stage. When a stage is done, the assignee or
--    the lead hands the task over with a note and a checklist. The receiving
--    lead accepts it (it lands in their Todo column) or sends it back with a
--    reason. A lead can also send a task back to an earlier stage.
-- 3. Expectations per stage: each lead sets the due date and conditions for
--    their own stage. A project manager can add one overall target date.
-- 4. Status history now records the stage, for time-per-stage numbers later.
--
-- Existing data: only new tables and new empty columns are added. The one
-- existing rule that changes is "one expectation per task", which becomes
-- "one expectation per task per stage". No rows are deleted.

-- ---------------------------------------------------------------------------
-- New types and tables
-- ---------------------------------------------------------------------------
create type public.handover_kind   as enum ('forward', 'send_back');
create type public.handover_status as enum ('pending', 'accepted', 'declined', 'cancelled');

create table public.project_stages (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  -- No "on delete" action: a team that owns a stage can't be deleted until
  -- the stage moves to another team.
  team_id     uuid not null references public.teams (id),
  name        text not null check (char_length(trim(name)) between 1 and 40),
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (project_id, name)
);

create index project_stages_project_idx on public.project_stages (project_id, position);
create index project_stages_team_idx    on public.project_stages (team_id);

create trigger project_stages_set_updated_at
  before update on public.project_stages
  for each row execute function public.set_updated_at();

-- A stage with tasks or history can't be removed (checked at the end of each
-- statement, so deleting a whole project still works).
alter table public.app_tasks
  add column stage_id    uuid references public.project_stages (id),
  add column target_date date;
create index app_tasks_stage_idx on public.app_tasks (stage_id);

alter table public.status_events
  add column stage_id uuid references public.project_stages (id);
create index status_events_stage_idx on public.status_events (stage_id) where stage_id is not null;

create table public.handovers (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects (id) on delete cascade,
  task_id          uuid not null references public.app_tasks (id) on delete cascade,
  from_stage_id    uuid not null references public.project_stages (id),
  to_stage_id      uuid not null references public.project_stages (id),
  kind             public.handover_kind not null default 'forward',
  status           public.handover_status not null default 'pending',
  handed_by        uuid references public.profiles (id) on delete set null,
  -- Who did the work in the stage it left, so work sent back returns to them.
  from_assignee_id uuid references public.profiles (id) on delete set null,
  note             text check (char_length(note) <= 1000),
  checklist        text[] not null default '{}'
                   check (cardinality(checklist) <= 10),
  responded_by     uuid references public.profiles (id) on delete set null,
  responded_at     timestamptz,
  response_reason  text check (char_length(response_reason) <= 500),
  created_at       timestamptz not null default now(),
  check (from_stage_id <> to_stage_id)
);

-- At most one handover waits on a task at a time.
create unique index handovers_one_pending on public.handovers (task_id) where status = 'pending';
create index handovers_task_idx         on public.handovers (task_id, created_at);
create index handovers_project_idx      on public.handovers (project_id, created_at);
create index handovers_to_stage_idx     on public.handovers (to_stage_id);
create index handovers_from_stage_idx   on public.handovers (from_stage_id);
create index handovers_handed_by_idx    on public.handovers (handed_by);
create index handovers_from_assignee_idx on public.handovers (from_assignee_id);
create index handovers_responded_by_idx on public.handovers (responded_by);

-- Expectations: one per task per stage (tasks without stages keep one).
alter table public.work_expectations
  add column stage_id uuid references public.project_stages (id);
alter table public.work_expectations drop constraint work_expectations_task_id_key;
alter table public.work_expectations
  add constraint work_expectations_task_stage_key unique nulls not distinct (task_id, stage_id);
create index work_expectations_stage_idx on public.work_expectations (stage_id) where stage_id is not null;

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------

-- Workspace admins and project managers run the project-wide setup.
create or replace function private.can_manage_stages(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.projects p
    join public.workspace_members m on m.workspace_id = p.workspace_id
    where p.id = pid
      and m.user_id = (select auth.uid())
      and m.role in ('admin', 'project_manager')
  );
$$;

-- Lead of the team that owns a stage, or a workspace admin.
create or replace function private.can_lead_stage(s uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_stages st
    join public.projects p on p.id = st.project_id
    where st.id = s
      and (private.leads_team(st.team_id) or private.is_workspace_admin(p.workspace_id))
  );
$$;

-- Lead check for an expectation: an expectation that belongs to a stage is
-- led by that stage's team, even after the task has moved on.
create or replace function private.can_lead_expectation(task uuid, iw uuid, stage uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when stage is not null then private.can_lead_stage(stage)
    else private.can_lead_work(task, iw)
  end;
$$;

create or replace function private.can_see_expectation(e uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.work_expectations x
    where x.id = e
      and (
        x.assignee_id = (select auth.uid())
        or x.set_by = (select auth.uid())
        or private.can_lead_expectation(x.task_id, x.issue_workflow_id, x.stage_id)
      )
  );
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'can_manage_stages(uuid)', 'can_lead_stage(uuid)',
    'can_lead_expectation(uuid, uuid, uuid)', 'can_see_expectation(uuid)'
  ] loop
    execute format('revoke all on function private.%s from public, anon', f);
    execute format('grant execute on function private.%s to authenticated, service_role', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Stages: who sets them up, and what keeps them consistent
-- ---------------------------------------------------------------------------
create or replace function private.guard_stage()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.project_id is distinct from old.project_id then
    raise exception 'A stage can''t move to another project.' using errcode = '42501';
  end if;
  new.name := trim(new.name);
  if tg_op = 'INSERT' or new.team_id is distinct from old.team_id then
    if not exists (select 1 from public.team_projects tp
                   where tp.team_id = new.team_id and tp.project_id = new.project_id) then
      raise exception 'This team doesn''t work on this project. Link the team to the project first.';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.team_id is distinct from old.team_id then
    if exists (select 1 from public.app_tasks t where t.stage_id = old.id) then
      raise exception 'This stage has tasks in it. Move or finish them before giving the stage to another team.';
    end if;
    if exists (select 1 from public.handovers h where h.to_stage_id = old.id and h.status = 'pending') then
      raise exception 'A handover is waiting for this stage. Accept or send it back first.';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.guard_stage() from public, anon, authenticated;

create trigger project_stages_guard
  before insert or update on public.project_stages
  for each row execute function private.guard_stage();

-- ---------------------------------------------------------------------------
-- Status history records the stage too
-- ---------------------------------------------------------------------------
create or replace function private.record_task_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT'
     or new.status is distinct from old.status
     or new.stage_id is distinct from old.stage_id then
    insert into public.status_events (project_id, task_id, from_status, to_status, changed_by, stage_id)
    values (
      new.project_id,
      new.id,
      case when tg_op = 'UPDATE' then old.status end,
      new.status,
      (select auth.uid()),
      new.stage_id
    );
  end if;
  return null;
end;
$$;

revoke all on function private.record_task_status() from public, anon, authenticated;

drop trigger app_tasks_record_status on public.app_tasks;
create trigger app_tasks_record_status
  after insert or update of status, stage_id on public.app_tasks
  for each row execute function private.record_task_status();

-- ---------------------------------------------------------------------------
-- Team tasks: Step 2 rules, plus stages and the overall target date
-- ---------------------------------------------------------------------------
create or replace function private.guard_team_task()
returns trigger language plpgsql set search_path = '' as $$
declare
  is_lead boolean;
  me uuid := (select auth.uid());
  stage_team uuid;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.claimed_at := null;
    if new.target_date is not null and not private.can_manage_stages(new.project_id) then
      raise exception 'Only an admin or a project manager can set the overall target date.' using errcode = '42501';
    end if;
    -- A task placed in a stage belongs to that stage's team.
    if new.stage_id is not null then
      select st.team_id into stage_team from public.project_stages st
      where st.id = new.stage_id and st.project_id = new.project_id;
      if stage_team is null then
        raise exception 'That stage isn''t part of this project.';
      end if;
      new.team_id := stage_team;
    elsif new.team_id is not null then
      -- New team work starts in the team's first stage, if it has one.
      select st.id into new.stage_id from public.project_stages st
      where st.project_id = new.project_id and st.team_id = new.team_id
      order by st.position, st.created_at
      limit 1;
    end if;
    if new.team_id is null then
      if new.open_to_claim then
        raise exception 'Only team tasks can be opened for the team to pick up.';
      end if;
      return new;
    end if;
    if not private.can_lead_team(new.team_id) then
      raise exception 'Only the team lead or an admin can add work for this team.' using errcode = '42501';
    end if;
    if not exists (select 1 from public.team_projects tp
                   where tp.team_id = new.team_id and tp.project_id = new.project_id) then
      raise exception 'This team doesn''t work on this project.';
    end if;
    if new.open_to_claim and new.assignee_id is not null then
      raise exception 'A task that is open to pick up can''t have an assignee yet.';
    end if;
    return new;
  end if;

  if new.project_id is distinct from old.project_id then
    raise exception 'A task can''t move to another project.' using errcode = '42501';
  end if;
  if new.stage_id is distinct from old.stage_id then
    raise exception 'Tasks move between stages by handover.' using errcode = '42501';
  end if;
  if old.stage_id is not null and new.team_id is distinct from old.team_id then
    raise exception 'This task belongs to its stage''s team. Hand it over to move it to another team.' using errcode = '42501';
  end if;
  if new.target_date is distinct from old.target_date and not private.can_manage_stages(old.project_id) then
    raise exception 'Only an admin or a project manager can change the overall target date.' using errcode = '42501';
  end if;

  if old.team_id is null and new.team_id is null then
    -- Tasks outside a team work as before.
    new.open_to_claim := false;
    new.claimed_at := null;
    return new;
  end if;

  is_lead := (old.team_id is not null and private.can_lead_team(old.team_id))
          or (old.team_id is null and private.can_lead_team(new.team_id));

  if not is_lead then
    -- Picking up open work, or handing back work they picked up. Nothing
    -- else may change in the same update.
    if old.team_id is not null
       and (new.team_id, new.title, new.description, new.priority, new.linked_issue_number, new.due_date, new.status, new.target_date)
           is not distinct from
           (old.team_id, old.title, old.description, old.priority, old.linked_issue_number, old.due_date, old.status, old.target_date) then
      if new.assignee_id = me and old.assignee_id is distinct from me then
        if old.assignee_id is not null then
          raise exception 'Someone else picked this up first.' using errcode = '42501';
        end if;
        if not old.open_to_claim then
          raise exception 'This task isn''t open to pick up.' using errcode = '42501';
        end if;
        if not private.in_team(old.team_id) then
          raise exception 'Only members of this team can pick it up.' using errcode = '42501';
        end if;
        perform private.check_wip_limit(old.team_id, me);
        new.open_to_claim := false;
        new.claimed_at := now();
        return new;
      end if;
      if old.assignee_id = me and new.assignee_id is null then
        if old.claimed_at is null then
          raise exception 'Your lead assigned this to you, so ask them to reassign it.' using errcode = '42501';
        end if;
        new.open_to_claim := true;
        new.claimed_at := null;
        return new;
      end if;
    end if;
    if (new.open_to_claim, new.claimed_at) is distinct from (old.open_to_claim, old.claimed_at) then
      raise exception 'Only the team lead can open a task for the team to pick up.' using errcode = '42501';
    end if;
  end if;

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
    if new.team_id is null then
      new.open_to_claim := false;
      new.claimed_at := null;
      return new;
    end if;
    if new.assignee_id is distinct from old.assignee_id then
      -- A lead's assignment replaces any claim.
      new.claimed_at := null;
      if new.assignee_id is not null then
        new.open_to_claim := false;
      end if;
    else
      new.claimed_at := old.claimed_at;
    end if;
    if new.open_to_claim and new.assignee_id is not null then
      raise exception 'Unassign the task before opening it for the team to pick up.';
    end if;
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

revoke all on function private.guard_team_task() from public, anon, authenticated;

-- A task waiting on a handover stays done until the next team answers.
create or replace function private.guard_task_pending_handover()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.status is distinct from old.status
     and exists (select 1 from public.handovers h where h.task_id = old.id and h.status = 'pending') then
    raise exception 'This task is waiting for the next team to accept it. Take the handover back first to change its status.';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_task_pending_handover() from public, anon, authenticated;

create trigger app_tasks_guard_pending_handover
  before update of status on public.app_tasks
  for each row execute function private.guard_task_pending_handover();

-- Task changes flow into the expectation for its current stage.
create or replace function private.sync_expectation_from_task()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee_id is distinct from old.assignee_id then
    update public.work_expectations
    set assignee_id = new.assignee_id, acknowledged_at = null, concern = null, concern_at = null
    where task_id = new.id and stage_id is not distinct from new.stage_id;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'done' then
      update public.work_expectations x
      set done_at = now(),
          -- No conditions: finishing the stage is enough.
          status = case when not exists (select 1 from public.expectation_conditions c where c.expectation_id = x.id)
                        and x.status in ('open', 'overdue') then 'met'::public.expectation_status else x.status end,
          met_at = case when not exists (select 1 from public.expectation_conditions c where c.expectation_id = x.id)
                        and x.status in ('open', 'overdue') then now() else x.met_at end
      where x.task_id = new.id and x.stage_id is not distinct from new.stage_id;
    elsif old.status = 'done' then
      update public.work_expectations set done_at = null
      where task_id = new.id and stage_id is not distinct from new.stage_id and status <> 'met';
    end if;
  end if;
  return null;
end;
$$;

revoke all on function private.sync_expectation_from_task() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Handovers
-- ---------------------------------------------------------------------------
create or replace function private.guard_handover()
returns trigger language plpgsql set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  t record;
  cur_pos integer;
  next_stage uuid;
  to_pos integer;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    select tk.id, tk.project_id, tk.stage_id, tk.status, tk.assignee_id
    into t from public.app_tasks tk where tk.id = new.task_id;
    if t.id is null then
      raise exception 'That task wasn''t found.';
    end if;
    if t.stage_id is null then
      raise exception 'This task isn''t in a stage, so it can''t be handed over.';
    end if;
    if exists (select 1 from public.handovers h where h.task_id = t.id and h.status = 'pending') then
      raise exception 'A handover for this task is already waiting.';
    end if;

    new.project_id := t.project_id;
    new.from_stage_id := t.stage_id;
    new.handed_by := me;
    new.from_assignee_id := t.assignee_id;
    new.response_reason := null;
    new.checklist := coalesce(
      array(select left(trim(c), 200) from unnest(new.checklist) c where trim(c) <> ''),
      '{}'
    );
    new.note := nullif(trim(new.note), '');
    select position into cur_pos from public.project_stages where id = t.stage_id;

    if new.kind = 'forward' then
      if not (t.assignee_id = me or private.can_lead_stage(t.stage_id)) then
        raise exception 'Only the person assigned or the team lead can hand this over.' using errcode = '42501';
      end if;
      if t.status <> 'done' then
        raise exception 'Mark the task done in this stage before handing it over.';
      end if;
      if exists (select 1 from public.work_expectations x
                 where x.task_id = t.id and x.stage_id = t.stage_id and x.status in ('open', 'overdue')) then
        raise exception 'The team lead needs to sign off this stage''s expectation before it''s handed over.';
      end if;
      select st.id into next_stage from public.project_stages st
      where st.project_id = t.project_id
        and (st.position > cur_pos or (st.position = cur_pos and st.id > t.stage_id))
      order by st.position, st.id
      limit 1;
      if next_stage is null then
        raise exception 'This is the last stage, so there''s no one to hand it over to.';
      end if;
      new.to_stage_id := next_stage;
      new.status := 'pending';
      new.responded_by := null;
      new.responded_at := null;
    else
      -- Sending work back to an earlier stage: it lands there straight away.
      if not private.can_lead_stage(t.stage_id) then
        raise exception 'Only the team lead can send work back.' using errcode = '42501';
      end if;
      if new.note is null then
        raise exception 'Say why the work is going back.';
      end if;
      select st.position into to_pos from public.project_stages st
      where st.id = new.to_stage_id and st.project_id = t.project_id;
      if to_pos is null then
        raise exception 'That stage isn''t part of this project.';
      end if;
      if to_pos > cur_pos or (to_pos = cur_pos and new.to_stage_id >= t.stage_id) then
        raise exception 'Work can only be sent back to an earlier stage.';
      end if;
      new.status := 'accepted';
      new.responded_by := me;
      new.responded_at := now();
    end if;
    return new;
  end if;

  -- Answering a handover.
  if (new.id, new.project_id, new.task_id, new.from_stage_id, new.to_stage_id, new.kind,
      new.handed_by, new.from_assignee_id, new.note, new.checklist, new.created_at)
     is distinct from
     (old.id, old.project_id, old.task_id, old.from_stage_id, old.to_stage_id, old.kind,
      old.handed_by, old.from_assignee_id, old.note, old.checklist, old.created_at) then
    raise exception 'A handover can''t be edited. Take it back and hand it over again.' using errcode = '42501';
  end if;
  if old.status <> 'pending' then
    raise exception 'This handover has already been answered.';
  end if;
  if new.status = 'accepted' then
    if not private.can_lead_stage(old.to_stage_id) then
      raise exception 'Only the lead of the receiving team can accept this.' using errcode = '42501';
    end if;
    new.response_reason := nullif(trim(new.response_reason), '');
  elsif new.status = 'declined' then
    if not private.can_lead_stage(old.to_stage_id) then
      raise exception 'Only the lead of the receiving team can send this back.' using errcode = '42501';
    end if;
    new.response_reason := nullif(trim(new.response_reason), '');
    if new.response_reason is null then
      raise exception 'Say why you''re sending it back.';
    end if;
  elsif new.status = 'cancelled' then
    if not (old.handed_by = me or private.can_lead_stage(old.from_stage_id)) then
      raise exception 'Only the person who handed it over or their lead can take it back.' using errcode = '42501';
    end if;
    new.response_reason := null;
  else
    raise exception 'That change isn''t allowed.';
  end if;
  new.responded_by := me;
  new.responded_at := now();
  return new;
end;
$$;

revoke all on function private.guard_handover() from public, anon, authenticated;

create trigger handovers_guard
  before insert or update on public.handovers
  for each row execute function private.guard_handover();

-- Moves the task once a handover lands. Runs with the table owner's rights
-- because the task changes team and stage, which members can't do directly.
create or replace function private.apply_handover()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  to_team uuid;
  back_to uuid;
begin
  if new.status <> 'accepted' or (tg_op = 'UPDATE' and old.status = 'accepted') then
    if tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'declined' then
      -- Sent back: the task returns to the team that handed it over.
      update public.app_tasks set status = 'in_progress', completed_at = null
      where id = new.task_id and stage_id = new.from_stage_id;
    end if;
    return null;
  end if;

  select team_id into to_team from public.project_stages where id = new.to_stage_id;

  if new.kind = 'forward' then
    update public.app_tasks
    set stage_id = new.to_stage_id,
        team_id = to_team,
        status = 'todo',
        assignee_id = null,
        open_to_claim = false,
        claimed_at = null,
        completed_at = null
    where id = new.task_id and stage_id = new.from_stage_id;
  else
    -- Back to whoever last did the work in that stage, if still on the team.
    select h.from_assignee_id into back_to
    from public.handovers h
    where h.task_id = new.task_id and h.from_stage_id = new.to_stage_id
      and h.kind = 'forward' and h.status = 'accepted'
    order by h.created_at desc
    limit 1;
    if back_to is not null and not exists (
      select 1 from public.team_members m where m.team_id = to_team and m.user_id = back_to
    ) then
      back_to := null;
    end if;
    update public.app_tasks
    set stage_id = new.to_stage_id,
        team_id = to_team,
        status = 'todo',
        assignee_id = back_to,
        open_to_claim = false,
        claimed_at = null,
        completed_at = null
    where id = new.task_id and stage_id = new.from_stage_id;
  end if;
  if not found then
    raise exception 'The task has moved since this was handed over.';
  end if;
  return null;
end;
$$;

revoke all on function private.apply_handover() from public, anon, authenticated;

create trigger handovers_apply
  after insert or update of status on public.handovers
  for each row execute function private.apply_handover();

-- ---------------------------------------------------------------------------
-- Expectations: each stage's lead owns their stage's expectation
-- ---------------------------------------------------------------------------
create or replace function private.guard_expectation()
returns trigger language plpgsql set search_path = '' as $$
declare
  lead boolean;
  work_status public.workflow_status;
  work_stage uuid;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.task_id is not null then
      if not exists (select 1 from public.app_tasks t
                     where t.id = new.task_id and t.team_id is not null and t.project_id = new.project_id) then
        raise exception 'Expectations are set on team tasks.';
      end if;
      select t.assignee_id, t.stage_id into new.assignee_id, new.stage_id
      from public.app_tasks t where t.id = new.task_id;
      if exists (select 1 from public.work_expectations x
                 where x.task_id = new.task_id and x.stage_id is not distinct from new.stage_id) then
        raise exception 'This already has an expectation.';
      end if;
    else
      if not exists (select 1 from public.issue_workflow w
                     where w.id = new.issue_workflow_id and w.team_id is not null and w.project_id = new.project_id) then
        raise exception 'Put the issue on a team before setting an expectation.';
      end if;
      new.assignee_id := (select w.assignee_id from public.issue_workflow w where w.id = new.issue_workflow_id);
      new.stage_id := null;
    end if;
    new.set_by := (select auth.uid());
    new.original_due_date := new.due_date;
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

  if (new.id, new.project_id, new.task_id, new.issue_workflow_id, new.stage_id, new.original_due_date, new.set_by, new.created_at)
     is distinct from
     (old.id, old.project_id, old.task_id, old.issue_workflow_id, old.stage_id, old.original_due_date, old.set_by, old.created_at) then
    raise exception 'These details of an expectation can''t be changed.' using errcode = '42501';
  end if;
  -- Kept in step by the task or issue itself.
  new.assignee_id := old.assignee_id;
  new.done_at := old.done_at;

  lead := private.can_lead_expectation(old.task_id, old.issue_workflow_id, old.stage_id);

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
      if old.task_id is not null then
        select t.status, t.stage_id into work_status, work_stage from public.app_tasks t where t.id = old.task_id;
        -- A stage's work counts as done once the task has moved on from it.
        if old.stage_id is not null and work_stage is distinct from old.stage_id then
          work_status := 'done';
        end if;
      else
        select w.status into work_status from public.issue_workflow w where w.id = old.issue_workflow_id;
      end if;
      if work_status is distinct from 'done' then
        raise exception 'The work needs to be done before you sign it off.';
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

create or replace function private.guard_condition()
returns trigger language plpgsql set search_path = '' as $$
declare
  x_task uuid;
  x_issue uuid;
  x_stage uuid;
  x_status public.expectation_status;
begin
  select task_id, issue_workflow_id, stage_id, status into x_task, x_issue, x_stage, x_status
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
       and not private.can_lead_expectation(x_task, x_issue, x_stage) then
      raise exception 'Only the team lead can change a condition.' using errcode = '42501';
    end if;
  elsif tg_op = 'INSERT' then
    new.ticked_by := null;
    new.ticked_at := null;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.guard_expectation() from public, anon, authenticated;
revoke all on function private.guard_condition()   from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.project_stages enable row level security;
alter table public.handovers      enable row level security;

create policy "project_stages: members read" on public.project_stages
  for select to authenticated
  using (private.is_project_member(project_id));
create policy "project_stages: admins and project managers add" on public.project_stages
  for insert to authenticated
  with check (private.can_manage_stages(project_id));
create policy "project_stages: admins and project managers change" on public.project_stages
  for update to authenticated
  using (private.can_manage_stages(project_id))
  with check (private.can_manage_stages(project_id));
create policy "project_stages: admins and project managers remove" on public.project_stages
  for delete to authenticated
  using (private.can_manage_stages(project_id));

create policy "handovers: members read" on public.handovers
  for select to authenticated
  using (private.is_project_member(project_id));
create policy "handovers: editors hand over" on public.handovers
  for insert to authenticated
  with check (private.can_edit_project(project_id));
create policy "handovers: editors answer" on public.handovers
  for update to authenticated
  using (private.can_edit_project(project_id))
  with check (private.can_edit_project(project_id));

revoke delete, truncate on public.handovers from anon, authenticated;
revoke all on public.project_stages, public.handovers from anon;

-- Expectations are led by their stage's team once they belong to a stage.
alter policy "work_expectations: involved read" on public.work_expectations
  using (
    assignee_id = (select auth.uid())
    or set_by = (select auth.uid())
    or private.can_lead_expectation(task_id, issue_workflow_id, stage_id)
  );
alter policy "work_expectations: lead or assignee updates" on public.work_expectations
  using (assignee_id = (select auth.uid()) or private.can_lead_expectation(task_id, issue_workflow_id, stage_id))
  with check (assignee_id = (select auth.uid()) or private.can_lead_expectation(task_id, issue_workflow_id, stage_id));
alter policy "work_expectations: lead deletes" on public.work_expectations
  using (private.can_lead_expectation(task_id, issue_workflow_id, stage_id));

alter policy "expectation_conditions: lead adds" on public.expectation_conditions
  with check (
    exists (select 1 from public.work_expectations x
            where x.id = expectation_id and private.can_lead_expectation(x.task_id, x.issue_workflow_id, x.stage_id))
  );
alter policy "expectation_conditions: lead or assignee ticks" on public.expectation_conditions
  using (
    private.is_expectation_assignee(expectation_id)
    or exists (select 1 from public.work_expectations x
               where x.id = expectation_id and private.can_lead_expectation(x.task_id, x.issue_workflow_id, x.stage_id))
  )
  with check (
    private.is_expectation_assignee(expectation_id)
    or exists (select 1 from public.work_expectations x
               where x.id = expectation_id and private.can_lead_expectation(x.task_id, x.issue_workflow_id, x.stage_id))
  );
alter policy "expectation_conditions: lead removes" on public.expectation_conditions
  using (
    exists (select 1 from public.work_expectations x
            where x.id = expectation_id and private.can_lead_expectation(x.task_id, x.issue_workflow_id, x.stage_id))
  );
