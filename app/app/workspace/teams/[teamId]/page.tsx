import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getTeamWorkload } from "@/lib/data/workspace";
import { PageHeader, PageBody } from "@/components/page-header";
import { TeamWorkloadPanel } from "@/components/workspace/team-workload";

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
      <PageBody className="max-w-4xl">
        <TeamWorkloadPanel workload={workload} />
      </PageBody>
    </>
  );
}
