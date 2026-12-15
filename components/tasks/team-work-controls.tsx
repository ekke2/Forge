"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Hand, Loader2, MoreHorizontal, Undo2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PriorityBadge } from "@/components/priority-badge";
import {
  handBackWorkAction,
  pickUpWorkAction,
  setIssueTeamWorkAction,
  setOpenToPickUpAction,
} from "@/lib/actions/team-work";
import { updateTaskAction } from "@/lib/actions/tasks";
import type { PickUpItem } from "@/lib/data/tasks";

type Result = { ok: true } | { ok: false; message: string };
type Kind = "task" | "issue";

function useRun() {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<Result>, success?: string) {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.ok) {
      if (success) toast.success(success);
      startTransition(() => router.refresh());
    } else toast.error(res.message);
  }
  return { busy, run };
}

export function OpenToPickUpBadge() {
  return (
    <Badge variant="info" className="hidden sm:inline-flex">
      Open to pick up
    </Badge>
  );
}

/** A team member takes open work. The database checks the team's limit. */
export function PickUpButton({ projectId, kind, id }: { projectId: string; kind: Kind; id: string }) {
  const { busy, run } = useRun();
  return (
    <Button
      size="sm"
      variant="outline"
      className="h-7 text-xs"
      disabled={busy}
      onClick={() => run(() => pickUpWorkAction(projectId, { kind, id }), "It's yours now.")}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Hand />}
      Pick up
    </Button>
  );
}

/** Someone who picked work up hands it back to the team. */
export function HandBackButton({ projectId, kind, id }: { projectId: string; kind: Kind; id: string }) {
  const { busy, run } = useRun();
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 text-xs"
      disabled={busy}
      onClick={() => run(() => handBackWorkAction(projectId, { kind, id }), "Handed back to the team.")}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Undo2 />}
      Hand back
    </Button>
  );
}

/** Lead's menu on a team task: assign it, or open it for the team. */
export function LeadTaskMenu({
  projectId,
  taskId,
  assigneeId,
  openToClaim,
  people,
}: {
  projectId: string;
  taskId: string;
  assigneeId: string | null;
  openToClaim: boolean;
  /** Members of the task's team. */
  people: { id: string; name: string }[];
}) {
  const { busy, run } = useRun();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Assign or open for the team" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <MoreHorizontal className="text-muted-foreground" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Assign to</DropdownMenuLabel>
        {people.map((p) => (
          <DropdownMenuItem
            key={p.id}
            disabled={p.id === assigneeId}
            onSelect={() => run(() => updateTaskAction(projectId, taskId, { assigneeId: p.id }))}
          >
            {p.name}
          </DropdownMenuItem>
        ))}
        {assigneeId && (
          <DropdownMenuItem onSelect={() => run(() => updateTaskAction(projectId, taskId, { assigneeId: null }))}>
            Nobody
          </DropdownMenuItem>
        )}
        {!assigneeId && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() =>
                run(
                  () => setOpenToPickUpAction(projectId, { kind: "task", id: taskId, open: !openToClaim }),
                  openToClaim ? "Closed for pick-up." : "Your team can pick this up now.",
                )
              }
            >
              <Users />
              {openToClaim ? "Close for pick-up" : "Open for the team to pick up"}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Open to pick up" list on My Tasks. */
export function OpenToPickUpList({ items, projectId }: { items: PickUpItem[]; projectId: string }) {
  return (
    <div className="list-surface shadow-xs">
      {items.map((item) => (
        <div key={item.id} className="flex min-h-12 items-center gap-3 px-3 py-2 md:px-4">
          <PriorityBadge priority={item.priority} />
          <Link href={item.url} className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-foreground hover:underline">
            {item.ref && <span className="mr-1.5 font-mono text-2xs text-muted-foreground">{item.ref}</span>}
            {item.title}
          </Link>
          <Badge variant="outline" className="hidden sm:inline-flex">
            {item.teamName}
          </Badge>
          <PickUpButton projectId={projectId} kind={item.kind === "forge_task" ? "task" : "issue"} id={item.id} />
        </div>
      ))}
    </div>
  );
}

interface TeamOption {
  id: string;
  name: string;
  canLead: boolean;
  memberIds: string[];
}

/** Issue page: which team works on the issue, who has it, and pick-up. */
export function IssueTeamControls({
  projectId,
  issueNumber,
  workflowId,
  teamId,
  assigneeId,
  openToClaim,
  claimed,
  teams,
  members,
  currentUserId,
  canEdit,
}: {
  projectId: string;
  issueNumber: number;
  workflowId: string | null;
  teamId: string | null;
  assigneeId: string | null;
  openToClaim: boolean;
  claimed: boolean;
  teams: TeamOption[];
  members: { id: string; name: string }[];
  currentUserId: string;
  canEdit: boolean;
}) {
  const { busy, run } = useRun();
  const team = teams.find((t) => t.id === teamId);
  const leads = !!team?.canLead;
  const leadTeams = teams.filter((t) => t.canLead);
  const people = team ? members.filter((m) => team.memberIds.includes(m.id)) : [];
  const assignee = members.find((m) => m.id === assigneeId);

  function save(next: { teamId: string | null; assigneeId: string | null; openToClaim: boolean }) {
    return run(() => setIssueTeamWorkAction(projectId, { issueNumber, ...next }));
  }

  // Leads (and admins) can put the issue on one of their teams.
  const canChangeTeam = canEdit && (team ? leads : leadTeams.length > 0);

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <p className="text-2xs font-medium text-muted-foreground">Team</p>
        {canChangeTeam ? (
          <Select
            value={teamId ?? "none"}
            disabled={busy}
            onValueChange={(v) => save({ teamId: v === "none" ? null : v, assigneeId: null, openToClaim: false })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No team</SelectItem>
              {leadTeams.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <p className="text-sm text-foreground">{team?.name ?? "No team"}</p>
        )}
      </div>

      {team && (
        <div className="space-y-1">
          <p className="text-2xs font-medium text-muted-foreground">Assigned in Forge</p>
          {canEdit && leads ? (
            <Select
              value={assigneeId ?? "none"}
              disabled={busy}
              onValueChange={(v) => save({ teamId: team.id, assigneeId: v === "none" ? null : v, openToClaim: false })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Nobody</SelectItem>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm text-foreground">{assignee?.name ?? "Nobody"}</p>
          )}
          {!assigneeId && openToClaim && <OpenToPickUpBadge />}
        </div>
      )}

      {team && canEdit && (
        <div className="flex flex-wrap gap-2">
          {leads && !assigneeId && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={busy}
              onClick={() => save({ teamId: team.id, assigneeId: null, openToClaim: !openToClaim })}
            >
              <Users />
              {openToClaim ? "Close for pick-up" : "Open for the team"}
            </Button>
          )}
          {workflowId && !assigneeId && openToClaim && team.memberIds.includes(currentUserId) && (
            <PickUpButton projectId={projectId} kind="issue" id={workflowId} />
          )}
          {workflowId && assigneeId === currentUserId && claimed && !leads && (
            <HandBackButton projectId={projectId} kind="issue" id={workflowId} />
          )}
        </div>
      )}
    </div>
  );
}
