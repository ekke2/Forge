import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";
import { MarketingIssuePreview } from "@/components/marketing/issue-preview";

export default function LandingPage() {
  return (
    <div className="min-h-svh bg-background">
      <SiteHeader />

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 forge-grid" />
          <div className="relative mx-auto max-w-6xl px-5 pb-16 pt-16 md:px-8 md:pb-24 md:pt-24">
            <div className="max-w-3xl">
              <p className="eyebrow flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-clay-soft" />
                GitHub-native project management
              </p>
              <h1 className="mt-5 text-balance font-display text-[44px] leading-[1.02] tracking-[-0.01em] text-foreground sm:text-6xl md:text-[76px]">
                Project management,{" "}
                <em className="text-clay">where your code lives.</em>
              </h1>
              <p className="mt-6 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground md:text-lg">
                Forge brings GitHub issues, pull requests, commits and team
                workflow into one calm, keyboard-first workspace — without
                asking you to maintain a second system.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button asChild size="lg">
                  <Link href="/auth/sign-up">
                    Connect a repository
                    <ArrowRight />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link href="/pricing">See pricing</Link>
                </Button>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                Free for solo projects · Team plan for two or more engineers
              </p>
            </div>

            <div className="mt-14 md:mt-20">
              <MarketingIssuePreview />
            </div>
          </div>
        </section>

        {/* What Forge adds */}
        <section id="features" className="scroll-mt-14 border-t border-border/70">
          <div className="mx-auto max-w-6xl px-5 py-20 md:px-8 md:py-28">
            <div className="grid gap-6 md:grid-cols-[1fr_1.6fr] md:gap-16">
              <div>
                <p className="eyebrow">What Forge adds</p>
                <h2 className="mt-3 text-balance font-display text-4xl leading-[1.05] text-foreground md:text-5xl">
                  A workshop on top of your repository.
                </h2>
              </div>
              <p className="self-end text-pretty text-base leading-relaxed text-muted-foreground">
                GitHub already holds the truth about your code. Forge adds the
                layer teams actually plan in — workflow, a personal queue,
                review pressure and a shared record of what changed — and keeps
                every write flowing back to GitHub.
              </p>
            </div>

            <ol className="mt-14 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f, i) => (
                <li
                  key={f.title}
                  className="border-t border-border py-7"
                >
                  <span className="font-mono text-xs text-clay">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-3 text-[15px] font-semibold tracking-[-0.01em] text-foreground">
                    {f.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {f.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* How it works */}
        <section
          id="how"
          className="scroll-mt-14 border-t border-border/70 bg-surface/50"
        >
          <div className="mx-auto max-w-6xl px-5 py-20 md:px-8 md:py-28">
            <div className="grid gap-12 md:grid-cols-[1fr_1fr] md:items-start md:gap-16">
              <div>
                <p className="eyebrow">How it works</p>
                <h2 className="mt-3 text-balance font-display text-4xl leading-[1.05] text-foreground md:text-5xl">
                  GitHub stays the source of truth.
                </h2>
                <p className="mt-5 text-pretty leading-relaxed text-muted-foreground">
                  Forge never pretends. When you create or move an issue, the
                  write goes to GitHub first — only then does Forge update its
                  local cache and your view. Issues, pull requests and commits
                  are mirrored for speed; tasks, workflow columns and messages
                  are Forge&apos;s own.
                </p>
                <ol className="mt-8 space-y-4">
                  {STEPS.map((s, i) => (
                    <li key={s} className="flex gap-4 text-sm">
                      <span className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-card font-mono text-[11px] text-muted-foreground shadow-xs">
                        {i + 1}
                      </span>
                      <span className="pt-0.5 leading-relaxed text-foreground/85">
                        {s}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>

              <WriteFlow />
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="border-t border-border/70">
          <div className="mx-auto max-w-6xl px-5 py-20 md:px-8 md:py-24">
            <div className="relative overflow-hidden rounded-xl bg-foreground px-6 py-12 text-background md:px-12 md:py-16">
              <div className="relative max-w-2xl">
                <h2 className="text-balance font-display text-4xl leading-[1.05] md:text-5xl">
                  Bring the workflow to the code.
                </h2>
                <p className="mt-4 max-w-lg text-pretty text-sm leading-relaxed text-background/70 md:text-base">
                  Stop switching between GitHub, a tracker and a chat app.
                  Connect a repository and Forge builds your workspace in
                  seconds.
                </p>
                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <Button asChild size="lg" variant="clay">
                    <Link href="/auth/sign-up">
                      Get started free
                      <ArrowRight />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    size="lg"
                    variant="ghost"
                    className="text-background/80 hover:bg-background/10 hover:text-background"
                  >
                    <Link href="/auth/login">Sign in</Link>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

/** The write-through flow, drawn as a quiet schematic. */
function WriteFlow() {
  const steps = [
    { label: "You act in Forge", meta: "move · create · comment" },
    { label: "Forge server action", meta: "validated, scoped by RLS" },
    { label: "GitHub API", meta: "authoritative write", accent: true },
    { label: "Local cache updated", meta: "Postgres mirror" },
    { label: "Your view refreshes", meta: "no optimistic guesses" },
  ];
  return (
    <figure className="rounded-xl border border-border bg-card p-2 shadow-sm">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="eyebrow">write path</span>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-success">
          <Check className="h-3 w-3" /> consistent
        </span>
      </div>
      <ol className="relative space-y-1.5 p-2">
        {steps.map((s, i) => (
          <li key={s.label} className="relative">
            <div
              className={
                s.accent
                  ? "flex items-center gap-3 rounded-lg border border-clay-soft/40 bg-clay/[0.06] px-3.5 py-3"
                  : "flex items-center gap-3 rounded-lg border border-border bg-background/60 px-3.5 py-3"
              }
            >
              <span
                className={
                  s.accent
                    ? "font-mono text-[11px] text-clay"
                    : "font-mono text-[11px] text-subtle"
                }
              >
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="text-sm font-medium text-foreground">
                {s.label}
              </span>
              <span className="ml-auto hidden font-mono text-[11px] text-muted-foreground sm:inline">
                {s.meta}
              </span>
            </div>
          </li>
        ))}
      </ol>
      <figcaption className="sr-only">
        A user action goes through a Forge server action to the GitHub API;
        only after GitHub responds does Forge update its cache and the view.
      </figcaption>
    </figure>
  );
}

const FEATURES = [
  {
    title: "Issues board",
    body: "A Kanban workflow layered on GitHub issues. Forge tracks Todo → In Progress → In Review → Done as metadata; GitHub state stays authoritative.",
  },
  {
    title: "Pull requests that need you",
    body: "Open PRs ordered by what's waiting on your review, with CI state, size and the issue each one closes.",
  },
  {
    title: "My Tasks",
    body: "One personal queue: GitHub issues assigned to you and Forge-native tasks, grouped into Today, Up next and Waiting.",
  },
  {
    title: "Unified activity",
    body: "GitHub events and Forge events in one feed — opened, merged, moved, committed — so you can see what changed at a glance.",
  },
  {
    title: "Command palette",
    body: "⌘K to jump anywhere, search issues, create work or switch projects. Keyboard shortcuts throughout.",
  },
  {
    title: "Isolated by design",
    body: "Row Level Security on every project-scoped table. You can never reach another project's data by changing an id.",
  },
];

const STEPS = [
  "Sign in and authorise GitHub.",
  "Choose the repository Forge should organise.",
  "Forge runs an initial sync — issues, pull requests, recent commits.",
  "Work from the board, My Tasks and the overview. Sync on demand or on a schedule.",
];
