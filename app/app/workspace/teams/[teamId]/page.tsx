import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getTeamWorkload } from "@/lib/data/workspace";
import { PageHeader, PageBody } from "@/components/page-header";
import { TeamWorkloadPanel } from "@/components/workspace/team-workload";
import { TeamReportsPanel } from "@/components/workspace/team-reports";
import { currentWeekStart, listTeamReports, previousWeekStart } from "@/lib/data/reports";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage({
  params,
}: {
  params: Promise<{ teamId: string }>;
}) {
  const { teamId } = await params;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(teamId)) notFound();
  const workload = await getTeamWorkload(teamId, user.id);
  if (!workload) notFound();

  const reports = await listTeamReports(teamId);
  // The database decides who reads reports; show the section to the lead,
  // the person the team reports to, and anyone who can already see one.
  const showReports =
    workload.canLead || workload.team.reportsTo?.id === user.id || reports.length > 0;

  const lead = workload.team.lead?.name;
  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Link
              href={`/app/workspace?w=${workload.workspace.id}`}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Back to workspace"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            {workload.team.name}
          </span>
        }
        description={lead ? `Led by ${lead}` : "No lead yet"}
      />
      <PageBody className="max-w-4xl space-y-6">
        {showReports && (
          <TeamReportsPanel
            teamId={teamId}
            canWrite={workload.canLead}
            reportsTo={workload.team.reportsTo}
            reports={reports}
            thisWeek={currentWeekStart()}
            lastWeek={previousWeekStart()}
          />
        )}
        <TeamWorkloadPanel workload={workload} />
      </PageBody>
    </>
  );
}
