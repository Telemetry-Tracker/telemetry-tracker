import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventsTable } from "./EventsTable";
import EventDetailPage from "@/app/dashboard/events/[id]/page";

const fetchEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dashboard-api", () => ({ dashboardApiFetch: fetchEvent }));
vi.mock("@/lib/dashboard-api-url", () => ({ parseDashboardApiResourceId: (value: string) => value }));

afterEach(cleanup);

const name = "checkout__" + "this_is_a_deliberately_unbroken_event_segment_".repeat(4) + "completion_tail";
const now = "2026-12-22T11:00:00.000Z";

describe("full event names", () => {
  it("wraps an unbroken aggregate event name without clamping or shortening its exact link", () => {
    const href = "/dashboard/events?name=" + encodeURIComponent(name);
    render(<EventsTable rows={[{ name, app: "fixture", first_seen: now, last_seen: now, count_in_range: 1, share_pct: 100 }]}
      hrefForName={() => href} hrefForView={() => "/dashboard/events/fixture"} />);
    const link = screen.getByRole("link", { name });
    expect(link.getAttribute("href")).toBe(href);
    expect(link.textContent).toBe(name);
    expect(link.className).toContain("[overflow-wrap:anywhere]");
    expect(link.className).not.toMatch(/line-clamp|truncate/);
  });

  it("wraps an occurrence title without clamping and keeps its original text", async () => {
    fetchEvent.mockResolvedValueOnce(Response.json({ id: "fixture", name, app: "fixture", created_at: now }));
    render(await EventDetailPage({ params: Promise.resolve({ id: "fixture" }), searchParams: Promise.resolve({}) }));
    const heading = screen.getByRole("heading", { name });
    expect(heading.textContent).toBe(name);
    expect(heading.className).toContain("[overflow-wrap:anywhere]");
    expect(heading.className).not.toMatch(/line-clamp|truncate/);
  });
});
