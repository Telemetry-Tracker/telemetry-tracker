import { assert, describe, expect, it } from "vitest";
import {
  BRIEF_MAX_PROJECTS,
  BRIEF_MAX_SNAPSHOT_BYTES,
  BRIEF_MESSAGE_MAX_CHARS,
  BRIEF_SCHEMA_VERSION,
} from "./brief-constants.js";
import { briefSnapshotRequestSchema, type BriefSnapshotRequest } from "./brief-contracts.js";
import { enforceBriefSnapshotSizeLimits, snapshotByteLength } from "./brief-snapshot-size.js";

const ORG_ID = "c0000000-0000-4000-8000-000000000003";

function projectId(index: number) {
  return `${String(index).padStart(8, "0")}-0000-4000-8000-000000000001`;
}

function candidate(message: string) {
  return {
    id: "d0000000-0000-4000-8000-000000000004",
    message,
    app: "web",
    firstSeen: "2026-07-12T10:00:00.000Z",
    lastSeen: "2026-07-14T11:00:00.000Z",
    occurrences: { count: 10, previous: 2 },
    affectedUsers: { count: 5, previous: 1 },
    topBrowsers: [{ browser: "Safari", count: 3 }],
    topOs: [{ os: "macOS", count: 3 }],
  };
}

function projectSnapshot(projectId: string, name: string, errors: number, events: number) {
  return {
    projectId,
    projectName: name,
    projectSlug: name.toLowerCase(),
    window: {
      since: "2026-07-07T12:00:00.000Z",
      until: "2026-07-14T12:00:00.000Z",
      previousSince: "2026-06-30T12:00:00.000Z",
      previousUntil: "2026-07-07T12:00:00.000Z",
      durationMs: 7 * 24 * 60 * 60 * 1000,
    },
    kpis: {
      errors: { count: errors, previous: 1 },
      events: { count: events, previous: 1 },
      sessions: { count: 1, previous: 1 },
      activeUsers: { count: 1, previous: 1 },
      errorRatePct: { value: 1, previous: 1 },
    },
    releases: {
      byErrorOccurrences: [{ release: "v1.0.0", errorOccurrences: 1, eventRows: 1 }],
    },
    environments: {
      byEventRows: [{ environment: "production", count: 10 }],
    },
    sessionsSummary: {
      avgDurationSec: { value: 10, previous: 9 },
    },
    errorGroups: {
      firstSeenInWindow: [candidate("alpha")],
      byOccurrenceCount: [candidate("beta")],
      byAbsoluteDelta: [candidate("gamma")],
    },
  };
}

function snapshot(projects: BriefSnapshotRequest["projects"]): BriefSnapshotRequest {
  return {
    schemaVersion: BRIEF_SCHEMA_VERSION,
    requestId: "e0000000-0000-4000-8000-000000000005",
    generatedAt: "2026-07-14T12:00:00.000Z",
    organizationId: ORG_ID,
    viewer: {},
    projects,
  };
}

describe("enforceBriefSnapshotSizeLimits", () => {
  it("does not mutate the original snapshot", () => {
    const original = snapshot([projectSnapshot(projectId(0), "Alpha", 5, 50)]);
    const cloneBefore = structuredClone(original);
    const result = enforceBriefSnapshotSizeLimits(original);
    expect(original).toEqual(cloneBefore);
    expect(result.ok).toBe(true);
  });

  it("truncates oversized snapshots and reports the resulting byte length", () => {
    const message = "x".repeat(BRIEF_MESSAGE_MAX_CHARS);
    const projects = Array.from({ length: 20 }, (_, i) => {
      return {
        ...projectSnapshot(projectId(i), `project-${i}`, 100 - i, 1000 - i),
        errorGroups: {
          firstSeenInWindow: Array.from({ length: 10 }, () => candidate(message)),
          byOccurrenceCount: Array.from({ length: 10 }, () => candidate(message)),
          byAbsoluteDelta: Array.from({ length: 10 }, () => candidate(message)),
        },
      };
    });
    const original = snapshot(projects);
    expect(snapshotByteLength(original)).toBeGreaterThan(BRIEF_MAX_SNAPSHOT_BYTES);

    const result = enforceBriefSnapshotSizeLimits(original);
    assert(result.ok);
    expect(result.meta.truncated).toBe(true);
    expect(result.meta.byteLength).toBe(snapshotByteLength(result.snapshot));
    expect(result.meta.byteLength).toBeLessThanOrEqual(BRIEF_MAX_SNAPSHOT_BYTES);
  });

  it("records the lowest-activity project when shortening messages is insufficient", () => {
    // Three-byte characters keep the payload over budget after the 100-character
    // message cut, without exceeding any field's character limit.
    const projects = Array.from({ length: BRIEF_MAX_PROJECTS }, (_, i) => {
      const project = projectSnapshot(projectId(i), "界".repeat(64), i === 1 ? 1 : 100, 100);
      return {
        ...project,
        projectName: "界".repeat(120),
        errorGroups: {
          ...project.errorGroups,
          firstSeenInWindow: Array.from({ length: 3 }, () => ({
            ...candidate("界".repeat(100)),
            app: "界".repeat(64),
            environment: "界".repeat(64),
            release: "界".repeat(128),
            occurrences: { count: 1_000_000, previous: 900_000 },
            affectedUsersPct: { value: 25, previous: 20 },
          })),
        },
      };
    });
    const original = briefSnapshotRequestSchema.parse(snapshot(projects));
    const lowest = projectId(1);

    const result = enforceBriefSnapshotSizeLimits(original);
    assert(result.ok);
    expect(result.meta.droppedProjectIds[0]).toBe(lowest);
    expect(result.meta.truncationSteps).toContain(`dropped.project:${lowest}`);
    expect(result.snapshot.projects.map((p) => p.projectId)).not.toContain(lowest);
    expect(Buffer.byteLength(JSON.stringify(result.snapshot))).toBeLessThanOrEqual(
      BRIEF_MAX_SNAPSHOT_BYTES
    );
  });
});
