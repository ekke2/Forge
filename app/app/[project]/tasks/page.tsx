import type { Metadata } from "next";
import { CheckCircle2, Sun, ArrowRight, Clock, Hand } from "lucide-react";
import { requireProjectAccess, getSessionUser } from "@/lib/auth";
import {
  listAppTasks,
  getMyQueue,
  getOpenToPickUp,
  groupQueue,
} from "@/lib/data/tasks";
import { OpenToPickUpList } from "@/components/tasks/team-work-controls";
import { listProjectMembers } from "@/lib/data/projects";
import { getExpectationsForTasks, listProjectTeams } from "@/lib/data/workspace";
import { canManageStages, getHandoversForTasks, listProjectStages } from "@/lib/data/stages";
import { PageHeader, PageBody } from "@/components/page-header";
import { QueueItemRow } from "@/components/tasks/queue-item-row";
import { TaskManager } from "@/components/tasks/task-manager";
import { EmptyState } from "@/components/empty-state";

export const metadata: Metadata = { title: "My Tasks" };

export default async function TasksPage({
  params,
}: {
  params: Promise<{ project: string }>;
}) {
  const { project: slug } = await params;
  const { project } = await requireProjectAccess(slug);
  const user = await getSessionUser();

  const [allQueue, tasks, members, teams, allPickUp, stages, manageStages] = await Promise.all([
    getMyQueue({
      userId: user!.id,
      githubLogin: user?.profile?.github_username ?? null,
    }),
    listAppTasks(project.id),
    listProjectMembers(project.id),
    listProjectTeams(project.id, user!.id),
    getOpenToPickUp(user!.id),
    listProjectStages(project.id),
    canManageStages(project.id, user!.id),
  ]);
  const pickUp = allPickUp.filter((i) => i.projectSlug === slug);
  const [expectations, handovers] = await Promise.all([
    getExpectationsForTasks(tasks.filter((t) => t.team_id)),
    getHandoversForTasks(project.id, tasks),
  ]);

  const queue = allQueue.filter((i) => i.projectSlug === slug);
  const grouped = groupQueue(queue);
  const memberOptions = members.map((m) => ({
    id: m.user_id,
    name: m.profile?.display_name ?? m.profile?.github_username ?? "Member",
  }));

  const nothing =
    grouped.today.length === 0 &&
    grouped.upNext.length === 0 &&
    grouped.waiting.length === 0;

  return (
    <>
      <PageHeader
        title="My Tasks"
        description="Everything assigned to you — GitHub issues and Forge tasks — in one queue."
      />
      <PageBody className="max-w-4xl space-y-10">
        {nothing ? (
          <EmptyState
            icon={CheckCircle2}
            title="You're clear"
            description="Nothing is currently assigned to you in this project. Pick something up from the board, or create a Forge task below."
          />
        ) : (
          <div className="space-y-8">
            <Group
              icon={Sun}
              title="Today"
              hint="In progress"
              items={grouped.today}
            />
            <Group
              icon={ArrowRight}
              title="Up next"
              hint="Todo"
              items={grouped.upNext}
            />
            <Group
              icon={Clock}
              title="Waiting"
              hint="In review"
              items={grouped.waiting}
            />
          </div>
        )}

        {pickUp.length > 0 && (
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
              <Hand className="h-4 w-4 text-clay" />
              Open to pick up
              <span className="rounded bg-card px-1.5 font-mono text-[11px] font-normal tabular-nums text-muted-foreground ring-1 ring-inset ring-border">
                {pickUp.length}
              </span>
              <span className="text-xs font-normal text-subtle">Your team lead opened these for anyone on the team</span>
            </h2>
            <OpenToPickUpList items={pickUp} projectId={project.id} />
          </section>
        )}

        {grouped.done.length > 0 && (
          <details className="group">
            <summary className="cursor-pointer font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground hover:text-foreground">
              Recently done ({grouped.done.length})
            </summary>
            <div className="list-surface mt-3 opacity-75">
              {grouped.done.slice(0, 10).map((item) => (
                <QueueItemRow key={item.id} item={item} />
              ))}
            </div>
          </details>
        )}

        <div className="border-t border-border pt-8">
          <TaskManager
            projectId={project.id}
            tasks={tasks}
            members={memberOptions}
            currentUserId={user!.id}
            teams={teams}
            expectations={expectations}
            stages={stages}
            handovers={handovers}
            canManageStages={manageStages}
          />
        </div>
      </PageBody>
    </>
  );
}

function Group({
  icon: Icon,
  title,
  hint,
  items,
}: {
  icon: typeof Sun;
  title: string;
  hint: string;
  items: import("@/lib/data/tasks").QueueItem[];
}) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
        <Icon className="h-4 w-4 text-clay" />
        {title}
        <span className="rounded bg-card px-1.5 font-mono text-[11px] font-normal tabular-nums text-muted-foreground ring-1 ring-inset ring-border">
          {items.length}
        </span>
        <span className="text-xs font-normal text-subtle">{hint}</span>
      </h2>
      <div className="list-surface shadow-xs">
        {items.map((item) => (
          <QueueItemRow key={item.id} item={item} />
        ))}
      </div>
    </section>
  );
}
