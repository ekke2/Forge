"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Flag, Loader2, Target } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { shortDate } from "@/lib/format";
import { ExpectationStatusBadge } from "@/components/workspace/team-workload";
import type { ExpectationView } from "@/lib/data/workspace";
import {
  acknowledgeExpectationAction,
  extendExpectationAction,
  flagConcernAction,
  requestExtensionAction,
  setExpectationAction,
  signOffExpectationAction,
  tickConditionAction,
  waiveExpectationAction,
} from "@/lib/actions/expectations";

type Result = { ok: true } | { ok: false; message: string };
type Mode = null | "concern" | "ask" | "extend" | "waive";

function today() {
  return new Date().toISOString().slice(0, 10);
}

/** One task's expectation: what's due, its conditions, and the actions each role has. */
export function ExpectationDialog({
  projectId,
  task,
  expectation,
  canLead,
  currentUserId,
}: {
  projectId: string;
  /** For a GitHub issue, id is the issue's workflow id and kind is "issue". */
  task: { id: string; title: string; status: string; assigneeId: string | null; kind?: "task" | "issue" };
  expectation: ExpectationView | null;
  canLead: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();
  const [mode, setMode] = useState<Mode>(null);
  const [date, setDate] = useState("");
  const [text, setText] = useState("");

  const x = expectation;
  const isAssignee = !!x && x.assignee_id === currentUserId;
  const closed = x?.status === "met" || x?.status === "waived";
  const allTicked = !!x && x.conditions.every((c) => c.ticked_at);
  const canTick = !!x && !closed && (isAssignee || canLead);

  async function run(fn: () => Promise<Result>, success: string) {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.ok) {
      toast.success(success);
      setMode(null);
      setDate("");
      setText("");
      startTransition(() => router.refresh());
    } else toast.error(res.message);
  }

  if (!x && !canLead) return null;

  const trigger = x ? (
    <button type="button" className="shrink-0" aria-label={`Expectation for ${task.title}`}>
      <ExpectationStatusBadge
        status={x.status}
        done={!!x.done_at}
        acknowledged={!!x.acknowledged_at}
        dueDate={x.due_date}
      />
    </button>
  ) : (
    <Button size="xs" variant="ghost" className="shrink-0 text-muted-foreground">
      <Target />
      Set expectation
    </Button>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setMode(null);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Expectation</DialogTitle>
          <DialogDescription>{task.title}</DialogDescription>
        </DialogHeader>

        {!x ? (
          <NewExpectationForm
            busy={busy}
            onSubmit={(dueDate, conditions) =>
              run(
                () =>
                  setExpectationAction(
                    task.kind === "issue"
                      ? { issueWorkflowId: task.id, projectId, dueDate, conditions }
                      : { taskId: task.id, projectId, dueDate, conditions },
                  ),
                "Expectation set",
              )
            }
          />
        ) : (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs text-muted-foreground">Due</dt>
                <dd className="mt-0.5 font-medium">{shortDate(x.due_date)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Status</dt>
                <dd className="mt-0.5">
                  <ExpectationStatusBadge
                    status={x.status}
                    done={!!x.done_at}
                    acknowledged={!!x.acknowledged_at}
                    dueDate={x.due_date}
                  />
                </dd>
              </div>
              {x.extension_count > 0 && (
                <div className="col-span-2 text-xs text-muted-foreground">
                  First due {shortDate(x.original_due_date)}. Date moved {x.extension_count}{" "}
                  {x.extension_count === 1 ? "time" : "times"}
                  {x.extended_late ? ", at least once after it was due" : ""}.
                  {x.last_extension_reason && ` Last reason: ${x.last_extension_reason}`}
                </div>
              )}
            </dl>

            {x.conditions.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground">Conditions</p>
                <ul className="mt-1.5 space-y-1.5">
                  {x.conditions.map((c) => (
                    <li key={c.id}>
                      <label className="flex items-start gap-2">
                        <Checkbox
                          className="mt-0.5"
                          checked={!!c.ticked_at}
                          disabled={!canTick || busy}
                          onCheckedChange={(v) =>
                            run(() => tickConditionAction(c.id, v === true), v ? "Ticked" : "Unticked")
                          }
                        />
                        <span className={c.ticked_at ? "text-muted-foreground line-through" : ""}>{c.body}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {x.concern && (
              <div className="rounded-md border border-border bg-surface p-3 text-xs">
                <p className="flex items-center gap-1.5 font-medium text-foreground">
                  <Flag className="h-3.5 w-3.5" /> Concern from the assignee
                </p>
                <p className="mt-1 text-muted-foreground">{x.concern}</p>
              </div>
            )}

            {x.extension_requested_date && !closed && (
              <div className="rounded-md border border-border bg-surface p-3 text-xs">
                <p className="font-medium text-foreground">
                  More time asked for: {shortDate(x.extension_requested_date)}
                </p>
                {x.extension_request_reason && (
                  <p className="mt-1 text-muted-foreground">{x.extension_request_reason}</p>
                )}
                {canLead && (
                  <Button
                    size="xs"
                    className="mt-2"
                    disabled={busy}
                    onClick={() =>
                      run(
                        () =>
                          extendExpectationAction(x.id, {
                            date: x.extension_requested_date!,
                            reason: x.extension_request_reason || "Asked for by the assignee",
                          }),
                        "New date set",
                      )
                    }
                  >
                    Accept the new date
                  </Button>
                )}
              </div>
            )}

            {x.status === "waived" && x.waived_reason && (
              <p className="text-xs text-muted-foreground">Waived: {x.waived_reason}</p>
            )}

            {!closed && mode === null && (
              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                {isAssignee && !x.acknowledged_at && (
                  <Button size="sm" disabled={busy} onClick={() => run(() => acknowledgeExpectationAction(x.id), "Acknowledged")}>
                    Acknowledge
                  </Button>
                )}
                {isAssignee && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => { setText(x.concern ?? ""); setMode("concern"); }}>
                      {x.concern ? "Change concern" : "Flag a concern"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setMode("ask")}>
                      Ask for more time
                    </Button>
                  </>
                )}
                {canLead && (
                  <>
                    <Button
                      size="sm"
                      disabled={busy || task.status !== "done" || !allTicked}
                      title={
                        task.status !== "done"
                          ? "This needs to be done first."
                          : !allTicked
                            ? "Every condition needs to be ticked first."
                            : undefined
                      }
                      onClick={() => run(() => signOffExpectationAction(x.id), "Signed off")}
                    >
                      Sign off
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setMode("extend")}>
                      Move the date
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setMode("waive")}>
                      Waive
                    </Button>
                  </>
                )}
              </div>
            )}

            {mode && (
              <form
                className="space-y-3 border-t border-border pt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (mode === "concern") run(() => flagConcernAction(x.id, text), text.trim() ? "Concern saved" : "Concern cleared");
                  if (mode === "ask") run(() => requestExtensionAction(x.id, { date, reason: text }), "Request sent");
                  if (mode === "extend") run(() => extendExpectationAction(x.id, { date, reason: text }), "New date set");
                  if (mode === "waive") run(() => waiveExpectationAction(x.id, text), "Expectation waived");
                }}
              >
                {(mode === "ask" || mode === "extend") && (
                  <div className="space-y-1.5">
                    <Label htmlFor="x-date">New date</Label>
                    <Input id="x-date" type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} required />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="x-text">
                    {mode === "concern" ? "What worries you about this?" : "Reason"}
                  </Label>
                  <Textarea id="x-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} required={mode !== "concern"} />
                </div>
                <div className="flex gap-2">
                  <Button size="sm" type="submit" disabled={busy}>
                    {busy && <Loader2 className="animate-spin" />}
                    Save
                  </Button>
                  <Button size="sm" type="button" variant="ghost" onClick={() => setMode(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Due date plus up to five conditions, one per line. */
export function NewExpectationForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (dueDate: string, conditions: string[]) => void;
}) {
  const [dueDate, setDueDate] = useState("");
  const [conditions, setConditions] = useState("");
  const lines = conditions.split("\n").map((l) => l.trim()).filter(Boolean);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (lines.length > 5) {
          toast.error("Up to 5 conditions.");
          return;
        }
        onSubmit(dueDate, lines);
      }}
    >
      <ExpectationFields
        dueDate={dueDate}
        onDueDate={setDueDate}
        conditions={conditions}
        onConditions={setConditions}
      />
      <Button size="sm" type="submit" disabled={busy || !dueDate}>
        {busy && <Loader2 className="animate-spin" />}
        Set expectation
      </Button>
    </form>
  );
}

export function ExpectationFields({
  dueDate,
  onDueDate,
  conditions,
  onConditions,
}: {
  dueDate: string;
  onDueDate: (v: string) => void;
  conditions: string;
  onConditions: (v: string) => void;
}) {
  const count = conditions.split("\n").map((l) => l.trim()).filter(Boolean).length;
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="x-due">Due date</Label>
        <Input id="x-due" type="date" min={today()} value={dueDate} onChange={(e) => onDueDate(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="x-conditions">Conditions (optional, one per line, up to 5)</Label>
        <Textarea
          id="x-conditions"
          rows={3}
          value={conditions}
          onChange={(e) => onConditions(e.target.value)}
          placeholder={"Tests pass\nReviewed by a second developer"}
        />
        {count > 5 && <p className="text-xs text-destructive">Up to 5 conditions.</p>}
        <p className="text-xs text-muted-foreground">
          With conditions, the lead signs off once they are all ticked. Without them, finishing the task is enough.
        </p>
      </div>
    </>
  );
}
