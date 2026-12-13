import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

type Admin = SupabaseClient<Database>;
type ProjectRow = Database["public"]["Tables"]["projects"]["Row"];

/** True when this project talks to the real GitHub API. */
export function isLiveProject(project?: Pick<ProjectRow, "github_mode">) {
  return project?.github_mode === "live" || process.env.GITHUB_MODE === "live";
}

/** Persist a user's GitHub OAuth token (called from the OAuth callback). */
export async function saveGitHubToken(
  userId: string,
  accessToken: string,
  refreshToken?: string | null,
  admin: Admin = createAdminClient(),
) {
  const { error } = await admin.from("github_tokens").upsert(
    {
      user_id: userId,
      access_token: accessToken,
      refresh_token: refreshToken ?? null,
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(`Could not store GitHub token: ${error.message}`);
}

/** The stored GitHub token for a user, or null. Service-role read. */
export async function getStoredGitHubToken(
  userId: string,
  admin: Admin = createAdminClient(),
): Promise<string | null> {
  const { data } = await admin
    .from("github_tokens")
    .select("access_token")
    .eq("user_id", userId)
    .maybeSingle();
  return data?.access_token ?? null;
}

/**
 * Token to use for a project's GitHub calls. Prefers the acting user (so
 * writes are attributed to them on GitHub), falling back to the project
 * owner — the only option for the scheduled sync, which has no user.
 * Returns null for mock projects without touching the database.
 */
export async function resolveProjectGitHubToken(args: {
  project: ProjectRow;
  actingUserId?: string | null;
  admin?: Admin;
}): Promise<string | null> {
  if (!isLiveProject(args.project)) return null;
  const admin = args.admin ?? createAdminClient();
  if (args.actingUserId) {
    const own = await getStoredGitHubToken(args.actingUserId, admin);
    if (own) return own;
  }
  return getStoredGitHubToken(args.project.owner_id, admin);
}
