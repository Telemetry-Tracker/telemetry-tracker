import { z } from "zod";
import { isExactAnalyticsOrigin } from "../../../web-analytics/settings-validation";

const appLabel = z.string().regex(/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._&-]{0,63}$/u, "Use a short App label with letters or numbers first.")
  .refine((value) => value === value.trim(), "Remove leading or trailing spaces from the App label.");
const environmentLabel = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/, "Use letters, numbers, underscores or hyphens for Environment.");
export const scopeLabels = z.object({ app: appLabel, environment: environmentLabel }).strict();
export const scopeMappingsSchema = z.object({
  browser: z.array(scopeLabels.extend({
    origin: z.string().max(255).refine((value) => !value.includes("*") && isExactAnalyticsOrigin(value)),
  })).max(16),
  server: z.array(scopeLabels.extend({
    routeId: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
  })).max(160),
}).strict().superRefine((data, ctx) => {
  if (new Set(data.browser.map(({ origin }) => origin)).size !== data.browser.length ||
      new Set(data.server.map(({ routeId }) => routeId)).size !== data.server.length) {
    ctx.addIssue({ code: "custom", message: "Each source can only be mapped once." });
  }
});
export type ScopeMappings = z.infer<typeof scopeMappingsSchema>;
export type ScopeSource = keyof ScopeMappings;
export type ScopeRow = { key: string; app: string; environment: string };
export type ScopeChoices = Record<ScopeSource, Record<string, string>>;
export type ScopeSaveResult = { ok: true; mappings: ScopeMappings } | { ok: false; message: string };

export function scopeRows(mappings: ScopeMappings, source: ScopeSource): ScopeRow[] {
  return source === "browser"
    ? mappings.browser.map(({ origin: key, ...labels }) => ({ key, ...labels }))
    : mappings.server.map(({ routeId: key, ...labels }) => ({ key, ...labels }));
}

export function replaceScopeRows(mappings: ScopeMappings, source: ScopeSource, rows: ScopeRow[]): ScopeMappings {
  return source === "browser"
    ? { ...mappings, browser: rows.map(({ key: origin, ...labels }) => ({ origin, ...labels })) }
    : { ...mappings, server: rows.map(({ key: routeId, ...labels }) => ({ routeId, ...labels })) };
}

export function scopeMappingsMatch(a: ScopeMappings, b: ScopeMappings) {
  const values = (value: ScopeMappings) => (["browser", "server"] as const).map((source) =>
    scopeRows(value, source).map(({ key, app, environment }) => [key, app, environment])
      .sort(([x], [y]) => x < y ? -1 : x > y ? 1 : 0));
  return JSON.stringify(values(a)) === JSON.stringify(values(b));
}

export function approvedSource(choices: ScopeChoices, source: ScopeSource, key: string) {
  return Object.prototype.hasOwnProperty.call(choices[source], key);
}
