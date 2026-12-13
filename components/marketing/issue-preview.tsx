import {
  Activity,
  CircleDot,
  GitPullRequest,
  LayoutGrid,
  ListChecks,
  Search,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

/*
 * Illustrative product preview for the landing page — a static rendering of
 * the Forge board, built from the same tokens as the real app so it always
 * matches the current theme. Not live data.
 */

interface PreviewCard {
  n: number;
  t: string;
  labels: string[];
  pr?: number;
}

const COLUMNS: { name: string; dot: string; cards: PreviewCard[] }[] = [
  {
    name: "Todo",
    dot: "bg-subtle",
    cards: [
      { n: 156, t: "Update onboarding copy", labels: ["docs"] },
      { n: 160, t: "Keyboard shortcut for sync", labels: ["feature"] },
    ],
  },
  {
    name: "In Progress",
    dot: "bg-clay-soft",
    cards: [
      { n: 142, t: "Fix authentication redirect", labels: ["bug"], pr: 87 },
    ],
  },
  {
    name: "In Review",
    dot: "bg-warning",
    cards: [
      { n: 138, t: "Implement billing settings", labels: ["feature"], pr: 91 },
    ],
  },
  {
    name: "Done",
    dot: "bg-success",
    cards: [
      { n: 129, t: "Cache GitHub commits locally", labels: ["perf"] },
      { n: 121, t: "Add RLS regression tests", labels: ["security"] },
    ],
  },
];

const LABEL_TONE: Record<string, string> = {
  bug: "border-destructive/25 bg-destructive/10 text-destructive",
  feature: "border-info/25 bg-info/10 text-info",
  docs: "border-border bg-surface text-muted-foreground",
  perf: "border-warning/25 bg-warning/10 text-warning",
  security: "border-success/25 bg-success/10 text-success",
};

const NAV = [
  { icon: LayoutGrid, label: "Overview" },
  { icon: ListChecks, label: "My Tasks" },
  { icon: CircleDot, label: "Issues", active: true },
  { icon: GitPullRequest, label: "Pull Requests" },
  { icon: Activity, label: "Activity" },
];

export function MarketingIssuePreview() {
  return (
    <div
      aria-hidden
      className="overflow-hidden rounded-xl border border-border bg-card shadow-lg"
    >
      <div className="flex">
        {/* Sidebar */}
        <div className="hidden w-48 shrink-0 border-r border-border bg-sidebar p-3 md:block">
          <Logo size="xs" />
          <div className="mt-4 flex items-center gap-2 rounded-md px-1.5 py-1">
            <span className="flex h-5 w-5 items-center justify-center rounded border border-border bg-card font-mono text-[9px] font-semibold uppercase">
              or
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-medium text-foreground">
                Orbit
              </span>
              <span className="block truncate font-mono text-[9px] text-muted-foreground">
                acme/orbit
              </span>
            </span>
          </div>
          <div className="mt-3 space-y-0.5">
            {NAV.map((item) => (
              <div
                key={item.label}
                className={cn(
                  "flex items-center gap-2 rounded-md px-1.5 py-1 text-[11px]",
                  item.active
                    ? "bg-card font-medium text-foreground shadow-xs ring-1 ring-inset ring-border"
                    : "text-muted-foreground",
                )}
              >
                <item.icon
                  className={cn(
                    "h-3 w-3",
                    item.active ? "text-clay" : "text-subtle",
                  )}
                />
                {item.label}
              </div>
            ))}
          </div>
        </div>

        {/* Board */}
        <div className="min-w-0 flex-1 bg-background">
          <div className="flex items-center gap-3 border-b border-border px-4 py-2.5">
            <span className="text-xs font-semibold text-foreground">Issues</span>
            <span className="hidden rounded-[4px] border border-border bg-surface/70 p-0.5 text-[10px] sm:inline-flex">
              <span className="rounded-[3px] px-1.5 py-0.5 text-muted-foreground">
                List
              </span>
              <span className="rounded-[3px] bg-card px-1.5 py-0.5 font-medium text-foreground shadow-xs">
                Board
              </span>
            </span>
            <span className="ml-auto flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1 text-[10px] text-muted-foreground">
              <Search className="h-3 w-3" />
              Search
              <span className="ml-3 font-mono text-[9px] text-subtle">⌘K</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 p-4 lg:grid-cols-4">
            {COLUMNS.map((col, ci) => (
              <div
                key={col.name}
                className={cn(
                  "flex flex-col gap-2",
                  ci > 1 && "hidden lg:flex",
                )}
              >
                <div className="flex items-center gap-2 px-1 text-[11px] font-medium text-foreground">
                  <span className={cn("h-1.5 w-1.5 rounded-full", col.dot)} />
                  {col.name}
                  <span className="ml-auto font-mono text-[10px] text-subtle">
                    {col.cards.length}
                  </span>
                </div>
                {col.cards.map((card) => (
                  <div
                    key={card.n}
                    className="rounded-md border border-border bg-card p-2.5 shadow-xs"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-muted-foreground">
                        #{card.n}
                      </span>
                      {card.pr && (
                        <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-success">
                          <GitPullRequest className="h-2.5 w-2.5" />
                          {card.pr}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11.5px] font-medium leading-snug text-foreground">
                      {card.t}
                    </p>
                    <div className="mt-2 flex items-center gap-1.5">
                      {card.labels.map((l) => (
                        <span
                          key={l}
                          className={cn(
                            "rounded-full border px-1.5 py-px text-[9.5px] font-medium",
                            LABEL_TONE[l],
                          )}
                        >
                          {l}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
