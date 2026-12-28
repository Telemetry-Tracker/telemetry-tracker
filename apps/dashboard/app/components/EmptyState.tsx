import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type EmptyStateAction = {
  label: string;
  href: string;
  variant?: "primary" | "secondary";
};

export const EMPTY_STATE_SETUP_ACTIONS: EmptyStateAction[] = [
  { label: "SDK docs", href: "/docs/sdk", variant: "primary" },
  { label: "API keys", href: "/dashboard/settings/keys", variant: "secondary" },
  {
    label: "Hosted cloud setup",
    href: "/docs/hosted-cloud",
    variant: "secondary",
  },
];

export function EmptyState({
  title,
  message,
  icon,
  actions,
  headingAs: Heading = "h3",
  className,
}: {
  title?: string;
  message: string;
  icon?: ReactNode;
  actions?: EmptyStateAction[];
  headingAs?: "h2" | "h3" | "p";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-surface/40 px-6 py-10 text-center",
        className
      )}
    >
      {icon ? (
        <div
          className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-background/60 text-muted-foreground"
          aria-hidden="true"
        >
          {icon}
        </div>
      ) : null}
      <div role="status">
        {title ? (
          <Heading className="text-sm font-medium text-foreground">{title}</Heading>
        ) : null}
        <p
          className={cn(
            "mx-auto max-w-md text-sm text-muted-foreground",
            title ? "mt-1" : ""
          )}
        >
          {message}
        </p>
      </div>
      {actions?.length ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {actions.map((action) => (
            <Link
              key={`${action.href}-${action.label}`}
              href={action.href}
              className={cn(
                "inline-flex min-h-9 items-center justify-center rounded-md px-3.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                action.variant === "primary"
                  ? "bg-brand text-primary-foreground hover:opacity-90"
                  : "border border-border bg-background/60 text-foreground hover:bg-surface"
              )}
            >
              {action.label}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
