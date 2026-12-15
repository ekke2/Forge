"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/actions/util";
import { currentWeekStart, previousWeekStart } from "@/lib/data/reports";

const schema = z.object({
  week: z.enum(["this", "last"]),
  status: z.enum(["on_track", "at_risk", "off_track"]),
  comment: z.string().trim().max(2000, "Keep the comment under 2000 characters.").optional(),
});

function dbFail(error: { code?: string; message: string }): ActionResult<never> {
  if (error.code === "42501" || /row-level security/i.test(error.message)) {
    return fail("forbidden", "Only the team lead or a workspace admin can send this team's report.");
  }
  if (error.code === "23505") return fail("validation", "A report for that week already exists.");
  if (error.code === "23514" || error.code === "22023" || error.code === "P0001") {
    return fail("validation", error.message);
  }
  return fail("unknown", error.message || "Could not save the report.");
}

/**
 * Sends (or updates) a team's report for this week or last week. Forge works
 * out the numbers in the database; the lead only gives a status and a comment.
 */
export async function submitTeamReportAction(
  teamId: string,
  input: z.infer<typeof schema>,
): Promise<ActionResult> {
  const user = await getSessionUser();
  if (!user) return fail("unauthenticated", "Please sign in.");
  const parsed = schema.safeParse(input);
  if (!parsed.success || !z.string().uuid().safeParse(teamId).success) {
    return fail("validation", parsed.error?.issues[0]?.message ?? "Invalid report.");
  }
  const { week, status } = parsed.data;
  const comment = parsed.data.comment ? parsed.data.comment : null;
  const periodStart = week === "this" ? currentWeekStart() : previousWeekStart();

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("team_reports")
    .select("id")
    .eq("team_id", teamId)
    .eq("period_start", periodStart)
    .maybeSingle();
  if (readError) return dbFail(readError);

  if (existing) {
    const { data, error } = await supabase
      .from("team_reports")
      .update({ status, comment })
      .eq("id", existing.id)
      .select("id");
    if (error) return dbFail(error);
    if (!data?.length) return fail("forbidden", "Only the team lead or a workspace admin can change this report.");
  } else {
    const { error } = await supabase
      .from("team_reports")
      .insert({ team_id: teamId, period_start: periodStart, status, comment });
    if (error) return dbFail(error);
  }

  revalidatePath("/app", "layout");
  return { ok: true };
}
