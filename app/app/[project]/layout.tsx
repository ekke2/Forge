import { requireProjectAccess, canManage } from "@/lib/auth";
import { getProjectShowCode } from "@/lib/data/code-access";
import { ProjectProvider } from "@/components/project/project-context";

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ project: string }>;
}) {
  const { project: slug } = await params;
  const { project, role } = await requireProjectAccess(slug);
  const showCode = await getProjectShowCode(project.id, project.workspace_id, role);

  return (
    <ProjectProvider
      value={{
        id: project.id,
        slug: project.slug,
        name: project.name,
        plan: project.plan,
        role,
        repoFullName: project.repo_full_name,
        canManage: canManage(role),
        showCode,
      }}
    >
      {children}
    </ProjectProvider>
  );
}
