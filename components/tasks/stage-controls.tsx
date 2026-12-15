"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  Check,
  CornerUpLeft,
  Github,
  Inbox,
  Loader2,
  MessageSquareText,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createIssueForTaskAction,
  handOverTaskAction,
  respondToHandoverAction,
  sendBackTaskAction,
  setTargetDateAction,
} from "@/lib/actions/stages";
import type { HandoverView } from "@/lib/data/stages";

type Result = { ok: true } | { ok: false; message: string };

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
      return true;
    }
    toast.error(res.message);
    return false;
  }
  return { busy, run };
}

export interface StageRef {
  id: string;
  name: string;
  teamName: string;
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** The stage a task is in, with the team that owns it. */
export function StageBadge({ stage }: { stage: StageRef }) {
  return (
    <Badge variant="outline" className="hidden sm:inline-flex" title={`${stage.teamName} team`}>
      {stage.name}
    </Badge>
  );
}

/** Notes the previous team left, or why the next team sent it back. */
export function HandoverNotes({
  arrived,
  declined,
  stageName,
}: {
  arrived: HandoverView | null;
  declined: HandoverView | null;
  /** Names of stages by id. */
  stageName: (id: string) => string;
}) {
  if (!arrived && !declined) return null;
  const sentBack = declined ?? (arrived?.kind === "send_back" ? arrived : null);
  return (
    <Popover>
      <PopoverTrigger asChild>
        {sentBack ? (
          <button type="button" className="hidden sm:inline-flex">
            <Badge variant="warning">Sent back</Badge>
          </button>
        ) : (
          <Button variant="ghost" size="icon-sm" aria-label="Handover notes">
            <MessageSquareText className="text-muted-foreground" />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3 text-sm">
        {declined && (
          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground">
              {stageName(declined.toStageId)} sent it back
            </p>
            <p className="whitespace-pre-wrap text-xs text-muted-foreground">{declined.responseReason}</p>
          </div>
        )}
        {arrived && (
          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground">
              {arrived.kind === "send_back"
                ? `Sent back from ${stageName(arrived.fromStageId)}`
                : `Handed over from ${stageName(arrived.fromStageId)}`}
              {arrived.handedByName ? ` by ${arrived.handedByName}` : ""}
            </p>
            {arrived.note && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{arrived.note}</p>}
            {arrived.checklist.length > 0 && (
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {arrived.checklist.map((c, i) => (
                  <li key={i} className="flex gap-1.5">
                    <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" />
                    {c}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Assignee or lead hands a finished task to the next stage. */
export function HandOverDialog({
  projectId,
  taskId,
  taskTitle,
  nextStage,
}: {
  projectId: string;
  taskId: string;
  taskTitle: string;
  nextStage: StageRef;
}) {
  const { busy, run } = useRun();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [checklist, setChecklist] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const items = checklist.split("\n").map((l) => l.trim()).filter(Boolean);
    if (items.length > 10) {
      toast.error("Up to 10 checklist items.");
      return;
    }
    const ok = await run(
      () => handOverTaskAction(projectId, taskId, { note: note.trim() || undefined, checklist: items }),
      `Handed over to ${nextStage.name}. Their lead will accept it.`,
    );
    if (ok) {
      setOpen(false);
      setNote("");
      setChecklist("");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="outline">
          Hand over <ArrowRight />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Hand over to {nextStage.name}</DialogTitle>
          <DialogDescription>
            &ldquo;{taskTitle}&rdquo; goes to the {nextStage.teamName} team. Their lead accepts it, or sends it
            back with a reason.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="h-note">Note for the next team</Label>
            <Textarea
              id="h-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Where the files are, what's left open, anything they should know."
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="h-list">Checklist (one item per line, optional)</Label>
            <Textarea
              id="h-list"
              value={checklist}
              onChange={(e) => setChecklist(e.target.value)}
              rows={3}
              placeholder={"Design files linked\nEdge cases listed"}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              Hand over
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Shown while a handover waits; the sender or their lead can take it back. */
export function PendingHandover({
  projectId,
  handover,
  toStageName,
  canTakeBack,
}: {
  projectId: string;
  handover: HandoverView;
  toStageName: string;
  canTakeBack: boolean;
}) {
  const { busy, run } = useRun();
  return (
    <>
      <Badge variant="info" className="hidden sm:inline-flex">
        Waiting for {toStageName}
      </Badge>
      {canTakeBack && (
        <Button
          size="xs"
          variant="ghost"
          disabled={busy}
          onClick={() =>
            run(() => respondToHandoverAction(projectId, handover.id, { decision: "take_back" }), "Handover taken back.")
          }
        >
          {busy ? <Loader2 className="animate-spin" /> : <Undo2 />}
          Take back
        </Button>
      )}
    </>
  );
}

/** Lead sends a task back to an earlier stage with a reason. */
export function SendBackDialog({
  projectId,
  taskId,
  taskTitle,
  earlierStages,
}: {
  projectId: string;
  taskId: string;
  taskTitle: string;
  /** Earlier stages, nearest first. */
  earlierStages: StageRef[];
}) {
  const { busy, run } = useRun();
  const [open, setOpen] = useState(false);
  const [toStageId, setToStageId] = useState(earlierStages[0]?.id ?? "");
  const [reason, setReason] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      toast.error("Say why the work is going back.");
      return;
    }
    const to = earlierStages.find((s) => s.id === toStageId);
    const ok = await run(
      () => sendBackTaskAction(projectId, taskId, { toStageId, reason: reason.trim() }),
      `Sent back to ${to?.name ?? "the earlier stage"}.`,
    );
    if (ok) {
      setOpen(false);
      setReason("");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon-sm" variant="ghost" aria-label="Send back to an earlier stage">
          <CornerUpLeft className="text-muted-foreground" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send back</DialogTitle>
          <DialogDescription>
            &ldquo;{taskTitle}&rdquo; goes straight back to the earlier team, to whoever last worked on it there.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          {earlierStages.length > 1 && (
            <div className="space-y-1.5">
              <Label>Send it back to</Label>
              <Select value={toStageId} onValueChange={setToStageId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {earlierStages.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.teamName})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="sb-reason">Reason</Label>
            <Textarea
              id="sb-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="What needs fixing before it can move on."
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              Send back
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Lead of a code stage creates and links the task's GitHub issue. */
export function CreateIssueButton({ projectId, taskId }: { projectId: string; taskId: string }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="xs"
      variant="ghost"
      disabled={busy}
      title="Create a GitHub issue for this task and link it"
      onClick={async () => {
        setBusy(true);
        const res = await createIssueForTaskAction(projectId, taskId);
        setBusy(false);
        if (res.ok) {
          toast.success(`Created issue #${res.data.number} and linked it.`);
          startTransition(() => router.refresh());
        } else toast.error(res.message);
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Github />}
      Create issue
    </Button>
  );
}

export function LinkedIssue({
  slug,
  number,
  showCode = true,
}: {
  slug: string;
  number: number;
  /** People on the plain board see the number without a link to GitHub pages. */
  showCode?: boolean;
}) {
  if (!showCode) {
    return (
      <span className="hidden font-mono text-2xs text-muted-foreground sm:inline">#{number}</span>
    );
  }
  return (
    <Link
      href={`/app/${slug}/issues/${number}`}
      className="hidden font-mono text-2xs text-muted-foreground hover:text-foreground hover:underline sm:inline"
    >
      #{number}
    </Link>
  );
}

/** Overall target date. Admins and project managers set it; others see it. */
export function TargetDate({
  projectId,
  taskId,
  value,
  canEdit,
}: {
  projectId: string;
  taskId: string;
  value: string | null;
  canEdit: boolean;
}) {
  const { busy, run } = useRun();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(value ?? "");
  if (!canEdit && !value) return null;
  const label = value ? `Target ${formatDate(value)}` : "Target date";
  if (!canEdit) {
    return (
      <span className="hidden items-center gap-1 text-2xs text-muted-foreground sm:inline-flex">
        <CalendarClock className="h-3 w-3" />
        {label}
      </span>
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) setDate(value ?? "");
      }}
    >
      <PopoverTrigger asChild>
        <Button size="xs" variant="ghost" className="hidden text-muted-foreground sm:inline-flex">
          <CalendarClock />
          {value ? label : <span className="sr-only">{label}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor={`target-${taskId}`}>Overall target date</Label>
          <Input id={`target-${taskId}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <p className="text-2xs text-muted-foreground">When the whole task should be through every stage.</p>
        </div>
        <div className="flex justify-end gap-2">
          {value && (
            <Button
              size="xs"
              variant="ghost"
              disabled={busy}
              onClick={async () => {
                if (await run(() => setTargetDateAction(projectId, taskId, null), "Target date cleared.")) setOpen(false);
              }}
            >
              Clear
            </Button>
          )}
          <Button
            size="xs"
            disabled={busy || !date}
            onClick={async () => {
              if (await run(() => setTargetDateAction(projectId, taskId, date), "Target date set.")) setOpen(false);
            }}
          >
            {busy && <Loader2 className="animate-spin" />}
            Save
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export interface IncomingHandover {
  handover: HandoverView;
  taskTitle: string;
  fromStage: StageRef;
  toStage: StageRef;
}

/** Receiving leads: handovers waiting for them to accept or send back. */
export function HandoversToAccept({ projectId, items }: { projectId: string; items: IncomingHandover[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
        <Inbox className="h-4 w-4 text-clay" />
        Handovers to accept
        <span className="rounded bg-card px-1.5 font-mono text-[11px] font-normal tabular-nums text-muted-foreground ring-1 ring-inset ring-border">
          {items.length}
        </span>
        <span className="text-xs font-normal text-subtle">Work another team finished for your stage</span>
      </h2>
      <div className="list-surface shadow-xs">
        {items.map((item) => (
          <IncomingRow key={item.handover.id} projectId={projectId} item={item} />
        ))}
      </div>
    </section>
  );
}

function IncomingRow({ projectId, item }: { projectId: string; item: IncomingHandover }) {
  const { busy, run } = useRun();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const h = item.handover;
  return (
    <div className="space-y-2 px-3 py-3 md:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <a href={`#${h.taskId}`} className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-foreground hover:underline">
          {item.taskTitle}
        </a>
        <span className="text-2xs text-muted-foreground">
          {item.fromStage.name} <ArrowRight className="inline h-3 w-3" /> {item.toStage.name}
          {h.handedByName ? `, from ${h.handedByName}` : ""}
        </span>
        {!declining && (
          <>
            <Button
              size="xs"
              disabled={busy}
              onClick={() =>
                run(
                  () => respondToHandoverAction(projectId, h.id, { decision: "accept" }),
                  `Accepted. It's in ${item.toStage.name}'s Todo now.`,
                )
              }
            >
              {busy ? <Loader2 className="animate-spin" /> : <Check />}
              Accept
            </Button>
            <Button size="xs" variant="ghost" disabled={busy} onClick={() => setDeclining(true)}>
              Send back
            </Button>
          </>
        )}
      </div>
      {(h.note || h.checklist.length > 0) && (
        <div className="rounded-md bg-background/40 px-3 py-2 text-xs text-muted-foreground ring-1 ring-inset ring-border">
          {h.note && <p className="whitespace-pre-wrap">{h.note}</p>}
          {h.checklist.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {h.checklist.map((c, i) => (
                <li key={i} className="flex gap-1.5">
                  <Check className="mt-0.5 h-3 w-3 shrink-0 text-success" />
                  {c}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {declining && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reason.trim()) {
              toast.error("Say why you're sending it back.");
              return;
            }
            const ok = await run(
              () => respondToHandoverAction(projectId, h.id, { decision: "decline", reason: reason.trim() }),
              `Sent back to ${item.fromStage.name}.`,
            );
            if (ok) setDeclining(false);
          }}
        >
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why it's going back"
            maxLength={500}
            className="h-8 min-w-48 flex-1 text-sm"
            autoFocus
          />
          <Button type="submit" size="xs" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            Send back
          </Button>
          <Button type="button" size="xs" variant="ghost" onClick={() => setDeclining(false)}>
            Cancel
          </Button>
        </form>
      )}
    </div>
  );
}
