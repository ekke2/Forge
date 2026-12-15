"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { shortDate, relativeTime } from "@/lib/format";
import { REPORT_STATUS_LABEL, REPORT_STATUSES, type ReportStatus } from "@/lib/report-status";
import { submitTeamReportAction } from "@/lib/actions/reports";
import type { TeamReport } from "@/lib/data/reports";
import type { PersonRef } from "@/lib/data/workspace";

export function reportBadgeVariant(status: ReportStatus) {
  return status === "on_track" ? "success" : status === "at_risk" ? "warning" : "destructive";
}

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  return <Badge variant={reportBadgeVariant(status)}>{REPORT_STATUS_LABEL[status]}</Badge>;
}

function pct(rate: number | null) {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

/**
 * Weekly team reports. The lead (or a workspace admin) sends one a week with a
 * status and a short comment; Forge adds the numbers. Readers see the history.
 */
export function TeamReportsPanel({
  teamId,
  canWrite,
  reportsTo,
  reports,
  thisWeek,
  lastWeek,
}: {
  teamId: string;
  canWrite: boolean;
  reportsTo: PersonRef | null;
  reports: TeamReport[];
  thisWeek: string;
  lastWeek: string;
}) {
  const current = reports.find((r) => r.periodStart === thisWeek) ?? null;
  const previous = reports.find((r) => r.periodStart === lastWeek) ?? null;

  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
      <h2 className="text-sm font-semibold text-foreground">Weekly reports</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {reportsTo
          ? `The lead sends a short report each week to ${reportsTo.name}. Forge fills in the numbers.`
          : "The lead sends a short report each week. Forge fills in the numbers. Set who this team reports to in the workspace settings so someone receives it."}{" "}
        Weeks run Monday to Sunday (UTC).
      </p>

      {canWrite && (
        <ReportForm
          teamId={teamId}
          current={current}
          previous={previous}
          thisWeek={thisWeek}
          lastWeek={lastWeek}
        />
      )}

      {reports.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No reports yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {reports.map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium text-foreground">
                  Week of {shortDate(r.periodStart)}
                </span>
                <ReportStatusBadge status={r.status} />
                <span className="text-xs text-muted-foreground">
                  Sent {relativeTime(r.submittedAt)}
                  {r.submittedBy ? ` by ${r.submittedBy.name}` : ""}
                  {r.updatedAt !== r.submittedAt && new Date(r.updatedAt).getTime() - new Date(r.submittedAt).getTime() > 60_000
                    ? `, updated ${relativeTime(r.updatedAt)}`
                    : ""}
                </span>
              </div>
              {r.comment && <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{r.comment}</p>}
              <p className="mt-1 text-xs text-muted-foreground">
                {r.numbers.done} finished · {r.numbers.metOnTime} of {r.numbers.due} due dates met (
                {pct(r.numbers.onTimeRate)}) · {r.numbers.overdueNow} overdue · {r.numbers.extended} given a later date ·{" "}
                {r.numbers.sentBackToTeam} sent back to the team · {r.numbers.openNow} open
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReportForm({
  teamId,
  current,
  previous,
  thisWeek,
  lastWeek,
}: {
  teamId: string;
  current: TeamReport | null;
  previous: TeamReport | null;
  thisWeek: string;
  lastWeek: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [week, setWeek] = useState<"this" | "last">("this");
  const existing = week === "this" ? current : previous;
  const [status, setStatus] = useState<ReportStatus>(existing?.status ?? "on_track");
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [saving, setSaving] = useState(false);

  function pickWeek(next: "this" | "last") {
    setWeek(next);
    const r = next === "this" ? current : previous;
    setStatus(r?.status ?? "on_track");
    setComment(r?.comment ?? "");
  }

  async function submit() {
    setSaving(true);
    const res = await submitTeamReportAction(teamId, { week, status, comment });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.message);
      return;
    }
    toast.success(existing ? "Report updated." : "Report sent.");
    startTransition(() => router.refresh());
  }

  const busy = saving || pending;
  return (
    <div className="mt-4 space-y-3 rounded-md border border-border bg-surface/50 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <ToggleGroup
          type="single"
          size="sm"
          value={week}
          onValueChange={(v) => v && pickWeek(v as "this" | "last")}
          aria-label="Week"
        >
          <ToggleGroupItem value="this">This week ({shortDate(thisWeek)})</ToggleGroupItem>
          <ToggleGroupItem value="last">Last week ({shortDate(lastWeek)})</ToggleGroupItem>
        </ToggleGroup>
        <ToggleGroup
          type="single"
          size="sm"
          value={status}
          onValueChange={(v) => v && setStatus(v as ReportStatus)}
          aria-label="Status"
        >
          {REPORT_STATUSES.map((s) => (
            <ToggleGroupItem key={s} value={s}>
              {REPORT_STATUS_LABEL[s]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <Textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={2000}
        rows={3}
        placeholder="What went well, what is slipping, and what you need. Optional."
        aria-label="Comment"
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {existing
            ? `Already sent for this week. Saving updates it${
                week === "last" ? "; last week's numbers stay as they were when the week ended" : ""
              }.`
            : "The numbers are added when you send it and refresh until the week ends."}
        </p>
        <Button size="sm" onClick={submit} disabled={busy}>
          {existing ? "Update report" : "Send report"}
        </Button>
      </div>
    </div>
  );
}
