import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listMyWorkspaces } from "@/lib/data/workspace";
import { getDeliveryData, type KpiTotals } from "@/lib/data/kpis";
import { REPORT_STATUS_LABEL } from "@/lib/report-status";
import { shortDate, waitLabel } from "@/lib/format";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Delivery report" };

function pct(rate: number | null) {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

function days(value: number | null) {
  if (value === null) return "—";
  return value === 1 ? "1 day" : `${value} days`;
}

/**
 * A plain, print-ready version of the Delivery page. The browser's print
 * dialog saves it as a PDF. It shows only what the user may see on Delivery.
 */
export default async function PrintDeliveryPage({
  searchParams,
}: {
  searchParams: Promise<{ w?: string; range?: string }>;
}) {
  const user = await requireUser();
  const { w, range } = await searchParams;
  const mine = await listMyWorkspaces(user.id);
  const current = mine.find((m) => m.workspace.id === w) ?? mine[0];
  if (!current) notFound();
  const data = await getDeliveryData(current.workspace.id, user.id, range);
  if (!data) notFound();

  const scopeLine =
    data.scope === "manager"
      ? "Projects you manage"
      : data.scope === "lead"
        ? "Teams you lead"
        : `Numbers for ${user.profile?.display_name ?? "you"}`;
  const t = data.totals;

  return (
    <div className="mx-auto max-w-4xl bg-white px-8 py-8 text-[12px] leading-snug text-neutral-900 print:max-w-none print:px-0 print:py-0">
      <style>{`
        @page { size: A4; margin: 14mm; }
        @media print { html, body { background: #fff !important; } }
        .rpt table { width: 100%; border-collapse: collapse; }
        .rpt th { text-align: left; font-weight: 600; color: #525252; border-bottom: 1px solid #d4d4d4; padding: 4px 8px 4px 0; }
        .rpt td { border-bottom: 1px solid #ececec; padding: 4px 8px 4px 0; vertical-align: top; }
        .rpt section { break-inside: auto; margin-top: 20px; }
        .rpt h2 { font-size: 13px; font-weight: 600; margin-bottom: 6px; break-after: avoid; }
        .rpt tr { break-inside: avoid; }
      `}</style>

      <div className="mb-6 flex items-center justify-between gap-3 print:hidden">
        <Link
          href={`/app/workspace/delivery?w=${data.workspace.id}&range=${data.range.key}`}
          className="text-sm text-neutral-500 hover:text-neutral-900"
        >
          Back to Delivery
        </Link>
        <PrintButton />
      </div>

      <div className="rpt">
        <header className="border-b border-neutral-300 pb-3">
          <p className="text-[11px] uppercase tracking-wide text-neutral-500">Forge delivery report</p>
          <h1 className="mt-1 text-xl font-semibold">{data.workspace.name}</h1>
          <p className="mt-1 text-neutral-600">
            {scopeLine}. {shortDate(data.range.from)} to {shortDate(data.range.to)} (UTC).{" "}
            {data.updatedAt ? `Numbers as of ${new Date(data.updatedAt).toUTCString()}.` : ""}
          </p>
        </header>

        <section>
          <h2>Summary</h2>
          <SummaryTable totals={t} teamsAtRisk={data.scope === "person" ? null : data.teamsAtRisk} />
        </section>

        {data.projects.length > 0 && (
          <section>
            <h2>Projects</h2>
            <table>
              <thead>
                <tr>
                  <th>Project</th>
                  <th>On time</th>
                  <th>Overdue now</th>
                  <th>Finished</th>
                  <th>Typical time</th>
                  <th>Review wait</th>
                  <th>Open now</th>
                </tr>
              </thead>
              <tbody>
                {data.projects.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{pct(p.totals.onTimeRate)}</td>
                    <td>{p.totals.overdueNow}</td>
                    <td>{p.totals.done}</td>
                    <td>{days(p.totals.cycleDays)}</td>
                    <td>{waitLabel(p.totals.reviewWaitHours)}</td>
                    <td>{p.totals.openNow}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {data.teams.length > 0 && (
          <section>
            <h2>Teams</h2>
            <table>
              <thead>
                <tr>
                  <th>Team</th>
                  <th>Lead</th>
                  <th>On time</th>
                  <th>Overdue now</th>
                  <th>Finished</th>
                  <th>Review wait</th>
                  <th>Later dates</th>
                  <th>Sent back</th>
                  <th>Last report</th>
                  <th>Needs attention</th>
                </tr>
              </thead>
              <tbody>
                {data.teams.map((tm) => (
                  <tr key={tm.id}>
                    <td>{tm.name}</td>
                    <td>{tm.lead?.name ?? "No lead"}</td>
                    <td>{pct(tm.totals.onTimeRate)}</td>
                    <td>{tm.totals.overdueNow}</td>
                    <td>{tm.totals.done}</td>
                    <td>{tm.worksInCode ? waitLabel(tm.totals.reviewWaitHours) : "—"}</td>
                    <td>{tm.extended}</td>
                    <td>{tm.sentBack}</td>
                    <td>
                      {tm.latestReport
                        ? `${REPORT_STATUS_LABEL[tm.latestReport.status]}, ${shortDate(tm.latestReport.periodStart)}`
                        : "None"}
                    </td>
                    <td>{tm.riskReasons.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {data.teams.length > 0 && (
          <section>
            <h2>Team reports</h2>
            {data.reports.length === 0 ? (
              <p className="text-neutral-500">No reports in this period.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Team</th>
                    <th>Week of</th>
                    <th>Status</th>
                    <th>Comment</th>
                    <th>Finished</th>
                    <th>Due dates met</th>
                    <th>Overdue</th>
                  </tr>
                </thead>
                <tbody>
                  {data.reports.map((r) => (
                    <tr key={r.id}>
                      <td>{r.teamName}</td>
                      <td className="whitespace-nowrap">{shortDate(r.periodStart)}</td>
                      <td>{REPORT_STATUS_LABEL[r.status]}</td>
                      <td className="whitespace-pre-wrap">{r.comment ?? "—"}</td>
                      <td>{r.numbers.done}</td>
                      <td>
                        {r.numbers.metOnTime} of {r.numbers.due}
                      </td>
                      <td>{r.numbers.overdueNow}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {data.stages.length > 0 && (
          <section>
            <h2>Time per stage</h2>
            <table>
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Stage</th>
                  <th>Team</th>
                  <th>Items finished</th>
                  <th>Typical time</th>
                </tr>
              </thead>
              <tbody>
                {data.stages.map((s) => (
                  <tr key={`${s.projectName}:${s.stageName}`}>
                    <td>{s.projectName}</td>
                    <td>{s.stageName}</td>
                    <td>{s.teamName}</td>
                    <td>{s.items}</td>
                    <td>{days(s.medianDays)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section>
          <h2>Overdue now</h2>
          {data.overdue.length === 0 ? (
            <p className="text-neutral-500">Nothing is overdue.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Work</th>
                  <th>Project</th>
                  <th>Team</th>
                  <th>Assigned to</th>
                  <th>Due</th>
                  <th>Days late</th>
                </tr>
              </thead>
              <tbody>
                {data.overdue.map((x) => (
                  <tr key={x.id}>
                    <td>{x.title}</td>
                    <td>{x.projectName}</td>
                    <td>{x.teamName ?? "—"}</td>
                    <td>{x.assignee?.name ?? "Nobody"}</td>
                    <td className="whitespace-nowrap">{shortDate(x.dueDate)}</td>
                    <td>{x.daysLate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {data.people.length > 0 && (
          <section>
            <h2>{data.scope === "person" ? "Your numbers" : "People"}</h2>
            <table>
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Teams</th>
                  <th>On time</th>
                  <th>Overdue now</th>
                  <th>Finished</th>
                  <th>Typical time</th>
                  <th>Review wait</th>
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{p.teams.join(", ") || "—"}</td>
                    <td>{pct(p.totals.onTimeRate)}</td>
                    <td>{p.totals.overdueNow}</td>
                    <td>{p.totals.done}</td>
                    <td>{days(p.totals.cycleDays)}</td>
                    <td>{waitLabel(p.totals.reviewWaitHours)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <p className="mt-6 text-[10px] text-neutral-500">
          Generated by Forge on {new Date().toUTCString()}. Dates are counted in UTC.
        </p>
      </div>
    </div>
  );
}

function SummaryTable({ totals, teamsAtRisk }: { totals: KpiTotals; teamsAtRisk: number | null }) {
  const rows: [string, string][] = [
    ["Delivered on time", totals.due > 0 ? `${pct(totals.onTimeRate)} (${totals.onTime} of ${totals.due} due dates met)` : "No due dates in this period"],
    ["Overdue now", String(totals.overdueNow)],
    ["Finished in this period", String(totals.done)],
    ["Typical time to finish", days(totals.cycleDays)],
    ["Open now", `${totals.openNow} (${totals.inProgressNow} in progress)`],
    [
      "Wait for first review",
      totals.reviewedCount > 0
        ? `${waitLabel(totals.reviewWaitHours)} (typical of ${totals.reviewedCount} pull requests; ${totals.reviewWaitingNow} waiting now)`
        : `No pull requests reviewed in this period; ${totals.reviewWaitingNow} waiting now`,
    ],
  ];
  if (teamsAtRisk !== null) rows.push(["Teams needing attention", String(teamsAtRisk)]);
  return (
    <table>
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}>
            <td className="w-56 text-neutral-600">{k}</td>
            <td className="font-medium">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
