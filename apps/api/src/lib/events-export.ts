import { Prisma } from "@prisma/client";
import { buildEventWhereSql } from "./list-query-helpers.js";
import { parseTimeRangeQuery } from "./time-range.js";

export const EVENT_EXPORT_MAX_ROWS = 10_000;
export const EVENT_EXPORT_MAX_BYTES = 5 * 1024 * 1024;
const FIELDS = [
  "id", "created_at", "name", "app", "environment", "platform", "release",
  "user_id", "session_id", "anonymous_id", "sdk_version", "properties",
] as const;
type ExportRow = Record<(typeof FIELDS)[number], unknown>;
export type EventExportResult = { items: ExportRow[] | null };

export function eventsExportWhere(
  filter: Parameters<typeof buildEventWhereSql>[0]
): Prisma.Sql {
  const { gte, lte, ...identities } = filter;
  // Event.created_at is timestamp without time zone, with UTC stored by Prisma.
  // A timestamptz parameter otherwise makes PostgreSQL interpret the column
  // in the connection's timezone, shifting date boundaries.
  const since = gte ? Prisma.sql`AND created_at >= (${gte}::timestamptz AT TIME ZONE 'UTC')` : Prisma.empty;
  const until = lte ? Prisma.sql`AND created_at <= (${lte}::timestamptz AT TIME ZONE 'UTC')` : Prisma.empty;
  return Prisma.sql`${buildEventWhereSql(identities)} ${since} ${until}`;
}

export function eventExportQuery(
  filter: Parameters<typeof eventsExportWhere>[0]
): Prisma.Sql {
  return Prisma.sql`
    WITH matched AS MATERIALIZED (
      SELECT id, to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
        name, app, environment, platform, release,
        user_id, session_id, anonymous_id, sdk_version, properties
      FROM "Event" WHERE ${eventsExportWhere(filter)}
      ORDER BY "Event".created_at DESC, "Event".id DESC
      LIMIT ${EVENT_EXPORT_MAX_ROWS + 1}
    ), measured AS (
      SELECT COUNT(*) AS row_count,
        COALESCE(SUM(octet_length(row_to_json(matched)::text)), 0) AS bytes
      FROM matched
    )
    SELECT row_count, bytes,
      CASE WHEN row_count <= ${EVENT_EXPORT_MAX_ROWS} AND bytes <= ${EVENT_EXPORT_MAX_BYTES}
      THEN (SELECT COALESCE(json_agg(matched ORDER BY created_at DESC, id DESC), '[]'::json) FROM matched)
      ELSE NULL END AS items
    FROM measured`;
}

export function parseEventExportRange(query: { range?: string; from?: string; to?: string }) {
  if (!query.from && !query.to && (!query.range || ["all", "none"].includes(query.range))) {
    return { ok: true as const, range: {} };
  }
  return parseTimeRangeQuery(query);
}

export function serializeEventExport(items: ExportRow[], format: "csv" | "json") {
  if (format === "json") return JSON.stringify(items);
  const csvCell = (value: unknown) => {
    const raw = value == null ? "" : typeof value === "string" ? value : JSON.stringify(value);
    // Keep untrusted event names and identifiers inert when opened in spreadsheets.
    const safe = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return "\ufeff" + FIELDS.join(",") + "\r\n" +
    items.map((item) => FIELDS.map((field) => csvCell(item[field])).join(",") + "\r\n").join("");
}
