"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Github,
  Lock,
  GitBranch,
  Check,
  Loader2,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { relativeTime } from "@/lib/format";
import { createProjectAction } from "@/lib/actions/projects";
import { updateProfileAction } from "@/lib/actions/profile";

interface Repo {
  github_id: number;
  full_name: string;
  owner: string;
  name: string;
  description: string | null;
  private: boolean;
  default_branch: string;
  updated_at: string;
  language: string | null;
}

type Phase = "connect" | "choose" | "creating" | "error";

export interface WorkspaceOption {
  id: string;
  name: string;
}

export function ConnectWizard({
  githubLogin,
  allowCancel = false,
  workspaces = [],
  defaultWorkspaceId = null,
}: {
  githubLogin: string | null;
  allowCancel?: boolean;
  /** Workspaces this person may add projects to. */
  workspaces?: WorkspaceOption[];
  defaultWorkspaceId?: string | null;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("connect");
  const [repos, setRepos] = useState<Repo[]>([]);
  const [selected, setSelected] = useState<Repo | null>(null);
  const [name, setName] = useState("");
  const [workspaceId, setWorkspaceId] = useState<string | null>(
    defaultWorkspaceId ?? workspaces[0]?.id ?? null,
  );
  const [handle, setHandle] = useState("");
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadRepos() {
    setLoadingRepos(true);
    setError(null);
    try {
      if (!githubLogin && handle.trim()) {
        const res = await updateProfileAction({ githubUsername: handle.trim() });
        if (!res.ok) {
          setError(res.message);
          setLoadingRepos(false);
          return;
        }
      }
      const res = await fetch("/api/github/repos");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to load repositories");
      setRepos(body.repos);
      setPhase("choose");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load repositories");
      setPhase("error");
    } finally {
      setLoadingRepos(false);
    }
  }

  async function create() {
    if (!selected) return;
    setPhase("creating");
    setError(null);
    const result = await createProjectAction({
      repoFullName: selected.full_name,
      name: name || selected.name,
      description: selected.description ?? undefined,
      isPrivate: selected.private,
      repoGithubId: selected.github_id,
      defaultBranch: selected.default_branch,
      workspaceId,
    });
    if (result.ok) {
      router.push(`/app/${result.data.slug}/overview`);
      router.refresh();
    } else {
      setError(result.message);
      setPhase("error");
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="mb-10 flex items-center justify-between">
        <Logo size="md" />
        {allowCancel && (
          <Button variant="ghost" size="sm" onClick={() => router.push("/app")}>
            Cancel
          </Button>
        )}
      </div>

      <p className="eyebrow">{allowCancel ? "New project" : "Set up your workspace"}</p>
      <h1 className="mt-3 font-display text-4xl leading-[1.05] text-foreground md:text-[44px]">
        Connect a repository
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Three short steps. GitHub stays the source of truth throughout.
      </p>

      <div className="mt-8">
        <Steps phase={phase} />
      </div>

      <div className="mt-4 rounded-xl border border-border bg-card p-6 shadow-sm md:p-8">
        {phase === "connect" && (
          <div className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-background shadow-xs">
              <Github className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-foreground">
              Authorise GitHub
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
              Forge reads your repositories, issues and pull requests to build
              your workspace.{" "}
              {githubLogin ? (
                <>
                  Signed in as{" "}
                  <span className="font-mono text-foreground">
                    @{githubLogin}
                  </span>
                  .
                </>
              ) : (
                "Your token stays server-side."
              )}
            </p>
            {!githubLogin && (
              <div className="mt-4 text-left">
                <label htmlFor="gh-handle" className="text-xs font-medium text-foreground">
                  Your GitHub username{" "}
                  <span className="font-normal text-subtle">(optional)</span>
                </label>
                <Input
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  id="gh-handle"
                  placeholder="octocat"
                  className="mt-1.5"
                />
                <p className="mt-1 text-2xs text-muted-foreground">
                  Used so &ldquo;assigned to me&rdquo;, workload and contribution
                  views resolve to you.
                </p>
              </div>
            )}
            <Button
              size="lg"
              className="mt-6 w-full"
              onClick={loadRepos}
              disabled={loadingRepos}
            >
              {loadingRepos ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Github />
              )}
              {loadingRepos ? "Contacting GitHub…" : "Continue"}
            </Button>
          </div>
        )}

        {phase === "choose" && (
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                Connect a repository
              </h2>
              <button
                onClick={loadRepos}
                className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
              >
                <RefreshCw className="h-3 w-3" /> Refresh
              </button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose the repository you want Forge to organise.
            </p>

            <div className="-mx-1 mt-4 max-h-80 space-y-1.5 overflow-y-auto px-1 py-1">
              {repos.map((repo) => (
                <button
                  key={repo.github_id}
                  onClick={() => {
                    setSelected(repo);
                    setName(repo.name);
                  }}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected?.github_id === repo.github_id
                      ? "border-clay-soft/60 bg-selected"
                      : "border-border bg-background/40 hover:border-border-strong hover:bg-hover",
                  )}
                >
                  <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-mono text-xs font-medium text-foreground">
                      {repo.full_name}
                      {repo.private && (
                        <Lock className="h-3 w-3 text-muted-foreground" />
                      )}
                    </span>
                    {repo.description && (
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {repo.description}
                      </span>
                    )}
                    <span className="mt-1 block font-mono text-[10.5px] text-subtle">
                      {repo.language ? `${repo.language} · ` : ""}updated{" "}
                      {relativeTime(repo.updated_at)}
                    </span>
                  </span>
                  {selected?.github_id === repo.github_id && (
                    <Check className="h-4 w-4 shrink-0 text-clay" />
                  )}
                </button>
              ))}
            </div>

            {selected && (
              <div className="mt-4 space-y-2 border-t border-border pt-4">
                <label
                  htmlFor="project-name"
                  className="text-xs font-medium text-foreground"
                >
                  Project name
                </label>
                <Input
                  id="project-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={selected.name}
                />
                {workspaces.length > 1 && (
                  <div className="space-y-2 pt-2">
                    <label className="text-xs font-medium text-foreground">
                      Workspace
                    </label>
                    <Select
                      value={workspaceId ?? undefined}
                      onValueChange={(v) => setWorkspaceId(v)}
                    >
                      <SelectTrigger aria-label="Workspace">
                        <SelectValue placeholder="Choose a workspace" />
                      </SelectTrigger>
                      <SelectContent>
                        {workspaces.map((w) => (
                          <SelectItem key={w.id} value={w.id}>
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <Button size="lg" className="mt-2 w-full" onClick={create}>
                  Create project
                  <ArrowRight />
                </Button>
              </div>
            )}
          </div>
        )}

        {phase === "creating" && (
          <div className="py-6 text-center">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-clay" />
            <h2 className="mt-4 text-sm font-semibold text-foreground">
              Synchronising {selected?.full_name}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Pulling issues, pull requests and recent commits from GitHub. This
              only takes a moment.
            </p>
          </div>
        )}

        {phase === "error" && (
          <div className="py-4 text-center">
            <p className="text-sm font-medium text-destructive">
              {error ?? "Something went wrong."}
            </p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => setPhase("connect")}
            >
              Try again
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function Steps({ phase }: { phase: Phase }) {
  const items = [
    { key: "connect", label: "Authorise" },
    { key: "choose", label: "Select repository" },
    { key: "creating", label: "Initial sync" },
  ];
  const activeIndex =
    phase === "connect"
      ? 0
      : phase === "choose"
        ? 1
        : phase === "error"
          ? 1
          : 2;
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs">
      {items.map((it, i) => (
        <li key={it.key} className="flex items-center gap-2">
          <span
            className={cn(
              "flex h-5 w-5 items-center justify-center rounded-md border font-mono text-[10.5px]",
              i < activeIndex
                ? "border-success/30 bg-success/10 text-success"
                : i === activeIndex
                  ? "border-clay-soft bg-clay-soft text-clay-foreground"
                  : "border-border bg-card text-muted-foreground",
            )}
          >
            {i < activeIndex ? <Check className="h-3 w-3" /> : i + 1}
          </span>
          <span
            className={cn(
              i === activeIndex
                ? "font-medium text-foreground"
                : "text-muted-foreground",
            )}
          >
            {it.label}
          </span>
          {i < items.length - 1 && (
            <span aria-hidden className="mx-1 h-px w-6 bg-border-strong" />
          )}
        </li>
      ))}
    </ol>
  );
}
