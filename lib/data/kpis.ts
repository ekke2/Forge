import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import {
  getWorkspaceDetail,
  type PersonRef,
  type WorkspaceDetail,
  type WorkspaceRole,
} from "@/lib/data/workspace";
import { listWorkspaceReports, type TeamReport } from "@/lib/data/reports";

type KpiRow = Database["public"]["Tables"]["kpi_daily"]["Row"];

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Date range
// ---------------------------------------------------------------------------

export type RangeKey = "30d" | "90d" | "12m";

export interface DeliveryRange {
  key: RangeKey;
  label: string;
  /** Inclusive UTC dates, yyyy-mm-dd. */
  from: string;
  to: string;
}

export const RANGE_OPTIONS: { key: RangeKey; label: string }[] = [
  { key: "30d", label: "Last 30 days" },
  { key: "90d", label: "Last 90 days" },
  { key: "12m", label: "Last 12 months" },
];

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function resolveRange(key: string | undefined, now = new Date()): DeliveryRange {
  const option = RANGE_OPTIONS.find((o) => o.key === key) ?? RANGE_OPTIONS[0];
  const days = option.key === "30d" ? 30 : option.key === "90d" ? 90 : 365;
  const to = isoDay(now);
  const from = isoDay(new Date(now.getTime() - (days - 1) * DAY_MS));
  return { key: option.key, label: option.label, from, to };
}

/** Monday of the UTC week that holds the day. */
function weekStart(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  return isoDay(new Date(d.getTime() - back * DAY_MS));
}

function weeksBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let w = weekStart(from);
  while (w <= to) {
    out.push(w);
    w = isoDay(new Date(new Date(`${w}T00:00:00Z`).getTime() + 7 * DAY_MS));
  }
  return out;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

export interface KpiTotals {
  /** Items finished in the period. */
  done: number;
  /** Expectations due in the period (waived left out). */
  due: number;
  onTime: number;
  /** onTime ÷ due, or null when nothing was due. */
  onTimeRate: number | null;
  /** Right now: expectations past their date with the work not finished. */
  overdueNow: number;
  /** Right now: unfinished team items held by someone. */
  openNow: number;
  inProgressNow: number;
  /** Median days from first "in progress" to "done". */
  cycleDays: number | null;
  cycleCount: number;
  /** Median hours from a pull request opening to its first review. */
  reviewWaitHours: number | null;
  /** Pull requests first reviewed in the period. */
  reviewedCount: number;
  /** Right now: open pull requests (not drafts) with no review yet. */
  reviewWaitingNow: number;
}

export interface DeliveryProject {
  id: string;
  name: string;
  slug: string;
  totals: KpiTotals;
  weekly: number[];
}

export interface DeliveryTeam {
  id: string;
  name: string;
  lead: PersonRef | null;
  wipLimit: number;
  worksInCode: boolean;
  totals: KpiTotals;
  weekly: number[];
  overLimit: number;
  atRisk: boolean;
  riskReasons: string[];
  /** Due dates in the period that were moved to a later date. */
  extended: number;
  /** Work sent back to this team from a later stage in the period. */
  sentBack: number;
  /** The newest weekly report the lead sent, if any. */
  latestReport: Pick<TeamReport, "status" | "periodStart" | "submittedAt"> | null;
}

export interface DeliveryPerson extends PersonRef {
  teams: string[];
  totals: KpiTotals;
}

export interface DeliveryStage {
  projectName: string;
  stageName: string;
  teamName: string;
  items: number;
  medianDays: number | null;
}

export interface OverdueItem {
  id: string;
  kind: "task" | "issue";
  title: string;
  projectName: string;
  href: string;
  teamName: string | null;
  assignee: PersonRef | null;
  dueDate: string;
  daysLate: number;
}

export interface CompletedItem {
  key: string;
  kind: "task" | "issue";
  title: string;
  projectName: string;
  teamName: string | null;
  stageName: string | null;
  person: string | null;
  startedAt: string;
  doneAt: string;
  cycleDays: number;
  stageDays: number;
}

export type DeliveryScope = "manager" | "lead" | "person";

export interface DeliveryData {
  workspace: WorkspaceDetail["workspace"];
  myRole: WorkspaceRole;
  scope: DeliveryScope;
  range: DeliveryRange;
  /** When the hourly job last refreshed the numbers. */
  updatedAt: string | null;
  weeks: string[];
  totals: KpiTotals;
  teamsAtRisk: number;
  projects: DeliveryProject[];
  teams: DeliveryTeam[];
  people: DeliveryPerson[];
  stages: DeliveryStage[];
  overdue: OverdueItem[];
  completed: CompletedItem[];
  /** Weekly team reports for the teams shown, newest first. */
  reports: TeamReport[];
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  max = 20_000,
): Promise<T[]> {
  const out: T[] = [];
  for (let start = 0; start < max; start += 1000) {
    const { data, error } = await page(start, start + 999);
    if (error || !data) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

function chunk<T>(items: T[], size = 200): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

interface Bucket {
  done: number;
  due: number;
  onTime: number;
  overdueNow: number;
  openNow: number;
  inProgressNow: number;
  cycles: number[];
  reviewWaits: number[];
  reviewWaitingNow: number;
}

const emptyBucket = (): Bucket => ({
  done: 0,
  due: 0,
  onTime: 0,
  overdueNow: 0,
  openNow: 0,
  inProgressNow: 0,
  cycles: [],
  reviewWaits: [],
  reviewWaitingNow: 0,
});

function toTotals(b: Bucket): KpiTotals {
  const cycle = median(b.cycles);
  const reviewWait = median(b.reviewWaits);
  return {
    done: b.done,
    due: b.due,
    onTime: b.onTime,
    onTimeRate: b.due > 0 ? b.onTime / b.due : null,
    overdueNow: b.overdueNow,
    openNow: b.openNow,
    inProgressNow: b.inProgressNow,
    cycleDays: cycle === null ? null : Math.round(cycle * 10) / 10,
    cycleCount: b.cycles.length,
    reviewWaitHours: reviewWait === null ? null : Math.round(reviewWait * 10) / 10,
    reviewedCount: b.reviewWaits.length,
    reviewWaitingNow: b.reviewWaitingNow,
  };
}

/**
 * Delivery numbers for one workspace, limited to what the caller may see:
 * admins and project managers see the projects they're members of, team leads
 * see their teams, everyone sees their own numbers. The database enforces the
 * same rules; the filtering here only keeps the totals to one consistent scope.
 */
export async function getDeliveryData(
  workspaceId: string,
  userId: string,
  rangeKey?: string,
): Promise<DeliveryData | null> {
  const detail = await getWorkspaceDetail(workspaceId, userId);
  if (!detail) return null;
  const supabase = await createClient();
  const range = resolveRange(rangeKey);
  const today = isoDay(new Date());

  const isManager = detail.myRole === "admin" || detail.myRole === "project_manager";
  const managedProjects = new Set(isManager ? detail.projects.map((p) => p.id) : []);
  const isAdmin = detail.myRole === "admin";
  const ledTeams = new Set(
    detail.teams.filter((t) => isAdmin || t.lead?.id === userId).map((t) => t.id),
  );
  const scope: DeliveryScope =
    managedProjects.size > 0 ? "manager" : ledTeams.size > 0 ? "lead" : "person";

  const inScope = (projectId: string, teamId: string | null, personId: string | null) => {
    if (scope === "manager") return managedProjects.has(projectId);
    if (scope === "lead") return teamId !== null && ledTeams.has(teamId);
    return personId === userId;
  };

  const projectById = new Map(detail.projects.map((p) => [p.id, p]));
  const teamById = new Map(detail.teams.map((t) => [t.id, t]));
  const personById = new Map(detail.people.map((p) => [p.id, p as PersonRef]));
  const projectIds = detail.projects.map((p) => p.id);

  // --- Daily summary rows -------------------------------------------------
  const kpiRows = (
    await fetchAll<KpiRow>((a, b) =>
      supabase
        .from("kpi_daily")
        .select("*")
        .eq("workspace_id", workspaceId)
        .gte("day", range.from)
        .lte("day", range.to)
        .order("day")
        .range(a, b),
    )
  ).filter((r) => inScope(r.project_id, r.team_id, r.user_id));

  const latestDay = kpiRows.reduce<string | null>((m, r) => (m === null || r.day > m ? r.day : m), null);
  const updatedAt = kpiRows.reduce<string | null>(
    (m, r) => (m === null || r.built_at > m ? r.built_at : m),
    null,
  );

  const weeks = weeksBetween(range.from, range.to);
  const weekIndex = new Map(weeks.map((w, i) => [w, i]));

  const total = emptyBucket();
  const byProject = new Map<string, { b: Bucket; weekly: number[] }>();
  const byTeam = new Map<string, { b: Bucket; weekly: number[] }>();
  const byPerson = new Map<string, Bucket>();
  const slot = <K>(map: Map<K, { b: Bucket; weekly: number[] }>, key: K) => {
    let s = map.get(key);
    if (!s) {
      s = { b: emptyBucket(), weekly: weeks.map(() => 0) };
      map.set(key, s);
    }
    return s;
  };
  const personSlot = (id: string) => {
    let b = byPerson.get(id);
    if (!b) {
      b = emptyBucket();
      byPerson.set(id, b);
    }
    return b;
  };

  for (const r of kpiRows) {
    const now = r.day === latestDay;
    const add = (b: Bucket) => {
      b.done += r.done_count;
      b.due += r.due_count;
      b.onTime += r.on_time_count;
      for (const h of r.review_waits ?? []) b.reviewWaits.push(h);
      if (now) {
        b.reviewWaitingNow += r.review_waiting_now ?? 0;
        b.overdueNow += r.overdue_open;
        b.openNow += r.open_assigned;
        b.inProgressNow += r.in_progress;
      }
    };
    const w = weekIndex.get(weekStart(r.day));
    add(total);
    const ps = slot(byProject, r.project_id);
    add(ps.b);
    if (w !== undefined) ps.weekly[w] += r.done_count;
    if (r.team_id) {
      const ts = slot(byTeam, r.team_id);
      add(ts.b);
      if (w !== undefined) ts.weekly[w] += r.done_count;
    }
    if (r.user_id) add(personSlot(r.user_id));
  }

  // --- Cycle time and time per stage, from the status history ----------------
  type Ev = {
    task_id: string | null;
    issue_number: number | null;
    project_id: string;
    stage_id: string | null;
    to_status: Database["public"]["Enums"]["workflow_status"];
    changed_at: string;
    changed_by: string | null;
  };
  const doneEvents = projectIds.length
    ? await fetchAll<Ev>((a, b) =>
        supabase
          .from("status_events")
          .select("task_id, issue_number, project_id, stage_id, to_status, changed_at, changed_by")
          .in("project_id", projectIds)
          .eq("to_status", "done")
          .gte("changed_at", `${range.from}T00:00:00Z`)
          .lt("changed_at", new Date(new Date(`${range.to}T00:00:00Z`).getTime() + DAY_MS).toISOString())
          .order("changed_at")
          .range(a, b),
      )
    : [];

  const taskIds = [...new Set(doneEvents.filter((e) => e.task_id).map((e) => e.task_id!))];
  const issueRefs = doneEvents.filter((e) => !e.task_id && e.issue_number !== null);
  const issueNumbers = [...new Set(issueRefs.map((e) => e.issue_number!))];
  const issueProjects = [...new Set(issueRefs.map((e) => e.project_id))];

  const history: Ev[] = [];
  for (const ids of chunk(taskIds)) {
    history.push(
      ...(await fetchAll<Ev>((a, b) =>
        supabase
          .from("status_events")
          .select("task_id, issue_number, project_id, stage_id, to_status, changed_at, changed_by")
          .in("task_id", ids)
          .order("changed_at")
          .range(a, b),
      )),
    );
  }
  for (const nums of chunk(issueNumbers)) {
    history.push(
      ...(
        await fetchAll<Ev>((a, b) =>
          supabase
            .from("status_events")
            .select("task_id, issue_number, project_id, stage_id, to_status, changed_at, changed_by")
            .in("project_id", issueProjects)
            .is("task_id", null)
            .in("issue_number", nums)
            .order("changed_at")
            .range(a, b),
        )
      ).filter((e) => issueRefs.some((r) => r.project_id === e.project_id && r.issue_number === e.issue_number)),
    );
  }

  const itemKey = (e: Ev) => (e.task_id ? `t:${e.task_id}` : `i:${e.project_id}:${e.issue_number}`);
  const eventsByItem = new Map<string, Ev[]>();
  for (const e of history) {
    const k = itemKey(e);
    const list = eventsByItem.get(k) ?? [];
    list.push(e);
    eventsByItem.set(k, list);
  }
  for (const list of eventsByItem.values()) list.sort((a, b) => a.changed_at.localeCompare(b.changed_at));

  // Names and teams for the finished items.
  const [{ data: stageRows }, taskRows, issueTitleRows, issueTeamRows] = await Promise.all([
    projectIds.length
      ? supabase.from("project_stages").select("id, name, team_id, project_id").in("project_id", projectIds)
      : Promise.resolve({ data: [] as { id: string; name: string; team_id: string; project_id: string }[] }),
    (async () => {
      const out: { id: string; title: string; team_id: string | null }[] = [];
      for (const ids of chunk(taskIds)) {
        const { data } = await supabase.from("app_tasks").select("id, title, team_id").in("id", ids);
        out.push(...(data ?? []));
      }
      return out;
    })(),
    (async () => {
      const out: { project_id: string; number: number; title: string }[] = [];
      for (const nums of chunk(issueNumbers)) {
        const { data } = await supabase
          .from("issues_cache")
          .select("project_id, number, title")
          .in("project_id", issueProjects)
          .in("number", nums);
        out.push(...(data ?? []));
      }
      return out;
    })(),
    (async () => {
      const out: { project_id: string; issue_number: number; team_id: string | null }[] = [];
      for (const nums of chunk(issueNumbers)) {
        const { data } = await supabase
          .from("issue_workflow")
          .select("project_id, issue_number, team_id")
          .in("project_id", issueProjects)
          .in("issue_number", nums);
        out.push(...(data ?? []));
      }
      return out;
    })(),
  ]);
  const stageById = new Map((stageRows ?? []).map((s) => [s.id, s]));
  const taskById = new Map(taskRows.map((t) => [t.id, t]));
  const issueTitle = new Map(issueTitleRows.map((i) => [`${i.project_id}:${i.number}`, i.title]));
  const issueTeam = new Map(issueTeamRows.map((i) => [`${i.project_id}:${i.issue_number}`, i.team_id]));

  const completed: CompletedItem[] = [];
  const stageDurations = new Map<string, number[]>();
  const seen = new Set<string>();
  for (const d of doneEvents) {
    const k = itemKey(d);
    const segKey = `${k}:${d.stage_id ?? ""}`;
    const list = eventsByItem.get(k) ?? [];
    // Events in this stage since the last time it was finished there.
    const sameStage = list.filter((e) => (e.stage_id ?? null) === (d.stage_id ?? null) && e.changed_at <= d.changed_at);
    const doneIdx = sameStage.findIndex((e) => e.changed_at === d.changed_at && e.to_status === "done");
    const before = sameStage.slice(0, doneIdx === -1 ? sameStage.length : doneIdx);
    const lastDone = before.map((e) => e.to_status).lastIndexOf("done");
    const segment = before.slice(lastDone + 1);
    // A task finished, reopened and finished again in the period counts once:
    // the first finish, as in the daily summary.
    if (seen.has(segKey) || segment.length === 0) continue;
    seen.add(segKey);

    const entered = segment[0].changed_at;
    const started = segment.find((e) => e.to_status === "in_progress")?.changed_at ?? entered;
    const doneMs = new Date(d.changed_at).getTime();
    const cycleDays = Math.max(0, (doneMs - new Date(started).getTime()) / DAY_MS);
    const stageDays = Math.max(0, (doneMs - new Date(entered).getTime()) / DAY_MS);

    const stage = d.stage_id ? stageById.get(d.stage_id) ?? null : null;
    const teamId = d.task_id
      ? stage?.team_id ?? taskById.get(d.task_id)?.team_id ?? null
      : issueTeam.get(`${d.project_id}:${d.issue_number}`) ?? null;
    if (!inScope(d.project_id, teamId, d.changed_by)) continue;

    total.cycles.push(cycleDays);
    slot(byProject, d.project_id).b.cycles.push(cycleDays);
    if (teamId) slot(byTeam, teamId).b.cycles.push(cycleDays);
    if (d.changed_by) personSlot(d.changed_by).cycles.push(cycleDays);
    if (stage) {
      const list2 = stageDurations.get(stage.id) ?? [];
      list2.push(stageDays);
      stageDurations.set(stage.id, list2);
    }

    completed.push({
      key: `${segKey}:${d.changed_at}`,
      kind: d.task_id ? "task" : "issue",
      title: d.task_id
        ? taskById.get(d.task_id)?.title ?? "Task"
        : `#${d.issue_number} ${issueTitle.get(`${d.project_id}:${d.issue_number}`) ?? "GitHub issue"}`,
      projectName: projectById.get(d.project_id)?.name ?? "Project",
      teamName: teamId ? teamById.get(teamId)?.name ?? null : null,
      stageName: stage?.name ?? null,
      person: d.changed_by ? personById.get(d.changed_by)?.name ?? null : null,
      startedAt: started,
      doneAt: d.changed_at,
      cycleDays: Math.round(cycleDays * 10) / 10,
      stageDays: Math.round(stageDays * 10) / 10,
    });
  }

  const stages: DeliveryStage[] = [...stageDurations.entries()]
    .map(([id, values]) => {
      const s = stageById.get(id)!;
      const m = median(values);
      return {
        projectName: projectById.get(s.project_id)?.name ?? "Project",
        stageName: s.name,
        teamName: teamById.get(s.team_id)?.name ?? "Team",
        items: values.length,
        medianDays: m === null ? null : Math.round(m * 10) / 10,
      };
    })
    .sort((a, b) => a.projectName.localeCompare(b.projectName));

  // --- Overdue right now ----------------------------------------------------
  type OverdueExp = {
    id: string;
    project_id: string;
    assignee_id: string | null;
    due_date: string;
    stage_id: string | null;
    task: { id: string; title: string; team_id: string | null } | null;
    issue: { issue_number: number; team_id: string | null } | null;
  };
  const overdueExps = projectIds.length
    ? await fetchAll<OverdueExp>((a, b) =>
        supabase
          .from("work_expectations")
          .select(
            "id, project_id, assignee_id, due_date, stage_id, task:app_tasks!work_expectations_task_id_fkey(id, title, team_id), issue:issue_workflow!work_expectations_issue_workflow_id_fkey(issue_number, team_id)",
          )
          .in("project_id", projectIds)
          .in("status", ["open", "overdue"])
          .is("done_at", null)
          .lt("due_date", today)
          .order("due_date")
          .range(a, b) as unknown as PromiseLike<{ data: OverdueExp[] | null; error: unknown }>,
      )
    : [];
  const overdue: OverdueItem[] = [];
  for (const x of overdueExps) {
    const stage = x.stage_id ? stageById.get(x.stage_id) : undefined;
    const teamId = x.task ? stage?.team_id ?? x.task.team_id : x.issue?.team_id ?? null;
    if (!inScope(x.project_id, teamId, x.assignee_id)) continue;
    const project = projectById.get(x.project_id);
    const number = x.issue?.issue_number;
    overdue.push({
      id: x.id,
      kind: x.task ? "task" : "issue",
      title: x.task
        ? x.task.title
        : `#${number} ${issueTitle.get(`${x.project_id}:${number}`) ?? "GitHub issue"}`,
      projectName: project?.name ?? "Project",
      href: project ? `/app/${project.slug}${x.task ? "/tasks" : `/issues/${number}`}` : "/app",
      teamName: teamId ? teamById.get(teamId)?.name ?? null : null,
      assignee: x.assignee_id ? personById.get(x.assignee_id) ?? null : null,
      dueDate: x.due_date,
      daysLate: Math.round(
        (new Date(`${today}T00:00:00Z`).getTime() - new Date(`${x.due_date}T00:00:00Z`).getTime()) / DAY_MS,
      ),
    });
  }

  // --- Later dates and work sent back, per team -------------------------------
  type ExtExp = {
    project_id: string;
    assignee_id: string | null;
    stage_id: string | null;
    task: { team_id: string | null } | null;
    issue: { team_id: string | null } | null;
  };
  const extendedExps = projectIds.length
    ? await fetchAll<ExtExp>((a, b) =>
        supabase
          .from("work_expectations")
          .select(
            "project_id, assignee_id, stage_id, task:app_tasks!work_expectations_task_id_fkey(team_id), issue:issue_workflow!work_expectations_issue_workflow_id_fkey(team_id)",
          )
          .in("project_id", projectIds)
          .neq("status", "waived")
          .gt("extension_count", 0)
          .gte("original_due_date", range.from)
          .lte("original_due_date", range.to)
          .range(a, b) as unknown as PromiseLike<{ data: ExtExp[] | null; error: unknown }>,
      )
    : [];
  const extendedByTeam = new Map<string, number>();
  for (const x of extendedExps) {
    const stage = x.stage_id ? stageById.get(x.stage_id) : undefined;
    const teamId = x.task ? stage?.team_id ?? x.task.team_id : x.issue?.team_id ?? null;
    if (!teamId || !inScope(x.project_id, teamId, x.assignee_id)) continue;
    extendedByTeam.set(teamId, (extendedByTeam.get(teamId) ?? 0) + 1);
  }

  const sendBacks = projectIds.length
    ? await fetchAll<{ project_id: string; to_stage_id: string }>((a, b) =>
        supabase
          .from("handovers")
          .select("project_id, to_stage_id")
          .in("project_id", projectIds)
          .eq("kind", "send_back")
          .in("status", ["pending", "accepted"])
          .gte("created_at", `${range.from}T00:00:00Z`)
          .lt("created_at", new Date(new Date(`${range.to}T00:00:00Z`).getTime() + DAY_MS).toISOString())
          .range(a, b),
      )
    : [];
  const sentBackByTeam = new Map<string, number>();
  for (const h of sendBacks) {
    const teamId = stageById.get(h.to_stage_id)?.team_id;
    if (!teamId || !inScope(h.project_id, teamId, null)) continue;
    sentBackByTeam.set(teamId, (sentBackByTeam.get(teamId) ?? 0) + 1);
  }

  // --- Assemble -------------------------------------------------------------
  const projects: DeliveryProject[] =
    scope === "manager"
      ? detail.projects
          .filter((p) => managedProjects.has(p.id))
          .map((p) => {
            const s = byProject.get(p.id);
            return {
              id: p.id,
              name: p.name,
              slug: p.slug,
              totals: toTotals(s?.b ?? emptyBucket()),
              weekly: s?.weekly ?? weeks.map(() => 0),
            };
          })
      : [];

  const teamList = detail.teams.filter((t) =>
    scope === "manager"
      ? t.projects.some((p) => managedProjects.has(p.id))
      : scope === "lead"
        ? ledTeams.has(t.id)
        : false,
  );

  const people: DeliveryPerson[] = [...byPerson.entries()]
    .map(([id, b]) => {
      const p = personById.get(id) ?? { id, name: "Former member", avatarUrl: null };
      return {
        ...p,
        teams: detail.teams
          .filter((t) => t.lead?.id === id || t.developers.some((d) => d.id === id))
          .map((t) => t.name),
        totals: toTotals(b),
      };
    })
    .filter((p) => scope !== "person" || p.id === userId)
    .sort((a, b) => a.name.localeCompare(b.name));

  // Reports the caller may read, for the teams shown. The newest is first.
  const shownTeams = new Set(teamList.map((t) => t.id));
  const previousWeek = isoDay(new Date(new Date(`${weekStart(today)}T00:00:00Z`).getTime() - 7 * DAY_MS));
  const teamReports = shownTeams.size
    ? (await listWorkspaceReports(workspaceId, range.from, range.to)).filter((r) => shownTeams.has(r.teamId))
    : [];

  const teams: DeliveryTeam[] = teamList.map((t) => {
    const s = byTeam.get(t.id);
    const totals = toTotals(s?.b ?? emptyBucket());
    const memberIds = [t.lead?.id, ...t.developers.map((d) => d.id)].filter(Boolean) as string[];
    // Per-person load within this team, from the latest summary.
    const loads = new Map<string, number>();
    for (const r of kpiRows) {
      if (r.day === latestDay && r.team_id === t.id && r.user_id) {
        loads.set(r.user_id, (loads.get(r.user_id) ?? 0) + r.open_assigned);
      }
    }
    const overLimit = memberIds.filter((id) => (loads.get(id) ?? 0) > t.wipLimit).length;
    const reasons: string[] = [];
    if (totals.overdueNow > 0) reasons.push(`${totals.overdueNow} overdue`);
    if (totals.onTimeRate !== null && totals.due >= 3 && totals.onTimeRate < 0.8) {
      reasons.push(`on time ${Math.round(totals.onTimeRate * 100)}%`);
    }
    if (overLimit > 0) reasons.push(`${overLimit} over the work limit`);
    const latest = teamReports.find((r) => r.teamId === t.id) ?? null;
    if (latest && latest.status === "off_track" && latest.periodStart >= previousWeek) {
      reasons.push("lead reports off track");
    }
    return {
      id: t.id,
      name: t.name,
      lead: t.lead,
      wipLimit: t.wipLimit,
      worksInCode: t.worksInCode,
      totals,
      weekly: s?.weekly ?? weeks.map(() => 0),
      overLimit,
      atRisk: reasons.length > 0,
      riskReasons: reasons,
      extended: extendedByTeam.get(t.id) ?? 0,
      sentBack: sentBackByTeam.get(t.id) ?? 0,
      latestReport: latest
        ? { status: latest.status, periodStart: latest.periodStart, submittedAt: latest.submittedAt }
        : null,
    };
  });

  return {
    workspace: detail.workspace,
    myRole: detail.myRole,
    scope,
    range,
    updatedAt,
    weeks,
    totals: toTotals(total),
    teamsAtRisk: teams.filter((t) => t.atRisk).length,
    projects,
    teams,
    people,
    stages,
    overdue,
    completed: completed.sort((a, b) => b.doneAt.localeCompare(a.doneAt)),
    reports: teamReports,
  };
}
