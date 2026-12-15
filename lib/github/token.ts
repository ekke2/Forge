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

/**
 * GitHub user access tokens from an OAuth app with token expiration turned on
 * last eight hours; the refresh token lasts six months and rotates on use.
 * Refresh a little early so a sync never starts with a token about to lapse.
 */
const ACCESS_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
const REFRESH_MARGIN_MS = 30 * 60 * 1000;

interface StoredToken {
  access_token: string;
  refresh_token: string | null;
  updated_at: string;
}

function isStale(row: StoredToken) {
  const age = Date.now() - new Date(row.updated_at).getTime();
  return age > ACCESS_TOKEN_TTL_MS - REFRESH_MARGIN_MS;
}

/**
 * Swap a refresh token for a new access + refresh token pair and store both.
 * Returns null when GitHub refuses (e.g. bad_refresh_token): the user then has
 * to sign in with GitHub again.
 */
async function refreshGitHubToken(
  userId: string,
  refreshToken: string,
  admin: Admin,
): Promise<string | null> {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error(
      "[github/token] GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET not set; cannot refresh",
    );
    return null;
  }

  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
    cache: "no-store",
  });

  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
  };
  if (!res.ok || !body.access_token) {
    console.error(
      "[github/token] refresh failed:",
      body.error ?? `HTTP ${res.status}`,
    );
    return null;
  }

  await saveGitHubToken(
    userId,
    body.access_token,
    body.refresh_token ?? refreshToken,
    admin,
  );
  return body.access_token;
}

/**
 * The GitHub token for a user, refreshed first when it is close to expiry.
 * Service-role read. Null when the user never linked GitHub.
 */
export async function getStoredGitHubToken(
  userId: string,
  admin: Admin = createAdminClient(),
): Promise<string | null> {
  const { data } = await admin
    .from("github_tokens")
    .select("access_token, refresh_token, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;

  if (data.refresh_token && isStale(data)) {
    const fresh = await refreshGitHubToken(userId, data.refresh_token, admin);
    if (fresh) return fresh;
  }
  return data.access_token;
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
