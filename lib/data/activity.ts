import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";

export type ActivityRow = Database["public"]["Tables"]["activity"]["Row"];

export async function listActivity(
  projectId: string,
  limit = 50,
  options: { forgeOnly?: boolean } = {},
): Promise<ActivityRow[]> {
  const supabase = await createClient();
  let query = supabase.from("activity").select("*").eq("project_id", projectId);
  // The plain board (non-code teams) shows Forge events only, not GitHub ones.
  if (options.forgeOnly) query = query.eq("source", "forge");
  const { data } = await query.order("occurred_at", { ascending: false }).limit(limit);
  return data ?? [];
}
