"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useBodyScrollLock } from "@/lib/body-scroll-lock";
import { DashboardNavigationScopeAck } from "@/lib/use-dashboard-navigation";
import type { DashboardUser } from "@/lib/dashboard-user";
import { DashboardMobileMenuButton, DashboardSidebar } from "./DashboardSidebar";

export function DashboardChrome({
  currentOrganizationId,
  currentProjectId,
  user,
  commandPaletteEnabled,
  sidebarWorkspace,
  headerScope,
  notificationsSlot,
}: {
  currentOrganizationId: string | null;
  currentProjectId: string;
  user: DashboardUser | null;
  commandPaletteEnabled: boolean;
  sidebarWorkspace: ReactNode;
  headerScope: ReactNode;
  notificationsSlot: ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useBodyScrollLock(mobileOpen);

  useEffect(() => {
    if (!mobileOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      // A child popover or command dialog gets the first Escape.
      if (event.key !== "Escape" || document.querySelector('[aria-modal="true"], #dashboard-sidebar [aria-expanded="true"]')) return;
      setMobileOpen(false);
      document.querySelector<HTMLButtonElement>('[aria-controls="dashboard-sidebar"]')?.focus();
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [mobileOpen]);

  return (
    <>
      <DashboardSidebar
        user={user}
        workspaceSlot={sidebarWorkspace}
        commandPaletteEnabled={commandPaletteEnabled}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />
      <header className="sticky top-0 z-40 w-full max-w-[100vw] overflow-x-clip border-b border-border/70 bg-background/85 backdrop-blur-xl lg:pl-60">
        <DashboardNavigationScopeAck
          organizationId={currentOrganizationId}
          projectId={currentProjectId}
        />
        <div className="flex h-12 items-center gap-2 px-3 sm:px-6">
          <DashboardMobileMenuButton expanded={mobileOpen} onClick={() => setMobileOpen(true)} />
          <div className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain scrollbar-hide">
            {headerScope}
          </div>
          <div className="relative z-[60] shrink-0">{notificationsSlot}</div>
        </div>
      </header>
    </>
  );
}
