import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { buildEventWhereSql } from "./list-query-helpers.js";

export type LatestEventByNameRow = {
  id: string;
  name: string;
  app: string;
  platform: string | null;
  environment: string | null;
  release: string | null;
  created_at: Date;
};

/** Point lookup against the project/name/time index, optionally skipping filtered rows. */
export function latestEventForNameSql(where: Prisma.Sql, name: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT e."id", e."name", e."app", e."platform", e."environment", e."release", e."created_at"
    FROM "Event" e
    WHERE ${where} AND e."name" = ${name}
    ORDER BY e."created_at" DESC
    LIMIT 1
  `;
}

/** Latest event row per name (one query instead of N findFirst calls). */
export async function fetchLatestEventsByName(
  prisma: PrismaClient,
  params: {
    projectId: string;
    since?: Date;
    until?: Date;
    app?: string;
    environment?: string;
    platform?: string;
    release?: string;
    propertiesContains?: string;
    q?: string;
    names: string[];
  }
): Promise<Map<string, LatestEventByNameRow>> {
  const { names } = params;
  if (names.length === 0) return new Map();

  const whereSql = buildEventWhereSql({
    projectId: params.projectId,
    appId: params.app,
    environment: params.environment,
    platform: params.platform,
    release: params.release,
    propertiesContains: params.propertiesContains,
    q: params.q,
    gte: params.since,
    lte: params.until,
  });
  const nameList = Prisma.join([...new Set(names)]);

  const rows = await prisma.$queryRaw<LatestEventByNameRow[]>(Prisma.sql`
    SELECT latest.*
    FROM unnest(ARRAY[${nameList}]::text[]) AS requested(name)
    CROSS JOIN LATERAL (
      ${latestEventForNameSql(whereSql, Prisma.sql`requested.name`)}
    ) latest
  `);

  return new Map(rows.map((row) => [row.name, row]));
}
