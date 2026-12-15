"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, Loader2, Lock, Plus, Trash2, UserPlus, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { initials } from "@/lib/format";
import type {
  PersonRef,
  TeamSummary,
  WorkspaceDetail,
  WorkspaceRole,
} from "@/lib/data/workspace";
import {
  addTeamMemberAction,
  addWorkspacePersonAction,
  createTeamAction,
  deleteTeamAction,
  linkTeamProjectAction,
  removeTeamMemberAction,
  removeWorkspacePersonAction,
  setConnectExceptionAction,
  setWorkspaceRoleAction,
  unlinkTeamProjectAction,
  updateTeamAction,
  updateWorkspaceAction,
} from "@/lib/actions/workspace";

type Result = { ok: true } | { ok: false; message: string; error?: string };

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  admin: "Admin",
  project_manager: "Project manager",
  member: "Member",
  viewer: "Viewer",
};

const ROLE_HELP: Record<WorkspaceRole, string> = {
  admin: "Manages people, teams and settings across the workspace.",
  project_manager: "Sees every project and team, and can connect projects.",
  member: "Works on the projects and teams they belong to.",
  viewer: "Can read, but can't change anything.",
};

function useRun() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  async function run(fn: () => Promise<Result>, success?: string) {
    const res = await fn();
    if (res.ok) {
      if (success) toast.success(success);
      startTransition(() => router.refresh());
      return true;
    }
    toast.error(res.message);
    return false;
  }
  return { run, pending };
}

function Person({ person, size = "sm" }: { person: PersonRef; size?: "sm" | "xs" }) {
  const box = size === "sm" ? "h-7 w-7" : "h-5 w-5";
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar className={box}>
        {person.avatarUrl && <AvatarImage src={person.avatarUrl} alt="" />}
        <AvatarFallback className="text-[10px]">{initials(person.name)}</AvatarFallback>
      </Avatar>
      <span className="truncate">{person.name}</span>
    </span>
  );
}

function Section({
  title,
  description,
  children,
  action,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function WorkspacePanel({
  detail,
  userId,
  canConnectProjects,
}: {
  detail: WorkspaceDetail;
  userId: string;
  canConnectProjects: boolean;
}) {
  const isAdmin = detail.myRole === "admin";
  const showSetup = isAdmin && !detail.workspace.setup_completed_at;

  return (
    <div className="space-y-6">
      {showSetup && <SetupChecklist detail={detail} />}
      {isAdmin && <GeneralSettings detail={detail} />}
      <PeopleSection detail={detail} userId={userId} />
      <TeamsSection detail={detail} userId={userId} />
      {canConnectProjects && (
        <div className="flex justify-end">
          <Button asChild size="sm" variant="outline">
            <Link href={`/app/new?w=${detail.workspace.id}`}>
              <Plus />
              Connect a project to this workspace
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Setup checklist (skippable)
// ---------------------------------------------------------------------------

function SetupChecklist({ detail }: { detail: WorkspaceDetail }) {
  const { run, pending } = useRun();
  const steps = [
    { label: "Add the people who work with you", done: detail.people.length > 1 },
    { label: "Give each person a role", done: detail.people.some((p) => p.role !== "admin") },
    { label: "Create a team and choose its lead", done: detail.teams.some((t) => t.lead) },
    { label: "Link the team to the projects it works on", done: detail.teams.some((t) => t.projects.length > 0) },
  ];
  const finish = () =>
    run(() => updateWorkspaceAction(detail.workspace.id, { setupCompleted: true }), "Setup closed");

  return (
    <Section
      title="Set up your workspace"
      description="A few steps to get your teams going. You can skip this and come back to any part later."
    >
      <ul className="space-y-2">
        {steps.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-sm">
            <span
              className={
                s.done
                  ? "flex h-4 w-4 items-center justify-center rounded-full bg-success/15 text-success"
                  : "h-4 w-4 rounded-full border border-border-strong"
              }
            >
              {s.done && <Check className="h-3 w-3" />}
            </span>
            <span className={s.done ? "text-muted-foreground line-through" : "text-foreground"}>
              {s.label}
            </span>
          </li>
        ))}
      </ul>
      {!detail.onTeamPlan && (
        <p className="mt-3 text-xs text-muted-foreground">
          Adding people and teams needs a project on the Team plan.
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <Button size="sm" onClick={finish} disabled={pending}>
          {steps.every((s) => s.done) ? "Mark setup done" : "Skip for now"}
        </Button>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// General settings
// ---------------------------------------------------------------------------

function GeneralSettings({ detail }: { detail: WorkspaceDetail }) {
  const { run, pending } = useRun();
  const [name, setName] = useState(detail.workspace.name);
  const id = detail.workspace.id;

  return (
    <Section title="General">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => updateWorkspaceAction(id, { name }), "Name saved");
        }}
      >
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-8 w-full text-xs sm:w-72"
          aria-label="Workspace name"
        />
        <Button size="sm" type="submit" disabled={pending || name.trim() === detail.workspace.name}>
          Save name
        </Button>
      </form>

      <div className="mt-5 space-y-3">
        <p className="text-xs font-medium text-foreground">Who can connect new projects</p>
        <p className="text-xs text-muted-foreground">
          Admins can always connect projects. You can also allow a single person in the list below.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={detail.workspace.pms_can_connect}
            onCheckedChange={(v) => run(() => updateWorkspaceAction(id, { pmsCanConnect: v === true }))}
          />
          Project managers
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={detail.workspace.leads_can_connect}
            onCheckedChange={(v) => run(() => updateWorkspaceAction(id, { leadsCanConnect: v === true }))}
          />
          Team leads
        </label>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

function PeopleSection({ detail, userId }: { detail: WorkspaceDetail; userId: string }) {
  const { run, pending } = useRun();
  const isAdmin = detail.myRole === "admin";
  const id = detail.workspace.id;
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("member");
  const [adding, setAdding] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setAdding(true);
    const ok = await run(() => addWorkspacePersonAction(id, { email: email.trim(), role }), "Person added");
    setAdding(false);
    if (ok) setEmail("");
  }

  return (
    <Section
      title="People"
      description={`${detail.people.length} ${detail.people.length === 1 ? "person" : "people"} in this workspace.`}
    >
      {isAdmin &&
        (detail.onTeamPlan ? (
          <form onSubmit={add} className="mb-4 flex flex-wrap items-center gap-2">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teammate@company.com"
              className="h-8 w-full text-xs sm:w-64"
              aria-label="E-mail address"
            />
            <RoleSelect value={role} onChange={setRole} />
            <Button size="sm" type="submit" disabled={adding || !email.trim()}>
              {adding ? <Loader2 className="animate-spin" /> : <UserPlus />}
              Add
            </Button>
          </form>
        ) : (
          <TeamPlanNote text="Adding people to a workspace needs a project on the Team plan." />
        ))}

      <ul className="divide-y divide-border">
        {detail.people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <Person person={p} />
              {p.email && <p className="ml-9 truncate text-xs text-muted-foreground">{p.email}</p>}
            </div>
            {isAdmin ? (
              <>
                <RoleSelect
                  value={p.role}
                  onChange={(next) =>
                    run(() => setWorkspaceRoleAction(id, p.id, next), "Role changed")
                  }
                />
                <Select
                  value={p.canConnectProjects === null ? "default" : p.canConnectProjects ? "yes" : "no"}
                  onValueChange={(v) =>
                    run(() =>
                      setConnectExceptionAction(id, p.id, v === "default" ? null : v === "yes"),
                    )
                  }
                >
                  <SelectTrigger className="h-8 w-44 text-xs" aria-label="Can connect projects">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Connect projects: by role</SelectItem>
                    <SelectItem value="yes">Connect projects: allowed</SelectItem>
                    <SelectItem value="no">Connect projects: not allowed</SelectItem>
                  </SelectContent>
                </Select>
                {p.id !== userId && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove ${p.name}`}
                    disabled={pending}
                    onClick={() => run(() => removeWorkspacePersonAction(id, p.id), "Removed")}
                  >
                    <X />
                  </Button>
                )}
              </>
            ) : (
              <Badge variant="muted" title={ROLE_HELP[p.role]}>
                {ROLE_LABELS[p.role]}
              </Badge>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function RoleSelect({
  value,
  onChange,
}: {
  value: WorkspaceRole;
  onChange: (role: WorkspaceRole) => void;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as WorkspaceRole)}>
      <SelectTrigger className="h-8 w-40 text-xs" aria-label="Role">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(ROLE_LABELS) as WorkspaceRole[]).map((r) => (
          <SelectItem key={r} value={r}>
            {ROLE_LABELS[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TeamPlanNote({ text }: { text: string }) {
  return (
    <div className="mb-4 flex items-start gap-3 rounded-md border border-clay-soft/40 bg-clay/[0.05] p-3">
      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-clay" />
      <div className="text-xs">
        <p className="font-medium text-foreground">{text}</p>
        <p className="mt-0.5 text-muted-foreground">
          You can move a project to the Team plan in its settings.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------

function TeamsSection({ detail, userId }: { detail: WorkspaceDetail; userId: string }) {
  const { run, pending } = useRun();
  const isAdmin = detail.myRole === "admin";
  const [name, setName] = useState("");
  const [leadId, setLeadId] = useState<string>("none");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const ok = await run(
      async () => {
        const res = await createTeamAction(detail.workspace.id, {
          name: name.trim(),
          leadId: leadId === "none" ? null : leadId,
        });
        return res.ok ? { ok: true } : res;
      },
      "Team created",
    );
    if (ok) {
      setName("");
      setLeadId("none");
    }
  }

  return (
    <Section
      title="Teams"
      description="Each team has one lead, its developers, and the projects it works on."
    >
      {isAdmin &&
        (detail.onTeamPlan ? (
          <form onSubmit={create} className="mb-4 flex flex-wrap items-center gap-2">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Team name, for example Design"
              className="h-8 w-full text-xs sm:w-56"
              aria-label="Team name"
            />
            <PersonSelect
              people={detail.people.filter((p) => p.role !== "viewer")}
              value={leadId}
              onChange={setLeadId}
              placeholder="Lead (optional)"
              noneLabel="No lead yet"
            />
            <Button size="sm" type="submit" disabled={pending || !name.trim()}>
              <Plus />
              Create team
            </Button>
          </form>
        ) : (
          <TeamPlanNote text="Teams are part of the Team plan." />
        ))}

      {detail.teams.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No teams yet.</p>
      ) : (
        <div className="space-y-4">
          {detail.teams.map((t) => (
            <TeamCard
              key={t.id}
              team={t}
              detail={detail}
              canLead={isAdmin || t.lead?.id === userId}
              isAdmin={isAdmin}
            />
          ))}
        </div>
      )}
    </Section>
  );
}

function PersonSelect({
  people,
  value,
  onChange,
  placeholder,
  noneLabel,
}: {
  people: PersonRef[];
  value: string;
  onChange: (id: string) => void;
  placeholder: string;
  noneLabel?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-44 text-xs" aria-label={placeholder}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {noneLabel && <SelectItem value="none">{noneLabel}</SelectItem>}
        {people.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TeamCard({
  team,
  detail,
  canLead,
  isAdmin,
}: {
  team: TeamSummary;
  detail: WorkspaceDetail;
  canLead: boolean;
  isAdmin: boolean;
}) {
  const { run, pending } = useRun();
  const [wip, setWip] = useState(String(team.wipLimit));
  const onTeam = new Set([team.lead?.id, ...team.developers.map((d) => d.id)]);
  const candidates = detail.people.filter((p) => p.role !== "viewer" && !onTeam.has(p.id));
  const linked = new Set(team.projects.map((p) => p.id));
  const linkable = detail.projects.filter((p) => p.plan === "team" && !linked.has(p.id));

  return (
    <div className="rounded-md border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          <Link
            href={`/app/workspace/teams/${team.id}`}
            className="text-sm font-semibold text-foreground hover:underline"
          >
            {team.name}
          </Link>
          {!team.worksInCode && <Badge variant="outline">No code</Badge>}
        </div>
        {isAdmin && (
          <Button
            size="xs"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (confirm(`Delete the ${team.name} team? Its tasks stay, without a team.`)) {
                run(() => deleteTeamAction(team.id), "Team deleted");
              }
            }}
          >
            <Trash2 />
            Delete
          </Button>
        )}
      </div>

      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Lead</dt>
          <dd className="mt-1">
            {isAdmin ? (
              <PersonSelect
                people={detail.people.filter((p) => p.role !== "viewer")}
                value={team.lead?.id ?? "none"}
                onChange={(v) => {
                  if (v !== "none") run(() => addTeamMemberAction(team.id, v, "lead"), "Lead changed");
                }}
                placeholder="Choose a lead"
                noneLabel={team.lead ? undefined : "No lead yet"}
              />
            ) : team.lead ? (
              <Person person={team.lead} />
            ) : (
              <span className="text-muted-foreground">No lead yet</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Reports to</dt>
          <dd className="mt-1">
            {isAdmin ? (
              <PersonSelect
                people={detail.people.filter((p) => p.role === "admin" || p.role === "project_manager")}
                value={team.reportsTo?.id ?? "none"}
                onChange={(v) =>
                  run(() => updateTeamAction(team.id, { reportsToId: v === "none" ? null : v }), "Saved")
                }
                placeholder="Reports to"
                noneLabel="Nobody yet"
              />
            ) : team.reportsTo ? (
              <Person person={team.reportsTo} />
            ) : (
              <span className="text-muted-foreground">Nobody yet</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Work in progress limit per person</dt>
          <dd className="mt-1 flex items-center gap-2">
            {canLead ? (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const n = Number(wip);
                  if (!Number.isInteger(n) || n < 1 || n > 20) {
                    toast.error("Choose a number from 1 to 20.");
                    return;
                  }
                  run(() => updateTeamAction(team.id, { wipLimit: n }), "Limit saved");
                }}
              >
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={wip}
                  onChange={(e) => setWip(e.target.value)}
                  className="h-8 w-20 text-xs"
                  aria-label="Work in progress limit"
                />
                <Button size="xs" type="submit" variant="outline" disabled={pending || wip === String(team.wipLimit)}>
                  Save
                </Button>
              </form>
            ) : (
              <span>{team.wipLimit} tasks</span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Works in code</dt>
          <dd className="mt-1">
            {canLead ? (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={team.worksInCode}
                  onCheckedChange={(v) =>
                    run(() => updateTeamAction(team.id, { worksInCode: v === true }), "Saved")
                  }
                />
                Show GitHub pages to this team
              </label>
            ) : (
              <span>{team.worksInCode ? "Yes" : "No"}</span>
            )}
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        <p className="text-xs text-muted-foreground">Developers</p>
        <ul className="mt-1.5 flex flex-wrap gap-2">
          {team.developers.length === 0 && <li className="text-sm text-muted-foreground">None yet</li>}
          {team.developers.map((d) => (
            <li
              key={d.id}
              className="flex items-center gap-1 rounded-full border border-border py-0.5 pl-1 pr-1.5 text-xs"
            >
              <Person person={d} size="xs" />
              {canLead && (
                <button
                  type="button"
                  aria-label={`Remove ${d.name} from ${team.name}`}
                  className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                  onClick={() => run(() => removeTeamMemberAction(team.id, d.id), "Removed")}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {canLead && candidates.length > 0 && (
          <div className="mt-2">
            <PersonSelect
              people={candidates}
              value=""
              onChange={(v) => run(() => addTeamMemberAction(team.id, v, "developer"), "Developer added")}
              placeholder="Add a developer"
            />
          </div>
        )}
      </div>

      <div className="mt-4">
        <p className="text-xs text-muted-foreground">Projects</p>
        <ul className="mt-1.5 flex flex-wrap gap-2">
          {team.projects.length === 0 && <li className="text-sm text-muted-foreground">None yet</li>}
          {team.projects.map((p) => (
            <li key={p.id} className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
              <Link href={`/app/${p.slug}/tasks`} className="hover:underline">
                {p.name}
              </Link>
              {isAdmin && (
                <button
                  type="button"
                  aria-label={`Unlink ${p.name}`}
                  className="rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                  onClick={() => run(() => unlinkTeamProjectAction(team.id, p.id), "Unlinked")}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {isAdmin && linkable.length > 0 && (
          <div className="mt-2">
            <Select value="" onValueChange={(v) => run(() => linkTeamProjectAction(team.id, v), "Project linked")}>
              <SelectTrigger className="h-8 w-44 text-xs" aria-label="Link a project">
                <SelectValue placeholder="Link a project" />
              </SelectTrigger>
              <SelectContent>
                {linkable.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
    </div>
  );
}
