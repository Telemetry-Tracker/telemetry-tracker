import { Prisma } from "@prisma/client";
import { eventsExportWhere } from "./events-export.js";

export const EVENT_OCCURRENCES_PAGE_SIZE = 50;
type Cursor = { at: string; id: string };
export function parseOccurrenceCursor(raw: unknown): Cursor | null {
  if (typeof raw !== "string" || raw.length > 1024 || !/^[\w-]+$/.test(raw)) return null;
  try {
    const { at, id } = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof at === "string" && Number.isFinite(Date.parse(at)) && new Date(at).toISOString() === at &&
        typeof id === "string" && id.length > 0 && id.length <= 256) return { at, id };
  } catch { /* malformed cursor */ }
  return null;
}
export function eventOccurrenceQuery(
  filter: Parameters<typeof eventsExportWhere>[0], cursor: Cursor | null,
) {
  const after = cursor ? Prisma.sql`AND (created_at, id) <
    ((${cursor.at}::timestamptz AT TIME ZONE 'UTC'), ${cursor.id})` : Prisma.empty;
  return Prisma.sql`SELECT id, created_at, name, app, environment, platform, release
    FROM "Event" WHERE ${eventsExportWhere(filter)} ${after}
    ORDER BY created_at DESC, id DESC LIMIT ${EVENT_OCCURRENCES_PAGE_SIZE + 1}`;
}
export function occurrencePage<T extends { id: string; created_at: Date }>(rows: T[]) {
  const items = rows.slice(0, EVENT_OCCURRENCES_PAGE_SIZE);
  const last = items.at(-1);
  const next = last && rows.length > items.length
    ? Buffer.from(JSON.stringify({ at: last.created_at.toISOString(), id: last.id })).toString("base64url")
    : null;
  return { items, next };
}
