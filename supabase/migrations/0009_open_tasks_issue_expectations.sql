-- Step 2 of the roles, teams and KPI plan.
--
-- 1. Open tasks to pick up: a team lead can mark a team task (or a team's
--    GitHub issue) as open to pick up. A developer on that team can then
--    claim it, within the team's work-in-progress limit, or hand it back.
-- 2. GitHub issues join teams: a lead can put an issue on their team,
--    assign it to a team member in Forge, and set an expectation on it, the
--    same way as on a Forge task.
--
-- Existing data: only new columns (all empty or false) are added. The one
-- existing column that changes, work_expectations.task_id, stops being
-- required, because an expectation can now belong to an issue instead.
-- No rows are deleted.

-- ---------------------------------------------------------------------------
-- New columns
-- ---------------------------------------------------------------------------
alter table public.app_tasks
  add column open_to_claim boolean not null default false,
  add column claimed_at    timestamptz;

alter table public.issue_workflow
  add column team_id       uuid references public.teams (id) on delete set null,
  add column assignee_id   uuid references public.profiles (id) on delete set null,
  add column open_to_claim boolean not null default false,
  add column claimed_at    timestamptz;

create index issue_workflow_team_idx     on public.issue_workflow (team_id);
create index issue_workflow_assignee_idx on public.issue_workflow (assignee_id);

alter table public.work_expectations
  add column issue_workflow_id uuid unique references public.issue_workflow (id) on delete cascade;
alter table public.work_expectations alter column task_id drop not null;
alter table public.work_expectations
  add constraint work_expectations_one_target
  check ((task_id is null) <> (issue_workflow_id is null));

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------

-- Can the caller lead this issue: lead of its team, or a workspace admin.
create or replace function private.can_lead_issue(iw uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.issue_workflow w
    join public.projects p on p.id = w.project_id
    where w.id = iw
      and (
        (w.team_id is not null and private.leads_team(w.team_id))
        or private.is_workspace_admin(p.workspace_id)
      )
  );
$$;

-- Lead check for whichever piece of work an expectation belongs to.
create or replace function private.can_lead_work(task uuid, iw uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when task is not null then private.can_lead_task(task)
    else private.can_lead_issue(iw)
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
        or private.can_lead_work(x.task_id, x.issue_workflow_id)
      )
  );
$$;

-- Refuses a claim when the person already holds the team's limit of
-- unfinished work (tasks and issues together). The lock makes two claims by
-- the same person run one after the other.
create or replace function private.check_wip_limit(t uuid, person uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  held integer;
  wip  integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('forge-wip:' || person::text, 0));
  select wip_limit into wip from public.teams where id = t;
  select
    (select count(*) from public.app_tasks
     where team_id = t and assignee_id = person and status <> 'done')
    + (select count(*) from public.issue_workflow
       where team_id = t and assignee_id = person and status <> 'done')
  into held;
  if held >= coalesce(wip, 3) then
    raise exception 'You already have % unfinished items in this team, which is its limit. Finish one or hand one back first.', held
      using errcode = '42501';
  end if;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'can_lead_issue(uuid)', 'can_lead_work(uuid, uuid)', 'can_see_expectation(uuid)',
    'check_wip_limit(uuid, uuid)'
  ] loop
    execute format('revoke all on function private.%s from public, anon', f);
    execute format('grant execute on function private.%s to authenticated, service_role', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Team tasks: leads assign and open work; developers pick it up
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
    new.claimed_at := null;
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
       and (new.team_id, new.title, new.description, new.priority, new.linked_issue_number, new.due_date, new.status)
           is not distinct from
           (old.team_id, old.title, old.description, old.priority, old.linked_issue_number, old.due_date, old.status) then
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

-- ---------------------------------------------------------------------------
-- Team issues: the same rules on Forge's layer over a GitHub issue
-- ---------------------------------------------------------------------------
create or replace function private.guard_team_issue()
returns trigger language plpgsql set search_path = '' as $$
declare
  is_lead boolean;
  me uuid := (select auth.uid());
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.claimed_at := null;
    if new.team_id is null then
      if new.assignee_id is not null or new.open_to_claim then
        raise exception 'Put the issue on a team before assigning it in Forge.';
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
      raise exception 'An issue that is open to pick up can''t have an assignee yet.';
    end if;
    return new;
  end if;

  if (new.project_id, new.issue_number) is distinct from (old.project_id, old.issue_number) then
    raise exception 'This issue''s workflow can''t move.' using errcode = '42501';
  end if;

  if old.team_id is null and new.team_id is null then
    if new.assignee_id is not null or new.open_to_claim then
      raise exception 'Put the issue on a team before assigning it in Forge.';
    end if;
    new.claimed_at := null;
    return new;
  end if;

  is_lead := (old.team_id is not null and private.can_lead_team(old.team_id))
          or (old.team_id is null and private.can_lead_team(new.team_id));

  if not is_lead then
    if old.team_id is not null
       and (new.team_id, new.priority, new.status) is not distinct from (old.team_id, old.priority, old.status) then
      if new.assignee_id = me and old.assignee_id is distinct from me then
        if old.assignee_id is not null then
          raise exception 'Someone else picked this up first.' using errcode = '42501';
        end if;
        if not old.open_to_claim then
          raise exception 'This issue isn''t open to pick up.' using errcode = '42501';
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
      raise exception 'Only the team lead can open an issue for the team to pick up.' using errcode = '42501';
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
      new.assignee_id := null;
      new.open_to_claim := false;
      new.claimed_at := null;
      return new;
    end if;
    if new.assignee_id is distinct from old.assignee_id then
      new.claimed_at := null;
      if new.assignee_id is not null then
        new.open_to_claim := false;
      end if;
    else
      new.claimed_at := old.claimed_at;
    end if;
    if new.open_to_claim and new.assignee_id is not null then
      raise exception 'Unassign the issue before opening it for the team to pick up.';
    end if;
    return new;
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    raise exception 'Only the team lead can assign this issue.' using errcode = '42501';
  end if;
  if new.priority is distinct from old.priority then
    raise exception 'Only the team lead can change this issue''s priority.' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and old.assignee_id is distinct from me then
    raise exception 'Only the person assigned can change this issue''s status.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger issue_workflow_guard_team
  before insert or update on public.issue_workflow
  for each row execute function private.guard_team_issue();

-- Team issues are removed from the board only by their lead.
alter policy "issue_workflow: members delete" on public.issue_workflow
  using (
    private.can_edit_project(project_id)
    and (team_id is null or private.can_lead_team(team_id))
  );

-- Issue changes flow into its expectation, as for tasks.
create or replace function private.sync_expectation_from_issue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee_id is distinct from old.assignee_id then
    update public.work_expectations
    set assignee_id = new.assignee_id, acknowledged_at = null, concern = null, concern_at = null
    where issue_workflow_id = new.id;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'done' then
      update public.work_expectations x
      set done_at = now(),
          -- No conditions: finishing the work is enough.
          status = case when not exists (select 1 from public.expectation_conditions c where c.expectation_id = x.id)
                        and x.status in ('open', 'overdue') then 'met'::public.expectation_status else x.status end,
          met_at = case when not exists (select 1 from public.expectation_conditions c where c.expectation_id = x.id)
                        and x.status in ('open', 'overdue') then now() else x.met_at end
      where x.issue_workflow_id = new.id;
    elsif old.status = 'done' then
      update public.work_expectations set done_at = null where issue_workflow_id = new.id and status <> 'met';
    end if;
  end if;
  return null;
end;
$$;

create trigger issue_workflow_sync_expectation
  after update of assignee_id, status on public.issue_workflow
  for each row execute function private.sync_expectation_from_issue();

-- ---------------------------------------------------------------------------
-- Expectations on tasks or issues
-- ---------------------------------------------------------------------------
create or replace function private.guard_expectation()
returns trigger language plpgsql set search_path = '' as $$
declare
  lead boolean;
  work_status public.workflow_status;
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
      new.assignee_id := (select t.assignee_id from public.app_tasks t where t.id = new.task_id);
    else
      if not exists (select 1 from public.issue_workflow w
                     where w.id = new.issue_workflow_id and w.team_id is not null and w.project_id = new.project_id) then
        raise exception 'Put the issue on a team before setting an expectation.';
      end if;
      new.assignee_id := (select w.assignee_id from public.issue_workflow w where w.id = new.issue_workflow_id);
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

  if (new.id, new.project_id, new.task_id, new.issue_workflow_id, new.original_due_date, new.set_by, new.created_at)
     is distinct from
     (old.id, old.project_id, old.task_id, old.issue_workflow_id, old.original_due_date, old.set_by, old.created_at) then
    raise exception 'These details of an expectation can''t be changed.' using errcode = '42501';
  end if;
  -- Kept in step by the task or issue itself.
  new.assignee_id := old.assignee_id;
  new.done_at := old.done_at;

  lead := private.can_lead_work(old.task_id, old.issue_workflow_id);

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
        select t.status into work_status from public.app_tasks t where t.id = old.task_id;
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
  x_status public.expectation_status;
begin
  select task_id, issue_workflow_id, status into x_task, x_issue, x_status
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
       and not private.can_lead_work(x_task, x_issue) then
      raise exception 'Only the team lead can change a condition.' using errcode = '42501';
    end if;
  elsif tg_op = 'INSERT' then
    new.ticked_by := null;
    new.ticked_at := null;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'guard_team_task()', 'guard_team_issue()', 'sync_expectation_from_issue()',
    'guard_expectation()', 'guard_condition()'
  ] loop
    execute format('revoke all on function private.%s from public, anon, authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row rules: lead checks cover issues as well as tasks
-- ---------------------------------------------------------------------------
alter policy "work_expectations: involved read" on public.work_expectations
  using (
    assignee_id = (select auth.uid()) or set_by = (select auth.uid())
    or private.can_lead_work(task_id, issue_workflow_id)
  );
alter policy "work_expectations: lead creates" on public.work_expectations
  with check (private.can_lead_work(task_id, issue_workflow_id));
alter policy "work_expectations: lead or assignee updates" on public.work_expectations
  using (assignee_id = (select auth.uid()) or private.can_lead_work(task_id, issue_workflow_id))
  with check (assignee_id = (select auth.uid()) or private.can_lead_work(task_id, issue_workflow_id));
alter policy "work_expectations: lead deletes" on public.work_expectations
  using (private.can_lead_work(task_id, issue_workflow_id));

alter policy "expectation_conditions: lead adds" on public.expectation_conditions
  with check (
    exists (select 1 from public.work_expectations x
            where x.id = expectation_id and private.can_lead_work(x.task_id, x.issue_workflow_id))
  );
alter policy "expectation_conditions: lead or assignee ticks" on public.expectation_conditions
  using (
    private.is_expectation_assignee(expectation_id)
    or exists (select 1 from public.work_expectations x
               where x.id = expectation_id and private.can_lead_work(x.task_id, x.issue_workflow_id))
  )
  with check (
    private.is_expectation_assignee(expectation_id)
    or exists (select 1 from public.work_expectations x
               where x.id = expectation_id and private.can_lead_work(x.task_id, x.issue_workflow_id))
  );
alter policy "expectation_conditions: lead removes" on public.expectation_conditions
  using (
    exists (select 1 from public.work_expectations x
            where x.id = expectation_id and private.can_lead_work(x.task_id, x.issue_workflow_id))
  );
