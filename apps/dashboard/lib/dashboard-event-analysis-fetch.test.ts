import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "./api-fetch";
import { dashboardEventAnalysisFetch } from "./dashboard-api";

vi.mock("./api-fetch", () => ({ apiFetch: vi.fn() }));
vi.mock("./api-url", () => ({ API_BASE_URL: "https://api.example.test/internal" }));
vi.mock("./dashboard-org", () => ({ getDashboardOrganizationId: async () => undefined }));
vi.mock("./dashboard-debug", () => ({ dashboardDebug: () => undefined }));
vi.mock("./dashboard-project", () => ({
  PROJECT_UUID_RE: /^unused$/,
  getDashboardProjectCookie: async () => undefined,
  getDashboardSessionId: async () => "synthetic-session",
  isValidDashboardProjectId: () => false,
}));

describe("Events analysis egress", () => {
  beforeEach(() => {
    vi.mocked(apiFetch).mockReset();
    vi.mocked(apiFetch).mockResolvedValue(new Response(null, { status: 204 }));
  });

  it.each([
    ["export", "/internal/api/events/export"],
    ["propertyBreakdown", "/internal/api/events/property-breakdown"],
    ["occurrences", "/internal/api/events/occurrences"],
  ] as const)("pins %s and forwards opaque filter values", async (route, pathname) => {
    const params = new URLSearchParams([
      ["name", "a & b + ž"],
      ["property", "nested.key"],
      ["format", "csv"],
      ["cursor", "page-2"],
      ["app", "first"],
      ["app", "second"],
    ]);
    await expect(dashboardEventAnalysisFetch(route, params)).resolves.toHaveProperty("status", 204);
    const [target, init] = vi.mocked(apiFetch).mock.calls[0]!;
    const url = new URL(target);
    expect(url.origin).toBe("https://api.example.test");
    expect(url.pathname).toBe(pathname);
    expect([...url.searchParams]).toEqual([...params]);
    expect(init).toMatchObject({ redirect: "error", cache: "no-store" });
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer synthetic-session");
  });

  it("fails closed for an unrecognized endpoint before any request", async () => {
    // JS callers must get the same protection as TypeScript callers.
    const route = "unrecognized" as Parameters<typeof dashboardEventAnalysisFetch>[0];
    await expect(dashboardEventAnalysisFetch(route, new URLSearchParams())).rejects.toThrow("Unsupported");
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
