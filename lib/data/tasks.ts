import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import type { WorkflowStatus, TaskPriority } from "@/lib/workflow";
import { listIssues } from "@/lib/data/issues";

export type AppTaskRow = Database["public"]["Tables"]["app_tasks"]["Row"];

export interface AppTaskView extends AppTaskRow {
  assignee: Database["public"]["Tables"]["profiles"]["Row"] | null;
}

export async function listAppTasks(projectId: string): Promise<AppTaskView[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("app_tasks")
    .select("*, assignee:profiles!app_tasks_assignee_id_fkey(*)")
    .eq("project_id", projectId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: false });
  return (data ?? []) as AppTaskView[];
}

export type QueueKind = "github_issue" | "forge_task";

export interface QueueItem {
  kind: QueueKind;
  id: string;
  title: string;
  ref: string | null;
  status: WorkflowStatus;
  priority: TaskPriority;
  githubState: "open" | "closed" | null;
  url: string | null;
  dueDate: string | null;
  projectSlug: string;
  projectName: string;
  /** Set when a team lead put an expectation on this task. */
  expectation?: {
    status: "open" | "overdue" | "met" | "waived";
    dueDate: string;
    acknowledged: boolean;
    done: boolean;
  } | null;
}

/**
 * The unified personal work queue (Instructions §17): GitHub issues assigned to
 * me + Forge-native tasks assigned to me, across every project I belong to.
 */
export async function getMyQueue(params: {
  userId: string;
  githubLogin: string | null;
}): Promise<QueueItem[]> {
  const supabase = await createClient();

  const { data: memberships } = await supabase
    .from("project_members")
    .select("project:projects(id, slug, name)");
  const projects = (memberships ?? [])
    .map((m) => m.project)
    .filter(Boolean) as { id: string; slug: string; name: string }[];

  const items: QueueItem[] = [];

  // Forge-native tasks assigned to me.
  const { data: tasks } = await supabase
    .from("app_tasks")
    .select("*, expectations:work_expectations!work_expectations_task_id_fkey(stage_id, status, due_date, acknowledged_at, done_at)")
    .eq("assignee_id", params.userId);
  for (const t of tasks ?? []) {
    const project = projects.find((p) => p.id === t.project_id);
    if (!project) continue;
    // A task has one expectation per stage; show the one for the stage it is in now.
    const expectation = (t.expectations ?? []).find((x) => x.stage_id === t.stage_id) ?? null;
    items.push({
      kind: "forge_task",
      id: t.id,
      title: t.title,
      ref: null,
      status: t.status,
      priority: t.priority,
      githubState: null,
      url: `/app/${project.slug}/tasks#${t.id}`,
      dueDate: t.due_date,
      projectSlug: project.slug,
      projectName: project.name,
      expectation: expectation
        ? {
            status: expectation.status,
            dueDate: expectation.due_date,
            acknowledged: !!expectation.acknowledged_at,
            done: !!expectation.done_at,
          }
        : null,
    });
  }

  // GitHub issues assigned to me, on GitHub or by my team in Forge.
  const { data: forgeIssues } = await supabase
    .from("issue_workflow")
    .select("project_id, issue_number, expectation:work_expectations!work_expectations_issue_workflow_id_fkey(status, due_date, acknowledged_at, done_at)")
    .eq("assignee_id", params.userId);
  const forgeAssigned = new Map(
    (forgeIssues ?? []).map((w) => [`${w.project_id}#${w.issue_number}`, w] as const),
  );
  const forgeProjects = new Set((forgeIssues ?? []).map((w) => w.project_id));

  if (params.githubLogin || forgeAssigned.size > 0) {
    for (const project of projects) {
      if (!params.githubLogin && !forgeProjects.has(project.id)) continue;
      const all = await listIssues(project.id, { state: "all" });
      const issues = all.filter(
        (i) =>
          forgeAssigned.has(`${project.id}#${i.number}`) ||
          (params.githubLogin && i.assignees.some((a) => a.login === params.githubLogin)),
      );
      for (const issue of issues) {
        const x = forgeAssigned.get(`${project.id}#${issue.number}`)?.expectation;
        items.push({
          kind: "github_issue",
          id: `${project.slug}#${issue.number}`,
          title: issue.title,
          ref: `#${issue.number}`,
          status: issue.workflowStatus,
          priority: issue.priority,
          githubState: issue.githubState,
          url: `/app/${project.slug}/issues/${issue.number}`,
          dueDate: x?.due_date ?? null,
          projectSlug: project.slug,
          projectName: project.name,
          expectation: x
            ? {
                status: x.status,
                dueDate: x.due_date,
                acknowledged: !!x.acknowledged_at,
                done: !!x.done_at,
              }
            : null,
        });
      }
    }
  }

  return items;
}

export interface PickUpItem {
  kind: QueueKind;
  /** Task id, or the issue's workflow id. */
  id: string;
  title: string;
  ref: string | null;
  priority: TaskPriority;
  url: string;
  projectSlug: string;
  projectName: string;
  teamName: string;
}

/** Unassigned work my teams' leads opened for us to pick up. */
export async function getOpenToPickUp(userId: string): Promise<PickUpItem[]> {
  const supabase = await createClient();
  const { data: mine } = await supabase
    .from("team_members")
    .select("team:teams(id, name)")
    .eq("user_id", userId);
  const teams = (mine ?? [])
    .map((m) => m.team as { id: string; name: string } | null)
    .filter(Boolean) as { id: string; name: string }[];
  if (teams.length === 0) return [];
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  const teamIds = teams.map((t) => t.id);

  const [{ data: tasks }, { data: issues }, { data: memberships }] = await Promise.all([
    supabase
      .from("app_tasks")
      .select("id, title, priority, project_id, team_id")
      .in("team_id", teamIds)
      .eq("open_to_claim", true)
      .is("assignee_id", null)
      .neq("status", "done"),
    supabase
      .from("issue_workflow")
      .select("id, issue_number, priority, project_id, team_id")
      .in("team_id", teamIds)
      .eq("open_to_claim", true)
      .is("assignee_id", null)
      .neq("status", "done"),
    supabase.from("project_members").select("project:projects(id, slug, name)"),
  ]);
  const projects = new Map(
    ((memberships ?? []).map((m) => m.project).filter(Boolean) as { id: string; slug: string; name: string }[]).map(
      (p) => [p.id, p] as const,
    ),
  );

  const titles = new Map<string, string>();
  if ((issues ?? []).length > 0) {
    const { data: cached } = await supabase
      .from("issues_cache")
      .select("project_id, number, title")
      .in("project_id", [...new Set(issues!.map((i) => i.project_id))])
      .in("number", [...new Set(issues!.map((i) => i.issue_number))]);
    for (const c of cached ?? []) titles.set(`${c.project_id}#${c.number}`, c.title);
  }

  const out: PickUpItem[] = [];
  for (const t of tasks ?? []) {
    const p = projects.get(t.project_id);
    if (!p || !t.team_id) continue;
    out.push({
      kind: "forge_task",
      id: t.id,
      title: t.title,
      ref: null,
      priority: t.priority,
      url: `/app/${p.slug}/tasks#${t.id}`,
      projectSlug: p.slug,
      projectName: p.name,
      teamName: teamName.get(t.team_id) ?? "Team",
    });
  }
  for (const i of issues ?? []) {
    const p = projects.get(i.project_id);
    if (!p || !i.team_id) continue;
    out.push({
      kind: "github_issue",
      id: i.id,
      title: titles.get(`${i.project_id}#${i.issue_number}`) ?? `Issue #${i.issue_number}`,
      ref: `#${i.issue_number}`,
      priority: i.priority,
      url: `/app/${p.slug}/issues/${i.issue_number}`,
      projectSlug: p.slug,
      projectName: p.name,
      teamName: teamName.get(i.team_id) ?? "Team",
    });
  }
  const rank = ["none", "low", "medium", "high", "urgent"];
  return out.sort((a, b) => rank.indexOf(b.priority) - rank.indexOf(a.priority));
}

export interface GroupedQueue {
  today: QueueItem[];
  upNext: QueueItem[];
  waiting: QueueItem[];
  done: QueueItem[];
}

export function groupQueue(items: QueueItem[]): GroupedQueue {
  const g: GroupedQueue = { today: [], upNext: [], waiting: [], done: [] };
  for (const item of items) {
    if (item.status === "done" || item.githubState === "closed") {
      g.done.push(item);
    } else if (item.status === "in_progress") {
      g.today.push(item);
    } else if (item.status === "in_review") {
      g.waiting.push(item);
    } else {
      g.upNext.push(item);
    }
  }
  const byPriority = (a: QueueItem, b: QueueItem) =>
    ["none", "low", "medium", "high", "urgent"].indexOf(b.priority) -
    ["none", "low", "medium", "high", "urgent"].indexOf(a.priority);
  g.today.sort(byPriority);
  g.upNext.sort(byPriority);
  g.waiting.sort(byPriority);
  return g;
}
