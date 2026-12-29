import { PLAN_LIST_PRICES_EUR } from "./plan-pricing";

type Comparison = {
  competitor: string;
  description: string;
  lede: string;
  scope: string;
  pricing: string;
  sdks: string;
  performance: string;
  alerts: string;
  retention: string;
  hosting: string;
  chooseCompetitor: string;
  faq: readonly { question: string; answer: string }[];
  sources: readonly { label: string; href: string }[];
};

export const COMPARISON_REVIEW_DATE = "2026-12-29";

export const TT_COMPARISON = {
  scope: "JavaScript and TypeScript error grouping, uploaded source maps, custom events, sessions, release health, browser Core Web Vitals and alerts. No distributed tracing, log management, session replay, feature flags or Sentry SDK compatibility.",
  pricing: `Free: €0 for 250K accepted ingest units/month; Pro: €${PLAN_LIST_PRICES_EUR.PRO}/organization/month for 5M units and up to 10 projects; Business: €${PLAN_LIST_PRICES_EUR.BUSINESS}/organization/month for 50M units and up to 50 projects. Free includes 1 project and 2 API keys. A unit is an accepted event, batch item, error or session. Quota exhaustion returns HTTP 429; no overage bill.`,
  sdks: "Own SDKs for browser JavaScript/TypeScript, React, Next.js, Node.js and React Native JavaScript errors. Vue/Nuxt via core and NestJS via node. No Sentry DSN support.",
  performance: "Browser SDK Web Vitals (LCP, INP, CLS, TTFB where supported) and Node request latency; not full APM or distributed tracing.",
  alerts: "In-app, email and integrations via HTTPS webhook or bot URLs, including Slack, Discord, Telegram and Microsoft Teams. Error-count and missing-event rules in the dashboard.",
  retention: "14 days (Free), 90 days (Pro), 365 days (Business).",
  hosting: "Hosted cloud or MIT-licensed source-built Docker Compose stack. Self-hosters manage infrastructure, TLS, backups and upgrades.",
};

export const COMPARISONS = {
  glitchtip: {
    competitor: "GlitchTip",
    description: "Compare Telemetry Tracker and GlitchTip: JavaScript error tracking, product analytics, Sentry SDK compatibility, self-hosting and monthly quotas.",
    lede: "Telemetry Tracker combines JavaScript and TypeScript error tracking with custom events and session activity. GlitchTip is better suited to teams using Sentry-compatible SDKs who also want transaction tracing, logs or uptime monitoring. Both offer hosted and self-hosted options.",
    scope: "Sentry-compatible error tracking with grouping and source maps, performance transactions and spans, uptime monitoring, and logs. Its SDK documentation does not offer session tracking.",
    pricing: "Free: $0 for 1,000 events/month; Small: $15/month for 100,000 events. Its units include errors and transactions, batches of logs or uptime checks, and uploaded files by size. GlitchTip also throttles progressively after its quota and blocks fully at twice the allowance; these counts cannot be equated to Telemetry Tracker ingest units.",
    sdks: "Sentry-compatible SDKs, including JavaScript and other languages; check the supported SDK feature matrix.",
    performance: "Transactions and spans for performance monitoring.",
    alerts: "Error alerts via email and webhooks.",
    retention: "30 days (Free), 90 days (Small).",
    hosting: "Hosted plans or self-hosting with Docker and PostgreSQL; consult its installation documentation for deployment requirements.",
    chooseCompetitor: "Choose GlitchTip if you already use Sentry-compatible SDKs or require transaction tracing, log management or uptime monitoring.",
    faq: [
      { question: "Can I reuse my Sentry SDK with Telemetry Tracker?", answer: "No. GlitchTip supports Sentry-compatible SDKs; Telemetry Tracker requires its own SDKs or ingestion API. Its migration guide explains the differences." },
      { question: "Are the two free plans directly comparable?", answer: "No. Telemetry Tracker counts accepted ingest units and retains Free data for 14 days; GlitchTip has different event definitions and 30-day Free retention. Compare your actual telemetry mix and retention requirement." },
    ],
    sources: [
      { label: "GlitchTip pricing and event definitions", href: "https://glitchtip.com/pricing/" },
      { label: "GlitchTip error tracking", href: "https://glitchtip.com/documentation/error-tracking/" },
      { label: "GlitchTip SDK support", href: "https://beta.glitchtip.com/sdkdocs/all-sdks/" },
      { label: "GlitchTip performance", href: "https://glitchtip.com/documentation/performance/" },
      { label: "GlitchTip logs", href: "https://glitchtip.com/documentation/logs/" },
      { label: "GlitchTip uptime monitoring", href: "https://glitchtip.com/documentation/uptime-monitoring/" },
      { label: "GlitchTip installation", href: "https://glitchtip.com/documentation/install/" },
    ],
  },
  bugsink: {
    competitor: "Bugsink",
    description: "Compare Telemetry Tracker and Bugsink: focused exception tracking, supported SDKs, event and session analytics, self-hosting, retention and pricing.",
    lede: "Bugsink focuses on exception tracking and Sentry-compatible SDKs. Telemetry Tracker combines JavaScript and TypeScript error tracking with custom event and session analytics. Choose based on whether you need behavioral telemetry or a dedicated error tracker.",
    scope: "Error tracking with source maps and Sentry SDK compatibility across multiple languages. Its SDK recommendations explicitly focus on error events rather than metrics or traces.",
    pricing: "Hosted Free: 15,000 error events/month, one user. Paid plans start at $16/month for 75,000 error events/month. Higher tiers increase error capacity. These are error-event allowances, not combined error, custom-event and session quotas.",
    sdks: "Sentry SDK-compatible for multiple environments and languages; check its current compatibility matrix.",
    performance: "Error-focused; its SDK recommendations exclude performance traces and metrics.",
    alerts: "New or worsening issue notifications via email and chat or custom webhook destinations.",
    retention: "Hosted Free: up to 5,000 retained events; the $16 plan: up to 75,000. Bugsink uses event-count-based housekeeping, not the same day-based retention model.",
    hosting: "Managed hosting and self-hosting are available. Review its PolyForm Shield licensing terms before self-hosting or offering a competing service.",
    chooseCompetitor: "Choose Bugsink if a dedicated error tracker with broad Sentry SDK compatibility and event-count-based retention meets your needs.",
    faq: [
      { question: "Does Bugsink collect product analytics or custom sessions?", answer: "Bugsink is designed for error events. Telemetry Tracker additionally records custom events and session activity with its own SDKs, but is not a session-replay or distributed-tracing platform." },
      { question: "Is Bugsink's self-hosting license the same as Telemetry Tracker's?", answer: "No. Telemetry Tracker uses the MIT license. Bugsink documents a PolyForm Shield license; review its terms for your intended use." },
    ],
    sources: [
      { label: "Bugsink pricing and limits", href: "https://www.bugsink.com/" },
      { label: "Bugsink SDK recommendations", href: "https://www.bugsink.com/docs/sdk-recommendations/" },
      { label: "Bugsink Sentry SDK compatibility", href: "https://www.bugsink.com/sentry-sdk-compatible/" },
      { label: "Bugsink source maps", href: "https://www.bugsink.com/docs/sourcemaps/" },
      { label: "Bugsink alerts", href: "https://www.bugsink.com/docs/alerts/" },
      { label: "Bugsink housekeeping", href: "https://www.bugsink.com/docs/housekeeping/" },
      { label: "Bugsink license and pricing", href: "https://www.bugsink.com/blog/new-license-new-pricing/" },
    ],
  },
  posthog: {
    competitor: "PostHog",
    description: "Compare Telemetry Tracker and PostHog for JavaScript error tracking, custom events, sessions, broader behavioral analytics, hosted pricing and self-hosting.",
    lede: "Telemetry Tracker is a focused error-tracking and product-analytics platform for JavaScript and TypeScript. PostHog offers a wider analytics and experimentation suite, including funnels, retention analysis, session replay and feature flags. Both are viable options, but their scope and billing differ.",
    scope: "Error tracking and product analytics plus broader tools, including funnels, retention reports, session replay and feature flags. SDK support spans more than JavaScript and TypeScript.",
    pricing: "Cloud Error Tracking includes 100,000 exceptions/month free, then volume-based rates starting at $0.000370 per exception. Product Analytics separately includes 1M events/month free, then rates starting at $0.0000500 per event. Other products have their own billing units; billing limits are available.",
    sdks: "SDKs include JavaScript, Node.js, Python and React Native; support varies by product.",
    performance: "Web Vitals through web analytics; broader analytics capabilities are separate from exception tracking.",
    alerts: "Error Tracking offers alerts, with two alerts in its Free plan and unlimited in its paid plan.",
    retention: "Cloud event data (including exceptions): 1 year on Free, normally 2 years on standard pay-as-you-go plans started from November 5, 2026; higher packages and existing older plans differ. Recordings and other data types have separate policies.",
    hosting: "Cloud or a self-hosted hobby deployment. Its self-hosting documentation states that the hobby deployment is not supported or guaranteed by PostHog.",
    chooseCompetitor: "Choose PostHog if you need more sophisticated behavioral analysis, session replay, feature flags or experimentation in the same suite.",
    faq: [
      { question: "Is Telemetry Tracker a replacement for every PostHog feature?", answer: "No. It covers errors, events, sessions, release health and lightweight performance metrics. It does not provide session replay, feature flags or PostHog's full behavioral analytics and experimentation suite." },
      { question: "Which has more predictable hosted costs?", answer: "Telemetry Tracker has fixed organization plans with hard monthly aggregate ingest caps and no overage bill. PostHog bills each product independently based on usage beyond its allowance and offers billing limits. Model your actual mix and usage growth to compare costs." },
    ],
    sources: [
      { label: "PostHog error tracking pricing", href: "https://posthog.com/error-tracking/pricing" },
      { label: "PostHog product analytics pricing", href: "https://posthog.com/product-analytics/pricing" },
      { label: "PostHog error tracking documentation", href: "https://posthog.com/docs/error-tracking" },
      { label: "PostHog product analytics", href: "https://posthog.com/product-analytics" },
      { label: "PostHog available products", href: "https://posthog.com/docs" },
      { label: "PostHog Web Vitals", href: "https://posthog.com/docs/web-analytics/web-vitals" },
      { label: "PostHog error tracking setup", href: "https://posthog.com/docs/error-tracking/start-here" },
      { label: "PostHog event retention by plan", href: "https://posthog.com/docs/data/events-retention" },
      { label: "PostHog data storage", href: "https://posthog.com/docs/privacy/data-storage" },
      { label: "PostHog self-hosting", href: "https://posthog.com/docs/self-host" },
    ],
  },
} satisfies Record<string, Comparison>;

export type ComparisonKey = keyof typeof COMPARISONS;
