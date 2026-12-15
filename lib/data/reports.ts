import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/database.types";
import type { PersonRef } from "@/lib/data/workspace";
import type { ReportStatus } from "@/lib/report-status";

export type { ReportStatus };
export { REPORT_STATUS_LABEL } from "@/lib/report-status";

/** The numbers Forge fills in on a report. Worked out in the database. */
export interface TeamReportNumbers {
  done: number;
  due: number;
  metOnTime: number;
  missed: number;
  onTimeRate: number | null;
  overdueNow: number;
  openNow: number;
  inProgressNow: number;
  expectationsInWeek: number;
  extended: number;
  sentBackToTeam: number;
  sentBackByTeam: number;
  asOf: string | null;
}

export interface TeamReport {
  id: string;
  teamId: string;
  teamName: string;
  periodStart: string;
  periodEnd: string;
  status: ReportStatus;
  comment: string | null;
  numbers: TeamReportNumbers;
  submittedBy: PersonRef | null;
  submittedAt: string;
  updatedAt: string;
}

const DAY_MS = 86_400_000;

/** Monday of the current UTC week, as yyyy-mm-dd. Reports run Monday to Sunday. */
export function currentWeekStart(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * DAY_MS).toISOString().slice(0, 10);
}

export function previousWeekStart(now = new Date()): string {
  const start = new Date(`${currentWeekStart(now)}T00:00:00Z`);
  return new Date(start.getTime() - 7 * DAY_MS).toISOString().slice(0, 10);
}

function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function readNumbers(raw: unknown): TeamReportNumbers {
  const n = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    done: num(n.done),
    due: num(n.due),
    metOnTime: num(n.met_on_time),
    missed: num(n.missed),
    onTimeRate: typeof n.on_time_rate === "number" ? n.on_time_rate : null,
    overdueNow: num(n.overdue_now),
    openNow: num(n.open_now),
    inProgressNow: num(n.in_progress_now),
    expectationsInWeek: num(n.expectations_in_week),
    extended: num(n.extended),
    sentBackToTeam: num(n.sent_back_to_team),
    sentBackByTeam: num(n.sent_back_by_team),
    asOf: typeof n.as_of === "string" ? n.as_of : null,
  };
}

type Row = Database["public"]["Tables"]["team_reports"]["Row"] & {
  team: { name: string } | null;
  author: { id: string; display_name: string | null; github_username: string | null; avatar_url: string | null } | null;
};

const SELECT =
  "*, team:teams!team_reports_team_id_fkey(name), author:profiles!team_reports_submitted_by_fkey(id, display_name, github_username, avatar_url)";

function toReport(r: Row): TeamReport {
  return {
    id: r.id,
    teamId: r.team_id,
    teamName: r.team?.name ?? "Team",
    periodStart: r.period_start,
    periodEnd: r.period_end,
    status: r.status,
    comment: r.comment,
    numbers: readNumbers(r.numbers),
    submittedBy: r.author
      ? {
          id: r.author.id,
          name: r.author.display_name ?? r.author.github_username ?? "Member",
          avatarUrl: r.author.avatar_url,
        }
      : null,
    submittedAt: r.submitted_at,
    updatedAt: r.updated_at,
  };
}

/**
 * Reports for one team, newest week first. The database only returns them to
 * the lead, workspace admins, the person the team reports to and project
 * managers on the team's projects.
 */
export async function listTeamReports(teamId: string, limit = 12): Promise<TeamReport[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("team_reports")
    .select(SELECT)
    .eq("team_id", teamId)
    .order("period_start", { ascending: false })
    .limit(limit);
  return ((data ?? []) as unknown as Row[]).map(toReport);
}

/** Reports in a workspace for weeks that start within the range, newest first. */
export async function listWorkspaceReports(
  workspaceId: string,
  from: string,
  to: string,
): Promise<TeamReport[]> {
  const supabase = await createClient();
  // Include the week that was already running on the first day of the range.
  const firstWeek = currentWeekStart(new Date(`${from}T12:00:00Z`));
  const { data } = await supabase
    .from("team_reports")
    .select(SELECT)
    .eq("workspace_id", workspaceId)
    .gte("period_start", firstWeek)
    .lte("period_start", to)
    .order("period_start", { ascending: false })
    .limit(1000);
  return ((data ?? []) as unknown as Row[]).map(toReport);
}
