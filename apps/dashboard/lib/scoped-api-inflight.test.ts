import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDashboardOrganizationId } from "@/lib/dashboard-org";
import { getDashboardProjectCookie, getDashboardSessionId } from "@/lib/dashboard-project";
import { coalesceScopedApiRequest } from "./scoped-api-inflight";

vi.mock("@/lib/dashboard-org", () => ({ getDashboardOrganizationId: vi.fn() }));
vi.mock("@/lib/dashboard-project", () => ({ getDashboardProjectCookie: vi.fn(), getDashboardSessionId: vi.fn() }));

describe("dashboard in-flight request scope", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getDashboardOrganizationId).mockResolvedValue("org");
    vi.mocked(getDashboardSessionId).mockResolvedValue("session");
  });

  it("shares only concurrent reads with the same session, path and effective scope", async () => {
    const run = vi.fn(async () => "ok");
    await Promise.all(Array.from({ length: 32 }, () =>
      coalesceScopedApiRequest("/api/overview?range=7d", "project", null, run)
    ));
    expect(run).toHaveBeenCalledTimes(1);

    await coalesceScopedApiRequest("/api/overview?range=7d", "project", null, run);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("isolates sessions and organization-cookie fallback, even when requests overlap", async () => {
    vi.mocked(getDashboardSessionId).mockResolvedValueOnce("authorized").mockResolvedValueOnce("other");
    const a = coalesceScopedApiRequest("/api/apps/nav-summary", "project", null, async () => "authorized");
    const b = coalesceScopedApiRequest("/api/apps/nav-summary", "project", null, async () => "forbidden");

    vi.mocked(getDashboardOrganizationId).mockResolvedValueOnce("org-a").mockResolvedValueOnce("org-b");
    const c = coalesceScopedApiRequest("/api/meta/projects/nav-summary", null, null, async () => "a");
    const d = coalesceScopedApiRequest("/api/meta/projects/nav-summary", null, null, async () => "b");

    expect(await Promise.all([a, b, c, d])).toEqual(["authorized", "forbidden", "a", "b"]);
  });

  it("keeps cookie-scoped Events queries separate by project and query string", async () => {
    vi.mocked(getDashboardProjectCookie).mockResolvedValueOnce("project-a")
      .mockResolvedValueOnce("project-b").mockResolvedValueOnce("project-a");
    const result = await Promise.all([
      coalesceScopedApiRequest("/api/events?page=1", undefined, null, async () => "a:first"),
      coalesceScopedApiRequest("/api/events?page=1", undefined, null, async () => "b:first"),
      coalesceScopedApiRequest("/api/events?page=2", undefined, null, async () => "a:second"),
    ]);
    expect(result).toEqual(["a:first", "b:first", "a:second"]);
  });

  it("releases a rejected request so the next load can succeed", async () => {
    await expect(coalesceScopedApiRequest("/api/overview", "project", "org", async () => {
      throw new Error("temporarily unavailable");
    })).rejects.toThrow("temporarily unavailable");
    await expect(coalesceScopedApiRequest("/api/overview", "project", "org", async () => "ok"))
      .resolves.toBe("ok");
  });
});
