import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EventsTable } from "@/app/components/dashboard/EventsTable";
import {
  IssueListItem,
  IssuesTable,
  OverviewListItem,
} from "@/app/components/dashboard/IssueList";

afterEach(cleanup);

const LONG_EVENT = "checkout.payment_intent.failed_after_retry_threshold_exceeded";
const LONG_ERROR =
  "TypeError: Cannot read properties of undefined (reading 'subscriptionStatus') at CheckoutPage";

describe("Truncated event and error title tooltips", () => {
  it("adds native title tooltips on EventsTable and IssuesTable clamped links", () => {
    render(
      <>
        <EventsTable
          rows={[
            {
              name: LONG_EVENT,
              app: "web",
              count_in_range: 42,
              share_pct: 12.5,
              first_seen: "2026-12-28T10:00:00.000Z",
              last_seen: "2026-12-29T10:00:00.000Z",
            },
          ]}
          hrefForName={() => "/dashboard/events/1"}
          hrefForView={() => "/dashboard/events/1"}
        />
        <IssuesTable
          rows={[
            {
              id: "err-1",
              message: LONG_ERROR,
              app: "web",
              occurrences: 10,
              first_seen: "2026-12-28T10:00:00.000Z",
              last_seen: "2026-12-29T10:00:00.000Z",
            },
          ]}
          hrefForRow={() => "/dashboard/errors/err-1"}
        />
      </>,
    );

    expect(screen.getByRole("link", { name: LONG_EVENT }).getAttribute("title")).toBe(
      LONG_EVENT,
    );
    expect(screen.getByRole("link", { name: LONG_ERROR }).getAttribute("title")).toBe(
      LONG_ERROR,
    );
  });

  it("adds native title tooltips on IssueListItem and OverviewListItem clamped lines", () => {
    render(
      <ul>
        <IssueListItem
          href="/dashboard/errors/err-2"
          app="api"
          message={LONG_ERROR}
          meta="10 events"
        />
        <OverviewListItem
          href="/dashboard/events/2"
          title={LONG_EVENT}
          meta="42 events"
        />
      </ul>,
    );

    expect(screen.getByText(LONG_ERROR).getAttribute("title")).toBe(LONG_ERROR);
    expect(screen.getByText(LONG_EVENT).getAttribute("title")).toBe(LONG_EVENT);
  });
});
