import { Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { requireSessionUser } from "../lib/auth-session.js";
import { prisma } from "../lib/db.js";
import { readOrganizationIdHeader } from "../lib/http-headers.js";
import { parseServerRequestRoutes } from "../lib/server-request-counts.js";
import {
  parseWebAnalyticsRoutes, shiftUtcDays, utcDayString, WEB_ANALYTICS_RETENTION_DAYS, webAnalyticsReportRange,
} from "../lib/web-analytics-config.js";

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const routeLimit = 25;

// These SQL fragments are fixed in the code and never derived from request values.
const sources = {
  browser: { table: Prisma.sql`"WebAnalyticsDaily"`, count: Prisma.sql`d.pageviews` },
  server: { table: Prisma.sql`"ServerRequestDaily"`, count: Prisma.sql`d.document_requests` },
};
type DayRow = { day: Date; count: string };
type RouteRow = { projectId: string; projectName: string; id: string; count: string };
type Tx = Prisma.TransactionClient;
type Range = NonNullable<ReturnType<typeof webAnalyticsReportRange>>;

function checkedCount(value: string) {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError("Workspace analytics count outside safe integer range");
  return count;
}

async function sourceReport(tx: Tx, organizationId: string, range: Range, source: keyof typeof sources) {
  const { table, count } = sources[source];
  const scope = Prisma.sql`FROM ${table} d JOIN "Project" p ON p.id = d.project_id
    WHERE p.organization_id = ${organizationId} AND p.deleted_at IS NULL
      AND d.day BETWEEN ${utcDayString(range.from)}::date AND ${utcDayString(range.to)}::date`;
  const dayRows = await tx.$queryRaw<DayRow[]>`SELECT d.day, SUM(${count})::text AS count ${scope} GROUP BY d.day`;
  const routeRows = await tx.$queryRaw<RouteRow[]>`SELECT p.id AS "projectId", p.name AS "projectName", d.route_id AS id,
      SUM(${count})::text AS count ${scope}
    GROUP BY p.id, p.name, d.route_id HAVING SUM(${count}) > 0
    ORDER BY SUM(${count}) DESC, p.id, d.route_id LIMIT ${routeLimit}`;
  const availableProject = { organization_id: organizationId, deleted_at: null };
  const enabledProjects = source === "browser"
    ? await tx.webAnalyticsSettings.count({ where: { enabled: true, project: availableProject } })
    : await tx.serverRequestSettings.count({ where: { enabled: true, project: availableProject } });
  // Only the route labels used in the limited report are needed; never select credentials or origins.
  const settingsArgs = {
    where: { project_id: { in: [...new Set(routeRows.map(row => row.projectId))] }, project: availableProject },
    select: { project_id: true as const, routes: true as const },
  };
  const settings = !routeRows.length ? [] : source === "browser"
    ? await tx.webAnalyticsSettings.findMany(settingsArgs)
    : await tx.serverRequestSettings.findMany(settingsArgs);
  const parse = source === "browser" ? parseWebAnalyticsRoutes : parseServerRequestRoutes;
  const labels = new Map(settings.map(s => [s.project_id, new Map(parse(s.routes).map(row => [row.id, row]))]));
  const top = routeRows.map(row => {
    const route = labels.get(row.projectId)?.get(row.id);
    return { projectId: row.projectId, projectName: row.projectName, id: row.id,
      label: route?.label ?? row.id, category: route?.category ?? "Other", count: checkedCount(row.count) };
  });
  const sparse = new Map(dayRows.map(row => [utcDayString(row.day), checkedCount(row.count)]));
  const daily: { day: string; count: number }[] = [];
  for (let d = range.from; d <= range.to; d = shiftUtcDays(d, 1)) {
    const day = utcDayString(d);
    daily.push({ day, count: sparse.get(day) ?? 0 });
  }
  const total = checkedCount(String(daily.reduce((sum, row) => sum + row.count, 0)));
  return { enabledProjects, daily, top, total };
}

export async function workspaceWebAnalyticsRoutes(app: FastifyInstance) {
  app.get<{ Params: { organizationId: string } }>("/v1/organizations/:organizationId/web-analytics", async (request, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const session = await requireSessionUser(request, reply);
    if (!session) return;
    const organizationId = request.params.organizationId.toLowerCase();
    if (!UUID.test(organizationId)) return reply.code(400).send({ error: "Invalid workspace ID" });
    const header = readOrganizationIdHeader(request);
    if (header && header.toLowerCase() !== organizationId) return reply.code(403).send({ error: "Workspace access denied" });
    const range = webAnalyticsReportRange(request.query, new Date());
    if (!range) return reply.code(400).send({ error: "Invalid UTC Web Analytics report range" });
    const report = await prisma.$transaction(async tx => {
      // Membership, project visibility and counts are resolved in a single consistent snapshot.
      const organization = await tx.organization.findFirst({
        where: { id: organizationId, deleted_at: null, memberships: { some: { user_id: session.userId } } },
        select: { id: true },
      });
      if (!organization) return null;
      const projectCount = await tx.project.count({ where: { organization_id: organization.id, deleted_at: null } });
      const browser = await sourceReport(tx, organization.id, range, "browser");
      const server = await sourceReport(tx, organization.id, range, "server");
      return {
        from: utcDayString(range.from), to: utcDayString(range.to), retentionDays: WEB_ANALYTICS_RETENTION_DAYS, projectCount,
        browser: {
          enabledProjects: browser.enabledProjects, totalPageviews: browser.total,
          days: browser.daily.map(({ day: date, count: pageviews }) => ({ date, pageviews })),
          routes: browser.top.map(({ count: pageviews, ...route }) => ({ ...route, pageviews })),
        },
        server: {
          enabledProjects: server.enabledProjects, totals: { documentRequests: server.total },
          daily: server.daily.map(({ day, count: documentRequests }) => ({ day, documentRequests })),
          routes: server.top.map(({ count: documentRequests, ...route }) => ({ ...route, documentRequests })),
        },
      };
    }, { isolationLevel: "RepeatableRead" });
    if (!report) return reply.code(403).send({ error: "Workspace access denied" });
    return reply.send(report);
  });
}
