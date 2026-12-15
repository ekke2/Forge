"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createStageAction,
  deleteStageAction,
  moveStageAction,
  updateStageAction,
} from "@/lib/actions/stages";
import type { ProjectStage } from "@/lib/data/stages";

type Result = { ok: true } | { ok: false; message: string };

const SUGGESTED = ["Design", "Development", "QA", "Release"];

/**
 * The project's stages in order, each owned by a team. Admins and project
 * managers change them; everyone else sees the flow.
 */
export function StagesPanel({
  projectId,
  stages,
  teams,
  canManage,
}: {
  projectId: string;
  stages: ProjectStage[];
  /** Teams linked to this project. */
  teams: { id: string; name: string }[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [teamId, setTeamId] = useState("");

  async function run(key: string, fn: () => Promise<Result>, success?: string) {
    setBusy(key);
    const res = await fn();
    setBusy(null);
    if (res.ok) {
      if (success) toast.success(success);
      startTransition(() => router.refresh());
      return true;
    }
    toast.error(res.message);
    return false;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !teamId) {
      toast.error("Give the stage a name and pick a team.");
      return;
    }
    const ok = await run("add", () => createStageAction(projectId, { name: name.trim(), teamId }), "Stage added");
    if (ok) {
      setName("");
      setTeamId("");
    }
  }

  const nextSuggestion = SUGGESTED.find((s) => !stages.some((st) => st.name.toLowerCase() === s.toLowerCase()));

  return (
    <div className="space-y-5 rounded-lg border border-border bg-card p-5 shadow-xs md:p-6">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Stages</h2>
        <p className="text-xs text-muted-foreground">
          The order work moves through this project, for example Design, Development, QA and Release. Each
          stage belongs to one team. When a team finishes its part, it hands the task to the next stage, and
          that team&apos;s lead accepts it.
        </p>
      </div>

      {stages.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
          No stages yet. Tasks stay with the team they&apos;re created for until you add stages.
        </p>
      ) : (
        <ol className="divide-y divide-border overflow-hidden rounded-md border border-border bg-background/40">
          {stages.map((s, i) => (
            <StageRow
              key={s.id}
              stage={s}
              index={i}
              last={i === stages.length - 1}
              teams={teams}
              canManage={canManage}
              busy={busy}
              onRun={run}
              projectId={projectId}
            />
          ))}
        </ol>
      )}

      {canManage &&
        (teams.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Link a team to this project in your workspace settings before adding stages.
          </p>
        ) : (
          <form onSubmit={add} className="flex flex-wrap items-center gap-2">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={nextSuggestion ? `Stage name, e.g. ${nextSuggestion}` : "Stage name"}
              maxLength={40}
              className="h-8 w-48 text-sm"
            />
            <Select value={teamId} onValueChange={setTeamId}>
              <SelectTrigger className="h-8 w-44 text-sm">
                <SelectValue placeholder="Team" />
              </SelectTrigger>
              <SelectContent>
                {teams.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" size="sm" variant="outline" disabled={busy === "add"}>
              {busy === "add" ? <Loader2 className="animate-spin" /> : <Plus />}
              Add stage
            </Button>
          </form>
        ))}
    </div>
  );
}

function StageRow({
  stage,
  index,
  last,
  teams,
  canManage,
  busy,
  onRun,
  projectId,
}: {
  stage: ProjectStage;
  index: number;
  last: boolean;
  teams: { id: string; name: string }[];
  canManage: boolean;
  busy: string | null;
  onRun: (key: string, fn: () => Promise<Result>, success?: string) => Promise<boolean>;
  projectId: string;
}) {
  const [name, setName] = useState(stage.name);
  const dirty = name.trim() !== stage.name;

  return (
    <li className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
      <span className="w-5 font-mono text-2xs tabular-nums text-muted-foreground">{index + 1}</span>
      {canManage ? (
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            if (dirty && name.trim()) {
              void onRun(`name-${stage.id}`, () => updateStageAction(projectId, stage.id, { name: name.trim() }), "Stage renamed");
            } else setName(stage.name);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          maxLength={40}
          className="h-7 w-40 text-sm"
          aria-label="Stage name"
        />
      ) : (
        <span className="font-medium text-foreground">{stage.name}</span>
      )}
      {canManage ? (
        <Select
          value={stage.teamId}
          onValueChange={(v) =>
            void onRun(`team-${stage.id}`, () => updateStageAction(projectId, stage.id, { teamId: v }), "Team changed")
          }
        >
          <SelectTrigger className="h-7 w-40 text-xs" aria-label="Team">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {!teams.some((t) => t.id === stage.teamId) && (
              <SelectItem value={stage.teamId}>{stage.teamName}</SelectItem>
            )}
            {teams.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <span className="text-xs text-muted-foreground">{stage.teamName}</span>
      )}
      {!stage.worksInCode && <Badge variant="muted">No GitHub</Badge>}
      {last && <Badge variant="outline">Last stage</Badge>}
      {canManage && (
        <div className="ml-auto flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Move up"
            disabled={index === 0 || !!busy}
            onClick={() => void onRun(`move-${stage.id}`, () => moveStageAction(projectId, stage.id, "up"))}
          >
            <ArrowUp className="text-muted-foreground" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Move down"
            disabled={last || !!busy}
            onClick={() => void onRun(`move-${stage.id}`, () => moveStageAction(projectId, stage.id, "down"))}
          >
            <ArrowDown className="text-muted-foreground" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Remove stage"
            disabled={!!busy}
            onClick={() => {
              if (!window.confirm(`Remove the ${stage.name} stage? This only works while no tasks use it.`)) return;
              void onRun(`del-${stage.id}`, () => deleteStageAction(projectId, stage.id), "Stage removed");
            }}
          >
            <Trash2 className="text-muted-foreground" />
          </Button>
        </div>
      )}
    </li>
  );
}
