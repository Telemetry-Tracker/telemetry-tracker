import { describe, expect, it } from "vitest";
import { loadWorkspaceMetaForUser } from "./workspace-meta.js";

describe("loadWorkspaceMetaForUser", () => {
  it("flags forbidden org header without returning projects", async () => {
    const prisma = {
      organizationMembership: {
        findMany: async () => [
          {
            organization_id: "org-a",
            organization: { id: "org-a", name: "A" },
          },
        ],
      },
      project: {
        findMany: async () => {
          throw new Error("should not load projects when org header is forbidden");
        },
      },
    };

    const result = await loadWorkspaceMetaForUser(
      prisma as never,
      "user-1",
      "org-b"
    );

    expect(result.forbiddenOrg).toBe(true);
    expect(result.projects).toEqual([]);
    expect(result.organizations).toEqual([{ id: "org-a", name: "A" }]);
  });

  it.each([
    { role: "OWNER", firstEvent: null, projectCount: 1, expected: "project-a" },
    { role: "OWNER", firstEvent: new Date("2026-01-01"), projectCount: 1, expected: undefined },
    { role: "OWNER", firstEvent: null, projectCount: 0, expected: undefined },
    { role: "OWNER", firstEvent: null, projectCount: 2, expected: undefined },
    { role: "VIEWER", firstEvent: null, projectCount: 1, expected: undefined },
  ])("resolves first-project onboarding for $role with $projectCount projects and first event $firstEvent", async ({
    role, firstEvent, projectCount, expected,
  }) => {
    const prisma = {
      organizationMembership: {
        findMany: async () => [{
          organization_id: "org-a",
          organization: { id: "org-a", name: "A" },
          role,
        }],
      },
      project: {
        findMany: async () => [
          { id: "project-a", name: "A", slug: "a", organization_id: "org-a", first_event_at: firstEvent },
          { id: "project-b", name: "B", slug: "b", organization_id: "org-a", first_event_at: null },
        ].slice(0, projectCount),
      },
    };

    const result = await loadWorkspaceMetaForUser(prisma as never, "user-1");
    expect(result.onboardingProjectId).toBe(expected);
    if (projectCount > 0) {
      expect(result.projects[0]).toEqual({
        id: "project-a", name: "A", slug: "a", organizationId: "org-a",
      });
    }
  });
});
