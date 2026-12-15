"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/actions/util";
import type { Database } from "@/lib/database.types";
import { insertExpectation } from "@/lib/actions/expectation-insert";

type ExpectationUpdate = Database["public"]["Tables"]["work_expectations"]["Update"];

/**
 * Work expectations: a due date plus up to five conditions that a team lead
 * sets on a team task or team issue. The database decides who may change what; these
 * actions turn its messages into plain results.
 */

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
const conditionsSchema = z
  .array(z.string().trim().min(1).max(200))
  .max(5, "An expectation can have up to 5 conditions.");

async function session() {
  const user = await getSessionUser();
  if (!user) return null;
  return { user, supabase: await createClient() };
}

function dbFail(error: { code?: string; message: string } | null, fallback: string): ActionResult<never> {
  if (!error) return fail("unknown", fallback);
  if (/row-level security/i.test(error.message)) {
    return fail("forbidden", "You don't have permission to do that.");
  }
  if (error.code === "42501") return fail("forbidden", error.message);
  if (error.code === "23505") return fail("validation", "This already has an expectation.");
  if (error.code === "P0001") return fail("validation", error.message);
  return fail("unknown", error.message || fallback);
}

function done(): ActionResult {
  revalidatePath("/app", "layout");
  return { ok: true };
}

async function update(expectationId: string, patch: ExpectationUpdate, fallback: string): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  if (!z.string().uuid().safeParse(expectationId).success) return fail("validation", "Invalid expectation.");
  const { data, error } = await s.supabase
    .from("work_expectations")
    .update(patch)
    .eq("id", expectationId)
    .select("id");
  if (error) return dbFail(error, fallback);
  if (!data?.length) return fail("forbidden", "You can't change this expectation.");
  return done();
}

/** Lead: set an expectation on a team task or team issue that doesn't have one yet. */
export async function setExpectationAction(input: {
  taskId?: string | null;
  issueWorkflowId?: string | null;
  projectId: string;
  dueDate: string;
  conditions: string[];
}): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const parsed = z
    .object({
      taskId: z.string().uuid().nullish(),
      issueWorkflowId: z.string().uuid().nullish(),
      projectId: z.string().uuid(),
      dueDate: dateSchema,
      conditions: conditionsSchema,
    })
    .safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid expectation.");
  if (!parsed.data.taskId === !parsed.data.issueWorkflowId) return fail("validation", "Invalid expectation.");
  return insertExpectation(s.supabase, parsed.data);
}

/** Assignee: confirm they've seen the expectation and accept it. */
export async function acknowledgeExpectationAction(expectationId: string): Promise<ActionResult> {
  return update(expectationId, { acknowledged_at: new Date().toISOString() }, "Could not acknowledge it.");
}

/** Assignee: raise (or clear, with null) a concern about the expectation. */
export async function flagConcernAction(expectationId: string, concern: string | null): Promise<ActionResult> {
  const text = concern?.trim() || null;
  if (text && text.length > 500) return fail("validation", "Keep the concern under 500 characters.");
  return update(expectationId, { concern: text }, "Could not save the concern.");
}

/** Assignee: ask the lead for a later date. */
export async function requestExtensionAction(
  expectationId: string,
  input: { date: string; reason: string },
): Promise<ActionResult> {
  const parsed = z
    .object({ date: dateSchema, reason: z.string().trim().min(1, "Say why you need more time.").max(500) })
    .safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid request.");
  return update(
    expectationId,
    { extension_requested_date: parsed.data.date, extension_request_reason: parsed.data.reason },
    "Could not send the request.",
  );
}

/** Lead: move the due date. Each move is counted and kept with its reason. */
export async function extendExpectationAction(
  expectationId: string,
  input: { date: string; reason: string },
): Promise<ActionResult> {
  const parsed = z
    .object({ date: dateSchema, reason: z.string().trim().min(1, "Give a reason for the new date.").max(500) })
    .safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid date.");
  return update(
    expectationId,
    { due_date: parsed.data.date, last_extension_reason: parsed.data.reason },
    "Could not move the date.",
  );
}

/** Lead: close the expectation without it being met. */
export async function waiveExpectationAction(expectationId: string, reason: string): Promise<ActionResult> {
  const text = reason.trim();
  if (!text) return fail("validation", "Give a reason for waiving this expectation.");
  return update(expectationId, { status: "waived", waived_reason: text.slice(0, 500) }, "Could not waive it.");
}

/** Lead: confirm the work meets every condition. */
export async function signOffExpectationAction(expectationId: string): Promise<ActionResult> {
  return update(expectationId, { status: "met" }, "Could not sign it off.");
}

/** Assignee or lead: tick or untick a condition. */
export async function tickConditionAction(conditionId: string, ticked: boolean): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const { data, error } = await s.supabase
    .from("expectation_conditions")
    .update({ ticked_at: ticked ? new Date().toISOString() : null })
    .eq("id", conditionId)
    .select("id");
  if (error) return dbFail(error, "Could not update the condition.");
  if (!data?.length) return fail("forbidden", "You can't tick this condition.");
  return done();
}
