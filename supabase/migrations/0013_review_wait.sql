-- Review wait: how long a pull request waits for its first review.
-- The GitHub sync now records, per pull request, when the first review by
-- someone other than its author arrived. The daily summary gains two figures
-- built from that. Adds only; no existing rows are changed or removed.

-- ---------------------------------------------------------------------------
-- First review on each pull request (written by the GitHub sync only)
--   first_review_at           when the first review by someone else was submitted
--   first_reviewer_login      who gave it
--   first_review_recorded_at  when Forge recorded it, so older days can be rebuilt
--   reviews_checked_for       the pull request's GitHub "updated" time when Forge
--                             last read its reviews; the sync reads again only
--                             after the pull request changes
-- ---------------------------------------------------------------------------
alter table public.pull_requests_cache
  add column first_review_at          timestamptz,
  add column first_reviewer_login     text,
  add column first_review_recorded_at timestamptz,
  add column reviews_checked_for      timestamptz;

create index prs_cache_first_review_idx on public.pull_requests_cache (first_review_at)
  where first_review_at is not null;
create index prs_cache_review_recorded_idx on public.pull_requests_cache (first_review_recorded_at)
  where first_review_recorded_at is not null;

-- ---------------------------------------------------------------------------
-- Daily summary: two new figures
--   review_waits        hours each pull request waited from opening to its first
--                       review, for those first reviewed that day (a list, so the
--                       app can take the median over any period)
--   review_waiting_now  open, non-draft pull requests with no review yet
--                       (today and yesterday only, like the other "now" figures)
-- A pull request counts for the Forge person whose GitHub username matches its
-- author, and for that person's team that works in code on the project.
-- ---------------------------------------------------------------------------
alter table public.kpi_daily
  add column review_waits       real[] not null default '{}',
  add column review_waiting_now integer not null default 0;

-- The Forge person behind a GitHub login on a project, and their code team there.
create or replace function private.pr_author_owner(pid uuid, login text)
returns table (user_id uuid, team_id uuid)
language sql stable security definer set search_path = '' as $$
  select pr.id as user_id,
         (
           select tm.team_id
           from public.team_members tm
           join public.teams t on t.id = tm.team_id and t.works_in_code
           join public.team_projects tp on tp.team_id = t.id and tp.project_id = pid
           where tm.user_id = pr.id
           order by (tm.role = 'lead') desc, t.name, t.id
           limit 1
         ) as team_id
  from public.projects p
  join public.workspace_members wm on wm.workspace_id = p.workspace_id
  join public.profiles pr on pr.id = wm.user_id
  where p.id = pid
    and login is not null
    and lower(pr.github_username) = lower(login)
  order by pr.created_at, pr.id
  limit 1;
$$;
revoke all on function private.pr_author_owner(uuid, text) from public, anon, authenticated;

create or replace function private.build_kpi_day(d date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  is_today boolean := d >= current_date;
begin
  -- Reset the day's counts first, so a group that no longer has work reads 0.
  update public.kpi_daily
  set done_count = 0, open_assigned = 0, in_progress = 0, overdue_open = 0,
      due_count = 0, on_time_count = 0, review_waits = '{}', review_waiting_now = 0,
      built_at = now()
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
  reviewed as (
    select c.project_id, o.team_id, o.user_id,
           greatest(0, extract(epoch from (c.first_review_at - c.github_created_at)) / 3600.0)::real as hours
    from public.pull_requests_cache c
    left join lateral private.pr_author_owner(c.project_id, c.author_login) o on true
    where c.first_review_at >= d::timestamptz
      and c.first_review_at < (d + 1)::timestamptz
      and c.github_created_at is not null
  ),
  review_rows as (
    select project_id, team_id, user_id, array_agg(hours order by hours) as waits
    from reviewed group by 1, 2, 3
  ),
  waiting as (
    select c.project_id, o.team_id, o.user_id
    from public.pull_requests_cache c
    left join lateral private.pr_author_owner(c.project_id, c.author_login) o on true
    where (is_today or d = current_date - 1)
      and c.state = 'open' and not c.draft and c.first_review_at is null
  ),
  waiting_rows as (
    select project_id, team_id, user_id, count(*)::int as n
    from waiting group by 1, 2, 3
  ),
  keys as (
    select project_id, team_id, user_id from done_rows
    union select project_id, team_id, user_id from held_rows where is_today or d = current_date - 1
    union select project_id, team_id, user_id from overdue_rows where is_today or d = current_date - 1
    union select project_id, team_id, user_id from due_rows
    union select project_id, team_id, user_id from review_rows
    union select project_id, team_id, user_id from waiting_rows
  )
  insert into public.kpi_daily as k (
    day, workspace_id, project_id, team_id, user_id,
    done_count, open_assigned, in_progress, overdue_open, due_count, on_time_count,
    review_waits, review_waiting_now, built_at
  )
  select d, p.workspace_id, k2.project_id, k2.team_id, k2.user_id,
         coalesce(dr.n, 0),
         case when is_today or d = current_date - 1 then coalesce(hr.open_n, 0) else 0 end,
         case when is_today or d = current_date - 1 then coalesce(hr.prog_n, 0) else 0 end,
         case when is_today or d = current_date - 1 then coalesce(orw.n, 0) else 0 end,
         coalesce(du.due_n, 0),
         coalesce(du.on_time_n, 0),
         coalesce(rv.waits, '{}'),
         coalesce(wt.n, 0),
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
  left join review_rows rv on rv.project_id = k2.project_id
    and rv.team_id is not distinct from k2.team_id and rv.user_id is not distinct from k2.user_id
  left join waiting_rows wt on wt.project_id = k2.project_id
    and wt.team_id is not distinct from k2.team_id and wt.user_id is not distinct from k2.user_id
  -- Projects outside a workspace, and a person or team deleted since the work
  -- happened, are left out.
  where p.workspace_id is not null
    and (k2.team_id is null or exists (select 1 from public.teams tm where tm.id = k2.team_id))
    and (k2.user_id is null or exists (select 1 from public.profiles pr where pr.id = k2.user_id))
  on conflict on constraint kpi_daily_key do update
  set done_count = excluded.done_count,
      open_assigned = excluded.open_assigned,
      in_progress = excluded.in_progress,
      overdue_open = excluded.overdue_open,
      due_count = excluded.due_count,
      on_time_count = excluded.on_time_count,
      review_waits = excluded.review_waits,
      review_waiting_now = excluded.review_waiting_now,
      built_at = excluded.built_at;
end;
$$;
revoke all on function private.build_kpi_day(date) from public, anon, authenticated;

-- The hourly job also rebuilds any earlier day that just gained a first review
-- (for example a review GitHub had before Forge last read it).
create or replace function private.build_kpi_recent()
returns void language plpgsql security definer set search_path = '' as $$
declare
  d date;
begin
  perform private.build_kpi_day(current_date);
  for d in
    select distinct first_review_at::date
    from public.pull_requests_cache
    where first_review_recorded_at >= now() - interval '2 hours'
      and first_review_at::date < current_date
  loop
    perform private.build_kpi_day(d);
  end loop;
end;
$$;
revoke all on function private.build_kpi_recent() from public, anon, authenticated;

select cron.schedule(
  'forge-kpis-hourly',
  '5 * * * *',
  $$ select private.build_kpi_recent(); $$
);

-- Fill in what exists so far (status history starts 15 Dec 2026).
select private.build_kpi_day(day::date)
from generate_series(
  coalesce((select min(changed_at)::date from public.status_events), current_date),
  current_date,
  interval '1 day'
) as day;
