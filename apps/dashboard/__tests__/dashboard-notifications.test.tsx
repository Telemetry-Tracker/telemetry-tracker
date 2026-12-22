import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DashboardNotifications } from "@/app/components/dashboard/shell/DashboardNotifications";
import { DashboardNavigationProvider } from "@/lib/use-dashboard-navigation";
import type { DashboardNotificationItem } from "@/lib/dashboard-notifications";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@/app/dashboard/actions", () => ({
  markAllNotificationsReadAction: vi.fn(async () => ({ ok: true })),
  markNotificationsReadAction: vi.fn(async () => ({ ok: true })),
}));

const ITEMS: DashboardNotificationItem[] = [
  {
    id: "n-1",
    type: "issue",
    title: "Unhandled TypeError in checkout handler with long diagnostic summary",
    body: "25 new occurrences",
    occurredAt: new Date().toISOString(),
    href: "/dashboard/errors/e-1",
    unread: true,
  },
  {
    id: "n-2",
    type: "alert",
    title: "Error spike threshold exceeded",
    body: "More than 50 errors in 15m",
    occurredAt: new Date().toISOString(),
    href: "/dashboard/alerts",
    unread: true,
  },
  {
    id: "n-3",
    type: "billing",
    title: "Monthly invoice paid",
    body: "Receipt available",
    occurredAt: new Date().toISOString(),
    href: "/dashboard/settings/billing",
    unread: false,
  },
];

function renderNotifications(items: DashboardNotificationItem[]) {
  return render(
    <DashboardNavigationProvider>
      <DashboardNotifications initialItems={items} />
    </DashboardNavigationProvider>
  );
}

describe("DashboardNotifications accessibility", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("includes unread count in bell aria-label only when unread > 0", () => {
    const { rerender } = renderNotifications(ITEMS);
    const bellWithUnread = screen.getByRole("button", {
      name: "Notifications, 2 unread",
    });
    expect(bellWithUnread).toBeTruthy();
    expect(bellWithUnread.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");

    rerender(
      <DashboardNavigationProvider>
        <DashboardNotifications
          initialItems={ITEMS.map((item) => ({ ...item, unread: false }))}
        />
      </DashboardNavigationProvider>
    );
    expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy();
  });

  it("exposes aria-pressed on filter buttons, title on truncated titles, and aria-hidden on decorative icons", () => {
    renderNotifications(ITEMS);

    fireEvent.click(screen.getByRole("button", { name: "Notifications, 2 unread" }));

    const allBtn = screen.getByRole("button", { name: "All" });
    const unreadBtn = screen.getByRole("button", { name: "Unread" });
    expect(allBtn.getAttribute("aria-pressed")).toBe("true");
    expect(unreadBtn.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(unreadBtn);
    expect(unreadBtn.getAttribute("aria-pressed")).toBe("true");
    expect(allBtn.getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByText("Monthly invoice paid")).toBeNull();

    const titleEl = screen.getByText(ITEMS[0]!.title);
    expect(titleEl.getAttribute("title")).toBe(ITEMS[0]!.title);

    const rowLink = titleEl.closest("a");
    expect(rowLink).toBeTruthy();
    const iconWrap = rowLink!.querySelector("span[aria-hidden='true']");
    expect(iconWrap).toBeTruthy();
  });
});
