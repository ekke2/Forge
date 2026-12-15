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

/** Expectations the caller may see for the given tasks, keyed by task id. */
export async function getExpectationsForTasks(
  taskIds: string[],
): Promise<Record<string, ExpectationView>> {
  if (taskIds.length === 0) return {};
  const supabase = await createClient();
  const { data } = await supabase
    .from("work_expectations")
    .select("*, conditions:expectation_conditions(*)")
    .in("task_id", taskIds);
  const out: Record<string, ExpectationView> = {};
  for (const x of (data ?? []) as ExpectationView[]) {
    x.conditions = [...(x.conditions ?? [])].sort((a, b) => a.position - b.position);
    out[x.task_id] = x;
  }
  return out;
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
  expectations: {
    id: string;
    taskId: string;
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

  const { data: tasks } = await supabase
    .from("app_tasks")
    .select("id, title, status, assignee_id, project_id")
    .eq("team_id", teamId)
    .neq("status", "done");
  const openTasks = tasks ?? [];

  const { data: exps } = await supabase
    .from("work_expectations")
    .select("*, conditions:expectation_conditions(id, ticked_at), task:app_tasks!work_expectations_task_id_fkey!inner(id, title, status, team_id, project_id)")
    .eq("task.team_id", teamId)
    .in("status", ["open", "overdue"]);
  const teamExps = ((exps ?? []) as (ExpectationRow & {
    conditions: { id: string; ticked_at: string | null }[];
    task: { id: string; title: string; status: string; team_id: string | null; project_id: string } | null;
  })[]).filter((x) => x.task?.team_id === teamId);

  const members: { person: PersonRef; role: TeamRole }[] = [
    ...(summary.lead ? [{ person: summary.lead, role: "lead" as const }] : []),
    ...summary.developers.map((d) => ({ person: d, role: "developer" as const })),
  ];
  const rows: TeamWorkloadRow[] = members.map(({ person: p, role }) => {
    const mine = openTasks.filter((t) => t.assignee_id === p.id);
    const myExps = teamExps.filter((x) => x.assignee_id === p.id);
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
  return {
    team: summary,
    workspace: detail.workspace,
    canLead,
    isAdmin,
    rows,
    unassigned: openTasks.filter((t) => !t.assignee_id).length,
    expectations: teamExps
      .map((x) => ({
        id: x.id,
        taskId: x.task_id,
        taskTitle: x.task?.title ?? "Task",
        projectSlug: projectSlug.get(x.project_id) ?? "",
        assignee: x.assignee_id ? people.get(x.assignee_id) ?? null : null,
        dueDate: x.due_date,
        status: x.status,
        acknowledged: !!x.acknowledged_at,
        extensionRequestedDate: x.extension_requested_date,
        conditionsTotal: x.conditions.length,
        conditionsTicked: x.conditions.filter((c) => c.ticked_at).length,
        done: x.task?.status === "done",
      }))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
  };
}
