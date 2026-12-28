import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ErrorsTopTypesPanel } from "./ErrorsTopTypesPanel";
import { SettingsNav } from "./settings/SettingsNav";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard/settings/shortcuts",
}));
vi.mock("@/lib/use-dashboard-navigation", () => ({
  useDashboardNavLinkProps: (href: string) => ({ href }),
}));

afterEach(cleanup);

it("keeps the full text and title of a long error type", () => {
  const type = "PrimaryDatabaseConnectionPoolAcquisitionTimeoutException";
  render(
    <ErrorsTopTypesPanel
      rows={[{ type, count: 1, sharePct: 100, sparkline: [] }]}
      rangeLabel="Last 7 days"
    />
  );

  expect(screen.getByText(type).getAttribute("title")).toBe(type);
});

it("keeps the settings link's accessible name when its label has a title", () => {
  render(<SettingsNav />);

  const label = "Keyboard shortcuts";
  const link = screen.getByRole("link", { name: label });
  expect(within(link).getByText(label).getAttribute("title")).toBe(label);
});
