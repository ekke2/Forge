import "server-only";
import { revalidatePath } from "next/cache";
import type { createClient } from "@/lib/supabase/server";
import { fail, type ActionResult } from "@/lib/actions/util";

/** Shared with task creation. Runs as the signed-in user. */
export async function insertExpectation(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: {
    taskId?: string | null;
    issueWorkflowId?: string | null;
    projectId: string;
    dueDate: string;
    conditions: string[];
  },
): Promise<ActionResult> {
  const { data, error } = await supabase
    .from("work_expectations")
    .insert({
      task_id: input.taskId ?? null,
      issue_workflow_id: input.taskId ? null : input.issueWorkflowId ?? null,
      project_id: input.projectId,
      due_date: input.dueDate,
      // Filled in by the database.
      original_due_date: input.dueDate,
    })
    .select("id")
    .single();
  if (error || !data) return insertFail(error, "Could not set the expectation.");

  if (input.conditions.length) {
    const { error: condError } = await supabase.from("expectation_conditions").insert(
      input.conditions.map((body, position) => ({ expectation_id: data.id, body, position })),
    );
    if (condError) return insertFail(condError, "The expectation was set, but its conditions could not be saved.");
  }
  revalidatePath("/app", "layout");
  return { ok: true };
}


function insertFail(error: { code?: string; message: string } | null, fallback: string): ActionResult<never> {
  if (!error) return fail("unknown", fallback);
  if (/row-level security/i.test(error.message)) {
    return fail("forbidden", "Only the team lead or an admin can set expectations on this work.");
  }
  if (error.code === "23505") return fail("validation", "This already has an expectation.");
  return fail(error.code === "42501" ? "forbidden" : "validation", error.message || fallback);
}
