-- Step 4: project manager view and KPIs.
-- Adds a daily summary table that dashboards and exports read, the jobs that
-- fill it, and read access for project managers on the projects they manage.
-- Adds only; no existing rows are changed or removed.

-- ---------------------------------------------------------------------------
-- Who sees project-level numbers: an admin or a project manager of the
-- project's workspace who is also a member of that project ("chosen projects").
-- ---------------------------------------------------------------------------
create or replace function private.views_project_kpis(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.projects p
    join public.project_members pm on pm.project_id = p.id
    join public.workspace_members wm on wm.workspace_id = p.workspace_id and wm.user_id = pm.user_id
    where p.id = pid
      and pm.user_id = (select auth.uid())
      and wm.role in ('admin', 'project_manager')
  );
$$;
revoke all on function private.views_project_kpis(uuid) from public, anon;
grant execute on function private.views_project_kpis(uuid) to authenticated, service_role;

-- Project managers can read expectations on the projects they manage, so the
-- overdue list and on-time numbers can show them. They still can't change them.
alter policy "work_expectations: involved read" on public.work_expectations
  using (
    assignee_id = (select auth.uid())
    or set_by = (select auth.uid())
    or private.can_lead_expectation(task_id, issue_workflow_id, stage_id)
    or private.views_project_kpis(project_id)
  );

-- ---------------------------------------------------------------------------
-- Daily summary: one row per day, project, team and person.
-- team_id or user_id is null where the work had no team or no person.
-- ---------------------------------------------------------------------------
create table public.kpi_daily (
  day            date not null,
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  project_id     uuid not null references public.projects (id) on delete cascade,
  team_id        uuid references public.teams (id) on delete cascade,
  user_id        uuid references public.profiles (id) on delete cascade,
  done_count     integer not null default 0,
  open_assigned  integer not null default 0,
  in_progress    integer not null default 0,
  overdue_open   integer not null default 0,
  due_count      integer not null default 0,
  on_time_count  integer not null default 0,
  built_at       timestamptz not null default now(),
  constraint kpi_daily_key unique nulls not distinct (day, project_id, team_id, user_id)
);
create index kpi_daily_workspace_day_idx on public.kpi_daily (workspace_id, day);
create index kpi_daily_project_day_idx   on public.kpi_daily (project_id, day);
create index kpi_daily_team_idx          on public.kpi_daily (team_id) where team_id is not null;
create index kpi_daily_user_idx          on public.kpi_daily (user_id) where user_id is not null;

create index status_events_done_idx on public.status_events (changed_at)
  where to_status = 'done';

alter table public.kpi_daily enable row level security;

create policy "kpi_daily: managers, leads and the person read" on public.kpi_daily
  for select to authenticated
  using (
    private.views_project_kpis(project_id)
    or (team_id is not null and private.can_lead_team(team_id))
    or user_id = (select auth.uid())
  );

revoke insert, update, delete, truncate on public.kpi_daily from anon, authenticated;
revoke all on public.kpi_daily from anon;

-- ---------------------------------------------------------------------------
-- Builds (or rebuilds) one day's rows. Run by the scheduled jobs only.
--   done_count     items marked done that day (each item counted once per stage)
--   open_assigned  unfinished team items held by a person (same count as the WIP limit)
--   in_progress    of those, the ones in progress
--   overdue_open   expectations past their due date with the work not finished
--   due_count      expectations due that day (waived ones left out), counted once
--                  the work is finished or the day has ended
--   on_time_count  of those, the ones finished on or before the due date
-- Days are UTC dates.
-- ---------------------------------------------------------------------------
create or replace function private.build_kpi_day(d date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  is_today boolean := d >= current_date;
begin
  -- Reset the day's counts first, so a group that no longer has work reads 0.
  update public.kpi_daily
  set done_count = 0, open_assigned = 0, in_progress = 0, overdue_open = 0,
      due_count = 0, on_time_count = 0, built_at = now()
  where day = d;

  with
  done_items as (
    select e.project_id,
           case when e.task_id is not null then coalesce(st.team_id, t.team_id) else iw.team_id end as team_id,
           e.changed_by as user_id,
           coalesce(e.task_id::text, 'issue-' || e.issue_number::text) || ':' || coalesce(e.stage_id::text, '') as item_key
    from public.status_events e
    left join public.app_tasks t on t.id = e.task_id
    left join public.project_stages st on st.id = e.stage_id
    left join public.issue_workflow iw on e.task_id is null
      and iw.project_id = e.project_id and iw.issue_number = e.issue_number
    where e.to_status = 'done'
      and e.changed_at >= d::timestamptz
      and e.changed_at < (d + 1)::timestamptz
  ),
  done_rows as (
    select project_id, team_id, user_id, count(distinct item_key)::int as n
    from done_items group by 1, 2, 3
  ),
  held as (
    select t.project_id, t.team_id, t.assignee_id as user_id, t.status
    from public.app_tasks t
    where t.team_id is not null and t.assignee_id is not null and t.status <> 'done'
    union all
    select w.project_id, w.team_id, w.assignee_id, w.status
    from public.issue_workflow w
    where w.team_id is not null and w.assignee_id is not null and w.status <> 'done'
  ),
  held_rows as (
    select project_id, team_id, user_id,
           count(*)::int as open_n,
           count(*) filter (where status = 'in_progress')::int as prog_n
    from held group by 1, 2, 3
  ),
  exp as (
    select x.project_id,
           case when x.task_id is not null then coalesce(st.team_id, t.team_id) else iw.team_id end as team_id,
           x.assignee_id as user_id,
           x.due_date, x.status, x.done_at
    from public.work_expectations x
    left join public.app_tasks t on t.id = x.task_id
    left join public.project_stages st on st.id = x.stage_id
    left join public.issue_workflow iw on iw.id = x.issue_workflow_id
  ),
  overdue_rows as (
    select project_id, team_id, user_id, count(*)::int as n
    from exp
    where status in ('open', 'overdue') and done_at is null
      and due_date < least(d + 1, current_date)
    group by 1, 2, 3
  ),
  due_rows as (
    select project_id, team_id, user_id,
           count(*)::int as due_n,
           count(*) filter (where done_at is not null and done_at::date <= due_date)::int as on_time_n
    from exp
    where due_date = d and status <> 'waived'
      and (d < current_date or done_at is not null)
    group by 1, 2, 3
  ),
  keys as (
    select project_id, team_id, user_id from done_rows
    union select project_id, team_id, user_id from held_rows where is_today or d = current_date - 1
    union select project_id, team_id, user_id from overdue_rows where is_today or d = current_date - 1
    union select project_id, team_id, user_id from due_rows
  )
  insert into public.kpi_daily as k (
    day, workspace_id, project_id, team_id, user_id,
    done_count, open_assigned, in_progress, overdue_open, due_count, on_time_count, built_at
  )
  select d, p.workspace_id, k2.project_id, k2.team_id, k2.user_id,
         coalesce(dr.n, 0),
         case when is_today or d = current_date - 1 then coalesce(hr.open_n, 0) else 0 end,
         case when is_today or d = current_date - 1 then coalesce(hr.prog_n, 0) else 0 end,
         case when is_today or d = current_date - 1 then coalesce(orw.n, 0) else 0 end,
         coalesce(du.due_n, 0),
         coalesce(du.on_time_n, 0),
         now()
  from keys k2
  join public.projects p on p.id = k2.project_id
  left join done_rows dr on dr.project_id = k2.project_id
    and dr.team_id is not distinct from k2.team_id and dr.user_id is not distinct from k2.user_id
  left join held_rows hr on hr.project_id = k2.project_id
    and hr.team_id is not distinct from k2.team_id and hr.user_id is not distinct from k2.user_id
  left join overdue_rows orw on orw.project_id = k2.project_id
    and orw.team_id is not distinct from k2.team_id and orw.user_id is not distinct from k2.user_id
  left join due_rows du on du.project_id = k2.project_id
    and du.team_id is not distinct from k2.team_id and du.user_id is not distinct from k2.user_id
  -- A person or team deleted since the work happened is left out.
  where (k2.team_id is null or exists (select 1 from public.teams tm where tm.id = k2.team_id))
    and (k2.user_id is null or exists (select 1 from public.profiles pr where pr.id = k2.user_id))
  on conflict on constraint kpi_daily_key do update
  set done_count = excluded.done_count,
      open_assigned = excluded.open_assigned,
      in_progress = excluded.in_progress,
      overdue_open = excluded.overdue_open,
      due_count = excluded.due_count,
      on_time_count = excluded.on_time_count,
      built_at = excluded.built_at;
end;
$$;
revoke all on function private.build_kpi_day(date) from public, anon, authenticated;

-- Today's numbers refresh every hour; yesterday's are finished just after midnight.
select cron.schedule(
  'forge-kpis-hourly',
  '5 * * * *',
  $$ select private.build_kpi_day(current_date); $$
);
select cron.schedule(
  'forge-kpis-nightly',
  '20 0 * * *',
  $$ select private.build_kpi_day(current_date - 1); $$
);

-- Status history starts with Step 0 (15 Dec 2026); build what exists so far.
select private.build_kpi_day(day::date)
from generate_series(
  coalesce((select min(changed_at)::date from public.status_events), current_date),
  current_date,
  interval '1 day'
) as day;
