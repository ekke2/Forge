import type { Metadata } from "next";
import { Suspense } from "react";
import { requireProjectAccess } from "@/lib/auth";
import { listActivity } from "@/lib/data/activity";
import { getProjectShowCode } from "@/lib/data/code-access";
import { PageHeader, PageBody } from "@/components/page-header";
import { ActivityFeed } from "@/components/activity/activity-feed";
import { FeedSkeleton } from "@/components/skeletons";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage({
  params,
}: {
  params: Promise<{ project: string }>;
}) {
  const { project: slug } = await params;
  return (
    <>
      <PageHeader
        title="Activity"
        description="GitHub and Forge events, newest first."
      />
      <PageBody className="max-w-3xl">
        <Suspense fallback={<FeedSkeleton rows={12} />}>
          <Feed slug={slug} />
        </Suspense>
      </PageBody>
    </>
  );
}

async function Feed({ slug }: { slug: string }) {
  const { project, role } = await requireProjectAccess(slug);
  const showCode = await getProjectShowCode(project.id, project.workspace_id, role);
  const items = await listActivity(project.id, 80, { forgeOnly: !showCode });
  return <ActivityFeed items={items} projectSlug={slug} />;
}
