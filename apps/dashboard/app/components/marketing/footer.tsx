import Link from "next/link";
import { getBuildPlatformVersion } from "@/lib/platform-version";
import { CookieSettingsButton } from "./cookie-settings-button";
import { Logo } from "./logo";
import { MarketingSubscribeForm } from "./MarketingSubscribeForm";
import { AFFILIATE_COMMISSION_PERCENT, isAffiliateProgramEnabled } from "@/lib/affiliate-program";

type FooterColumn = { heading: string; links: { label: string; href: string }[] };

export const AFFILIATE_FOOTER_LINK = {
  label: `Affiliate Program — Earn ${AFFILIATE_COMMISSION_PERCENT}%`,
  href: "/affiliates",
} as const;

const cols: FooterColumn[] = [
  {
    heading: "Product",
    links: [
      { label: "Features", href: "/#features" },
      { label: "SDKs", href: "/#sdks" },
      { label: "Pricing", href: "/pricing" },
      { label: "Start free", href: "/register" },
    ],
  },
  {
    heading: "Guides",
    links: [
      { label: "Sentry alternative", href: "/sentry-alternative" },
      { label: "GlitchTip comparison", href: "/compare/glitchtip" },
      { label: "Bugsink comparison", href: "/compare/bugsink" },
      { label: "PostHog comparison", href: "/compare/posthog" },
      { label: "Self-hosted error tracking", href: "/self-hosted-error-tracking" },
      { label: "Next.js", href: "/error-tracking/nextjs" },
      { label: "Next.js digest errors", href: "/error-tracking/nextjs/server-components-render-error" },
      { label: "React", href: "/error-tracking/react" },
      { label: "Node.js", href: "/error-tracking/nodejs" },
      { label: "React Native", href: "/error-tracking/react-native" },
      { label: "Expo source maps", href: "/error-tracking/react-native/expo-source-maps" },
    ],
  },
  {
    heading: "Resources",
    links: [
      { label: "Documentation", href: "/docs" },
      { label: "Release notes", href: "/docs/releases" },
      { label: "Hosted cloud", href: "/docs/hosted-cloud" },
      { label: "SDK guides", href: "/docs/sdk" },
      { label: "Using the dashboard", href: "/docs/dashboard" },
      { label: "GitHub", href: "https://github.com/Telemetry-Tracker/telemetry-tracker" },
    ],
  },
  {
    heading: "Company",
    links: [
      { label: "Contact", href: "/contact" },
      { label: "Privacy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
      { label: "Cookies", href: "/cookies" },
    ],
  },
];

/** Footer columns; the affiliate link only appears when the program flag is on. */
export function footerColumns(affiliatesEnabled = isAffiliateProgramEnabled()): FooterColumn[] {
  if (!affiliatesEnabled) return cols;
  return cols.map((c) =>
    c.heading === "Company"
      ? { ...c, links: [c.links[0]!, AFFILIATE_FOOTER_LINK, ...c.links.slice(1)] }
      : c
  );
}

export function Footer() {
  const columns = footerColumns();
  const version = getBuildPlatformVersion();
  return (
    <footer className="border-t border-border">
      <div className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid gap-12 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm text-muted-foreground">
              Free error tracking for side projects. Open source, self-hostable, no credit card on
              the hosted free plan.
            </p>
            <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted-foreground">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inset-0 animate-pulse-dot rounded-full bg-success" />
                <span className="relative h-1.5 w-1.5 rounded-full bg-success" />
              </span>
              Self-hosted ready
            </p>
            <div className="mt-8 w-full max-w-sm">
              <MarketingSubscribeForm compact idPrefix="footer" />
            </div>
          </div>
          {columns.map((c) => (
            <div key={c.heading}>
              <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                {c.heading}
              </p>
              <ul className="mt-4 space-y-2.5">
                {c.links.map((l) => (
                  <li key={l.label}>
                    {l.href.startsWith("mailto:") || l.href.startsWith("http") ? (
                      <a
                        href={l.href}
                        {...(l.href.startsWith("http")
                          ? { target: "_blank", rel: "noopener noreferrer" }
                          : {})}
                        className="text-sm text-foreground/85 hover:text-foreground"
                      >
                        {l.label}
                      </a>
                    ) : (
                      <Link href={l.href} className="text-sm text-foreground/85 hover:text-foreground">
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
                {c.heading === "Company" ? (
                  <li>
                    <CookieSettingsButton />
                  </li>
                ) : null}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-14 flex flex-col items-start justify-between gap-4 border-t border-border pt-8 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Telemetry Tracker. Built by engineers, for engineers.</p>
          <p className="font-mono">
            {version ? `v${version} · ` : ""}
            {new Date().toISOString().slice(0, 10)}
          </p>
        </div>
      </div>
    </footer>
  );
}
