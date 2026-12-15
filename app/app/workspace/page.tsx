import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getWorkspaceDetail, listMyWorkspaces } from "@/lib/data/workspace";
import { PageHeader, PageBody } from "@/components/page-header";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { WorkspaceSwitcher } from "@/components/workspace/workspace-switcher";

export const metadata: Metadata = { title: "Workspace and teams" };

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ w?: string }>;
}) {
  const user = await requireUser();
  const { w } = await searchParams;
  const mine = await listMyWorkspaces(user.id);
  if (mine.length === 0) notFound();

  const current = mine.find((m) => m.workspace.id === w) ?? mine[0];
  const detail = await getWorkspaceDetail(current.workspace.id, user.id);
  if (!detail) notFound();

  return (
    <>
      <PageHeader
        title={detail.workspace.name}
        description="People, roles and teams across your projects."
        actions={
          mine.length > 1 ? (
            <WorkspaceSwitcher
              current={current.workspace.id}
              options={mine.map((m) => ({ id: m.workspace.id, name: m.workspace.name }))}
            />
          ) : undefined
        }
      />
      <PageBody className="max-w-4xl">
        <WorkspacePanel
          detail={detail}
          userId={user.id}
          canConnectProjects={current.canConnectProjects}
        />
      </PageBody>
    </>
  );
}
