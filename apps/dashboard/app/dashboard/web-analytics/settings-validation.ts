import { z } from "zod";

export const webAnalyticsLimits = { origins: 16, routes: 50 } as const;

export function isExactAnalyticsOrigin(value: string) {
  try {
    const url = new URL(value);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return value === url.origin && (url.protocol === "https:" || (url.protocol === "http:" && loopback));
  } catch {
    return false;
  }
}

const plainText = (max: number, label: string) => z.string().min(1, `Enter a ${label}.`)
  .max(max, `Keep the ${label} at ${max} characters or fewer.`)
  .refine((value) => value === value.trim() && /^[\p{L}\p{N} _&-]+$/u.test(value),
    `Use only letters, numbers, spaces, hyphens, underscores or & in the ${label}.`);

export const browserAnalyticsRouteValidator = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, "Route IDs must use lowercase letters, numbers, hyphens or underscores."),
  label: plainText(64, "route label"),
  category: plainText(32, "category"),
}).strict();

export const analyticsSettingsValidator = z.object({
  enabled: z.boolean(),
  allowedOrigins: z.array(z.string().refine(isExactAnalyticsOrigin, "Enter an exact HTTPS origin without a trailing slash, path or query."))
    .max(webAnalyticsLimits.origins, `Add at most ${webAnalyticsLimits.origins} origins.`),
  routes: z.array(browserAnalyticsRouteValidator).max(webAnalyticsLimits.routes, `Add at most ${webAnalyticsLimits.routes} routes.`),
}).strict().superRefine((data, ctx) => {
  if (new Set(data.allowedOrigins).size !== data.allowedOrigins.length) {
    ctx.addIssue({ code: "custom", path: ["allowedOrigins"], message: "Origins must be unique." });
  }
  if (new Set(data.routes.map((route) => route.id)).size !== data.routes.length) {
    ctx.addIssue({ code: "custom", path: ["routes"], message: "Route IDs must be unique." });
  }
  if (data.enabled && (!data.allowedOrigins.length || !data.routes.length)) {
    ctx.addIssue({ code: "custom", message: "Add at least one origin and route before enabling collection." });
  }
});
