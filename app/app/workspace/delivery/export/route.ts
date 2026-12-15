import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listMyWorkspaces } from "@/lib/data/workspace";
import { getDeliveryData, type DeliveryData, type KpiTotals } from "@/lib/data/kpis";

type Cell = string | number | null;

/** Quotes a CSV cell, and stops spreadsheet apps reading text as a formula. */
function cell(value: Cell): string {
  if (value === null) return "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(headers: string[], rows: Cell[][]): string {
  return [headers, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

const rate = (r: number | null) => (r === null ? null : Math.round(r * 1000) / 10);

const totalsHeaders = [
  "On time %",
  "Due dates",
  "Met on time",
  "Overdue now",
  "Finished",
  "Median days to finish",
  "Open now",
  "In progress now",
];
const totalsCells = (t: KpiTotals): Cell[] => [
  rate(t.onTimeRate),
  t.due,
  t.onTime,
  t.overdueNow,
  t.done,
  t.cycleDays,
  t.openNow,
  t.inProgressNow,
];

function build(view: string, d: DeliveryData): { headers: string[]; rows: Cell[][] } | null {
  switch (view) {
    case "projects":
      return {
        headers: ["Project", ...totalsHeaders, ...d.weeks.map((w) => `Finished week of ${w}`)],
        rows: d.projects.map((p) => [p.name, ...totalsCells(p.totals), ...p.weekly]),
      };
    case "teams":
      return {
        headers: ["Team", "Lead", "Works in code", "Work limit", "Needs attention", ...totalsHeaders, ...d.weeks.map((w) => `Finished week of ${w}`)],
        rows: d.teams.map((t) => [
          t.name,
          t.lead?.name ?? null,
          t.worksInCode ? "Yes" : "No",
          t.wipLimit,
          t.riskReasons.join("; ") || null,
          ...totalsCells(t.totals),
          ...t.weekly,
        ]),
      };
    case "people":
      return {
        headers: ["Person", "Teams", ...totalsHeaders],
        rows: d.people.map((p) => [p.name, p.teams.join("; "), ...totalsCells(p.totals)]),
      };
    case "stages":
      return {
        headers: ["Project", "Stage", "Team", "Items finished", "Median days in stage"],
        rows: d.stages.map((s) => [s.projectName, s.stageName, s.teamName, s.items, s.medianDays]),
      };
    case "overdue":
      return {
        headers: ["Work", "Kind", "Project", "Team", "Assigned to", "Due date", "Days late"],
        rows: d.overdue.map((x) => [x.title, x.kind, x.projectName, x.teamName, x.assignee?.name ?? null, x.dueDate, x.daysLate]),
      };
    case "completed":
      return {
        headers: ["Work", "Kind", "Project", "Team", "Stage", "Finished by", "Started", "Finished", "Days to finish", "Days in stage"],
        rows: d.completed.map((c) => [
          c.title,
          c.kind,
          c.projectName,
          c.teamName,
          c.stageName,
          c.person,
          c.startedAt,
          c.doneAt,
          c.cycleDays,
          c.stageDays,
        ]),
      };
    default:
      return null;
  }
}

export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const params = request.nextUrl.searchParams;
  const view = params.get("view") ?? "";
  const mine = await listMyWorkspaces(user.id);
  const current = mine.find((m) => m.workspace.id === params.get("w"));
  if (!current) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });

  // Runs under the user's own session, so they only get what they may see.
  const data = await getDeliveryData(current.workspace.id, user.id, params.get("range") ?? undefined);
  const table = data ? build(view, data) : null;
  if (!data || !table) return NextResponse.json({ error: "Unknown export." }, { status: 400 });

  const name = `forge-${view}-${data.range.from}-to-${data.range.to}.csv`;
  return new NextResponse("﻿" + toCsv(table.headers, table.rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
