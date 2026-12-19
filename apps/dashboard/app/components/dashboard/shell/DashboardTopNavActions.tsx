"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { DashboardCommandPalette } from "./DashboardCommandPalette";
import { DashboardQuickActions } from "./DashboardQuickActions";
import { DashboardUserMenu } from "./DashboardUserMenu";
import type { DashboardUser } from "@/lib/dashboard-user";

export function DashboardTopNavActions({
  user,
  commandPaletteEnabled,
  notificationsSlot,
  className,
  showUserMenu = true,
  showQuickActions = true,
}: {
  user: DashboardUser | null;
  commandPaletteEnabled: boolean;
  notificationsSlot: ReactNode;
  className?: string;
  showUserMenu?: boolean;
  showQuickActions?: boolean;
}) {
  return (
    <div className={cn("flex shrink-0 items-center gap-1", className)}>
      {commandPaletteEnabled ? <DashboardCommandPalette /> : null}
      {showQuickActions && <div className="hidden sm:contents">
        <DashboardQuickActions />
      </div>}
      {notificationsSlot}
      <Link
        href="/docs"
        aria-label="Documentation"
        className="hidden h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-surface/60 hover:text-foreground sm:grid"
      >
        <BookOpen className="h-4 w-4" />
      </Link>
      {showUserMenu ? <DashboardUserMenu user={user} /> : null}
    </div>
  );
}
