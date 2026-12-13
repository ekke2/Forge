import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-chrome";
import { PLANS } from "@/lib/constants";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Forge is free for solo projects. The Team plan unlocks collaboration for software teams of two or more.",
};

export default function PricingPage() {
  return (
    <div className="min-h-svh bg-background">
      <SiteHeader active="pricing" />

      <main className="relative">
        <div className="pointer-events-none absolute inset-0 forge-grid" />
        <div className="relative mx-auto max-w-5xl px-5 py-16 md:px-8 md:py-24">
          <div className="max-w-2xl">
            <p className="eyebrow">Pricing</p>
            <h1 className="mt-4 text-balance font-display text-5xl leading-[1.02] text-foreground md:text-6xl">
              Simple, per-member pricing.
            </h1>
            <p className="mt-5 max-w-lg text-pretty leading-relaxed text-muted-foreground">
              Start free with a single project. When a second engineer joins,
              move to Team — billed per member.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2">
            {(Object.keys(PLANS) as (keyof typeof PLANS)[]).map((key) => {
              const plan = PLANS[key];
              const featured = key === "team";
              return (
                <section
                  key={key}
                  aria-labelledby={`plan-${key}`}
                  className={cn(
                    "relative flex flex-col rounded-xl border bg-card p-7 md:p-8",
                    featured
                      ? "border-border-strong shadow-md"
                      : "border-border shadow-xs",
                  )}
                >
                  {featured && (
                    <span className="absolute inset-x-7 top-0 h-px bg-clay-soft md:inset-x-8" />
                  )}
                  <div className="flex items-center justify-between">
                    <h2
                      id={`plan-${key}`}
                      className="text-sm font-semibold text-foreground"
                    >
                      {plan.name}
                    </h2>
                    {featured && (
                      <span className="rounded-[4px] bg-clay/10 px-1.5 py-0.5 text-2xs font-medium text-clay">
                        For teams
                      </span>
                    )}
                  </div>
                  <div className="mt-6 flex items-baseline gap-2">
                    <span className="font-display text-6xl leading-none text-foreground">
                      {plan.price}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {plan.cadence}
                    </span>
                  </div>
                  <p className="mt-4 text-sm text-muted-foreground">
                    {plan.blurb}
                  </p>
                  <ul className="mt-6 flex-1 space-y-3 border-t border-border pt-6 text-sm">
                    {plan.features.map((f) => (
                      <li key={f} className="flex gap-2.5 text-foreground/85">
                        <Check
                          className={cn(
                            "mt-0.5 h-4 w-4 shrink-0",
                            featured ? "text-clay" : "text-success",
                          )}
                        />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <Button
                    asChild
                    size="lg"
                    className="mt-8"
                    variant={featured ? "default" : "outline"}
                  >
                    <Link href="/auth/sign-up">
                      {featured ? "Start with Team" : "Start free"}
                    </Link>
                  </Button>
                </section>
              );
            })}
          </div>

          <p className="mt-10 max-w-xl text-xs leading-relaxed text-muted-foreground">
            This is a portfolio project: the Team upgrade is simulated — no card
            required, no charge. It demonstrates the paygate flow end to end.
          </p>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
