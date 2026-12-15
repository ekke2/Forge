import Link from "next/link";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { initials, shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TeamWorkload } from "@/lib/data/workspace";

/** Read-only team view: who carries what, and which expectations are open. */
export function TeamWorkloadPanel({ workload }: { workload: TeamWorkload }) {
  const { team, rows, expectations, unassigned, openToPickUp } = workload;
  const overdue = expectations.filter((x) => x.status === "overdue").length;
  const awaitingAck = expectations.filter((x) => !x.acknowledged).length;
  const awaitingSignOff = expectations.filter((x) => x.done).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Open expectations" value={expectations.length} />
        <Stat label="Overdue" value={overdue} tone={overdue ? "danger" : undefined} />
        <Stat label="Waiting for acknowledgement" value={awaitingAck} />
        <Stat label="Done, waiting for sign-off" value={awaitingSignOff} />
      </div>

      <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
        <h2 className="text-sm font-semibold text-foreground">Workload</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Unfinished tasks and issues per person, against the team&apos;s limit of {team.wipLimit}. Nobody can
          pick up more work once they reach it.
          {unassigned > 0 && ` ${unassigned} unfinished ${unassigned === 1 ? "item has" : "items have"} nobody assigned`}
          {unassigned > 0 && (openToPickUp > 0 ? `, ${openToPickUp} of them open to pick up.` : ".")}
        </p>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nobody on this team yet.</p>
        ) : (
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="pb-2 font-medium">Person</th>
                <th className="pb-2 font-medium">Unfinished</th>
                <th className="pb-2 font-medium">In progress</th>
                <th className="pb-2 font-medium">Overdue</th>
                <th className="pb-2 font-medium">Not acknowledged</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-2">
                    <span className="flex items-center gap-2">
                      <Avatar className="h-6 w-6">
                        {r.avatarUrl && <AvatarImage src={r.avatarUrl} alt="" />}
                        <AvatarFallback className="text-[10px]">{initials(r.name)}</AvatarFallback>
                      </Avatar>
                      {r.name}
                      {r.role === "lead" && <Badge variant="muted">Lead</Badge>}
                    </span>
                  </td>
                  <td className={cn("py-2", r.open > team.wipLimit && "font-medium text-destructive")}>
                    {r.open} / {team.wipLimit}
                  </td>
                  <td className="py-2">{r.inProgress}</td>
                  <td className={cn("py-2", r.overdue > 0 && "font-medium text-destructive")}>{r.overdue}</td>
                  <td className="py-2">{r.awaitingAck}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
        <h2 className="text-sm font-semibold text-foreground">Open expectations</h2>
        {expectations.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No open expectations.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {expectations.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                <Link
                  href={`/app/${x.projectSlug}${x.href}`}
                  className="min-w-0 flex-1 truncate font-medium text-foreground hover:underline"
                >
                  {x.taskTitle}
                </Link>
                <span className="text-xs text-muted-foreground">{x.assignee?.name ?? "Nobody assigned"}</span>
                <ExpectationStatusBadge
                  status={x.status}
                  done={x.done}
                  acknowledged={x.acknowledged}
                  dueDate={x.dueDate}
                />
                {x.conditionsTotal > 0 && (
                  <Badge variant="outline">
                    {x.conditionsTicked}/{x.conditionsTotal} conditions
                  </Badge>
                )}
                {x.extensionRequestedDate && (
                  <Badge variant="info">More time asked: {shortDate(x.extensionRequestedDate)}</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "danger" }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4 shadow-xs">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold", tone === "danger" ? "text-destructive" : "text-foreground")}>
        {value}
      </p>
    </div>
  );
}

export function ExpectationStatusBadge({
  status,
  done,
  acknowledged,
  dueDate,
}: {
  status: "open" | "overdue" | "met" | "waived";
  done: boolean;
  acknowledged: boolean;
  dueDate: string;
}) {
  if (status === "met") return <Badge variant="success">Met</Badge>;
  if (status === "waived") return <Badge variant="muted">Waived</Badge>;
  if (status === "overdue") return <Badge variant="clay">Overdue since {shortDate(dueDate)}</Badge>;
  if (done) return <Badge variant="info">Done, needs sign-off</Badge>;
  if (!acknowledged) return <Badge variant="warning">Due {shortDate(dueDate)}, not acknowledged</Badge>;
  return <Badge variant="outline">Due {shortDate(dueDate)}</Badge>;
}
