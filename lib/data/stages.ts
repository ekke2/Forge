import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";

type Tables = Database["public"]["Tables"];
export type HandoverRow = Tables["handovers"]["Row"];
export type HandoverStatus = Database["public"]["Enums"]["handover_status"];

/** One step of a project's flow, such as Design or QA, owned by one team. */
export interface ProjectStage {
  id: string;
  name: string;
  position: number;
  teamId: string;
  teamName: string;
  worksInCode: boolean;
}

/** A project's stages in order. */
export async function listProjectStages(projectId: string): Promise<ProjectStage[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("project_stages")
    .select("id, name, position, team_id, team:teams(name, works_in_code)")
    .eq("project_id", projectId)
    .order("position")
    .order("id");
  return (data ?? []).map((s) => {
    const team = s.team as { name: string; works_in_code: boolean } | null;
    return {
      id: s.id,
      name: s.name,
      position: s.position,
      teamId: s.team_id,
      teamName: team?.name ?? "Team",
      worksInCode: team?.works_in_code ?? true,
    };
  });
}

/** Mirrors private.can_manage_stages: workspace admins and project managers. */
export async function canManageStages(projectId: string, userId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("workspace_id")
    .eq("id", projectId)
    .maybeSingle();
  if (!project?.workspace_id) return false;
  const { data } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", project.workspace_id)
    .eq("user_id", userId)
    .maybeSingle();
  return data?.role === "admin" || data?.role === "project_manager";
}

export interface HandoverView {
  id: string;
  taskId: string;
  kind: HandoverRow["kind"];
  status: HandoverStatus;
  fromStageId: string;
  toStageId: string;
  handedById: string | null;
  handedByName: string | null;
  note: string | null;
  checklist: string[];
  responseReason: string | null;
  createdAt: string;
  respondedAt: string | null;
}

export interface TaskHandovers {
  /** The handover waiting for the next team, if any. */
  pending: HandoverView | null;
  /** The handover or send-back that brought the task into its current stage. */
  arrived: HandoverView | null;
  /** The latest time the next team sent it back, so the team sees why. */
  declined: HandoverView | null;
}

/** Handover state for each task in a project, keyed by task id. */
export async function getHandoversForTasks(
  projectId: string,
  tasks: { id: string; stage_id: string | null }[],
): Promise<Record<string, TaskHandovers>> {
  const staged = tasks.filter((t) => t.stage_id);
  if (staged.length === 0) return {};
  const supabase = await createClient();
  const { data } = await supabase
    .from("handovers")
    .select("*, handed_by_profile:profiles!handovers_handed_by_fkey(display_name, github_username)")
    .eq("project_id", projectId)
    .in(
      "task_id",
      staged.map((t) => t.id),
    )
    .order("created_at", { ascending: false });

  const stageOf = new Map(staged.map((t) => [t.id, t.stage_id]));
  const out: Record<string, TaskHandovers> = {};
  for (const h of data ?? []) {
    const by = h.handed_by_profile as { display_name: string | null; github_username: string | null } | null;
    const view: HandoverView = {
      id: h.id,
      taskId: h.task_id,
      kind: h.kind,
      status: h.status,
      fromStageId: h.from_stage_id,
      toStageId: h.to_stage_id,
      handedById: h.handed_by,
      handedByName: by?.display_name ?? by?.github_username ?? null,
      note: h.note,
      checklist: h.checklist ?? [],
      responseReason: h.response_reason,
      createdAt: h.created_at,
      respondedAt: h.responded_at,
    };
    const entry = (out[h.task_id] ??= { pending: null, arrived: null, declined: null });
    const stage = stageOf.get(h.task_id);
    // Rows come newest first, so the first match of each kind is the latest.
    if (h.status === "pending" && !entry.pending) entry.pending = view;
    else if (h.status === "accepted" && h.to_stage_id === stage && !entry.arrived) entry.arrived = view;
    else if (h.status === "declined" && h.from_stage_id === stage && !entry.declined && !entry.arrived) {
      entry.declined = view;
    }
  }
  return out;
}
