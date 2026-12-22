const EVENT_EXPORT_FILTERS = [
  "app", "environment", "range", "from", "to", "name", "platform",
  "release", "propertiesContains", "q",
] as const;

/** Grouping, sorting, summary comparison and pagination never restrict raw export. */
export function eventsExportHref(
  filters: Record<string, string>,
  format: "csv" | "json"
): string {
  const params = eventAnalysisParams(filters);
  params.set("format", format);
  return "/api/events/export?" + params.toString();
}

export function eventPropertyBreakdownHref(filters: Record<string, string>, property: string) {
  const params = eventAnalysisParams(filters);
  params.set("property", property);
  return "/api/events/property-breakdown?" + params.toString();
}

function eventAnalysisParams(filters: Record<string, string>) {
  const params = new URLSearchParams();
  for (const key of EVENT_EXPORT_FILTERS) {
    if (filters[key]) params.set(key, filters[key]);
  }
  return params;
}

export function eventOccurrencesParams(
  filters: Record<string, string>, name: string, cursor?: string,
) {
  const params = eventAnalysisParams(filters);
  params.set("name", name);
  if (cursor) params.set("cursor", cursor);
  return params;
}

export function eventOccurrencesHref(
  filters: Record<string, string>, name: string, cursor?: string,
) {
  return "/dashboard/events/occurrences?" + eventOccurrencesParams(filters, name, cursor).toString();
}
