import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireProjectAccess } from "@/lib/auth";
import { listLabels, listIssues } from "@/lib/data/issues";
import { listProjectMembers } from "@/lib/data/projects";
import { PageHeader, PageBody } from "@/components/page-header";
import { CreateIssueForm } from "@/components/issue/create-issue-form";
import { redirectIfPlainBoard } from "@/lib/data/code-access";

export const metadata: Metadata = { title: "New issue" };

export default async function NewIssuePage({
  params,
}: {
  params: Promise<{ project: string }>;
}) {
  const { project: slug } = await params;
  await redirectIfPlainBoard(slug);
  const { project, role } = await requireProjectAccess(slug);
  if (role === "viewer") {
    return (
      <>
        <PageHeader title="New issue" />
        <PageBody className="max-w-2xl">
          <p className="text-sm text-muted-foreground">
            You have view-only access to this project, so you can&apos;t create
            issues. Ask the project owner if you need to.
          </p>
        </PageBody>
      </>
    );
  }

  const [labels, issues, members] = await Promise.all([
    listLabels(project.id),
    listIssues(project.id, { state: "all" }),
    listProjectMembers(project.id),
  ]);

  const assignees = [
    ...new Set([
      ...members
        .map((m) => m.profile?.github_username)
        .filter((x): x is string => Boolean(x)),
      ...issues.flatMap((i) => i.assignees.map((a) => a.login)),
    ]),
  ].sort();

  return (
    <>
      <PageHeader
        title="New issue"
        actions={
          <Link
            href={`/app/${slug}/issues`}
            className="inline-flex items-center gap-1 rounded text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3 w-3" /> Back to issues
          </Link>
        }
      />
      <PageBody className="max-w-2xl">
        <CreateIssueForm
          projectId={project.id}
          slug={slug}
          repoFullName={project.repo_full_name}
          labels={labels}
          assignees={assignees}
        />
      </PageBody>
    </>
  );
}
