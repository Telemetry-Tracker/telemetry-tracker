export type AllowedRoute = { id: string; label: string; category: string };
export type RouteValidator = (value: unknown) => string | undefined;
export const MAX_ROUTE_PASTE = 64_000;

function splitRecord(line: string, separator: string) {
  const pattern = separator === "," ? /^(?:"((?:[^"]|"")*)"|([^",]*))(?:,|$)/ : /^(?:"((?:[^"]|"")*)"|([^"\t]*))(?:\t|$)/;
  const cells: string[] = [];
  let remaining = line;
  while (true) {
    const match = pattern.exec(remaining);
    if (!match) return null;
    cells.push((match[1]?.replace(/""/g, '"') ?? match[2]).trim());
    if (!match[0].endsWith(separator)) return match[0] === remaining ? cells : null;
    remaining = remaining.slice(match[0].length);
  }
}

export function previewRouteImport(text: string, existing: readonly AllowedRoute[], max: number, validate: RouteValidator) {
  type Result = { routes: AllowedRoute[]; errors: string[] };
  const error = (message: string): Result => ({ routes: [], errors: [message] });
  if (text.length > MAX_ROUTE_PASTE) return error("Paste fewer than 64,000 characters.");
  const clean = text.trim();
  if (!clean) return error("Paste route records first.");
  let rows: { value: unknown; position: string }[];
  if (clean.startsWith("[") || clean.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(clean);
      if (!Array.isArray(parsed)) return error("JSON must be an array of {id, label, category} objects.");
      rows = parsed.map((value, i) => ({ value, position: `Row ${i + 1}` }));
    } catch { return error("The JSON is not valid."); }
  } else {
    const lines = clean.split(/\r?\n/);
    const separator = lines[0].includes("\t") ? "\t" : ",";
    rows = lines.flatMap((line, i) => {
      if (!line.trim()) return [];
      const cells = splitRecord(line, separator);
      if (i === 0 && cells?.map((cell) => cell.toLowerCase()).join(",") === "id,label,category") return [];
      return [{ value: cells?.length === 3 ? { id: cells[0], label: cells[1], category: cells[2] } : null, position: `Line ${i + 1}` }];
    });
  }
  if (!rows.length) return error("No route records were found.");
  if (existing.length + rows.length > max) return error(`Adding ${rows.length} routes to ${existing.length} would exceed the ${max}-route limit. No routes were added.`);
  const seen = new Set(existing.map((route) => route.id));
  const routes: AllowedRoute[] = [];
  const errors: string[] = [];
  for (const { value, position } of rows) {
    const issue = validate(value);
    if (issue) { errors.push(`${position}: ${issue}`); continue; }
    const route = value as AllowedRoute;
    if (seen.has(route.id)) { errors.push(`${position}: duplicate route ID “${route.id}”. Existing entries will not be overwritten.`); continue; }
    seen.add(route.id);
    routes.push(route);
  }
  return errors.length ? { routes: [], errors } : { routes, errors };
}
