// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ProjectStatusDot } from "./ProjectStatusDot";

afterEach(cleanup);

describe("ProjectStatusDot", () => {
  it.each([
    ["operational", "Healthy"],
    ["degraded", "Elevated errors"],
    ["outage", "Critical error rate"],
    ["idle", "No recent telemetry"],
  ] as const)("announces %s as %s", (status, label) => {
    render(<ProjectStatusDot status={status} />);
    expect(screen.getByRole("img", { name: label })).toBeTruthy();
  });
});