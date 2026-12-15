import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { requireUser, requireProjectAccess } from "@/lib/auth";
import type { Database } from "@/lib/database.types";

type MemberRole = Database["public"]["Enums"]["member_role"];

export interface ProjectAccessInput {
  id: string;
  workspaceId: string;
  role: MemberRole;
}

/**
 * Projects where the user only works through teams that don't work in code
 * (for example design). They get the plain board: tasks and handovers, but no
 * GitHub issues, pull requests or code activity. Everyone else sees code as before.
 *
 * Code stays visible when the user is a project owner or admin, a workspace admin
 * or project manager, or is in no team on the project at all.
 * This is about what the app shows; it doesn't change database access.
 */
export async function getPlainBoardProjects(
  userId: string,
  projects: ProjectAccessInput[],
): Promise<Set<string>> {
  const plain = new Set<string>();
  const candidates = projects.filter((p) => p.role === "member" || p.role === "viewer");
  if (candidates.length === 0) return plain;

  const supabase = await createClient();
  const [{ data: wsRoles }, { data: myTeams }] = await Promise.all([
    supabase.from("workspace_members").select("workspace_id, role").eq("user_id", userId),
    supabase
      .from("team_members")
      .select("team:teams(id, works_in_code, team_projects(project_id))")
      .eq("user_id", userId),
  ]);

  const managesWorkspace = new Set(
    (wsRoles ?? [])
      .filter((w) => w.role === "admin" || w.role === "project_manager")
      .map((w) => w.workspace_id),
  );

  // project id -> does any of my teams on it work in code?
  const teamCode = new Map<string, boolean>();
  for (const row of myTeams ?? []) {
    const team = row.team;
    if (!team) continue;
    for (const link of team.team_projects ?? []) {
      teamCode.set(link.project_id, (teamCode.get(link.project_id) ?? false) || team.works_in_code);
    }
  }

  for (const p of candidates) {
    if (managesWorkspace.has(p.workspaceId)) continue;
    if (teamCode.get(p.id) === false) plain.add(p.id);
  }
  return plain;
}

/** Same rule for one project, used by the project layout and its pages. */
export const getProjectShowCode = cache(
  async (projectId: string, workspaceId: string, role: MemberRole): Promise<boolean> => {
    const user = await requireUser();
    const plain = await getPlainBoardProjects(user.id, [{ id: projectId, workspaceId, role }]);
    return !plain.has(projectId);
  },
);

/** For code pages: sends people on the plain board to the task board instead. */
export async function redirectIfPlainBoard(slug: string): Promise<void> {
  const { project, role } = await requireProjectAccess(slug);
  if (!(await getProjectShowCode(project.id, project.workspace_id, role))) {
    redirect(`/app/${slug}/tasks`);
  }
}
