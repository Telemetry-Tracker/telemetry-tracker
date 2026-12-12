import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "./db.js";
import {
  fetchReleasesPageSummary,
  resolveReleasesSummaryWindow,
} from "./releases-page-summary.js";
import {
  fetchSessionsPageSummary,
  resolveSessionsSummaryWindow,
} from "./sessions-page-summary.js";
import { getOverviewErrorCountsPair, getOverviewEventWindowStats, getOverviewSessionsPair } from "./overview-stats.js";
import { fetchOverviewRequestMetrics } from "./overview-kpi.js";
import { listEventNamesGrouped } from "./events-list-query.js";
import { listSessionsEnriched } from "./sessions-list-query.js";

const runDbIntegration = process.env.RUN_DB_INTEGRATION_TESTS === "true";

describe.skipIf(!runDbIntegration)("dashboard summary query semantics (integration)", () => {
  let organizationId: string | undefined;
  let projectId: string | undefined;

  const until = new Date("2026-06-28T12:00:00.000Z");
  const since = new Date(until.getTime() - 24 * 60 * 60 * 1000);
  const previousUntil = since;
  const previousSince = new Date(since.getTime() - 24 * 60 * 60 * 1000);
  const oldAt = new Date("2026-05-01T12:00:00.000Z");
  const windowAt = new Date("2026-06-28T06:00:00.000Z");

  beforeAll(async () => {
    const suffix = randomBytes(8).toString("hex");
    const org = await prisma.organization.create({
      data: {
        name: `Query perf org ${suffix}`,
        projects: {
          create: {
            name: "Query perf project",
            slug: `query-perf-${suffix}`,
          },
        },
      },
      include: { projects: true },
    });
    organizationId = org.id;
    projectId = org.projects[0]!.id;

    await prisma.session.createMany({
      data: [
        {
          project_id: projectId,
          session_id: "sess-old-user",
          app: "web",
          platform: "web",
          environment: "production",
          release: "1.0.0",
          user_id: "user-returning",
          anonymous_id: "anon-linked",
          started_at: oldAt,
          ended_at: new Date(oldAt.getTime() + 60_000),
        },
        {
          project_id: projectId,
          session_id: "sess-window-returning",
          app: "web",
          platform: "web",
          environment: "production",
          release: "2.0.0",
          user_id: "user-returning",
          started_at: windowAt,
          ended_at: new Date(windowAt.getTime() + 120_000),
        },
        {
          project_id: projectId,
          session_id: "sess-window-new",
          app: "web",
          platform: "web",
          environment: "production",
          release: "2.0.0",
          user_id: "user-new",
          started_at: new Date(windowAt.getTime() + 1_000),
          ended_at: new Date(windowAt.getTime() + 91_000),
        },
        {
          project_id: projectId,
          session_id: "sess-window-anon",
          app: "web",
          platform: "web",
          environment: "production",
          release: "2.0.0",
          anonymous_id: "anon-linked",
          started_at: new Date(windowAt.getTime() + 2_000),
          ended_at: new Date(windowAt.getTime() + 7_000),
        },
      ],
    });

    await prisma.event.createMany({
      data: [
        {
          project_id: projectId,
          app: "web",
          platform: "web",
          environment: "production",
          release: "1.0.0",
          name: "legacy_page",
          session_id: "sess-old-user",
          user_id: "user-returning",
          created_at: oldAt,
        },
        {
          project_id: projectId,
          app: "web",
          platform: "web",
          environment: "production",
          release: "2.0.0",
          name: "page_view",
          session_id: "sess-window-returning",
          user_id: "user-returning",
          created_at: windowAt,
        },
        {
          project_id: projectId,
          app: "web",
          platform: "web",
          environment: "production",
          release: "2.0.0",
          name: "page_view",
          session_id: "sess-window-new",
          user_id: "user-new",
          created_at: windowAt,
        },
        {
          project_id: projectId,
          app: "web",
          platform: "web",
          environment: "production",
          release: "2.0.0",
          name: "click",
          session_id: "sess-window-anon",
          anonymous_id: "anon-linked",
          created_at: windowAt,
        },
        {
          project_id: projectId,
          app: "web",
          platform: "web",
          environment: "production",
          release: "2.0.0",
          name: "$request",
          session_id: "sess-window-returning",
          properties: { duration_ms: 120 },
          created_at: windowAt,
        },
      ],
    });

    const group = await prisma.errorGroup.create({
      data: {
        project_id: projectId,
        fingerprint: `fp-${suffix}`,
        message: "boom",
        app: "web",
        environment: "production",
        release: "2.0.0",
        platform: "web",
        last_seen: windowAt,
        first_seen: windowAt,
      },
    });
    await prisma.errorOccurrence.create({
      data: {
        error_group_id: group.id,
        release: "2.0.0",
        platform: "web",
        environment: "production",
        session_id: "sess-window-returning",
        user_id: "user-returning",
        created_at: windowAt,
      },
    });
  });

  afterAll(async () => {
    if (organizationId) {
      await prisma.organization.delete({ where: { id: organizationId } }).catch(() => {});
    }
  });

  it("keeps historical-only releases and window KPI counts", async () => {
    const filter = { range: { gte: windowAt, lte: new Date(windowAt.getTime() + 2_000) } };
    const window = resolveReleasesSummaryWindow(filter.range, until);
    const summary = await fetchReleasesPageSummary(prisma, filter, projectId!, window);

    const v1 = summary.items.find((r) => r.releaseKey === "1.0.0");
    const v2 = summary.items.find((r) => r.releaseKey === "2.0.0");
    expect(v1).toBeDefined();
    expect(v1?.events).toBe(0);
    expect(v1?.sessions).toBe(0);
    expect(v1?.firstSeenAt).toBe(oldAt.toISOString());
    expect(v1?.lastSeenAt).toBe(oldAt.toISOString());
    expect(v2?.firstSeenAt).toBe(windowAt.toISOString());
    expect(v2?.lastSeenAt).toBe(filter.range.lte.toISOString());
    expect(v2?.events).toBe(4);
    expect(v2?.sessions).toBe(3);
    expect(v2?.errors).toBe(1);
    expect(summary.totals.events).toBe(4);
    expect(summary.totals.sessions).toBe(3);
    expect(summary.totals.errors).toBe(1);
  });

  it("counts linked anonymous window sessions as returning users", async () => {
    const filter = { range: { gte: since, lte: until } };
    const window = resolveSessionsSummaryWindow(filter.range, until);
    const summary = await fetchSessionsPageSummary(prisma, filter, projectId!, window);

    expect(summary.totalSessions).toBe(3);
    expect(summary.distinctUsers).toBe(2);
    expect(summary.userCohorts.returningUsers).toBe(1);
    expect(summary.userCohorts.newUsers).toBe(1);
    expect(summary.crashFreeRatePct).toBeCloseTo((2 / 3) * 100, 5);
  });

  it("bounds event window stats to the requested range", async () => {
    const stats = await getOverviewEventWindowStats(prisma, {
      projectId: projectId!,
      since,
      until,
      previousSince,
      previousUntil,
    });
    expect(stats.eventsCount).toBe(4);
    expect(stats.eventsPrevious).toBe(0);
    expect(stats.distinctEventNames).toBe(3);
  });

  it("keeps grouped event totals and share across pages, including an empty page", async () => {
    const filter = { range: { gte: since, lte: until } };
    const args = [prisma, filter, projectId!, "count", "desc"] as const;
    const first = await listEventNamesGrouped(...args, 0, 1);
    expect(first.total).toBe(3);
    expect(first.totalInRange).toBe(4);
    expect(first.rows).toMatchObject([{ name: "page_view", count_in_range: 2, share_pct: 50 }]);
    expect(await listEventNamesGrouped(...args, 3, 1)).toEqual({
      total: 3,
      totalInRange: 4,
      rows: [],
    });
    const allTime = await listEventNamesGrouped(prisma, { range: {} }, projectId!, "name", "asc", 0, 10);
    expect(allTime.total).toBe(4);
    expect(allTime.totalInRange).toBe(5);
    expect(allTime.rows.map((row) => row.name)).toEqual(["$request", "click", "legacy_page", "page_view"]);
    const empty = { range: { gte: new Date("2026-07-01T00:00:00.000Z") } };
    expect(await listEventNamesGrouped(prisma, empty, projectId!, "name", "asc", 0, 10))
      .toEqual({ total: 0, totalInRange: 0, rows: [] });
  });

  it("pages session list rows without changing default sort order", async () => {
    const { total, rows } = await listSessionsEnriched(
      prisma,
      { range: { gte: since, lte: until } },
      projectId!,
      { gte: since, lte: until },
      "started_at",
      "desc",
      0,
      10
    );
    expect(total).toBe(3);
    expect(rows).toHaveLength(3);
    expect(rows[0]?.session_id).toBe("sess-window-anon");
  });

  it("counts a compare window after the main window and keeps its upper bound exclusive", async () => {
    const mainStart = new Date("2026-07-02T00:00:00Z");
    const mainEnd = new Date("2026-07-03T00:00:00Z");
    const laterStart = new Date("2026-07-05T00:00:00Z");
    const laterEnd = new Date("2026-07-06T00:00:00Z");
    const dates = [mainStart, mainEnd, laterStart, laterEnd];
    const project_id = projectId!;
    const app = "compare-fixture";
    await prisma.event.createMany({ data: dates.map((created_at, index) => ({
      project_id, app, created_at, user_id: `comparison-user-${index}`, name: "$request",
      properties: { duration_ms: [300, "1200.0", 1300, 10][index] },
    })) });
    await prisma.session.createMany({ data: dates.map((started_at, index) => ({
      project_id, app, started_at, session_id: `comparison-session-${index}`,
    })) });
    const error = await prisma.errorGroup.create({ data: {
      project_id, app, fingerprint: "compare-fixture", message: "Synthetic compare fixture",
    } });
    await prisma.errorOccurrence.createMany({ data: dates.map((created_at) => ({
      error_group_id: error.id, created_at,
    })) });

    const scope = { projectId: project_id, app, since: mainStart, until: mainEnd };
    const pair = { ...scope, previousSince: laterStart, previousUntil: laterEnd };
    expect(await getOverviewEventWindowStats(prisma, pair)).toMatchObject({
      eventsCount: 2, eventsPrevious: 1, activeUsers: { current: 2, previous: 1 },
    });
    expect(await getOverviewSessionsPair(prisma, scope, laterStart, laterEnd)).toEqual({ current: 2, previous: 1 });
    expect(await getOverviewErrorCountsPair(prisma, pair)).toEqual({ current: 2, previous: 1 });
    expect(await fetchOverviewRequestMetrics(prisma, scope, laterStart, laterEnd, "day")).toEqual({
      available: true, avgResponseMs: 750, avgResponseMsPrevious: 1300, apdex: 0.75, apdexPrevious: 0,
      requestCount: 2, sparklines: {
        avgResponseMs: [{ t: mainStart.toISOString(), count: 300 }, { t: mainEnd.toISOString(), count: 1200 }],
        apdexPct: [{ t: mainStart.toISOString(), count: 100 }, { t: mainEnd.toISOString(), count: 50 }],
      },
    });
  });

  it("keeps all timed requests in the KPI when chart buckets are capped", async () => {
    const project_id = projectId!;
    const start = new Date("2026-01-01T00:00:00Z");
    const end = new Date("2026-07-01T00:00:00Z");
    const app = "long-request-fixture";
    await prisma.event.createMany({ data: [
      { project_id, app, name: "$request", created_at: start, properties: { duration_ms: 100 } },
      { project_id, app, name: "$request", created_at: end, properties: { duration_ms: 300 } },
      { project_id, app, name: "$request", created_at: end, properties: { duration_ms: "invalid" } },
    ] });
    const future = new Date("2027-01-01T00:00:00Z");
    const metrics = await fetchOverviewRequestMetrics(prisma,
      { projectId: project_id, app, since: start, until: end },
      future, new Date("2027-07-01T00:00:00Z"), "day");
    expect(metrics).toMatchObject({ available: true, requestCount: 2, avgResponseMs: 200 });
    if (!metrics.available) return;
    expect(metrics.sparklines.avgResponseMs).toHaveLength(120);
    expect(metrics.sparklines.avgResponseMs.at(-1)).toEqual({ t: end.toISOString(), count: 300 });
  });

  it("uses the same matching latest event for grouped metadata and drilldown ID", async () => {
    const project_id = projectId!;
    const base = { project_id, app: "latest-fixture", name: "metadata", release: " 2.0.0 " };
    const expected = await prisma.event.create({ data: {
      ...base, platform: "matching", created_at: new Date("2026-07-02T12:00:00Z"),
      properties: { text: "needle" },
    } });
    await prisma.event.createMany({ data: [
      { ...base, platform: "old", created_at: new Date("2026-07-01T10:00:00Z"), properties: { text: "needle" } },
      { ...base, platform: "out-of-range", created_at: new Date("2026-07-05T10:00:00Z"), properties: { text: "needle" } },
      { ...base, platform: "wrong-query", created_at: new Date("2026-07-02T15:00:00Z"), properties: { text: "unrelated" } },
    ] });
    const result = await listEventNamesGrouped(prisma, {
      appId: base.app, release: "2.0.0", q: "needle",
      range: { gte: new Date("2026-07-02T00:00:00Z"), lte: new Date("2026-07-03T00:00:00Z") },
    }, project_id, "last_seen", "desc", 0, 1);
    expect(result).toMatchObject({
      total: 1, totalInRange: 1,
      rows: [{ platform: "matching", count: 3, count_in_range: 1, latest_event_id: expected.id }],
    });
  });

  it("uses event time for open-session totals even on an empty page", async () => {
    const project_id = projectId!;
    const started_at = new Date("2026-07-07T10:00:00Z");
    const app = "duration-fixture";
    await prisma.session.createMany({ data: [
      { project_id, app, started_at, session_id: "open" },
      { project_id, app, started_at, session_id: "closed", ended_at: new Date(+started_at + 10_000) },
    ] });
    await prisma.event.createMany({ data: [
      { project_id, app, name: "test", session_id: "open", created_at: new Date(+started_at + 42_000) },
      { project_id, app, name: "test", session_id: "closed", created_at: new Date(+started_at + 95_000) },
      { project_id, app: "other", name: "test", session_id: "open", created_at: new Date(+started_at + 120_000) },
    ] });
    const started = { gte: started_at, lte: new Date(+started_at + 100_000) };
    const result = await listSessionsEnriched(prisma, { appId: app, range: started },
      project_id, started, "started_at", "desc", 2, 1);
    expect(result).toEqual({ total: 2, rows: [], maxDurationSec: 42 });
  });
});
