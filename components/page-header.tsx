import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** Secondary row: tabs, filters. */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/75",
        className,
      )}
    >
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 md:px-8">
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em] text-foreground">
            {title}
          </h1>
          {description && (
            <div className="mt-0.5 text-[13px] text-muted-foreground">
              {description}
            </div>
          )}
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
      </div>
      {children && <div className="px-4 pb-2.5 md:px-8">{children}</div>}
    </div>
  );
}

export function PageBody({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8", className)}>
      {children}
    </div>
  );
}

/**
 * Sticky breadcrumb bar for detail pages: "Section / #123".
 */
export function DetailBar({
  backHref,
  section,
  current,
  actions,
}: {
  backHref: string;
  section: string;
  current: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/75">
      <div className="flex h-12 items-center gap-2 px-4 text-[13px] md:px-8">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 rounded text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {section}
        </Link>
        <span aria-hidden className="text-subtle">
          /
        </span>
        <span className="truncate font-mono text-xs text-foreground">
          {current}
        </span>
        {actions && (
          <div className="ml-auto flex items-center gap-2">{actions}</div>
        )}
      </div>
    </div>
  );
}
