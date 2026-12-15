import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus, GitPullRequest, ExternalLink, ArrowRight } from "lucide-react";
import { requireProjectAccess } from "@/lib/auth";
import { getOverview } from "@/lib/data/overview";
import { getLatestSyncRun } from "@/lib/data/projects";
import { PageHeader, PageBody } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { SyncStatus } from "@/components/sync-status";
import { ActivityFeed } from "@/components/activity/activity-feed";
import { PullRequestRow } from "@/components/pulls/pull-request-row";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { WorkloadTable } from "@/components/overview/workload-table";
import { MetricsSkeleton, FeedSkeleton } from "@/components/skeletons";
import { compactNumber } from "@/lib/format";
import { redirectIfPlainBoard } from "@/lib/data/code-access";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage({
  params,
}: {
  params: Promise<{ project: string }>;
}) {
  const { project } = await params;
  await redirectIfPlainBoard(project);
  return (
    <>
      <OverviewHeader slug={project} />
      <PageBody>
        <Suspense fallback={<OverviewSkeleton />}>
          <OverviewContent slug={project} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function OverviewHeader({ slug }: { slug: string }) {
  const { project } = await requireProjectAccess(slug);
  return (
    <PageHeader
      title={project.name}
      description={
        <a
          href={project.repo_url ?? `https://github.com/${project.repo_full_name}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded font-mono text-xs transition-colors hover:text-foreground"
        >
          {project.repo_full_name}
          <ExternalLink className="h-3 w-3" />
        </a>
      }
      actions={
        <>
          <SyncStatus
            projectId={project.id}
            lastSyncedAt={project.last_synced_at}
            status={project.sync_status}
            error={project.sync_error}
          />
          <Button asChild size="sm">
            <Link href={`/app/${slug}/issues/new`}>
              <Plus /> New issue
            </Link>
          </Button>
        </>
      }
    />
  );
}

async function OverviewContent({ slug }: { slug: string }) {
  const { project } = await requireProjectAccess(slug);
  const [data, lastRun] = await Promise.all([
    getOverview(project.id),
    getLatestSyncRun(project.id),
  ]);

  const syncFailed = project.sync_status === "error";
  const noData = data.totalIssues === 0 && data.recentPulls.length === 0;

  return (
    <div className="space-y-10">
      {syncFailed && (
        <ErrorState
          kind="sync_failed"
          detail={project.sync_error}
          action={
            <SyncStatus
              projectId={project.id}
              lastSyncedAt={project.last_synced_at}
              status={project.sync_status}
              compact
            />
          }
        />
      )}

      {noData && !syncFailed ? (
        <EmptyState
          title="Nothing synced yet"
          description="Run a sync to pull issues, pull requests and commits from GitHub into this workspace."
          action={
            <SyncStatus
              projectId={project.id}
              lastSyncedAt={project.last_synced_at}
              status={project.sync_status}
              compact
            />
          }
        />
      ) : (
        <>
          {/* Work summary — typography, not cards (Instructions §11). */}
          <section aria-labelledby="summary-heading">
            <h2 id="summary-heading" className="eyebrow">
              Work summary
            </h2>
            <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border shadow-xs sm:grid-cols-4">
              <Metric
                label="Open issues"
                value={data.summary.openIssues}
                href={`/app/${slug}/issues`}
              />
              <Metric
                label="In progress"
                value={data.summary.inProgress}
                dot="bg-clay-soft"
                href={`/app/${slug}/issues?view=board`}
              />
              <Metric
                label="In review"
                value={data.summary.inReview}
                dot="bg-warning"
                href={`/app/${slug}/issues?view=board`}
              />
              <Metric
                label="Done"
                value={data.summary.done}
                dot="bg-success"
                href={`/app/${slug}/issues?view=board`}
              />
            </dl>
            <p className="mt-3 font-mono text-[11px] text-subtle">
              {compactNumber(data.totalIssues)} issues ·{" "}
              {compactNumber(data.totalCommits)} commits cached
              {lastRun?.status === "success" && lastRun.duration_ms
                ? ` · last sync ${(lastRun.duration_ms / 1000).toFixed(1)}s`
                : ""}
            </p>
          </section>

          <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
            <section>
              <SectionHeading
                title="Activity"
                href={`/app/${slug}/activity`}
              />
              <ActivityFeed items={data.activity} projectSlug={slug} />
            </section>

            <div className="space-y-10">
              <section>
                <SectionHeading
                  title="Recent pull requests"
                  href={`/app/${slug}/pulls`}
                />
                {data.recentPulls.length === 0 ? (
                  <EmptyState
                    icon={GitPullRequest}
                    title="No open pull requests right now."
                  />
                ) : (
                  <div className="list-surface shadow-xs">
                    {data.recentPulls.map((pr) => (
                      <PullRequestRow
                        key={pr.number}
                        pull={pr}
                        href={`/app/${slug}/pulls/${pr.number}`}
                      />
                    ))}
                  </div>
                )}
              </section>

              <section>
                <SectionHeading title="Team workload" />
                <WorkloadTable entries={data.workload} />
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  dot,
  href,
}: {
  label: string;
  value: number;
  dot?: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group bg-card px-5 py-4 transition-colors hover:bg-hover focus-visible:bg-hover focus-visible:outline-none"
    >
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {dot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
        {label}
      </dt>
      <dd className="mt-2 text-[28px] font-semibold leading-none tabular-nums tracking-[-0.02em] text-foreground">
        {value}
      </dd>
    </Link>
  );
}

function SectionHeading({ title, href }: { title: string; href?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="eyebrow">{title}</h2>
      {href && (
        <Link
          href={href}
          className="inline-flex items-center gap-1 rounded text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          View all
          <ArrowRight className="h-3 w-3" />
        </Link>
      )}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-10">
      <MetricsSkeleton />
      <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <FeedSkeleton />
        <FeedSkeleton rows={4} />
      </div>
    </div>
  );
}
