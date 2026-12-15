import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, GitBranch, FileDiff } from "lucide-react";
import { requireProjectAccess, getSessionUser } from "@/lib/auth";
import { getPull } from "@/lib/data/pulls";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGitHubSource } from "@/lib/github/source";
import { resolveProjectGitHubToken } from "@/lib/github/token";
import type { GitHubDiffFile } from "@/lib/github/types";
import { PageBody, DetailBar } from "@/components/page-header";
import { Markdown } from "@/components/markdown";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { LabelPill } from "@/components/label-pill";
import {
  PrStateBadge,
  CiBadge,
  ReviewDecisionBadge,
} from "@/components/status-badge";
import { RelativeTime } from "@/components/relative-time";
import { DataOrigin } from "@/components/data-origin";
import { DiffViewer } from "@/components/pulls/diff-viewer";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { redirectIfPlainBoard } from "@/lib/data/code-access";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ number: string }>;
}): Promise<Metadata> {
  const { number } = await params;
  return { title: `PR #${number}` };
}

export default async function PullDetailPage({
  params,
}: {
  params: Promise<{ project: string; number: string }>;
}) {
  const { project: slug, number: numStr } = await params;
  await redirectIfPlainBoard(slug);
  const number = Number(numStr);
  if (!Number.isInteger(number)) notFound();

  const { project } = await requireProjectAccess(slug);
  const user = await getSessionUser();
  const result = await getPull(project.id, number);
  if (!result) notFound();
  const { pull, reviews } = result;

  let diff: GitHubDiffFile[] = [];
  try {
    const admin = createAdminClient();
    const source = getGitHubSource({
      project,
      admin,
      viewerLogin: user?.profile?.github_username ?? null,
      token: await resolveProjectGitHubToken({
        project,
        actingUserId: user?.id,
        admin,
      }),
    });
    diff = await source.getPullDiff(number);
  } catch {
    diff = [];
  }

  return (
    <>
      <DetailBar
        backHref={`/app/${slug}/pulls`}
        section="Pull Requests"
        current={`#${pull.number}`}
        actions={
          pull.htmlUrl ? (
            <a
              href={pull.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
            >
              View on GitHub <ExternalLink className="h-3 w-3" />
            </a>
          ) : undefined
        }
      />

      <PageBody className="max-w-6xl">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-balance text-2xl font-semibold leading-tight tracking-[-0.02em] text-foreground">
              {pull.title}{" "}
              <span className="font-normal text-subtle">
                #{pull.number}
              </span>
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <PrStateBadge state={pull.state} draft={pull.draft} />
              <ReviewDecisionBadge decision={pull.reviewDecision} />
              <CiBadge state={pull.ciState} />
              <DataOrigin origin="github" />
              <span className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                <GitBranch className="h-3 w-3" />
                {pull.baseRef} <span aria-hidden>←</span> {pull.headRef}
              </span>
            </div>
            <p className="mt-2.5 text-xs text-muted-foreground">
              {pull.author ? `@${pull.author.login} ` : ""}opened{" "}
              <RelativeTime value={pull.createdAt} /> ·{" "}
              <span className="font-mono text-success">+{pull.additions}</span>{" "}
              <span className="font-mono text-destructive">−{pull.deletions}</span> ·{" "}
              {pull.changedFiles} files
              {pull.linkedIssueNumber && (
                <>
                  {" · "}
                  <Link
                    href={`/app/${slug}/issues/${pull.linkedIssueNumber}`}
                    className="font-medium text-clay underline-offset-4 hover:underline"
                  >
                    closes #{pull.linkedIssueNumber}
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>

        {pull.labels.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {pull.labels.map((l) => (
              <LabelPill key={l.name} name={l.name} color={l.color} />
            ))}
          </div>
        )}

        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="min-w-0 space-y-10">
            <div className="rounded-lg border border-border bg-card px-5 py-4 shadow-xs">
              <Markdown>{pull.body}</Markdown>
            </div>

            <section>
              <h2 className="mb-3 flex items-center gap-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                <FileDiff className="h-3.5 w-3.5" /> Changes
                <DataOrigin origin="github" />
              </h2>
              <DiffViewer files={diff} />
            </section>
          </div>

          <aside className="space-y-5 lg:sticky lg:top-16 lg:self-start">
            <div>
              <p className="mb-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Reviewers
              </p>
              {pull.requestedReviewers.length === 0 && reviews.length === 0 ? (
                <p className="text-2xs text-muted-foreground">
                  No reviewers requested
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {reviews.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center gap-2 text-xs"
                    >
                      <Avatar className="h-5 w-5">
                        {r.reviewer_avatar_url && (
                          <AvatarImage src={r.reviewer_avatar_url} alt="" />
                        )}
                        <AvatarFallback>
                          {initials(r.reviewer_login)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="truncate">@{r.reviewer_login}</span>
                      <span
                        className={cn(
                          "ml-auto shrink-0 text-2xs",
                          r.state === "approved"
                            ? "text-success"
                            : r.state === "changes_requested"
                              ? "text-destructive"
                              : "text-muted-foreground",
                        )}
                      >
                        {r.state.replace("_", " ")}
                      </span>
                    </li>
                  ))}
                  {pull.requestedReviewers
                    .filter(
                      (rr) =>
                        !reviews.some((r) => r.reviewer_login === rr.login),
                    )
                    .map((rr) => (
                      <li
                        key={rr.login}
                        className="flex items-center gap-2 text-xs"
                      >
                        <Avatar className="h-5 w-5">
                          <AvatarImage src={rr.avatar_url} alt="" />
                          <AvatarFallback>
                            {initials(rr.login)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="truncate">@{rr.login}</span>
                        <span className="ml-auto shrink-0 text-2xs text-muted-foreground">
                          pending
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </div>

            {reviews.some((r) => r.body) && (
              <div className="border-t border-border pt-4">
                <p className="mb-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                  Review notes
                </p>
                <ul className="space-y-2">
                  {reviews
                    .filter((r) => r.body)
                    .map((r) => (
                      <li key={r.id} className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">
                          @{r.reviewer_login}
                        </span>
                        : {r.body}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            <div className="border-t border-border pt-4">
              <p className="mb-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                Updated
              </p>
              <p className="text-2xs text-muted-foreground">
                <RelativeTime value={pull.updatedAt} />
              </p>
            </div>
          </aside>
        </div>
      </PageBody>
    </>
  );
}
