import {
  DEFAULT_DASHBOARD_TIME_RANGE,
  hasExplicitTimeRangeQuery,
  isUnselectedTimeRange,
  tryParseCustomRelativeInput,
} from "./time-range";

/**
 * API-only query keys stripped from list state before URL merge.
 * `metricsUntil` is reattached for open-ended ranges from the URL first, else
 * from list/API params (SSR seed / deep link) so Apply and client nav keep the
 * KPI window. `view` is never written to the dashboard URL from list state.
 */
const API_ONLY_URL_KEYS = new Set(["metricsUntil", "view"]);

/** Merge URL-backed params for history updates and shareable links. */
export function mergeDashboardUrlParams(
  urlParams: Record<string, string>,
  listParams: Record<string, string>
): Record<string, string> {
  const merged = { ...urlParams, ...listParams };
  for (const key of API_ONLY_URL_KEYS) {
    delete merged[key];
  }
  const rangeKey = merged.range ?? "";
  const metricsUntil = urlParams.metricsUntil || listParams.metricsUntil;
  if (metricsUntil && isUnselectedTimeRange(rangeKey)) {
    merged.metricsUntil = metricsUntil;
  }
  return merged;
}

/**
 * Merge updates into current query params for dashboard list pages.
 * Clears `page` so filter changes return to page 1.
 */
export function mergeListQuery(
  path: string,
  current: Record<string, string>,
  updates: Record<string, string | null | undefined>
): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) {
    if (v !== "") p.set(k, v);
  }
  for (const [k, v] of Object.entries(updates)) {
    if (v === null || v === undefined || v === "") p.delete(k);
    else p.set(k, v);
  }
  if (!Object.prototype.hasOwnProperty.call(updates, "page")) {
    p.delete("page");
  }
  const q = p.toString();
  return q ? `${path}?${q}` : path;
}

/** Redirect target when the URL has no explicit time filter (first visit). */
export function redirectHrefIfMissingTimeRange(
  path: string,
  current: Record<string, string>,
  defaultKey: string = DEFAULT_DASHBOARD_TIME_RANGE
): string | null {
  if (
    hasExplicitTimeRangeQuery({
      range: current.range,
      from: current.from,
      to: current.to,
    })
  ) {
    return null;
  }
  return mergeListQuery(path, current, {
    range: defaultKey,
    from: null,
    to: null,
  });
}

/**
 * True when URL params select a non-default date filter:
 * - explicit absolute `from` / `to` (trimmed), or
 * - a valid non-default preset/relative `range` token (e.g. `1h`, `7d`, `6h`, `2w`, `3m`).
 *
 * Bare `range=custom` without `from`/`to`, whitespace-only values, invalid tokens,
 * open-ended `none`/`all`, and the default preset (normalized, e.g. `24h`/`24H`)
 * return `false`.
 */
export function hasActiveDateRangeFilter(
  params: { range?: string; from?: string; to?: string },
  defaultKey: string = DEFAULT_DASHBOARD_TIME_RANGE
): boolean {
  if (params.from?.trim() || params.to?.trim()) {
    return true;
  }
  const normalizedRange = tryParseCustomRelativeInput(params.range ?? "");
  if (!normalizedRange) {
    return false;
  }
  return normalizedRange !== defaultKey.trim().toLowerCase();
}

/**
 * Build a "Clear filters" href that always includes an explicit time range so
 * list pages do not hit `redirectHrefIfMissingTimeRange` on click.
 */
export function buildClearFiltersHref(
  path: string,
  current: Record<string, string>,
  options?: { resetDateRange?: boolean; defaultKey?: string }
): string {
  const defaultKey = options?.defaultKey ?? DEFAULT_DASHBOARD_TIME_RANGE;
  const range = current.range?.trim() || "";
  const from = current.from?.trim() || "";
  const to = current.to?.trim() || "";
  if (!options?.resetDateRange) {
    if (from || to) {
      return mergeListQuery(path, {}, {
        range: range || null,
        from: from || null,
        to: to || null,
      });
    }
    if (range && range !== "custom") {
      return mergeListQuery(path, {}, { range });
    }
  }
  return mergeListQuery(path, {}, { range: defaultKey });
}

/**
 * Canonicalize metricsUntil in the URL for open-ended windows (so nav tabs /
 * Apply share the SSR KPI anchor). Strip it on bounded presets.
 */
export function redirectHrefForMetricsUntil(
  path: string,
  current: Record<string, string>,
  rangeKey: string,
  openEndedAnchor: string | null | undefined
): string | null {
  if (isUnselectedTimeRange(rangeKey)) {
    if (!openEndedAnchor || current.metricsUntil) return null;
    return mergeListQuery(path, current, { metricsUntil: openEndedAnchor });
  }
  if (!current.metricsUntil) return null;
  return mergeListQuery(path, current, { metricsUntil: null });
}

/** @deprecated Use parseListTimeRangeOrDefault from @/lib/time-range */
export function effectiveListRange(
  params: { range?: string; from?: string; to?: string },
  defaultRange: string
): { activePreset: string; customRange: boolean } {
  if (params.from?.trim() || params.to?.trim()) {
    return { activePreset: "custom", customRange: true };
  }
  const r = params.range?.trim();
  if (r) return { activePreset: r, customRange: false };
  return { activePreset: defaultRange, customRange: false };
}
