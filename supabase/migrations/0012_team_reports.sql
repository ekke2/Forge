-- Step 5: team lead progress reports.
-- A lead sends a weekly report to the person their team reports to. Forge fills
-- in the numbers itself; the lead adds a status and a short comment.
-- Adds only; no existing rows are changed or removed.

create type public.team_report_status as enum ('on_track', 'at_risk', 'off_track');

create table public.team_reports (
  id            uuid primary key default gen_random_uuid(),
  team_id       uuid not null references public.teams (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  period_start  date not null,
  period_end    date not null,
  status        public.team_report_status not null,
  comment       text,
  numbers       jsonb not null default '{}'::jsonb,
  submitted_by  uuid references public.profiles (id) on delete set null,
  submitted_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint team_reports_one_per_week unique (team_id, period_start),
  constraint team_reports_monday check (extract(isodow from period_start) = 1),
  constraint team_reports_week check (period_end = period_start + 6),
  constraint team_reports_comment_len check (comment is null or char_length(comment) <= 2000)
);
create index team_reports_workspace_idx on public.team_reports (workspace_id, period_start);
create index team_reports_submitted_by_idx on public.team_reports (submitted_by);

-- Who reads a team's reports: its lead, workspace admins, the person the team
-- reports to, and project managers on any of the team's projects.
create or replace function private.can_read_team_reports(t uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_lead_team(t)
    or exists (
      select 1 from public.teams tm
      where tm.id = t and tm.reports_to_id = (select auth.uid())
    )
    or exists (
      select 1 from public.team_projects tp
      where tp.team_id = t and private.views_project_kpis(tp.project_id)
    );
$$;
revoke all on function private.can_read_team_reports(uuid) from public, anon;
grant execute on function private.can_read_team_reports(uuid) to authenticated, service_role;

-- The numbers for one team and week, worked out from the daily summary,
-- expectations and handovers. Run inside the report trigger only.
create or replace function private.team_report_numbers(t uuid, p_start date, p_end date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  upto date := least(p_end, current_date);
  result jsonb;
begin
  -- Bring today's summary up to date first.
  if p_end >= current_date then
    perform private.build_kpi_day(current_date);
  end if;

  with
  period as (
    select coalesce(sum(done_count), 0) as done,
           coalesce(sum(due_count), 0) as due,
           coalesce(sum(on_time_count), 0) as on_time
    from public.kpi_daily
    where team_id = t and day between p_start and upto
  ),
  latest as (
    select coalesce(sum(open_assigned), 0) as open_now,
           coalesce(sum(in_progress), 0) as in_progress_now,
           coalesce(sum(overdue_open), 0) as overdue_now
    from public.kpi_daily
    where team_id = t
      and day = (select max(day) from public.kpi_daily where team_id = t and day <= upto)
  ),
  exp as (
    select x.extension_count
    from public.work_expectations x
    left join public.app_tasks tk on tk.id = x.task_id
    left join public.project_stages st on st.id = x.stage_id
    left join public.issue_workflow iw on iw.id = x.issue_workflow_id
    where case when x.task_id is not null then coalesce(st.team_id, tk.team_id) else iw.team_id end = t
      and x.original_due_date between p_start and p_end
      and x.status <> 'waived'
  ),
  backs as (
    select
      count(*) filter (where ts.team_id = t) as sent_back_to_team,
      count(*) filter (where fs.team_id = t) as sent_back_by_team
    from public.handovers h
    join public.project_stages fs on fs.id = h.from_stage_id
    join public.project_stages ts on ts.id = h.to_stage_id
    where h.kind = 'send_back'
      and h.status in ('pending', 'accepted')
      and h.created_at >= p_start::timestamptz
      and h.created_at < (p_end + 1)::timestamptz
  )
  select jsonb_build_object(
    'done', p.done,
    'due', p.due,
    'met_on_time', p.on_time,
    'missed', p.due - p.on_time,
    'on_time_rate', case when p.due > 0 then round(p.on_time::numeric / p.due, 3) end,
    'overdue_now', l.overdue_now,
    'open_now', l.open_now,
    'in_progress_now', l.in_progress_now,
    'expectations_in_week', (select count(*) from exp),
    'extended', (select count(*) from exp where extension_count > 0),
    'sent_back_to_team', b.sent_back_to_team,
    'sent_back_by_team', b.sent_back_by_team,
    'as_of', upto
  )
  into result
  from period p, latest l, backs b;

  return result;
end;
$$;
revoke all on function private.team_report_numbers(uuid, date, date) from public, anon, authenticated;

-- Fills in the workspace, week end, author and numbers, and keeps a report's
-- team and week fixed once it exists. Numbers refresh on each save until the
-- week is over; after that they stay as they were.
create or replace function private.prepare_team_report()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.team_id, new.period_start) is distinct from (old.team_id, old.period_start) then
    raise exception 'A report''s team and week can''t be changed.' using errcode = '42501';
  end if;
  if new.period_start > current_date then
    raise exception 'A report can''t be for a future week.' using errcode = '22023';
  end if;

  new.workspace_id := (select workspace_id from public.teams where id = new.team_id);
  new.period_end := new.period_start + 6;

  if tg_op = 'INSERT' then
    new.submitted_at := now();
    new.submitted_by := coalesce((select auth.uid()), new.submitted_by);
  else
    new.submitted_at := old.submitted_at;
    new.submitted_by := old.submitted_by;
  end if;
  new.updated_at := now();

  if tg_op = 'INSERT' or old.period_end >= current_date then
    new.numbers := private.team_report_numbers(new.team_id, new.period_start, new.period_end);
  else
    new.numbers := old.numbers;
  end if;
  return new;
end;
$$;
revoke all on function private.prepare_team_report() from public, anon, authenticated;

create trigger team_reports_prepare
  before insert or update on public.team_reports
  for each row execute function private.prepare_team_report();

alter table public.team_reports enable row level security;

create policy "team_reports: lead, reports-to, managers and admins read" on public.team_reports
  for select to authenticated
  using (private.can_read_team_reports(team_id));

create policy "team_reports: lead writes" on public.team_reports
  for insert to authenticated
  with check (private.can_lead_team(team_id));

create policy "team_reports: lead edits" on public.team_reports
  for update to authenticated
  using (private.can_lead_team(team_id))
  with check (private.can_lead_team(team_id));

-- Reports are a record: nobody deletes them from the app.
revoke delete, truncate on public.team_reports from anon, authenticated;
revoke all on public.team_reports from anon;
