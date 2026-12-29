// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SessionsTable } from "./SessionsTable";

describe("SessionsTable duration", () => {
  it("describes the duration bar for screen readers", () => {
    const { container } = render(
      <SessionsTable
        rows={[
          {
            id: "1",
            session_id: "session-1",
            started_at: "2026-06-01T10:00:00.000Z",
            duration_sec: 300,
            event_count: 1,
            page_count: 1,
            status: "healthy",
          },
        ]}
        hrefForSession={() => "/session"}
        hrefForView={() => "/view"}
        maxDurationSec={600}
      />,
    );

    expect(container.textContent).toContain("50% of the longest session in these results");
  });
});