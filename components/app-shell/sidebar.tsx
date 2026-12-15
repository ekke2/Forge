"use client";

import Link from "next/link";
import { useSelectedLayoutSegments } from "next/navigation";
import { Search, Plus, Building2, BarChart3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";
import { ProjectSwitcher } from "@/components/app-shell/project-switcher";
import { UserMenu } from "@/components/app-shell/user-menu";
import {
  WORKSPACE_NAV,
  TEAM_NAV,
  PROJECT_NAV,
  type NavItem,
} from "@/components/app-shell/nav-config";
import type { ShellProject, ShellUser } from "@/components/app-shell/types";

export function Sidebar({
  projects,
  activeProject,
  user,
  onOpenCommand,
}: {
  projects: ShellProject[];
  activeProject: ShellProject | null;
  user: ShellUser;
  onOpenCommand: () => void;
}) {
  const segments = useSelectedLayoutSegments();
  const activeSegment = segments[1] ?? "overview";
  const inDelivery = segments[0] === "workspace" && segments[1] === "delivery";
  const inWorkspace = segments[0] === "workspace" && !inDelivery;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center px-4">
        <Link
          href="/app"
          className="-mx-1 flex items-center rounded-md px-1 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Forge home"
        >
          <Logo size="sm" />
        </Link>
      </div>

      <div className="px-2.5">
        <ProjectSwitcher projects={projects} activeProject={activeProject} />
      </div>

      <button
        onClick={onOpenCommand}
        className="mx-2.5 mt-2 flex h-8 items-center gap-2 rounded-md border border-sidebar-border bg-card/60 px-2.5 text-left text-[13px] text-muted-foreground shadow-xs transition-colors hover:border-border-strong hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="flex-1">Search or jump to…</span>
        <span className="kbd">⌘K</span>
      </button>

      <nav
        aria-label="Project"
        className="mt-4 flex-1 space-y-5 overflow-y-auto px-2.5 pb-4"
      >
        <NavSection
          items={WORKSPACE_NAV}
          activeSegment={activeSegment}
          project={activeProject}
        />
        <NavSection
          label="Team"
          items={TEAM_NAV}
          activeSegment={activeSegment}
          project={activeProject}
        />
        <NavSection
          label="Project"
          items={PROJECT_NAV}
          activeSegment={activeSegment}
          project={activeProject}
        />
      </nav>

      <Link
        href="/app/workspace/delivery"
        aria-current={inDelivery ? "page" : undefined}
        className={cn(
          "mx-2.5 mb-0.5 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors",
          inDelivery
            ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground ring-1 ring-inset ring-sidebar-border"
            : "text-muted-foreground hover:bg-hover hover:text-foreground",
        )}
      >
        <BarChart3 className="h-4 w-4" />
        Delivery
      </Link>
      <Link
        href="/app/workspace"
        aria-current={inWorkspace ? "page" : undefined}
        className={cn(
          "mx-2.5 mb-0.5 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors",
          inWorkspace
            ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground ring-1 ring-inset ring-sidebar-border"
            : "text-muted-foreground hover:bg-hover hover:text-foreground",
        )}
      >
        <Building2 className="h-4 w-4" />
        Workspace and teams
      </Link>

      {activeProject && (
        <Link
          href="/app/new"
          className="mx-2.5 mb-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
        >
          <Plus className="h-4 w-4" />
          New project
        </Link>
      )}

      <div className="border-t border-sidebar-border p-2.5">
        <UserMenu user={user} />
      </div>
    </div>
  );
}

function NavSection({
  label,
  items,
  activeSegment,
  project,
}: {
  label?: string;
  items: NavItem[];
  activeSegment: string;
  project: ShellProject | null;
}) {
  if (!project) return null;
  const visible = items.filter(
    (item) =>
      (!item.teamOnly || project.plan === "team") && (!item.code || project.showCode),
  );
  if (visible.length === 0) return null;

  return (
    <div>
      {label && (
        <p className="px-2 pb-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-subtle">
          {label}
        </p>
      )}
      <ul className="space-y-0.5">
        {visible.map((item) => {
          const active = activeSegment === item.segment;
          const Icon = item.icon;
          return (
            <li key={item.key}>
              <Link
                href={`/app/${project.slug}/${item.segment}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex h-8 items-center gap-2.5 rounded-md px-2 text-[13.5px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground shadow-xs ring-1 ring-inset ring-sidebar-border"
                    : "text-sidebar-foreground hover:bg-hover hover:text-foreground",
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-colors",
                    active
                      ? "text-clay"
                      : "text-subtle group-hover:text-muted-foreground",
                  )}
                />
                <span className="flex-1 truncate">{item.label}</span>
                {item.shortcut && (
                  <span className="hidden font-mono text-[10px] tracking-wide text-subtle group-hover:inline">
                    {item.shortcut}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
