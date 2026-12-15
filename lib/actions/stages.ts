"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createIssueAction } from "@/lib/actions/issues";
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
 * Stages and handovers (Step 3). A project's stages run in order, each owned
 * by one team; a task moves from stage to stage only by a handover. The
 * database enforces every rule; these actions pass its messages on.
 */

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
  if (error.code === "23505") return fail("validation", "A stage with that name already exists in this project.");
  if (error.code === "23503") {
    return fail("validation", "Tasks or handovers still use this stage, so it can't be removed.");
  }
  if (error.code === "42501") return fail("forbidden", error.message);
  if (error.code === "P0001") return fail("validation", error.message);
  return fail("unknown", error.message);
}

function refresh(ctx: MemberContext) {
  revalidatePath(`/app/${ctx.project.slug}`, "layout");
}

async function logActivity(ctx: MemberContext, taskId: string, summary: string, verb: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("app_tasks").select("title").eq("id", taskId).maybeSingle();
  const admin = createAdminClient();
  await admin.from("activity").upsert(
    {
      project_id: ctx.project.id,
      source: "forge",
      actor_login: ctx.user.profile?.github_username ?? null,
      actor_avatar_url: ctx.user.profile?.avatar_url ?? null,
      actor_id: ctx.user.id,
      verb,
      object_type: "task",
      object_ref: null,
      title: data?.title ?? null,
      summary: `${ctx.user.profile?.display_name ?? "Someone"} ${summary}${data?.title ? `: "${data.title}"` : ""}`,
      url: `/app/${ctx.project.slug}/tasks#${taskId}`,
      occurred_at: new Date().toISOString(),
      dedupe_key: `handover-${taskId}-${Date.now()}`,
    },
    { onConflict: "project_id,dedupe_key" },
  );
}

async function stageName(stageId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("project_stages").select("name").eq("id", stageId).maybeSingle();
  return data?.name ?? "the next stage";
}

// ---------------------------------------------------------------------------
// Stages (admins and project managers)
// ---------------------------------------------------------------------------

const stageName40 = z.string().trim().min(1, "Give the stage a name.").max(40, "Keep the name to 40 characters.");

export async function createStageAction(
  projectId: string,
  input: { name: string; teamId: string },
): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const parsed = z.object({ name: stageName40, teamId: z.string().uuid("Pick a team.") }).safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid stage.");

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("project_stages")
    .select("position")
    .eq("project_id", projectId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase.from("project_stages").insert({
    project_id: projectId,
    name: parsed.data.name,
    team_id: parsed.data.teamId,
    position: (last?.position ?? 0) + 1,
  });
  if (error) return dbFail(error);
  refresh(ctx);
  return { ok: true };
}

export async function updateStageAction(
  projectId: string,
  stageId: string,
  input: { name?: string; teamId?: string },
): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const parsed = z
    .object({ name: stageName40.optional(), teamId: z.string().uuid().optional() })
    .safeParse(input);
  if (!parsed.success || !z.string().uuid().safeParse(stageId).success) {
    return fail("validation", parsed.error?.issues[0]?.message ?? "Invalid stage.");
  }
  const patch: { name?: string; team_id?: string } = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.teamId !== undefined) patch.team_id = parsed.data.teamId;
  if (Object.keys(patch).length === 0) return { ok: true };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("project_stages")
    .update(patch)
    .eq("id", stageId)
    .eq("project_id", projectId)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden", "Only an admin or a project manager can change stages.");
  refresh(ctx);
  return { ok: true };
}

/** Swap a stage with its neighbour, so the order changes by one place. */
export async function moveStageAction(
  projectId: string,
  stageId: string,
  direction: "up" | "down",
): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const supabase = await createClient();
  const { data: stages } = await supabase
    .from("project_stages")
    .select("id, position")
    .eq("project_id", projectId)
    .order("position")
    .order("id");
  const list = stages ?? [];
  const i = list.findIndex((s) => s.id === stageId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };

  // Renumber 1..n with the two swapped, so equal positions can't confuse the order.
  const order = list.map((s) => s.id);
  [order[i], order[j]] = [order[j], order[i]];
  for (const [index, id] of order.entries()) {
    const position = index + 1;
    if (list.find((s) => s.id === id)?.position === position) continue;
    const { data, error } = await supabase
      .from("project_stages")
      .update({ position })
      .eq("id", id)
      .eq("project_id", projectId)
      .select("id");
    if (error) return dbFail(error);
    if (!data?.length) return fail("forbidden", "Only an admin or a project manager can change stages.");
  }
  refresh(ctx);
  return { ok: true };
}

export async function deleteStageAction(projectId: string, stageId: string): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("project_stages")
    .delete()
    .eq("id", stageId)
    .eq("project_id", projectId)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden", "Only an admin or a project manager can remove stages.");
  refresh(ctx);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Handovers
// ---------------------------------------------------------------------------

const handOverSchema = z.object({
  note: z.string().trim().max(1000, "Keep the note to 1,000 characters.").optional(),
  checklist: z.array(z.string().trim().max(200)).max(10, "Up to 10 checklist items.").optional(),
});

/** Assignee or lead: hand a finished task to the next stage's team. */
export async function handOverTaskAction(
  projectId: string,
  taskId: string,
  input: z.infer<typeof handOverSchema>,
): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const parsed = handOverSchema.safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid handover.");

  const supabase = await createClient();
  const { data: task } = await supabase
    .from("app_tasks")
    .select("stage_id")
    .eq("id", taskId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (!task?.stage_id) return fail("validation", "This task isn't in a stage, so it can't be handed over.");

  // The database works out the next stage; to_stage_id is a placeholder.
  const { data, error } = await supabase
    .from("handovers")
    .insert({
      project_id: projectId,
      task_id: taskId,
      from_stage_id: task.stage_id,
      to_stage_id: task.stage_id,
      kind: "forward",
      note: parsed.data.note || null,
      checklist: (parsed.data.checklist ?? []).filter(Boolean),
    })
    .select("to_stage_id")
    .single();
  if (error) return dbFail(error);
  await logActivity(ctx, taskId, `handed over to ${await stageName(data.to_stage_id)}`, "handed over");
  refresh(ctx);
  return { ok: true };
}

/**
 * Receiving lead: accept a handover, or send it back with a reason.
 * Sender or their lead: take it back before it is answered.
 */
export async function respondToHandoverAction(
  projectId: string,
  handoverId: string,
  input: { decision: "accept" | "decline" | "take_back"; reason?: string },
): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const parsed = z
    .object({
      decision: z.enum(["accept", "decline", "take_back"]),
      reason: z.string().trim().max(500, "Keep the reason to 500 characters.").optional(),
    })
    .safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid answer.");
  const { decision, reason } = parsed.data;
  if (decision === "decline" && !reason) return fail("validation", "Say why you're sending it back.");

  const status = decision === "accept" ? "accepted" : decision === "decline" ? "declined" : "cancelled";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("handovers")
    .update({ status, response_reason: decision === "decline" ? reason : null })
    .eq("id", handoverId)
    .eq("project_id", projectId)
    .select("task_id, from_stage_id, to_stage_id");
  if (error) return dbFail(error);
  const row = data?.[0];
  if (!row) return fail("forbidden", "You can't answer this handover.");

  if (decision === "accept") {
    await logActivity(ctx, row.task_id, `accepted a handover into ${await stageName(row.to_stage_id)}`, "accepted");
  } else if (decision === "decline") {
    await logActivity(ctx, row.task_id, `sent a handover back to ${await stageName(row.from_stage_id)}`, "sent back");
  }
  refresh(ctx);
  return { ok: true };
}

/** Lead: send a task back to an earlier stage with a reason. */
export async function sendBackTaskAction(
  projectId: string,
  taskId: string,
  input: { toStageId: string; reason: string },
): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const parsed = z
    .object({
      toStageId: z.string().uuid("Pick a stage."),
      reason: z.string().trim().min(1, "Say why the work is going back.").max(1000),
    })
    .safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid request.");

  const supabase = await createClient();
  const { data: task } = await supabase
    .from("app_tasks")
    .select("stage_id")
    .eq("id", taskId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (!task?.stage_id) return fail("validation", "This task isn't in a stage.");

  const { error } = await supabase.from("handovers").insert({
    project_id: projectId,
    task_id: taskId,
    from_stage_id: task.stage_id,
    to_stage_id: parsed.data.toStageId,
    kind: "send_back",
    note: parsed.data.reason,
  });
  if (error) return dbFail(error);
  await logActivity(ctx, taskId, `sent work back to ${await stageName(parsed.data.toStageId)}`, "sent back");
  refresh(ctx);
  return { ok: true };
}

/** Admin or project manager: set or clear the overall target date. */
export async function setTargetDateAction(
  projectId: string,
  taskId: string,
  targetDate: string | null,
): Promise<ActionResult> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  if (targetDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    return fail("validation", "Pick a valid date.");
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_tasks")
    .update({ target_date: targetDate })
    .eq("id", taskId)
    .eq("project_id", projectId)
    .select("id");
  if (error) return dbFail(error);
  if (!data?.length) return fail("forbidden", "Only an admin or a project manager can set the target date.");
  refresh(ctx);
  return { ok: true };
}

/**
 * Lead of a code stage: create the GitHub issue for a task and link it, so
 * developers work from GitHub as they do today.
 */
export async function createIssueForTaskAction(
  projectId: string,
  taskId: string,
): Promise<ActionResult<{ number: number }>> {
  const ctx = await context(projectId);
  if (isActionError(ctx)) return ctx;
  const supabase = await createClient();
  const { data: task } = await supabase
    .from("app_tasks")
    .select("title, description, linked_issue_number, stage_id")
    .eq("id", taskId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (!task) return fail("not_found", "Task not found.");
  if (task.linked_issue_number) return fail("validation", `This task is already linked to #${task.linked_issue_number}.`);

  // Only the stage's lead or a workspace admin may link an issue to a team
  // task; check before writing to GitHub.
  if (task.stage_id) {
    const [{ data: stage }, { data: project }] = await Promise.all([
      supabase.from("project_stages").select("team_id").eq("id", task.stage_id).maybeSingle(),
      supabase.from("projects").select("workspace_id").eq("id", projectId).maybeSingle(),
    ]);
    const [{ data: lead }, { data: admin }] = await Promise.all([
      supabase
        .from("team_members")
        .select("id")
        .eq("team_id", stage?.team_id ?? "00000000-0000-0000-0000-000000000000")
        .eq("user_id", ctx.user.id)
        .eq("role", "lead")
        .maybeSingle(),
      supabase
        .from("workspace_members")
        .select("id")
        .eq("workspace_id", project?.workspace_id ?? "00000000-0000-0000-0000-000000000000")
        .eq("user_id", ctx.user.id)
        .eq("role", "admin")
        .maybeSingle(),
    ]);
    if (!lead && !admin) {
      return fail("forbidden", "Only the team lead can create the GitHub issue for this task.");
    }
  }

  const created = await createIssueAction(projectId, {
    title: task.title,
    body: task.description ?? undefined,
  });
  if (!created.ok) return created;

  const { error } = await supabase
    .from("app_tasks")
    .update({ linked_issue_number: created.data.number })
    .eq("id", taskId);
  if (error) {
    return fail(
      "validation",
      `Issue #${created.data.number} was created on GitHub, but it couldn't be linked to the task: ${error.message}`,
    );
  }
  refresh(ctx);
  return { ok: true, data: created.data };
}
