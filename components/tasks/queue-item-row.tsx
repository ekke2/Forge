import Link from "next/link";
import { CircleDot, ListChecks } from "lucide-react";
import { WorkflowBadge } from "@/components/status-badge";
import { PriorityBadge } from "@/components/priority-badge";
import { DataOrigin } from "@/components/data-origin";
import { shortDate } from "@/lib/format";
import type { QueueItem } from "@/lib/data/tasks";
import { ExpectationStatusBadge } from "@/components/workspace/team-workload";

export function QueueItemRow({
  item,
  showProject = false,
}: {
  item: QueueItem;
  showProject?: boolean;
}) {
  const Icon = item.kind === "github_issue" ? CircleDot : ListChecks;
  return (
    <Link
      href={item.url ?? "#"}
      className="flex min-h-12 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-hover focus-visible:bg-hover focus-visible:outline-none md:px-4"
    >
      <PriorityBadge priority={item.priority} />
      <Icon
        className={
          item.kind === "github_issue"
            ? "h-4 w-4 shrink-0 text-muted-foreground"
            : "h-4 w-4 shrink-0 text-clay"
        }
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] font-medium text-foreground">{item.title}</p>
        <p className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
          {item.ref && <span className="font-mono">{item.ref}</span>}
          {showProject && <span>{item.projectName}</span>}
          {item.dueDate && !item.expectation && <span>due {shortDate(item.dueDate)}</span>}
        </p>
      </div>
      {item.expectation && (
        <ExpectationStatusBadge
          status={item.expectation.status}
          done={item.expectation.done}
          acknowledged={item.expectation.acknowledged}
          dueDate={item.expectation.dueDate}
        />
      )}
      <WorkflowBadge status={item.status} className="hidden sm:flex" />
      <DataOrigin
        origin={item.kind === "github_issue" ? "github" : "forge"}
        className="hidden md:inline-flex"
      />
    </Link>
  );
}
