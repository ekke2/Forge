"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Loader2, ListChecks } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { WorkflowBadge } from "@/components/status-badge";
import { PriorityBadge } from "@/components/priority-badge";
import { DataOrigin } from "@/components/data-origin";
import { EmptyState } from "@/components/empty-state";
import { WORKFLOW_STATUSES, PRIORITIES } from "@/lib/workflow";
import type { WorkflowStatus } from "@/lib/workflow";
import {
  createTaskAction,
  updateTaskAction,
  deleteTaskAction,
} from "@/lib/actions/tasks";
import type { AppTaskView } from "@/lib/data/tasks";
import type { ExpectationView, ProjectTeam } from "@/lib/data/workspace";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ExpectationDialog, ExpectationFields } from "@/components/tasks/expectation-dialog";
import { useProject } from "@/components/project/project-context";
import {
  HandBackButton,
  LeadTaskMenu,
  OpenToPickUpBadge,
  PickUpButton,
} from "@/components/tasks/team-work-controls";
import {
  CreateIssueButton,
  HandOverDialog,
  HandoverNotes,
  HandoversToAccept,
  LinkedIssue,
  PendingHandover,
  SendBackDialog,
  StageBadge,
  TargetDate,
  type IncomingHandover,
} from "@/components/tasks/stage-controls";
import type { ProjectStage, TaskHandovers } from "@/lib/data/stages";

interface Member {
  id: string;
  name: string;
}

export function TaskManager({
  projectId,
  tasks,
  members,
  currentUserId,
  teams = [],
  expectations = {},
  stages = [],
  handovers = {},
  canManageStages = false,
}: {
  projectId: string;
  tasks: AppTaskView[];
  members: Member[];
  currentUserId: string;
  /** Teams that work on this project. */
  teams?: ProjectTeam[];
  /** Expectations the viewer may see, keyed by task id. */
  expectations?: Record<string, ExpectationView>;
  /** The project's stages in order. */
  stages?: ProjectStage[];
  /** Handover state, keyed by task id. */
  handovers?: Record<string, TaskHandovers>;
  /** Admin or project manager: may set the overall target date. */
  canManageStages?: boolean;
}) {
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const stageById = new Map(stages.map((s) => [s.id, s]));
  const stageIndex = new Map(stages.map((s, i) => [s.id, i]));
  const stageName = (id: string) => stageById.get(id)?.name ?? "another stage";
  const { slug, showCode } = useProject();
  const [stageFilter, setStageFilter] = useState("all");
  const shown = stageFilter === "all" ? tasks : tasks.filter((t) => t.stage_id === stageFilter);

  // Pending handovers into stages whose team the viewer leads.
  const incoming: IncomingHandover[] = [];
  for (const t of tasks) {
    const pending = handovers[t.id]?.pending;
    if (!pending) continue;
    const to = stageById.get(pending.toStageId);
    const from = stageById.get(pending.fromStageId);
    if (!to || !from || !teamById.get(to.teamId)?.canLead) continue;
    incoming.push({ handover: pending, taskTitle: t.title, fromStage: from, toStage: to });
  }
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const canEdit = useProject().role !== "viewer";

  async function setStatus(id: string, status: WorkflowStatus) {
    const res = await updateTaskAction(projectId, id, { status });
    if (res.ok) startTransition(() => router.refresh());
    else toast.error(res.message);
  }

  async function remove(id: string) {
    const res = await deleteTaskAction(projectId, id);
    if (res.ok) {
      toast.success("Task deleted");
      startTransition(() => router.refresh());
    } else toast.error(res.message);
  }

  return (
    <div className="space-y-8">
      {canEdit && <HandoversToAccept projectId={projectId} items={incoming} />}
      <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          Forge tasks in this project
          <DataOrigin origin="forge" />
        </h2>
        <div className="flex items-center gap-2">
        {stages.length > 0 && (
          <Select value={stageFilter} onValueChange={setStageFilter}>
            <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by stage">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stages</SelectItem>
              {stages.map((st) => (
                <SelectItem key={st.id} value={st.id}>
                  {st.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {canEdit && (
          <NewTaskDialog
            open={open}
            onOpenChange={setOpen}
            projectId={projectId}
            members={members}
            currentUserId={currentUserId}
            teams={teams.filter((t) => t.canLead)}
            onCreated={() => startTransition(() => router.refresh())}
          />
        )}
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No Forge tasks yet"
          description="Forge tasks are lightweight, app-native to-dos that live alongside GitHub issues."
        />
      ) : (
        <div className="list-surface shadow-xs">
          {shown.map((t) => {
            const team = t.team_id ? teamById.get(t.team_id) : undefined;
            const leads = !!team?.canLead;
            const stage = t.stage_id ? stageById.get(t.stage_id) : undefined;
            const at = stage ? stageIndex.get(stage.id)! : -1;
            const nextStage = stage ? stages[at + 1] : undefined;
            const earlierStages = stage ? stages.slice(0, at).reverse() : [];
            const h = handovers[t.id];
            const pending = h?.pending ?? null;
            const canHandOver =
              canEdit && !!nextStage && !pending && t.status === "done" && (leads || t.assignee_id === currentUserId);
            const canTakeBack = canEdit && !!pending && (pending.handedById === currentUserId || leads);
            const canSendBack = canEdit && leads && earlierStages.length > 0 && !pending;
            const canCreateIssue = canEdit && leads && !!stage?.worksInCode && !t.linked_issue_number;
            // Team tasks: only the lead moves them around; the assignee moves the status.
            const canSetStatus = canEdit && (!t.team_id || leads || t.assignee_id === currentUserId);
            const canDelete = canEdit && (!t.team_id || leads);
            const openForTeam = !!t.team_id && t.open_to_claim && !t.assignee_id;
            const canPickUp = canEdit && openForTeam && !!team?.memberIds.includes(currentUserId);
            const canHandBack = canEdit && !!t.team_id && !leads && t.assignee_id === currentUserId && !!t.claimed_at;
            return (
            <div
              key={t.id}
              id={t.id}
              className="flex min-h-12 items-center gap-3 px-3 py-2 md:px-4"
            >
              <PriorityBadge priority={t.priority} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium text-foreground">{t.title}</p>
                {t.description && (
                  <p className="truncate text-2xs text-muted-foreground">
                    {t.description}
                  </p>
                )}
              </div>
              {t.linked_issue_number && <LinkedIssue slug={slug} number={t.linked_issue_number} showCode={showCode} />}
              {stage ? (
                <StageBadge stage={stage} />
              ) : (
                team && (
                  <Badge variant="outline" className="hidden sm:inline-flex">
                    {team.name}
                  </Badge>
                )
              )}
              {stage && h && <HandoverNotes arrived={h.arrived} declined={h.declined} stageName={stageName} />}
              <TargetDate
                projectId={projectId}
                taskId={t.id}
                value={t.target_date}
                canEdit={canEdit && canManageStages}
              />
              {t.team_id && (
                <ExpectationDialog
                  projectId={projectId}
                  task={{ id: t.id, title: t.title, status: t.status, assigneeId: t.assignee_id }}
                  expectation={expectations[t.id] ?? null}
                  canLead={leads}
                  currentUserId={currentUserId}
                />
              )}
              {openForTeam && <OpenToPickUpBadge />}
              {t.assignee && (
                <span className="hidden text-2xs text-muted-foreground sm:inline">
                  {t.assignee.display_name}
                </span>
              )}
              {canPickUp && <PickUpButton projectId={projectId} kind="task" id={t.id} />}
              {canHandBack && <HandBackButton projectId={projectId} kind="task" id={t.id} />}
              {canCreateIssue && <CreateIssueButton projectId={projectId} taskId={t.id} />}
              {pending && (
                <PendingHandover
                  projectId={projectId}
                  handover={pending}
                  toStageName={stageName(pending.toStageId)}
                  canTakeBack={canTakeBack}
                />
              )}
              {canHandOver && nextStage && (
                <HandOverDialog projectId={projectId} taskId={t.id} taskTitle={t.title} nextStage={nextStage} />
              )}
              {canSendBack && (
                <SendBackDialog projectId={projectId} taskId={t.id} taskTitle={t.title} earlierStages={earlierStages} />
              )}
              <Select
                value={t.status}
                onValueChange={(v) => setStatus(t.id, v as WorkflowStatus)}
                disabled={!canSetStatus || !!pending}
              >
                <SelectTrigger className="h-7 w-[130px] text-xs">
                  <SelectValue>
                    <WorkflowBadge status={t.status} />
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {WORKFLOW_STATUSES.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {canEdit && leads && team && (
                <LeadTaskMenu
                  projectId={projectId}
                  taskId={t.id}
                  assigneeId={t.assignee_id}
                  openToClaim={t.open_to_claim}
                  people={members.filter((m) => team.memberIds.includes(m.id))}
                />
              )}
              {canDelete && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => remove(t.id)}
                  aria-label="Delete task"
                >
                  <Trash2 className="text-muted-foreground" />
                </Button>
              )}
            </div>
            );
          })}
        </div>
      )}
      </div>
    </div>
  );
}

function NewTaskDialog({
  open,
  onOpenChange,
  projectId,
  members,
  currentUserId,
  teams,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  projectId: string;
  members: Member[];
  currentUserId: string;
  /** Teams the current user may add work for. */
  teams: ProjectTeam[];
  onCreated: () => void;
}) {
  const [teamId, setTeamId] = useState("none");
  const [withExpectation, setWithExpectation] = useState(false);
  const [openToClaim, setOpenToClaim] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [conditions, setConditions] = useState("");
  const team = teams.find((t) => t.id === teamId);
  const assignable = team ? members.filter((m) => team.memberIds.includes(m.id)) : members;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("none");
  const [assigneeId, setAssigneeId] = useState<string>(currentUserId);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const lines = conditions.split("\n").map((l) => l.trim()).filter(Boolean);
    if (team && withExpectation) {
      if (!dueDate) {
        toast.error("Pick a due date for the expectation.");
        return;
      }
      if (lines.length > 5) {
        toast.error("Up to 5 conditions.");
        return;
      }
    }
    setSaving(true);
    const res = await createTaskAction(projectId, {
      title: title.trim(),
      description: description.trim() || undefined,
      priority: priority as "none",
      status: "todo",
      assigneeId:
        team && openToClaim
          ? null
          : assigneeId && assignable.some((m) => m.id === assigneeId)
            ? assigneeId
            : null,
      teamId: team?.id ?? null,
      openToClaim: !!team && openToClaim,
      expectation: team && withExpectation ? { dueDate, conditions: lines } : null,
    });
    setSaving(false);
    if (res.ok) {
      toast.success("Task created");
      setTitle("");
      setDescription("");
      setWithExpectation(false);
      setOpenToClaim(false);
      setDueDate("");
      setConditions("");
      onOpenChange(false);
      onCreated();
    } else {
      toast.error(res.message);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus /> New task
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New Forge task</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="t-title">Title</Label>
            <Input
              id="t-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="t-desc">Description</Label>
            <Textarea
              id="t-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Assignee</Label>
              <Select
                value={team && openToClaim ? "" : assigneeId}
                onValueChange={setAssigneeId}
                disabled={!!team && openToClaim}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  {assignable.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {teams.length > 0 && (
            <div className="space-y-1.5">
              <Label>Team</Label>
              <Select
                value={teamId}
                onValueChange={(v) => {
                  setTeamId(v);
                  const next = teams.find((t) => t.id === v);
                  if (next && !next.memberIds.includes(assigneeId)) setAssigneeId("");
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No team</SelectItem>
                  {teams.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {team && (
            <div className="space-y-3 rounded-md border border-border p-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={openToClaim} onCheckedChange={(v) => setOpenToClaim(v === true)} />
                Leave it open for someone on the team to pick up
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={withExpectation}
                  onCheckedChange={(v) => setWithExpectation(v === true)}
                />
                Set an expectation
              </label>
              {withExpectation && (
                <ExpectationFields
                  dueDate={dueDate}
                  onDueDate={setDueDate}
                  conditions={conditions}
                  onConditions={setConditions}
                />
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              Create task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
