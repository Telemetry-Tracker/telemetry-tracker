import { z } from "zod";

export const analyticsApp = z.string().regex(/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._&-]{0,63}$/u).refine(value => value.trim() === value);
export const analyticsEnvironment = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/);
export const scopeSelectors = z.object({ app: analyticsApp.optional(), environment: analyticsEnvironment.optional() }).strict();
export type ScopeSelectors = z.infer<typeof scopeSelectors>;
export const scopePair = z.object({ app: analyticsApp, environment: analyticsEnvironment });
export type ScopePair = z.infer<typeof scopePair>;
// Read options include retained historical pairs as well as current mappings; they do not have the write limits.
export const scopeOptionsSchema = z.object({ browser: z.array(scopePair), server: z.array(scopePair) });
export type ScopeOptions = z.infer<typeof scopeOptionsSchema>;
export const scopeMetaSchema = z.object({
  app: analyticsApp.nullable(), environment: analyticsEnvironment.nullable(),
  configured: z.boolean(), observed: z.boolean(),
});
export type ScopeMeta = z.infer<typeof scopeMetaSchema>;

export function analyticsScopeQuery(query: { app?: unknown; environment?: unknown }) {
  const { app, environment } = query;
  if (app === undefined && environment === undefined) return { state: "all" } as const;
  const parsed = scopeSelectors.safeParse({ app, environment });
  return parsed.success ? { state: "scoped", selectors: parsed.data } as const : { state: "invalid" } as const;
}
export function appendScope(params: URLSearchParams, scope: ScopeSelectors) {
  if (scope.app) params.set("app", scope.app);
  if (scope.environment) params.set("environment", scope.environment);
  return params;
}
export function scopeMatches(meta: ScopeMeta, scope: ScopeSelectors) {
  return meta.app === (scope.app ?? null) && meta.environment === (scope.environment ?? null);
}
