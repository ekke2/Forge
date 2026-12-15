import { requireUser } from "@/lib/auth";
import { listMyWorkspaces } from "@/lib/data/workspace";
import { ConnectWizard } from "@/components/onboarding/connect-wizard";

export default async function NewProjectPage({
  searchParams,
}: {
  searchParams: Promise<{ w?: string }>;
}) {
  const user = await requireUser();
  const { w } = await searchParams;
  const workspaces = (await listMyWorkspaces(user.id))
    .filter((m) => m.canConnectProjects)
    .map((m) => ({ id: m.workspace.id, name: m.workspace.name }));
  const defaultWorkspaceId = workspaces.some((x) => x.id === w) ? w! : (workspaces[0]?.id ?? null);
  return (
    <div className="px-5 py-12 md:py-16">
      <ConnectWizard
        githubLogin={user.profile?.github_username ?? null}
        allowCancel
        workspaces={workspaces}
        defaultWorkspaceId={defaultWorkspaceId}
      />
    </div>
  );
}
