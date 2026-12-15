import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listMyWorkspaces } from "@/lib/data/workspace";
import { getDeliveryData, type DeliveryData, type KpiTotals } from "@/lib/data/kpis";
import { REPORT_STATUS_LABEL } from "@/lib/report-status";
import { buildXlsx, type XlsxSheet } from "@/lib/xlsx";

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
  "Median hours to first review",
  "Pull requests reviewed",
  "Pull requests waiting for review now",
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
  t.reviewWaitHours,
  t.reviewedCount,
  t.reviewWaitingNow,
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
        headers: [
          "Team",
          "Lead",
          "Works in code",
          "Work limit",
          "Needs attention",
          ...totalsHeaders,
          "Given a later date",
          "Sent back to team",
          "Last report status",
          "Last report week",
          ...d.weeks.map((w) => `Finished week of ${w}`),
        ],
        rows: d.teams.map((t) => [
          t.name,
          t.lead?.name ?? null,
          t.worksInCode ? "Yes" : "No",
          t.wipLimit,
          t.riskReasons.join("; ") || null,
          ...totalsCells(t.totals),
          t.extended,
          t.sentBack,
          t.latestReport ? REPORT_STATUS_LABEL[t.latestReport.status] : null,
          t.latestReport?.periodStart ?? null,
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
    case "reports":
      return {
        headers: [
          "Team",
          "Week starting",
          "Week ending",
          "Status",
          "Comment",
          "Sent by",
          "Sent at",
          "Finished",
          "Due dates",
          "Met on time",
          "Missed",
          "On time %",
          "Overdue at report",
          "Open at report",
          "Given a later date",
          "Sent back to team",
          "Sent back by team",
        ],
        rows: d.reports.map((r) => [
          r.teamName,
          r.periodStart,
          r.periodEnd,
          REPORT_STATUS_LABEL[r.status],
          r.comment,
          r.submittedBy?.name ?? null,
          r.submittedAt,
          r.numbers.done,
          r.numbers.due,
          r.numbers.metOnTime,
          r.numbers.missed,
          rate(r.numbers.onTimeRate),
          r.numbers.overdueNow,
          r.numbers.openNow,
          r.numbers.extended,
          r.numbers.sentBackToTeam,
          r.numbers.sentBackByTeam,
        ]),
      };
    case "summary":
      return {
        headers: ["Measure", "Value"],
        rows: [
          ["Workspace", d.workspace.name],
          ["Period", `${d.range.from} to ${d.range.to}`],
          ["Numbers updated", d.updatedAt],
          ["On time %", rate(d.totals.onTimeRate)],
          ["Due dates", d.totals.due],
          ["Met on time", d.totals.onTime],
          ["Overdue now", d.totals.overdueNow],
          ["Finished", d.totals.done],
          ["Median days to finish", d.totals.cycleDays],
          ["Open now", d.totals.openNow],
          ["In progress now", d.totals.inProgressNow],
          ["Median hours to first review", d.totals.reviewWaitHours],
          ["Pull requests reviewed", d.totals.reviewedCount],
          ["Pull requests waiting for review now", d.totals.reviewWaitingNow],
          ["Teams needing attention", d.teamsAtRisk],
        ],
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
  const format = params.get("format") === "xlsx" ? "xlsx" : "csv";
  const mine = await listMyWorkspaces(user.id);
  const current = mine.find((m) => m.workspace.id === params.get("w"));
  if (!current) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });

  // Runs under the user's own session, so they only get what they may see.
  const data = await getDeliveryData(current.workspace.id, user.id, params.get("range") ?? undefined);

  if (data && format === "xlsx") {
    // Every view the caller can see, one sheet each.
    const sheets: [string, string][] = [
      ["summary", "Summary"],
      ["projects", "Projects"],
      ["teams", "Teams"],
      ["reports", "Team reports"],
      ["people", data.scope === "person" ? "Your numbers" : "People"],
      ["stages", "Time per stage"],
      ["overdue", "Overdue now"],
      ["completed", "Finished work"],
    ];
    const book: XlsxSheet[] = [];
    for (const [key, name] of sheets) {
      if (key === "projects" && data.projects.length === 0) continue;
      if ((key === "teams" || key === "reports") && data.teams.length === 0) continue;
      const t = build(key, data);
      if (t) book.push({ name, headers: t.headers, rows: t.rows });
    }
    const name = `forge-delivery-${data.range.from}-to-${data.range.to}.xlsx`;
    return new NextResponse(Buffer.from(buildXlsx(book)), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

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
