import Link from "next/link";
import { dashboardEventAnalysisFetch } from "@/lib/dashboard-api";
import { parseTimeRangeQuery } from "@/lib/time-range";
import { eventOccurrencesHref, eventOccurrencesParams } from "@/lib/events-export-url";

type Query = Record<string, string | string[] | undefined>;
type Occurrence = {
  id: string; created_at: string; name: string; app: string;
  environment: string | null; platform: string | null; release: string | null;
};

export default async function EventOccurrencesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const filters = Object.fromEntries(Object.entries(query).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  ));
  const { name = "", cursor } = filters;
  // Freeze rolling dates for this navigation sequence, so page 2 does not
  // shift its date boundaries while a user is reading page 1.
  const relative = !filters.from && !filters.to && filters.range && !["all", "none"].includes(filters.range)
    ? parseTimeRangeQuery({ range: filters.range }) : null;
  const snapshot = relative?.ok ? {
    ...filters, from: relative.range.gte.toISOString(), to: relative.range.lte.toISOString(),
  } : filters;
  const result = await dashboardEventAnalysisFetch(
    "occurrences", eventOccurrencesParams(snapshot, name, cursor),
  );
  const body: { items: Occurrence[]; next: string | null } | null = result.ok ? await result.json() : null;
  const back = new URLSearchParams(new URL(eventOccurrencesHref(filters, name), "http://localhost").search);
  back.delete("name");
  return (
    <main className="space-y-4">
      <Link href={"/dashboard/events?" + back.toString()} className="underline">Back to Events</Link>
      <h1 className="break-all text-2xl font-semibold">{name}</h1>
      <p className="text-sm text-muted-foreground">Matching occurrences, newest first. Open an occurrence to see its properties.</p>
      {!body ? <p role="alert">Could not load matching occurrences.</p> :
        body.items.length === 0 ? <p>No matching occurrences.</p> : (
          <ul className="divide-y">
            {body.items.map((row) => (
              <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2">
                <Link href={`/dashboard/events/${encodeURIComponent(row.id)}`} className="underline">
                  <time dateTime={row.created_at}>{row.created_at}</time>
                </Link>
                <span className="break-all">{[row.app, row.environment, row.platform, row.release].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        )}
      <nav aria-label="Occurrence pages" className="flex gap-4">
        {cursor && <Link className="underline" href={eventOccurrencesHref(filters, name)}>Newest occurrences</Link>}
        {body?.next && <Link className="underline" href={eventOccurrencesHref(snapshot, name, body.next)}>Older occurrences</Link>}
      </nav>
    </main>
  );
}
