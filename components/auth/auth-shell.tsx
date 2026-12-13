import Link from "next/link";
import { CircleDot, GitPullRequest, ListChecks } from "lucide-react";
import { Logo } from "@/components/brand/logo";

/**
 * Two-panel auth layout. The brand panel only appears on large screens; on
 * smaller screens the form stands alone with the brand signature above it.
 */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="grid min-h-svh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden border-r border-border bg-surface/60 lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0 forge-grid" />
        <div className="relative flex flex-1 flex-col justify-between p-10 xl:p-14">
          <Link
            href="/"
            aria-label="Forge home"
            className="w-fit rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Logo size="md" />
          </Link>

          <div className="max-w-md">
            <p className="font-display text-[44px] leading-[1.04] text-foreground xl:text-5xl">
              Where software is built{" "}
              <em className="text-clay">with intention.</em>
            </p>
            <ul className="mt-10 space-y-4 text-sm text-muted-foreground">
              <li className="flex items-center gap-3">
                <Feature icon={CircleDot} />
                GitHub issues with a real workflow on top
              </li>
              <li className="flex items-center gap-3">
                <Feature icon={GitPullRequest} />
                Pull requests ordered by what&apos;s waiting on you
              </li>
              <li className="flex items-center gap-3">
                <Feature icon={ListChecks} />
                One personal queue for everything assigned to you
              </li>
            </ul>
          </div>

          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-subtle">
            GitHub stays the source of truth
          </p>
        </div>
      </aside>

      {/* Form panel */}
      <main className="flex flex-col items-center justify-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-[380px]">
          <Link
            href="/"
            aria-label="Forge home"
            className="mb-10 inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
          >
            <Logo size="md" />
          </Link>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-foreground">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
          )}
          <div className="mt-8">{children}</div>
          {footer && (
            <p className="mt-8 border-t border-border pt-6 text-sm text-muted-foreground">
              {footer}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

function Feature({ icon: Icon }: { icon: typeof CircleDot }) {
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-card shadow-xs">
      <Icon className="h-3.5 w-3.5 text-clay" />
    </span>
  );
}
