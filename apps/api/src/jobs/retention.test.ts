import { afterEach, describe, expect, it, vi } from "vitest";
import { Prisma, PlanTier } from "@prisma/client";
import { runRetentionSweep } from "./retention.js";

const freeOrg = { plan_tier: PlanTier.FREE, stripe_subscription_status: null, deleted_at: null };
const project = (id = "project-1") => ({ id, organization_id: "org-" + id, organization: freeOrg });
const sqlText = (query: unknown): string =>
  typeof query === "object" && query !== null && "strings" in query
    ? (query as { strings: string[] }).strings.join("?") : String(query);
const sqlValues = (query: unknown): unknown[] =>
  typeof query === "object" && query !== null && "values" in query
    ? (query as { values: unknown[] }).values : [];

function mockDb(ids = ["project-1"]) {
  let activeId = "";
  const tx = {
    $queryRaw: vi.fn(async (query: Prisma.Sql) => {
      const sql = sqlText(query);
      if (sql.includes("FOR SHARE OF p, o")) {
        activeId = String(sqlValues(query)[0]);
        return [{ organization_id: "org-" + activeId, plan_tier: PlanTier.FREE, stripe_subscription_status: null }];
      }
      if (sql.includes("COUNT(*)")) return [{ count: 0n }];
      return [];
    }),
    $executeRaw: vi.fn(async (query: Prisma.Sql) => {
      const sql = sqlText(query);
      if (sql.includes('DELETE FROM "Session"')) return 1;
      if (sql.includes('DELETE FROM "SourceMapArtifact"')) return 3;
      return 0;
    }),
    checkInMonitor: { findMany: vi.fn(async () => []) },
    errorGroup: { findMany: vi.fn(async () => []), count: vi.fn(async () => 3) },
    event: { count: vi.fn(async () => 2) },
    session: { count: vi.fn(async () => 1) },
  };
  // Prisma tagged calls normally carry a template plus arguments; normalize the
  // same way as Prisma for SQL predicate and binding assertions in these mocks.
  const adapt = (impl: (query: Prisma.Sql) => Promise<unknown>) =>
    (strings: TemplateStringsArray, ...values: unknown[]) => impl(Prisma.sql(strings, ...values as never[]));
  const prisma = {
    project: {
      findMany: vi.fn(async ({ take, where }: { take: number; where: { id?: { gt?: string } } }) =>
        ids.filter(id => !where.id?.gt || id > where.id.gt).map(project).slice(0, take)),
    },
    $transaction: vi.fn(async (fn: (arg: unknown) => Promise<unknown>) =>
      fn({ ...tx, $queryRaw: adapt(tx.$queryRaw), $executeRaw: adapt(tx.$executeRaw) })),
  };
  return { prisma, tx, activeId: () => activeId };
}

describe("runRetentionSweep", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("expires closed sessions by end time and open sessions after the original grace period", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-06T10:00:00.000Z"));
    const { prisma, tx } = mockDb();
    const result = await runRetentionSweep(prisma as never);
    expect(result.sessionsDeleted).toBe(1);
    expect(result.sourceMapsDeleted).toBe(3);
    expect(result.projectsFailed).toBe(0);
    const session = tx.$executeRaw.mock.calls.map(([q]) => q)
      .find(q => sqlText(q).includes('DELETE FROM "Session"'))!;
    expect(sqlText(session)).toContain("t.ended_at < (?::timestamptz AT TIME ZONE 'UTC')");
    expect(sqlText(session)).toContain("t.ended_at IS NULL AND t.started_at < (?::timestamptz AT TIME ZONE 'UTC')");
    expect(sqlValues(session)).toContainEqual(new Date("2026-04-22T10:00:00.000Z"));
    expect(sqlValues(session)).toContainEqual(new Date("2026-04-15T10:00:00.000Z"));
    expect(sqlValues(session)).toContain("project-1");
    const maps = tx.$executeRaw.mock.calls.map(([q]) => q)
      .find(q => sqlText(q).includes('DELETE FROM "SourceMapArtifact"'))!;
    expect(sqlText(maps)).toContain("NOT EXISTS");
    expect(sqlText(maps)).toContain("eg.project_id = t.project_id");
    expect(sqlText(maps)).toContain("eg.release = t.release");
    expect(sqlText(maps)).toContain("eg.last_seen >=");
  });

  it("dry-run counts without deleting or updating", async () => {
    const { prisma, tx } = mockDb();
    tx.$queryRaw.mockImplementation(async query => {
      const sql = sqlText(query);
      if (sql.includes("FOR SHARE OF")) return [{ organization_id: "org-project-1", plan_tier: PlanTier.FREE, stripe_subscription_status: null }];
      if (sql.includes("ErrorOccurrence")) return [{ count: 8n }];
      if (sql.includes("SourceMapArtifact")) return [{ count: 5n }];
      return [{ count: 0n }];
    });
    const result = await runRetentionSweep(prisma as never, { dryRun: true });
    expect(result).toEqual({ projectsProcessed: 1, projectsFailed: 0, errorOccurrencesDeleted: 8,
      eventsDeleted: 2, sessionsDeleted: 1, errorGroupsDeleted: 3, sourceMapsDeleted: 5 });
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(tx.checkInMonitor.findMany).not.toHaveBeenCalled();
  });

  it("loads projects in keyset batches without skipping or double-processing", async () => {
    const { prisma, tx } = mockDb(["project-a", "project-b", "project-c"]);
    const result = await runRetentionSweep(prisma as never, { projectBatchSize: 2 });
    expect(result.projectsProcessed).toBe(3);
    expect(result.projectsFailed).toBe(0);
    expect(prisma.project.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.project.findMany.mock.calls[0]?.[0]).toMatchObject({ take: 2, orderBy: { id: "asc" }, where: { deleted_at: null } });
    expect(prisma.project.findMany.mock.calls[1]?.[0].where).toEqual({ deleted_at: null, id: { gt: "project-b" } });
    const sessionQueries = tx.$executeRaw.mock.calls.map(([q]) => q).filter(q => sqlText(q).includes('DELETE FROM "Session"'));
    expect(sessionQueries.map(q => sqlValues(q)[0])).toEqual(["project-a", "project-b", "project-c"]);
  });

  it("commits bounded pages, tracks partial work, and continues after one project fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { prisma, tx, activeId } = mockDb(["project-a", "project-b", "project-c"]);
    let page = 0;
    tx.$executeRaw.mockImplementation(async query => {
      if (!sqlText(query).includes('DELETE FROM "Event"')) return 0;
      expect(sqlText(query)).toContain("LIMIT ?");
      expect(sqlValues(query)).toContain(2);
      if (activeId() === "project-b") {
        page++;
        if (page === 1) return 2;
        throw new Error("simulated project-b failure");
      }
      return 1;
    });
    const result = await runRetentionSweep(prisma as never, { rowBatchSize: 2 });
    expect(result.projectsProcessed).toBe(2);
    expect(result.projectsFailed).toBe(1);
    expect(result.eventsDeleted).toBe(4);
    const logged = JSON.parse(String(errorSpy.mock.calls[0]?.[0]));
    expect(logged).toMatchObject({ job: "retention", projectId: "project-b", committed: { ev: 2 } });
  });

  it("fails closed before any more writes when the plan changes", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { prisma, tx } = mockDb();
    let read = 0;
    tx.$queryRaw.mockImplementation(async query => {
      if (sqlText(query).includes("FOR SHARE OF")) {
        read++;
        return [{ organization_id: "org-project-1", plan_tier: read > 3 ? PlanTier.PRO : PlanTier.FREE,
          stripe_subscription_status: null }];
      }
      return [];
    });
    const result = await runRetentionSweep(prisma as never, { rowBatchSize: 2 });
    expect(result.projectsFailed).toBe(1);
    expect(result.eventsDeleted).toBe(0);
    expect(tx.$executeRaw.mock.calls.some(([q]) => sqlText(q).includes('DELETE FROM "Session"'))).toBe(false);
    expect(errorSpy.mock.calls[0]?.[0]).toContain("effective plan changed");
  });
});
