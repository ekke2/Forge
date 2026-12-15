import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";

type Tables = Database["public"]["Tables"];
export type WorkspaceRow = Tables["workspaces"]["Row"];
export type WorkspaceRole = Database["public"]["Enums"]["workspace_role"];
export type TeamRole = Database["public"]["Enums"]["team_role"];
export type ExpectationRow = Tables["work_expectations"]["Row"];
export type ConditionRow = Tables["expectation_conditions"]["Row"];
type ProfileRow = Tables["profiles"]["Row"];

export interface PersonRef {
  id: string;
  name: string;
  avatarUrl: string | null;
}

function person(p: Pick<ProfileRow, "id" | "display_name" | "github_username" | "avatar_url"> | null | undefined, fallbackId = ""): PersonRef {
  return {
    id: p?.id ?? fallbackId,
    name: p?.display_name ?? p?.github_username ?? "Member",
    avatarUrl: p?.avatar_url ?? null,
  };
}

export interface MyWorkspace {
  workspace: WorkspaceRow;
  role: WorkspaceRole;
  /** Mirrors private.can_connect_projects in the database. */
  canConnectProjects: boolean;
}

/** Workspaces the current user belongs to, admin ones first. */
export async function listMyWorkspaces(userId: string): Promise<MyWorkspace[]> {
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("workspace_members")
    .select("role, can_connect_projects, workspace:workspaces(*)")
    .eq("user_id", userId);

  const { data: leads } = await supabase
    .from("team_members")
    .select("team:teams(workspace_id)")
    .eq("user_id", userId)
    .eq("role", "lead");
  const leadIn = new Set(
    (leads ?? [])
      .map((l) => (l.team as { workspace_id: string } | null)?.workspace_id)
      .filter(Boolean) as string[],
  );

  const order: WorkspaceRole[] = ["admin", "project_manager", "member", "viewer"];
  return (rows ?? [])
    .filter((r) => r.workspace)
    .map((r) => {
      const ws = r.workspace as WorkspaceRow;
      let can = false;
      if (r.role === "admin") can = true;
      else if (r.can_connect_projects !== null) can = r.can_connect_projects;
      else if (r.role === "project_manager") can = ws.pms_can_connect;
      else if (r.role === "member") can = ws.leads_can_connect && leadIn.has(ws.id);
      return { workspace: ws, role: r.role, canConnectProjects: can };
    })
    .sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
}

export interface WorkspacePerson extends PersonRef {
  memberId: string;
  email: string | null;
  role: WorkspaceRole;
  canConnectProjects: boolean | null;
}

export interface TeamSummary {
  id: string;
  name: string;
  worksInCode: boolean;
  wipLimit: number;
  reportsTo: PersonRef | null;
  lead: PersonRef | null;
  developers: PersonRef[];
  projects: { id: string; name: string; slug: string }[];
}

export interface WorkspaceDetail {
  workspace: WorkspaceRow;
  myRole: WorkspaceRole;
  people: WorkspacePerson[];
  teams: TeamSummary[];
  projects: { id: string; name: string; slug: string; plan: "free" | "team" }[];
  onTeamPlan: boolean;
}

export async function getWorkspaceDetail(
  workspaceId: string,
  userId: string,
): Promise<WorkspaceDetail | null> {
  const supabase = await createClient();
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("*")
    .eq("id", workspaceId)
    .maybeSingle();
  if (!workspace) return null;

  const [membersRes, teamsRes, projectsRes] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("id, user_id, role, can_connect_projects, profile:profiles!workspace_members_user_id_fkey(id, display_name, github_username, avatar_url, email)")
      .eq("workspace_id", workspaceId),
    supabase
      .from("teams")
      .select("*")
      .eq("workspace_id", workspaceId)
      .order("name"),
    supabase
      .from("projects")
      .select("id, name, slug, plan")
      .eq("workspace_id", workspaceId)
      .order("name"),
  ]);

  const teamIds = (teamsRes.data ?? []).map((t) => t.id);
  const [teamMembersRes, teamProjectsRes] = teamIds.length
    ? await Promise.all([
        supabase.from("team_members").select("team_id, user_id, role").in("team_id", teamIds),
        supabase.from("team_projects").select("team_id, project_id").in("team_id", teamIds),
      ])
    : [{ data: [] }, { data: [] }];

  const roleOrder: WorkspaceRole[] = ["admin", "project_manager", "member", "viewer"];
  const people: WorkspacePerson[] = (membersRes.data ?? [])
    .map((m) => {
      const p = m.profile as (ProfileRow & { email: string | null }) | null;
      return {
        ...person(p, m.user_id),
        id: m.user_id,
        memberId: m.id,
        email: p?.email ?? null,
        role: m.role,
        canConnectProjects: m.can_connect_projects,
      };
    })
    .sort(
      (a, b) =>
        roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) ||
        a.name.localeCompare(b.name),
    );
  const byId = new Map(people.map((p) => [p.id, p]));
  const projects = (projectsRes.data ?? []) as WorkspaceDetail["projects"];
  const projectById = new Map(projects.map((p) => [p.id, p]));

  const teams: TeamSummary[] = (teamsRes.data ?? []).map((t) => {
    const members = (teamMembersRes.data ?? []).filter((m) => m.team_id === t.id);
    const lead = members.find((m) => m.role === "lead");
    return {
      id: t.id,
      name: t.name,
      worksInCode: t.works_in_code,
      wipLimit: t.wip_limit,
      reportsTo: t.reports_to_id ? byId.get(t.reports_to_id) ?? null : null,
      lead: lead ? byId.get(lead.user_id) ?? null : null,
      developers: members
        .filter((m) => m.role === "developer")
        .map((m) => byId.get(m.user_id))
        .filter(Boolean) as PersonRef[],
      projects: (teamProjectsRes.data ?? [])
        .filter((tp) => tp.team_id === t.id)
        .map((tp) => projectById.get(tp.project_id))
        .filter(Boolean)
        .map((p) => ({ id: p!.id, name: p!.name, slug: p!.slug })),
    };
  });

  const me = people.find((p) => p.id === userId);
  return {
    workspace,
    myRole: me?.role ?? "viewer",
    people,
    teams,
    projects,
    onTeamPlan: projects.some((p) => p.plan === "team"),
  };
}

/** Teams working on a project, with the caller's place in each. */
export interface ProjectTeam {
  id: string;
  name: string;
  canLead: boolean;
  memberIds: string[];
}

export async function listProjectTeams(
  projectId: string,
  userId: string,
): Promise<ProjectTeam[]> {
  const supabase = await createClient();
  const { data: links } = await supabase
    .from("team_projects")
    .select("team:teams(id, name, workspace_id)")
    .eq("project_id", projectId);
  const teams = (links ?? [])
    .map((l) => l.team as { id: string; name: string; workspace_id: string } | null)
    .filter(Boolean) as { id: string; name: string; workspace_id: string }[];
  if (teams.length === 0) return [];

  const [{ data: members }, { data: admin }] = await Promise.all([
    supabase
      .from("team_members")
      .select("team_id, user_id, role")
      .in(
        "team_id",
        teams.map((t) => t.id),
      ),
    supabase
      .from("workspace_members")
      .select("workspace_id")
      .eq("user_id", userId)
      .eq("role", "admin"),
  ]);
  const adminOf = new Set((admin ?? []).map((a) => a.workspace_id));

  return teams
    .map((t) => {
      const ms = (members ?? []).filter((m) => m.team_id === t.id);
      return {
        id: t.id,
        name: t.name,
        canLead:
          adminOf.has(t.workspace_id) ||
          ms.some((m) => m.user_id === userId && m.role === "lead"),
        memberIds: ms.map((m) => m.user_id),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface ExpectationView extends ExpectationRow {
  conditions: ConditionRow[];
}

/**
 * Expectations the caller may see for the given tasks, keyed by task id. A
 * task has one expectation per stage, so only the one for the stage the task
 * is in now is returned.
 */
export async function getExpectationsForTasks(
  tasks: { id: string; stage_id: string | null }[],
): Promise<Record<string, ExpectationView>> {
  if (tasks.length === 0) return {};
  const stageOf = new Map(tasks.map((t) => [t.id, t.stage_id]));
  const supabase = await createClient();
  const { data } = await supabase
    .from("work_expectations")
    .select("*, conditions:expectation_conditions(*)")
    .in(
      "task_id",
      tasks.map((t) => t.id),
    );
  const out: Record<string, ExpectationView> = {};
  for (const x of (data ?? []) as ExpectationView[]) {
    if (!x.task_id || stageOf.get(x.task_id) !== x.stage_id) continue;
    x.conditions = [...(x.conditions ?? [])].sort((a, b) => a.position - b.position);
    out[x.task_id] = x;
  }
  return out;
}

/** The expectation on a team issue, if the caller may see it. */
export async function getExpectationForIssue(
  issueWorkflowId: string,
): Promise<ExpectationView | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("work_expectations")
    .select("*, conditions:expectation_conditions(*)")
    .eq("issue_workflow_id", issueWorkflowId)
    .maybeSingle();
  if (!data) return null;
  const x = data as ExpectationView;
  x.conditions = [...(x.conditions ?? [])].sort((a, b) => a.position - b.position);
  return x;
}

export interface TeamWorkloadRow extends PersonRef {
  role: TeamRole;
  open: number;
  inProgress: number;
  overdue: number;
  awaitingAck: number;
}

export interface TeamWorkload {
  team: TeamSummary;
  workspace: WorkspaceRow;
  canLead: boolean;
  isAdmin: boolean;
  rows: TeamWorkloadRow[];
  unassigned: number;
  /** Unassigned work the lead opened for the team to pick up. */
  openToPickUp: number;
  expectations: {
    id: string;
    kind: "task" | "issue";
    /** Where the work is opened, relative to /app/{projectSlug}. */
    href: string;
    taskTitle: string;
    projectSlug: string;
    assignee: PersonRef | null;
    dueDate: string;
    status: ExpectationRow["status"];
    acknowledged: boolean;
    extensionRequestedDate: string | null;
    conditionsTotal: number;
    conditionsTicked: number;
    done: boolean;
  }[];
}

export async function getTeamWorkload(
  teamId: string,
  userId: string,
): Promise<TeamWorkload | null> {
  const supabase = await createClient();
  const { data: team } = await supabase
    .from("teams")
    .select("*")
    .eq("id", teamId)
    .maybeSingle();
  if (!team) return null;
  const detail = await getWorkspaceDetail(team.workspace_id, userId);
  if (!detail) return null;
  const summary = detail.teams.find((t) => t.id === teamId);
  if (!summary) return null;

  const isAdmin = detail.myRole === "admin";
  const canLead = isAdmin || summary.lead?.id === userId;

  const [{ data: tasks }, { data: issues }] = await Promise.all([
    supabase
      .from("app_tasks")
      .select("id, title, status, assignee_id, project_id, open_to_claim")
      .eq("team_id", teamId)
      .neq("status", "done"),
    supabase
      .from("issue_workflow")
      .select("id, issue_number, status, assignee_id, project_id, open_to_claim")
      .eq("team_id", teamId)
      .neq("status", "done"),
  ]);
  // Tasks and issues count the same towards someone's load.
  const openWork = [
    ...(tasks ?? []).map((t) => ({ ...t, kind: "task" as const })),
    ...(issues ?? []).map((i) => ({ ...i, kind: "issue" as const })),
  ];

  type ExpWithConditions = ExpectationRow & { conditions: { id: string; ticked_at: string | null }[] };
  const [{ data: taskExps }, { data: issueExps }] = await Promise.all([
    supabase
      .from("work_expectations")
      .select("*, conditions:expectation_conditions(id, ticked_at), task:app_tasks!work_expectations_task_id_fkey!inner(id, title, status, team_id, stage_id)")
      .eq("task.team_id", teamId)
      .in("status", ["open", "overdue"]),
    supabase
      .from("work_expectations")
      .select("*, conditions:expectation_conditions(id, ticked_at), issue:issue_workflow!work_expectations_issue_workflow_id_fkey!inner(id, issue_number, status, team_id)")
      .eq("issue.team_id", teamId)
      .in("status", ["open", "overdue"]),
  ]);
  const teamTaskExps = ((taskExps ?? []) as (ExpWithConditions & {
    task: { id: string; title: string; status: string; team_id: string | null; stage_id: string | null } | null;
  })[]).filter((x) => x.task?.team_id === teamId && x.task.stage_id === x.stage_id);
  const teamIssueExps = ((issueExps ?? []) as (ExpWithConditions & {
    issue: { id: string; issue_number: number; status: string; team_id: string | null } | null;
  })[]).filter((x) => x.issue?.team_id === teamId);

  // Issue titles come from the GitHub mirror.
  const issueKeys = teamIssueExps.map((x) => ({ project: x.project_id, number: x.issue!.issue_number }));
  const issueTitles = new Map<string, string>();
  if (issueKeys.length > 0) {
    const { data: cached } = await supabase
      .from("issues_cache")
      .select("project_id, number, title")
      .in("project_id", [...new Set(issueKeys.map((k) => k.project))])
      .in("number", [...new Set(issueKeys.map((k) => k.number))]);
    for (const c of cached ?? []) issueTitles.set(`${c.project_id}#${c.number}`, c.title);
  }

  const allExps = [...teamTaskExps, ...teamIssueExps];
  const members: { person: PersonRef; role: TeamRole }[] = [
    ...(summary.lead ? [{ person: summary.lead, role: "lead" as const }] : []),
    ...summary.developers.map((d) => ({ person: d, role: "developer" as const })),
  ];
  const rows: TeamWorkloadRow[] = members.map(({ person: p, role }) => {
    const mine = openWork.filter((t) => t.assignee_id === p.id);
    const myExps = allExps.filter((x) => x.assignee_id === p.id);
    return {
      ...p,
      role,
      open: mine.length,
      inProgress: mine.filter((t) => t.status === "in_progress").length,
      overdue: myExps.filter((x) => x.status === "overdue").length,
      awaitingAck: myExps.filter((x) => !x.acknowledged_at).length,
    };
  });

  const projectSlug = new Map(detail.projects.map((p) => [p.id, p.slug]));
  const people = new Map(detail.people.map((p) => [p.id, p as PersonRef]));
  const common = (x: ExpWithConditions) => ({
    id: x.id,
    projectSlug: projectSlug.get(x.project_id) ?? "",
    assignee: x.assignee_id ? people.get(x.assignee_id) ?? null : null,
    dueDate: x.due_date,
    status: x.status,
    acknowledged: !!x.acknowledged_at,
    extensionRequestedDate: x.extension_requested_date,
    conditionsTotal: x.conditions.length,
    conditionsTicked: x.conditions.filter((c) => c.ticked_at).length,
  });
  return {
    team: summary,
    workspace: detail.workspace,
    canLead,
    isAdmin,
    rows,
    unassigned: openWork.filter((t) => !t.assignee_id).length,
    openToPickUp: openWork.filter((t) => !t.assignee_id && t.open_to_claim).length,
    expectations: [
      ...teamTaskExps.map((x) => ({
        ...common(x),
        kind: "task" as const,
        href: "/tasks",
        taskTitle: x.task?.title ?? "Task",
        done: x.task?.status === "done",
      })),
      ...teamIssueExps.map((x) => ({
        ...common(x),
        kind: "issue" as const,
        href: `/issues/${x.issue!.issue_number}`,
        taskTitle:
          `#${x.issue!.issue_number} ` +
          (issueTitles.get(`${x.project_id}#${x.issue!.issue_number}`) ?? "GitHub issue"),
        done: x.issue?.status === "done",
      })),
    ].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
  };
}
