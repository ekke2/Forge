"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/actions/util";
import type { Database } from "@/lib/database.types";

type Tables = Database["public"]["Tables"];

const uuid = z.string().uuid();

/**
 * Every change here runs under the user's own session, so the database rules
 * decide who may do what. These helpers only turn database errors into plain
 * messages.
 */
async function session() {
  const user = await getSessionUser();
  if (!user) return null;
  return { user, supabase: await createClient() };
}

function dbFail(error: { code?: string; message: string } | null, fallback: string): ActionResult<never> {
  if (!error) return fail("unknown", fallback);
  if (error.code === "42501" || /row-level security/i.test(error.message)) {
    // Our guard triggers raise readable messages with this code.
    const readable = !/row-level security/i.test(error.message);
    return fail("forbidden", readable ? error.message : "You don't have permission to do that.");
  }
  if (error.code === "23505") return fail("validation", "That already exists.");
  if (error.code === "P0001") return fail("validation", error.message);
  return fail("unknown", error.message || fallback);
}

function done(): ActionResult {
  revalidatePath("/app", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Workspace settings
// ---------------------------------------------------------------------------

const settingsSchema = z.object({
  name: z.string().trim().min(1, "Give the workspace a name").max(80).optional(),
  pmsCanConnect: z.boolean().optional(),
  leadsCanConnect: z.boolean().optional(),
  setupCompleted: z.boolean().optional(),
});

export async function updateWorkspaceAction(
  workspaceId: string,
  input: z.infer<typeof settingsSchema>,
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success || !uuid.safeParse(workspaceId).success) {
    return fail("validation", parsed.error?.issues[0]?.message ?? "Invalid settings.");
  }
  const patch: Tables["workspaces"]["Update"] = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.pmsCanConnect !== undefined) patch.pms_can_connect = parsed.data.pmsCanConnect;
  if (parsed.data.leadsCanConnect !== undefined) patch.leads_can_connect = parsed.data.leadsCanConnect;
  if (parsed.data.setupCompleted !== undefined) {
    patch.setup_completed_at = parsed.data.setupCompleted ? new Date().toISOString() : null;
  }
  const { data, error } = await s.supabase
    .from("workspaces")
    .update(patch)
    .eq("id", workspaceId)
    .select("id");
  if (error) return dbFail(error, "Could not save the workspace.");
  if (!data?.length) return fail("forbidden", "Only workspace admins can change these settings.");
  return done();
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

const roleSchema = z.enum(["admin", "project_manager", "member", "viewer"]);

export async function addWorkspacePersonAction(
  workspaceId: string,
  input: { email: string; role: z.infer<typeof roleSchema> },
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const parsed = z
    .object({ email: z.string().trim().email("Enter a valid e-mail address."), role: roleSchema })
    .safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid input.");

  // Only admins of a workspace on the Team plan may add people.
  const { data: me } = await s.supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", s.user.id)
    .maybeSingle();
  if (me?.role !== "admin") return fail("forbidden", "Only workspace admins can add people.");
  const { count: teamProjects } = await s.supabase
    .from("projects")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("plan", "team");
  if (!teamProjects) {
    return fail("upgrade_required", "Adding people to a workspace needs a project on the Team plan.");
  }

  // The person must already have a Forge account. The lookup needs the
  // service role because people outside the workspace can't be read.
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .ilike("email", parsed.data.email)
    .maybeSingle();
  if (!profile) {
    return fail(
      "not_found",
      "No Forge account with that e-mail yet. Ask them to sign in once, then add them again.",
    );
  }

  const { error } = await s.supabase.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: profile.id,
    role: parsed.data.role,
  });
  if (error) {
    if (error.code === "23505") return fail("validation", "That person is already in this workspace.");
    return dbFail(error, "Could not add that person.");
  }
  return done();
}

export async function setWorkspaceRoleAction(
  workspaceId: string,
  userId: string,
  role: z.infer<typeof roleSchema>,
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  if (!roleSchema.safeParse(role).success) return fail("validation", "Invalid role.");
  const { data, error } = await s.supabase
    .from("workspace_members")
    .update({ role })
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .select("id");
  if (error) return dbFail(error, "Could not change the role.");
  if (!data?.length) return fail("forbidden", "Only workspace admins can change roles.");
  return done();
}

/** null = follow the role's default. */
export async function setConnectExceptionAction(
  workspaceId: string,
  userId: string,
  allowed: boolean | null,
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const { data, error } = await s.supabase
    .from("workspace_members")
    .update({ can_connect_projects: allowed })
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .select("id");
  if (error) return dbFail(error, "Could not save that setting.");
  if (!data?.length) return fail("forbidden", "Only workspace admins can change this.");
  return done();
}

export async function removeWorkspacePersonAction(
  workspaceId: string,
  userId: string,
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const { data, error } = await s.supabase
    .from("workspace_members")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .select("id");
  if (error) return dbFail(error, "Could not remove that person.");
  if (!data?.length) return fail("forbidden", "Only workspace admins can remove people.");
  return done();
}

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------

const teamSchema = z.object({
  name: z.string().trim().min(1, "Give the team a name").max(60),
  reportsToId: uuid.nullable().optional(),
  worksInCode: z.boolean().optional(),
  wipLimit: z.number().int().min(1).max(20).optional(),
});

export async function createTeamAction(
  workspaceId: string,
  input: z.infer<typeof teamSchema> & { leadId?: string | null },
): Promise<ActionResult<{ id: string }>> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const parsed = teamSchema.safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid team.");

  const { data, error } = await s.supabase
    .from("teams")
    .insert({
      workspace_id: workspaceId,
      name: parsed.data.name,
      reports_to_id: parsed.data.reportsToId ?? null,
      works_in_code: parsed.data.worksInCode ?? true,
      wip_limit: parsed.data.wipLimit ?? 3,
    })
    .select("id")
    .single();
  if (error || !data) {
    if (error && /row-level security/i.test(error.message)) {
      return fail(
        "upgrade_required",
        "Teams need a project on the Team plan, and only workspace admins can create them.",
      );
    }
    return dbFail(error, "Could not create the team.");
  }

  if (input.leadId) {
    const { error: leadError } = await s.supabase
      .from("team_members")
      .insert({ team_id: data.id, user_id: input.leadId, role: "lead" });
    if (leadError) return dbFail(leadError, "The team was created, but the lead could not be set.");
  }
  revalidatePath("/app", "layout");
  return { ok: true, data: { id: data.id } };
}

export async function updateTeamAction(
  teamId: string,
  input: Partial<z.infer<typeof teamSchema>>,
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const parsed = teamSchema.partial().safeParse(input);
  if (!parsed.success) return fail("validation", parsed.error.issues[0]?.message ?? "Invalid team.");
  const patch: Tables["teams"]["Update"] = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.reportsToId !== undefined) patch.reports_to_id = parsed.data.reportsToId;
  if (parsed.data.worksInCode !== undefined) patch.works_in_code = parsed.data.worksInCode;
  if (parsed.data.wipLimit !== undefined) patch.wip_limit = parsed.data.wipLimit;
  const { data, error } = await s.supabase.from("teams").update(patch).eq("id", teamId).select("id");
  if (error) return dbFail(error, "Could not save the team.");
  if (!data?.length) return fail("forbidden", "Only the team lead or a workspace admin can change this team.");
  return done();
}

export async function deleteTeamAction(teamId: string): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  // Tasks keep existing; they just stop belonging to the team.
  const { data, error } = await s.supabase.from("teams").delete().eq("id", teamId).select("id");
  if (error?.code === "23503") {
    return fail("validation", "This team owns a stage in a project. Give the stage to another team first.");
  }
  if (error) return dbFail(error, "Could not delete the team.");
  if (!data?.length) return fail("forbidden", "Only workspace admins can delete a team.");
  return done();
}

export async function addTeamMemberAction(
  teamId: string,
  userId: string,
  role: "lead" | "developer",
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  if (role === "lead") {
    // One lead per team: the current lead steps down to developer first.
    const { error: stepDown } = await s.supabase
      .from("team_members")
      .update({ role: "developer" })
      .eq("team_id", teamId)
      .eq("role", "lead")
      .neq("user_id", userId);
    if (stepDown) return dbFail(stepDown, "Could not change the lead.");
    const { data: existing } = await s.supabase
      .from("team_members")
      .select("id")
      .eq("team_id", teamId)
      .eq("user_id", userId)
      .maybeSingle();
    if (existing) {
      const { error } = await s.supabase
        .from("team_members")
        .update({ role: "lead" })
        .eq("id", existing.id);
      if (error) return dbFail(error, "Could not make them the lead.");
      return done();
    }
  }
  const { error } = await s.supabase
    .from("team_members")
    .insert({ team_id: teamId, user_id: userId, role });
  if (error) {
    if (error.code === "23505") return fail("validation", "That person is already on this team.");
    return dbFail(error, "Could not add them to the team.");
  }
  return done();
}

export async function removeTeamMemberAction(
  teamId: string,
  userId: string,
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const { data, error } = await s.supabase
    .from("team_members")
    .delete()
    .eq("team_id", teamId)
    .eq("user_id", userId)
    .select("id");
  if (error) return dbFail(error, "Could not remove them from the team.");
  if (!data?.length) return fail("forbidden", "You can't remove this person from the team.");
  return done();
}

export async function linkTeamProjectAction(
  teamId: string,
  projectId: string,
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const { error } = await s.supabase
    .from("team_projects")
    .insert({ team_id: teamId, project_id: projectId });
  if (error) {
    if (error.code === "23505") return fail("validation", "The team already works on that project.");
    if (/row-level security/i.test(error.message)) {
      return fail("forbidden", "Only workspace admins can link projects to teams.");
    }
    return dbFail(error, "Could not link the project.");
  }
  return done();
}

export async function unlinkTeamProjectAction(
  teamId: string,
  projectId: string,
): Promise<ActionResult> {
  const s = await session();
  if (!s) return fail("unauthenticated", "Please sign in.");
  const { data, error } = await s.supabase
    .from("team_projects")
    .delete()
    .eq("team_id", teamId)
    .eq("project_id", projectId)
    .select("team_id");
  if (error) return dbFail(error, "Could not unlink the project.");
  if (!data?.length) return fail("forbidden", "Only workspace admins can unlink projects.");
  return done();
}
