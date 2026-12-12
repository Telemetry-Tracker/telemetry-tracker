import { formatDistanceToNow } from "date-fns";

export function formatRelativeTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return formatDistanceToNow(d, { addSuffix: true });
}

let absoluteTimeFormatter: Intl.DateTimeFormat | undefined;

/** Full local date/time for tooltips and accessibility. */
export function formatAbsoluteTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  absoluteTimeFormatter ??= new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return absoluteTimeFormatter.format(d);
}
