"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import {
  canEditRole,
  fail,
  isActionError,
  loadMemberContext,
  type ActionResult,
  VIEWER_READ_ONLY_MESSAGE,
} from "@/lib/actions/util";
import { insertExpectation } from "@/lib/actions/expectation-insert";

const createSchema = z.object({
  title: z.string().min(1, "Title is required").max(240),
  description: z.string().max(10_000).optional(),
  status: z.enum(["todo", "in_progress", "in_review", "done"]).default("todo"),
  priority: z
    .enum(["none", "low", "medium", "high", "urgent"])
    .default("none"),
  assigneeId: z.string().uuid().nullable().optional(),
  linkedIssueNumber: z.number().int().positive().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  teamId: z.string().uuid().nullable().optional(),
  /** Team tasks only: leave unassigned for someone on the team to pick up. */
  openToClaim: z.boolean().optional(),
  expectation: z
    .object({
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date for the expectation."),
      conditions: z.array(z.string().trim().min(1).max(200)).max(5, "Up to 5 conditions."),
    })
    .nullable()
    .optional(),
});

export async function createTaskAction(
  projectId: string,
  input: z.infer<typeof createSchema>,
): Promise<ActionResult<{ id: string }>> {
  const ctx = await loadMemberContext(projectId);
  if (isActionError(ctx)) return ctx;
  if (!canEditRole(ctx.role)) return fail("forbidden", VIEWER_READ_ONLY_MESSAGE);
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return fail("validation", parsed.error.issues[0]?.message ?? "Invalid task");
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_tasks")
    .insert({
      project_id: projectId,
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      status: parsed.data.status,
      priority: parsed.data.priority,
      assignee_id: parsed.data.teamId && parsed.data.openToClaim ? null : parsed.data.assigneeId ?? null,
      linked_issue_number: parsed.data.linkedIssueNumber ?? null,
      due_date: parsed.data.expectation?.dueDate ?? parsed.data.dueDate ?? null,
      team_id: parsed.data.teamId ?? null,
      open_to_claim: !!parsed.data.teamId && !!parsed.data.openToClaim,
      creator_id: ctx.user.id,
      position: Date.now() % 1_000_000,
    })
    .select("id")
    .single();
  if (error || !data) {
    if (error && (error.code === "42501" || error.code === "P0001")) return fail("forbidden", error.message);
    return fail("unknown", error?.message ?? "Could not create task.");
  }

  if (parsed.data.teamId && parsed.data.expectation) {
    const res = await insertExpectation(supabase, {
      taskId: data.id,
      projectId,
      dueDate: parsed.data.expectation.dueDate,
      conditions: parsed.data.expectation.conditions,
    });
    if (!res.ok) {
      revalidatePath(`/app/${ctx.project.slug}`, "layout");
      return fail(res.error, `The task was created, but ${res.message.charAt(0).toLowerCase()}${res.message.slice(1)}`);
    }
  }

  revalidatePath(`/app/${ctx.project.slug}`, "layout");
  return { ok: true, data: { id: data.id } };
}

const updateSchema = z.object({
  title: z.string().min(1).max(240).optional(),
  description: z.string().max(10_000).nullable().optional(),
  status: z.enum(["todo", "in_progress", "in_review", "done"]).optional(),
  priority: z.enum(["none", "low", "medium", "high", "urgent"]).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  position: z.number().optional(),
});

export async function updateTaskAction(
  projectId: string,
  taskId: string,
  input: z.infer<typeof updateSchema>,
): Promise<ActionResult> {
  const ctx = await loadMemberContext(projectId);
  if (isActionError(ctx)) return ctx;
  if (!canEditRole(ctx.role)) return fail("forbidden", VIEWER_READ_ONLY_MESSAGE);
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return fail("validation", "Invalid task update.");

  const supabase = await createClient();
  const patch: Database["public"]["Tables"]["app_tasks"]["Update"] = {};
  if (parsed.data.title !== undefined) patch.title = parsed.data.title;
  if (parsed.data.description !== undefined)
    patch.description = parsed.data.description;
  if (parsed.data.status !== undefined) {
    patch.status = parsed.data.status;
    patch.completed_at =
      parsed.data.status === "done" ? new Date().toISOString() : null;
  }
  if (parsed.data.priority !== undefined) patch.priority = parsed.data.priority;
  if (parsed.data.assigneeId !== undefined)
    patch.assignee_id = parsed.data.assigneeId;
  if (parsed.data.dueDate !== undefined) patch.due_date = parsed.data.dueDate;
  if (parsed.data.position !== undefined) patch.position = parsed.data.position;

  const { error } = await supabase
    .from("app_tasks")
    .update(patch)
    .eq("id", taskId)
    .eq("project_id", projectId);
  if (error) {
    if (error.code === "42501" || error.code === "P0001") return fail("forbidden", error.message);
    return fail("unknown", error.message);
  }

  revalidatePath(`/app/${ctx.project.slug}`, "layout");
  return { ok: true };
}

export async function deleteTaskAction(
  projectId: string,
  taskId: string,
): Promise<ActionResult> {
  const ctx = await loadMemberContext(projectId);
  if (isActionError(ctx)) return ctx;
  if (!canEditRole(ctx.role)) return fail("forbidden", VIEWER_READ_ONLY_MESSAGE);
  const supabase = await createClient();
  const { error } = await supabase
    .from("app_tasks")
    .delete()
    .eq("id", taskId)
    .eq("project_id", projectId);
  if (error) {
    if (error.code === "42501" || error.code === "P0001") return fail("forbidden", error.message);
    return fail("unknown", error.message);
  }
  revalidatePath(`/app/${ctx.project.slug}`, "layout");
  return { ok: true };
}
