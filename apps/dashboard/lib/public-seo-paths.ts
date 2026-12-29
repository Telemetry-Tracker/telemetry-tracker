/**
 * Public, indexable marketing and docs paths for sitemap.xml.
 * Dashboard, auth, and other noindex routes must stay out of this list.
 */
export const PUBLIC_SEO_PATHS = [
  "",
  "/docs",
  "/docs/hosted-cloud",
  "/docs/sdk",
  "/docs/dashboard",
  "/docs/nextjs",
  "/docs/node",
  "/docs/nestjs",
  "/docs/nuxt",
  "/docs/vue",
  "/docs/react-native",
  "/docs/sdk-privacy",
  "/docs/releases",
  "/docs/source-maps",
  "/docs/ingest-proxy",
  "/docs/mcp",
  "/docs/self-hosting",
  "/docs/checkins",
  "/docs/alerts",
  "/docs/migrate-from-sentry",
  "/contact",
  "/pricing",
  "/privacy",
  "/terms",
  "/cookies",
  "/sentry-alternative",
  "/compare/glitchtip",
  "/compare/bugsink",
  "/compare/posthog",
  "/self-hosted-error-tracking",
  "/error-tracking/nextjs",
  "/error-tracking/nextjs/server-components-render-error",
  "/error-tracking/react",
  "/error-tracking/nodejs",
  "/error-tracking/react-native",
  "/error-tracking/react-native/expo-source-maps",
  "/features/missing-event-alerts",
  "/monitoring/nextjs",
  "/monitoring/nextjs/vercel-cron-jobs",
] as const;

/** Affiliate program pages: indexable, but only listed when NEXT_PUBLIC_AFFILIATES_ENABLED=true. */
export const AFFILIATE_SEO_PATHS = ["/affiliates", "/affiliates/terms"] as const;

export type PublicSeoPath =
  | (typeof PUBLIC_SEO_PATHS)[number]
  | (typeof AFFILIATE_SEO_PATHS)[number];

/** All sitemap paths for this build (affiliate pages follow the program flag). */
export function sitemapPaths(affiliatesEnabled: boolean): readonly PublicSeoPath[] {
  return affiliatesEnabled ? [...PUBLIC_SEO_PATHS, ...AFFILIATE_SEO_PATHS] : PUBLIC_SEO_PATHS;
}

export const MARKETING_GUIDE_PATHS = [
  "/sentry-alternative",
  "/compare/glitchtip",
  "/compare/bugsink",
  "/compare/posthog",
  "/self-hosted-error-tracking",
  "/error-tracking/nextjs",
  "/error-tracking/nextjs/server-components-render-error",
  "/error-tracking/react",
  "/error-tracking/nodejs",
  "/error-tracking/react-native",
  "/error-tracking/react-native/expo-source-maps",
  "/features/missing-event-alerts",
  "/monitoring/nextjs",
  "/monitoring/nextjs/vercel-cron-jobs",
] as const;

/** Content date for sitemap lastmod. Bump when public pages change. */
export const SITEMAP_LAST_MODIFIED = new Date("2026-10-20T00:00:00.000Z");

/** Relevant product/docs URLs for answer engines; exclude account, policy and affiliate pages. */
export const LLM_SEO_PATHS = PUBLIC_SEO_PATHS.filter(
  (path) => !["/contact", "/privacy", "/terms", "/cookies"].includes(path)
);

export function sitemapLastModified(path: PublicSeoPath): Date {
  return path === "" || path === "/sentry-alternative" || path === "/self-hosted-error-tracking" || path.startsWith("/compare/")
    ? new Date("2026-12-29T00:00:00.000Z")
    : SITEMAP_LAST_MODIFIED;
}

export function sitemapPriority(path: PublicSeoPath): number {
  if (path === "") return 1;
  if (path === "/docs") return 0.9;
  if ((MARKETING_GUIDE_PATHS as readonly string[]).includes(path)) return 0.85;
  return 0.75;
}
