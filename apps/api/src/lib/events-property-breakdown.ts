import { Prisma } from "@prisma/client";
import { eventsExportWhere } from "./events-export.js";

export const EVENT_BREAKDOWN_MAX_ROWS = 50_000;
const GROUP_LIMIT = 25;
const VALUE_MAX_BYTES = 256;

export function parseEventPropertyKey(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" &&
    Buffer.byteLength(value, "utf8") <= 256 && !/[\u0000-\u001f\u007f]/u.test(value)
    ? value : null;
}

type BucketKind = "value" | "missing" | "too_long";
export type EventPropertyBreakdown = {
  total: number;
  buckets: { kind: BucketKind; value: unknown; count: number }[] | null;
};

export function eventPropertyBreakdownQuery(
  filter: Parameters<typeof eventsExportWhere>[0], property: string,
): Prisma.Sql {
  return Prisma.sql`
    WITH matched AS MATERIALIZED (
      SELECT properties::jsonb -> ${property}::text AS value
      FROM "Event" WHERE ${eventsExportWhere(filter)}
      LIMIT ${EVENT_BREAKDOWN_MAX_ROWS + 1}
    ), measured AS (
      SELECT COUNT(*)::int AS total FROM matched
    ), classified AS (
      SELECT CASE
        WHEN value IS NULL THEN 'missing'
        WHEN octet_length(value::text) > ${VALUE_MAX_BYTES} THEN 'too_long'
        ELSE 'value'
      END AS kind, value FROM matched
    ), grouped AS (
      SELECT kind, CASE WHEN kind = 'value' THEN value ELSE NULL END AS value,
        COUNT(*)::int AS count
      FROM classified
      GROUP BY 1, 2
      ORDER BY count DESC, kind, value
      LIMIT ${GROUP_LIMIT}
    )
    SELECT total, CASE WHEN total <= ${EVENT_BREAKDOWN_MAX_ROWS} THEN (
      SELECT COALESCE(json_agg(grouped ORDER BY count DESC, kind, value), '[]'::json)
      FROM grouped
    ) ELSE NULL END AS buckets FROM measured`;
}
