import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BriefSnapshotRequest } from "./brief-contracts.js";
import * as authz from "./brief-authz.js";
import * as orgSnapshot from "./brief-org-snapshot.js";
import { getWorkspaceBrief } from "./brief-service.js";

const USER_ID = "f0000000-0000-4000-8000-000000000010";
const ORG_ID = "e0000000-0000-4000-8000-000000000005";
const PROJECT_ID = "a0000000-0000-4000-8000-000000000001";

const builtSnapshot: BriefSnapshotRequest = {
  schemaVersion: "2026-07-brief-v1",
  requestId: "req-snapshot",
  generatedAt: "2026-07-14T12:34:00.000Z",
  organizationId: ORG_ID,
  viewer: {},
  projects: [
    {
      projectId: PROJECT_ID,
      projectName: "Alpha",
      projectSlug: "alpha",
      window: {
        since: "2026-07-07T12:34:00.000Z",
        until: "2026-07-14T12:34:00.000Z",
        previousSince: "2026-06-30T12:34:00.000Z",
        previousUntil: "2026-07-07T12:34:00.000Z",
        durationMs: 604_800_000,
      },
      kpis: {
        errors: { count: 1, previous: 0 },
        events: { count: 1, previous: 0 },
        sessions: { count: 1, previous: 0 },
        activeUsers: { count: 1, previous: 0 },
        errorRatePct: { value: 1, previous: 0 },
      },
      errorGroups: {
        firstSeenInWindow: [],
        byOccurrenceCount: [],
        byAbsoluteDelta: [],
      },
    },
  ],
};

const buildMeta = {
  truncated: false,
  truncationSteps: [] as string[],
  droppedProjectIds: [] as string[],
  byteLength: 100,
};

const prisma = {} as never;
const fixedNow = new Date("2026-07-14T12:34:15.789Z");

describe("getWorkspaceBrief (local summary)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(authz, "authorizeWorkspaceBrief").mockResolvedValue({
      ok: true,
      organizationId: ORG_ID,
      organizationName: "Acme Corp",
      projects: [
        {
          id: PROJECT_ID,
          name: "Alpha",
          slug: "alpha",
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
        },
      ],
    });

    vi.spyOn(orgSnapshot, "buildOrganizationBriefSnapshot").mockImplementation(
      async (_prisma, input) => ({
        ok: true,
        snapshot: { ...builtSnapshot, requestId: input.requestId },
        contentHash: "c".repeat(64),
        snapshotHash: "d".repeat(64),
        meta: buildMeta,
      })
    );

  });

  it("forwards viewer timezone into the organization snapshot build", async () => {
    await getWorkspaceBrief({ prisma, now: () => fixedNow }, {
      userId: USER_ID,
      organizationId: ORG_ID,
      timezone: "Europe/Berlin",
    });

    expect(orgSnapshot.buildOrganizationBriefSnapshot).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        viewerTimezone: "Europe/Berlin",
      })
    );
  });

  it("uses bucketed requestUntil when building the organization snapshot", async () => {
    await getWorkspaceBrief({ prisma, now: () => fixedNow }, {
      userId: USER_ID,
      organizationId: ORG_ID,
    });

    expect(orgSnapshot.buildOrganizationBriefSnapshot).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        organizationId: ORG_ID,
        requestUntil: new Date("2026-07-14T12:34:00.000Z"),
      })
    );
  });

  it("serves a factual brief directly from the snapshot", async () => {
    const result = await getWorkspaceBrief({ prisma, now: () => fixedNow }, {
      userId: USER_ID,
      organizationId: ORG_ID,
    });
    expect(result).toMatchObject({
      status: "ok",
      httpStatus: 200,
      meta: { source: "local" },
      brief: { projects: [{ projectId: PROJECT_ID, facts: expect.arrayContaining([
        { kind: "event_count", current: 1, previous: 0 },
      ]) }] },
    });
    if (result.status === "ok") expect(result.brief.requestId).toBe(result.requestId);
  });

  it("returns HTTP 422 for snapshot_too_large", async () => {
    vi.spyOn(orgSnapshot, "buildOrganizationBriefSnapshot").mockResolvedValue({
      ok: false,
      code: "snapshot_too_large",
      truncationSteps: ["drop_project"],
      droppedProjectIds: ["b0000000-0000-4000-8000-000000000002"],
      byteLength: 300_000,
    });

    const result = await getWorkspaceBrief({ prisma, now: () => fixedNow }, {
      userId: USER_ID,
      organizationId: ORG_ID,
    });

    expect(result.status).toBe("error");
    if (result.status !== "error") return;
    expect(result.httpStatus).toBe(422);
    expect(result.code).toBe("snapshot_too_large");
  });
});
