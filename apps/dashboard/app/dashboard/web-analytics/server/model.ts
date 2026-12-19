import { z } from "zod";

export const SERVER_COUNTS_PATH = "/dashboard/web-analytics/server";
export const MAX_SERVER_ROUTES = 160;
const displayText = (limit: number) => z.string().min(1).max(limit).regex(/^[\p{L}\p{M}\p{N} _&-]+$/u);
export const serverCountRouteValidator = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/),
  label: displayText(64),
  category: displayText(32),
}).strict();
const routes = z.array(serverCountRouteValidator).max(MAX_SERVER_ROUTES);
export const settingsInputSchema = z.object({ enabled: z.boolean(), routes }).strict().superRefine((data, ctx) => {
  if (new Set(data.routes.map((route) => route.id)).size !== data.routes.length)
    ctx.addIssue({ code: "custom", path: ["routes"], message: "Route IDs must be unique." });
  if (data.enabled && data.routes.length === 0)
    ctx.addIssue({ code: "custom", path: ["routes"], message: "Add at least one route before enabling collection." });
});
export const settingsSchema = z.object({
  available: z.boolean().default(false),
  enabled: z.boolean(),
  routes,
  tokenConfigured: z.boolean(),
  canManageSettings: z.boolean(),
});
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const documentRequests = z.number().int().nonnegative().safe();
export const reportSchema = z.object({
  from: date, to: date, totals: z.object({ documentRequests }),
  daily: z.array(z.object({ day: date, documentRequests })).max(90),
  // Retained historical routes may coexist with the current 160 entries. Do not truncate.
  routes: z.array(serverCountRouteValidator.extend({ documentRequests })),
  retentionDays: z.literal(90),
});
export const credentialSchema = z.object({
  token: z.string().regex(/^TTDOC1\.[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}\.[A-Za-z0-9_-]{43}$/),
});
export type ServerCountSettings = z.infer<typeof settingsSchema>;
export type ServerCountReport = z.infer<typeof reportSchema>;
