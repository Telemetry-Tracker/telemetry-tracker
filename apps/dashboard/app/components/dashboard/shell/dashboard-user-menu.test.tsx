import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardChrome } from "./DashboardChrome";
import { DashboardUserMenu } from "./DashboardUserMenu";

const location = vi.hoisted(() => ({ pathname: "/dashboard/overview", query: "" }));
const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  markScopeRendered: vi.fn(),
  isPending: false,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.query),
}));

vi.mock("@/lib/use-dashboard-navigation", () => ({
  DashboardNavigationScopeAck: () => null,
  useDashboardNavigation: () => navigation,
  useDashboardNavLinkProps: (href: string, options?: { onNavigate?: () => void }) => ({
    href,
    onClick: options?.onNavigate,
  }),
}));

vi.mock("@/app/auth/actions", () => ({
  logoutAction: vi.fn(async () => {}),
}));

const USER = {
  id: "user-1",
  email: "ada@example.com",
  displayName: "Ada Lovelace",
  avatarUrl: null,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("DashboardUserMenu Escape focus restoration", () => {
  it.each(["header", "sidebar"] as const)(
    "restores focus to the %s account-menu trigger when Escape closes the menu",
    (variant) => {
      render(<DashboardUserMenu user={USER} variant={variant} />);

      const trigger = screen.getByRole("button", { name: "Account menu, Ada Lovelace" });
      trigger.focus();
      fireEvent.click(trigger);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");

      const profileLink = screen.getByRole("link", { name: "Profile" });
      profileLink.focus();
      expect(document.activeElement).toBe(profileLink);

      fireEvent.keyDown(document, { key: "Escape" });

      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(screen.queryByRole("link", { name: "Profile" })).toBeNull();
      expect(document.activeElement).toBe(trigger);
    }
  );

  it("restores focus to the sidebar account-menu trigger before closing the mobile drawer", () => {
    render(
      <DashboardChrome
        currentOrganizationId="org-1"
        currentProjectId="proj-1"
        user={USER}
        commandPaletteEnabled={false}
        sidebarWorkspace={<div>Workspace</div>}
        headerScope={<div>Header scope</div>}
        notificationsSlot={<button type="button">Bell</button>}
      />
    );

    const mobileTrigger = screen.getByRole("button", { name: "Open navigation" });
    mobileTrigger.focus();
    fireEvent.click(mobileTrigger);
    expect(mobileTrigger.getAttribute("aria-expanded")).toBe("true");

    const sidebar = within(screen.getByRole("complementary"));
    const accountTrigger = sidebar.getByRole("button", {
      name: "Account menu, Ada Lovelace",
    });
    accountTrigger.focus();
    fireEvent.click(accountTrigger);
    expect(accountTrigger.getAttribute("aria-expanded")).toBe("true");

    const profileLink = screen.getByRole("link", { name: "Profile" });
    profileLink.focus();
    expect(document.activeElement).toBe(profileLink);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(accountTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: "Profile" })).toBeNull();
    expect(mobileTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(accountTrigger);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(mobileTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(mobileTrigger);
  });

  it("does not return focus to the trigger when closed by an outside pointer click", () => {
    render(
      <div>
        <button type="button">Outside target</button>
        <DashboardUserMenu user={USER} variant="sidebar" />
      </div>
    );

    const trigger = screen.getByRole("button", { name: "Account menu, Ada Lovelace" });
    const outside = screen.getByRole("button", { name: "Outside target" });

    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    outside.focus();
    fireEvent.pointerDown(outside);

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(outside);
  });
});
