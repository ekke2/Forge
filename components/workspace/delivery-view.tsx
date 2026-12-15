import Link from "next/link";
import { Download, FileText, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials, relativeTime, shortDate, waitLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RANGE_OPTIONS, type DeliveryData } from "@/lib/data/kpis";
import { ReportStatusBadge } from "@/components/workspace/team-reports";

function pct(rate: number | null): string {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

function days(value: number | null): string {
  if (value === null) return "—";
  return value === 1 ? "1 day" : `${value} days`;
}

function reviewHint(reviewed: number, waiting: number): string {
  const first =
    reviewed === 0
      ? "No pull requests reviewed in this period"
      : `Typical of ${reviewed} pull request${reviewed === 1 ? "" : "s"}`;
  return waiting > 0 ? `${first}; ${waiting} waiting now` : first;
}

/** Typical wait, with how many pull requests are waiting right now. */
function ReviewWait({ totals }: { totals: DeliveryData["totals"] }) {
  return (
    <span className="whitespace-nowrap" title={reviewHint(totals.reviewedCount, totals.reviewWaitingNow)}>
      {waitLabel(totals.reviewWaitHours)}
      {totals.reviewWaitingNow > 0 && (
        <span className="ml-1 text-xs text-muted-foreground">({totals.reviewWaitingNow} waiting)</span>
      )}
    </span>
  );
}

/** Read-only delivery numbers: projects, teams, people and stages. */
export function DeliveryView({ data }: { data: DeliveryData }) {
  const { totals, range, scope } = data;
  const base = `/app/workspace/delivery?w=${data.workspace.id}`;
  const exportHref = (view: string) =>
    `/app/workspace/delivery/export?w=${data.workspace.id}&range=${range.key}&view=${view}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Date range" className="flex gap-1 rounded-md border border-border bg-card p-0.5 shadow-xs">
          {RANGE_OPTIONS.map((o) => (
            <Link
              key={o.key}
              href={`${base}&range=${o.key}`}
              aria-current={o.key === range.key ? "page" : undefined}
              className={cn(
                "rounded px-2.5 py-1 text-xs transition-colors",
                o.key === range.key
                  ? "bg-surface font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {o.label}
            </Link>
          ))}
        </nav>
        <p className="text-xs text-muted-foreground">
          {shortDate(range.from)} to {shortDate(range.to)}.{" "}
          {data.updatedAt ? `Updated ${relativeTime(data.updatedAt)}; numbers refresh every hour.` : "Numbers refresh every hour."}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat
          label="Delivered on time"
          value={pct(totals.onTimeRate)}
          hint={totals.due > 0 ? `${totals.onTime} of ${totals.due} due dates met` : "No due dates in this period"}
        />
        <Stat
          label="Overdue now"
          value={String(totals.overdueNow)}
          tone={totals.overdueNow > 0 ? "danger" : undefined}
          hint="Past the due date, work not finished"
        />
        <Stat label="Finished in this period" value={String(totals.done)} hint="Tasks and issues marked done" />
        {scope === "person" ? (
          <Stat label="Typical time to finish" value={days(totals.cycleDays)} hint="From in progress to done" />
        ) : (
          <Stat
            label="Teams needing attention"
            value={String(data.teamsAtRisk)}
            tone={data.teamsAtRisk > 0 ? "danger" : undefined}
            hint="Overdue work, slipping dates, over the limit or reported off track"
          />
        )}
        <Stat
          label="Wait for first review"
          value={waitLabel(totals.reviewWaitHours)}
          hint={reviewHint(totals.reviewedCount, totals.reviewWaitingNow)}
        />
      </div>

      {data.projects.length > 0 && (
        <Section
          title="Projects"
          description="Each project you manage, across all its teams."
          exportHref={exportHref("projects")}
        >
          <Table
            headers={["Project", "On time", "Overdue now", "Finished", "Per week", "Typical time", "Review wait"]}
            rows={data.projects.map((p) => [
              <Link key="n" href={`/app/${p.slug}/overview`} className="font-medium text-foreground hover:underline">
                {p.name}
              </Link>,
              pct(p.totals.onTimeRate),
              <Overdue key="o" n={p.totals.overdueNow} />,
              p.totals.done,
              <Spark key="s" values={p.weekly} />,
              days(p.totals.cycleDays),
              <ReviewWait key="rw" totals={p.totals} />,
            ])}
          />
        </Section>
      )}

      {data.teams.length > 0 && (
        <Section
          title="Teams"
          description="Open a team for its workload, open expectations and weekly reports. Later dates and sent back count this period."
          exportHref={exportHref("teams")}
        >
          <Table
            headers={[
              "Team",
              "Lead",
              "On time",
              "Overdue now",
              "Finished",
              "Per week",
              "Typical time",
              "Review wait",
              "Later dates",
              "Sent back",
              "Load",
              "Last report",
            ]}
            rows={data.teams.map((t) => [
              <span key="n" className="flex flex-wrap items-center gap-1.5">
                <Link href={`/app/workspace/teams/${t.id}`} className="font-medium text-foreground hover:underline">
                  {t.name}
                </Link>
                {!t.worksInCode && <Badge variant="muted">No code</Badge>}
                {t.atRisk && (
                  <Badge variant="clay" title={t.riskReasons.join(", ")}>
                    {t.riskReasons.join(", ")}
                  </Badge>
                )}
              </span>,
              t.lead?.name ?? "No lead",
              pct(t.totals.onTimeRate),
              <Overdue key="o" n={t.totals.overdueNow} />,
              t.totals.done,
              <Spark key="s" values={t.weekly} />,
              days(t.totals.cycleDays),
              t.worksInCode ? <ReviewWait key="rw" totals={t.totals} /> : "—",
              t.extended,
              t.sentBack,
              <span key="l" className={cn(t.overLimit > 0 && "font-medium text-destructive")}>
                {t.totals.openNow} open, {t.totals.inProgressNow} in progress
              </span>,
              t.latestReport ? (
                <span key="r" className="flex items-center gap-1.5 whitespace-nowrap">
                  <ReportStatusBadge status={t.latestReport.status} />
                  <span className="text-xs text-muted-foreground">{shortDate(t.latestReport.periodStart)}</span>
                </span>
              ) : (
                <span key="r" className="text-xs text-muted-foreground">
                  None
                </span>
              ),
            ])}
          />
        </Section>
      )}

      {data.teams.length > 0 && (
        <Section
          title="Team reports"
          description="Weekly reports from team leads in this period, newest first. Weeks run Monday to Sunday."
          exportHref={exportHref("reports")}
        >
          {data.reports.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No reports in this period. Leads send them from their team&apos;s page.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {data.reports.slice(0, 20).map((r) => (
                <li key={r.id} className="py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/app/workspace/teams/${r.teamId}`}
                      className="font-medium text-foreground hover:underline"
                    >
                      {r.teamName}
                    </Link>
                    <ReportStatusBadge status={r.status} />
                    <span className="text-xs text-muted-foreground">
                      Week of {shortDate(r.periodStart)}
                      {r.submittedBy ? `, from ${r.submittedBy.name}` : ""}
                    </span>
                  </div>
                  {r.comment && (
                    <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-foreground">{r.comment}</p>
                  )}
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {r.numbers.done} finished · {r.numbers.metOnTime} of {r.numbers.due} due dates met ·{" "}
                    {r.numbers.overdueNow} overdue · {r.numbers.extended} given a later date ·{" "}
                    {r.numbers.sentBackToTeam} sent back
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {data.people.length > 0 && (
        <Section
          title={scope === "person" ? "Your numbers" : "People"}
          description={
            scope === "person"
              ? "Only you and your leads see these."
              : "Workload and delivery per person, in name order. This isn't a ranking."
          }
          exportHref={exportHref("people")}
        >
          <Table
            headers={["Person", "Teams", "On time", "Overdue now", "Finished", "Typical time", "Review wait", "Open now"]}
            rows={data.people.map((p) => [
              <span key="n" className="flex items-center gap-2">
                <Avatar className="h-6 w-6">
                  {p.avatarUrl && <AvatarImage src={p.avatarUrl} alt="" />}
                  <AvatarFallback className="text-[10px]">{initials(p.name)}</AvatarFallback>
                </Avatar>
                {p.name}
              </span>,
              p.teams.join(", ") || "—",
              pct(p.totals.onTimeRate),
              <Overdue key="o" n={p.totals.overdueNow} />,
              p.totals.done,
              days(p.totals.cycleDays),
              <ReviewWait key="rw" totals={p.totals} />,
              `${p.totals.openNow} (${p.totals.inProgressNow} in progress)`,
            ])}
          />
        </Section>
      )}

      {data.stages.length > 0 && (
        <Section
          title="Time per stage"
          description="Typical days from work arriving at a stage to it being finished there."
          exportHref={exportHref("stages")}
        >
          <Table
            headers={["Project", "Stage", "Team", "Items finished", "Typical time"]}
            rows={data.stages.map((s) => [s.projectName, s.stageName, s.teamName, s.items, days(s.medianDays)])}
          />
        </Section>
      )}

      <Section
        title="Overdue now"
        description="Due dates that have passed with the work not finished, most overdue first."
        exportHref={exportHref("overdue")}
      >
        {data.overdue.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing is overdue.</p>
        ) : (
          <Table
            headers={["Work", "Project", "Team", "Assigned to", "Due", "Days late"]}
            rows={data.overdue.map((x) => [
              <Link key="w" href={x.href} className="font-medium text-foreground hover:underline">
                {x.title}
              </Link>,
              x.projectName,
              x.teamName ?? "—",
              x.assignee?.name ?? "Nobody",
              shortDate(x.dueDate),
              <span key="d" className="font-medium text-destructive">
                {x.daysLate}
              </span>,
            ])}
          />
        )}
      </Section>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
        <span>
          {data.completed.length} finished {data.completed.length === 1 ? "item" : "items"} in this period, with how long
          each took. Dates are counted in UTC.
        </span>
        <span className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="xs">
            <a href={exportHref("completed")}>
              <Download />
              Finished work (CSV)
            </a>
          </Button>
          <Button asChild variant="outline" size="xs">
            <a href={`/app/workspace/delivery/export?w=${data.workspace.id}&range=${range.key}&format=xlsx`}>
              <FileText />
              Everything (Excel)
            </a>
          </Button>
          <Button asChild variant="outline" size="xs">
            <a href={`/print/delivery?w=${data.workspace.id}&range=${range.key}`} target="_blank" rel="noopener">
              <Printer />
              PDF report
            </a>
          </Button>
        </span>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "danger";
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-4 shadow-xs">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold", tone === "danger" ? "text-destructive" : "text-foreground")}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[11px] text-subtle">{hint}</p>}
    </div>
  );
}

function Section({
  title,
  description,
  exportHref,
  children,
}: {
  title: string;
  description?: string;
  exportHref?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {exportHref && (
          <Button asChild variant="ghost" size="xs">
            <a href={exportHref}>
              <Download />
              CSV
            </a>
          </Button>
        )}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Table({ headers, rows }: { headers: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            {headers.map((h) => (
              <th key={h} className="whitespace-nowrap pb-2 pr-4 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j} className="py-2 pr-4 align-middle">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Overdue({ n }: { n: number }) {
  return <span className={cn(n > 0 && "font-medium text-destructive")}>{n}</span>;
}

/** Tiny bar chart of items finished per week. */
function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const shown = values.slice(-12);
  const w = 4;
  const gap = 2;
  const h = 18;
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <svg
      width={shown.length * (w + gap)}
      height={h}
      role="img"
      aria-label={`${total} finished, last ${shown.length} weeks`}
      className="text-clay"
    >
      {shown.map((v, i) => {
        const bh = v === 0 ? 1 : Math.max(2, Math.round((v / max) * h));
        return (
          <rect
            key={i}
            x={i * (w + gap)}
            y={h - bh}
            width={w}
            height={bh}
            rx={1}
            className={v === 0 ? "fill-border" : "fill-current"}
          />
        );
      })}
    </svg>
  );
}

