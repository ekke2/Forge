"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getIssue } from "@/lib/data/issues";
import {
  canEditRole,
  fail,
  isActionError,
  loadMemberContext,
  type ActionResult,
  type MemberContext,
  VIEWER_READ_ONLY_MESSAGE,
} from "@/lib/actions/util";

/**
 * Team work (Step 2): leads open tasks and GitHub issues for their team to
 * pick up, developers pick them up within the team's limit or hand them back,
 * and leads put GitHub issues on a team. The database enforces every rule;
 * these actions only pass its messages on in plain words.
 */

const workRef = z.object({
  kind: z.enum(["task", "issue"]),
  /** The task id, or the issue's workflow id. */
  id: z.string().uuid(),
});
type WorkRef = z.infer<typeof workRef>;

async function context(projectId: string): Promise<MemberContext | ActionResult<never>> {
  const ctx = await loadMemberContext(projectId);
  if (isActionError(ctx)) return ctx;
  if (!canEditRole(ctx.role)) return fail("forbidden", VIEWER_READ_ONLY_MESSAGE);
  return ctx;
}

function dbFail(error: { code?: string; message: string }): ActionResult<never> {
  if (/row-level security/i.test(error.message)) {
    return fail("forbidden", "You don't have permission to do that.");
  }
  if (error.code === "42501") return fail("forbidden", error.message);
  if (error.code === "P0001") return fail("validation", error.message);
  return fail("unknown", error.message);
}

async function updateWork(
  ctx: MemberContext,
  ref: WorkRef,
  patch: { assignee_id?: string | null; open_to_claim?: boolean },
  onlyIfAssignedToMe = false,
) {
  const supabase = await createClient();
  const table = ref.kind === "task" ? "app_tasks" : "issue_workflow";
  let query = supabase.from(table).update(patch).eq("id", ref.id).eq("project_id", ctx.project.id);
  if (onlyIfAssignedToMe) query = query.eq("assignee_id", ctx.user.id);
  const { data, error } = await query.select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden", "You can't change this item.");
  return null;
}

async function logActivity(ctx: MemberContext, ref: WorkRef, verb: "picked up" | "handed back") {
  const supabase = await createClient();
  let objectRef: string | null = null;
  let title: string | null = null;
  let url = `/app/${ctx.project.slug}/tasks`;
  if (ref.kind === "task") {
    const { data } = await supabase.from("app_tasks").select("title").eq("id", ref.id).maybeSingle();
    title = data?.title ?? null;
  } else {
    const { data } = await supabase.from("issue_workflow").select("issue_number").eq("id", ref.id).maybeSingle();
    if (data) {
      objectRef = `#${data.issue_number}`;
      url = `/app/${ctx.project.slug}/issues/${data.issue_number}`;
    }
  }
  const name = ctx.user.profile?.display_name ?? "Someone";
  const what = objectRef ?? (title ? `"${title}"` : "a task");
  const admin = createAdminClient();
  await admin.from("activity").upsert(
    {
      project_id: ctx.project.id,
      source: "forge",
      actor_login: ctx.user.profile?.github_username ?? null,
      actor_avatar_url: ctx.user.profile?.avatar_url ?? null,
      actor_id: ctx.user.id,
      verb,
      object_type: ref.kind === "task" ? "task" : "workflow",
      object_ref: objectRef,
      title,
      summary: `${name} ${verb} ${what}`,
      url,
      occurred_at: new Date().toISOString(),
      dedupe_key: `team-work-${ref.id}-${Date.now()}`,
    },
    { onConflict: "project_id,dedupe_key" },
  );
}

/** Developer: pick up open work from one of their teams. */
export async function pickUpWorkAction(projectId: string, input: WorkRef): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const parsed = workRef.safeParse(input);
  if (!parsed.success) return fail("validation", "Invalid item.");
  const failed = await updateWork(ctx, parsed.data, { assignee_id: ctx.user.id });
  if (failed) return failed;
  await logActivity(ctx, parsed.data, "picked up");
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Developer: hand back work they picked up, so the team can take it. */
export async function handBackWorkAction(projectId: string, input: WorkRef): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const parsed = workRef.safeParse(input);
  if (!parsed.success) return fail("validation", "Invalid item.");
  const failed = await updateWork(ctx, parsed.data, { assignee_id: null }, true);
  if (failed) return failed;
  await logActivity(ctx, parsed.data, "handed back");
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Lead: open unassigned work for the team to pick up, or close it again. */
export async function setOpenToPickUpAction(
  projectId: string,
  input: WorkRef & { open: boolean },
): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const parsed = workRef.extend({ open: z.boolean() }).safeParse(input);
  if (!parsed.success) return fail("validation", "Invalid item.");
  const failed = await updateWork(ctx, parsed.data, { open_to_claim: parsed.data.open });
  if (failed) return failed;
  revalidatePath("/app", "layout");
  return { ok: true };
}

const issueTeamSchema = z.object({
  issueNumber: z.number().int().positive(),
  teamId: z.string().uuid().nullable(),
  assigneeId: z.string().uuid().nullable(),
  openToClaim: z.boolean(),
});

/**
 * Lead: put a GitHub issue on a team, assign it to someone on that team, or
 * open it for the team to pick up. Taking it off the team clears both.
 */
export async function setIssueTeamWorkAction(
  projectId: string,
  input: z.infer<typeof issueTeamSchema>,
): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const parsed = issueTeamSchema.safeParse(input);
  if (!parsed.success) return fail("validation", "Invalid issue update.");
  const { issueNumber, teamId } = parsed.data;
  const assigneeId = teamId ? parsed.data.assigneeId : null;
  const openToClaim = teamId && !assigneeId ? parsed.data.openToClaim : false;

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("issue_workflow")
    .select("id")
    .eq("project_id", projectId)
    .eq("issue_number", issueNumber)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("issue_workflow")
      .update({ team_id: teamId, assignee_id: assigneeId, open_to_claim: openToClaim, updated_by: ctx.user.id })
      .eq("id", existing.id);
    if (error) return dbFail(error);
  } else {
    if (!teamId) return { ok: true };
    // First Forge change on this issue: keep the column it shows in today.
    const issue = await getIssue(projectId, issueNumber);
    if (!issue) return fail("not_found", "Issue not found.");
    const { error } = await supabase.from("issue_workflow").insert({
      project_id: projectId,
      issue_number: issueNumber,
      status: issue.workflowStatus,
      priority: issue.priority,
      position: issue.position,
      team_id: teamId,
      assignee_id: assigneeId,
      open_to_claim: openToClaim,
      updated_by: ctx.user.id,
    });
    if (error) return dbFail(error);
  }

  revalidatePath(`/app/${ctx.project.slug}`, "layout");
  return { ok: true };
}
