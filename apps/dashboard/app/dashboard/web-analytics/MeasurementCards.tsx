import { measurements, type Measurement, type MeasurementReading } from "./measurement";

const number = new Intl.NumberFormat("en-US");
export function MeasurementCards({ browser, server, selected, query = "" }: {
  browser: MeasurementReading; server: MeasurementReading; selected?: Measurement; query?: string;
}) {
  const readings = { browser, server };
  return (
    <div className="grid gap-3 sm:grid-cols-2" aria-label="Separate Web Analytics measurements">
      {(["browser", "server"] as const).map((source) => {
        const { value, note } = readings[source];
        const tile = <>
          <div className="text-sm font-medium text-muted-foreground">{measurements[source].label}</div>
          <div className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value === null ? <abbr title={note} className="no-underline">—</abbr> : number.format(value)}</div>
          {note && <div className="mt-1 text-xs text-muted-foreground">{note}</div>}
        </>;
        const style = "min-w-0 rounded-xl border border-border bg-card px-4 py-3 sm:px-5";
        return selected
          ? <a key={source} href={measurements[source].href + query + (source === "browser" ? `${query ? "&" : "?"}source=browser` : "")} aria-current={selected === source ? "page" : undefined}
              className={`${style} block hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected === source ? "border-brand bg-brand-soft/30" : ""}`}>{tile}</a>
          : <div key={source} className={style}>{tile}</div>;
      })}
    </div>
  );
}
