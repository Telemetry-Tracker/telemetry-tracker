import Link from "next/link";
import type { ReactNode } from "react";
import { ContactEmailLink } from "@/app/components/legal/ContactEmailLink";
import { Footer } from "@/app/components/marketing/footer";
import { Nav } from "@/app/components/marketing/nav";
import { isAffiliateProgramEnabled } from "@/lib/affiliate-program";
import { HOSTED_DASHBOARD_URL, HOSTED_OPERATOR } from "@/lib/hosted-cloud";

const VERSION = "2026.12";

const principles = [
  {
    title: "Minimum by design",
    body: "The product stores observability data you send — not ad profiles, social graphs, or unrelated tracking.",
  },
  {
    title: "You control storage",
    body: "When you self-host, telemetry lives in PostgreSQL on infrastructure you operate. You decide region, access, and retention.",
  },
  {
    title: "Secure deployment",
    body: "Use TLS at your edge, protect API keys, and hash dashboard passwords. Production guidance is in the project docs.",
  },
  {
    title: "No resale of telemetry",
    body: "We do not sell Customer Data. Your operator is responsible for lawful collection from end users.",
  },
];

const dataTable = [
  {
    kind: "Account data",
    examples: "Email, hashed password, organization name, role.",
    purpose: "Authenticate dashboard users and enforce access control.",
    retention: "Lifetime of account; deleted when you remove the user or org.",
  },
  {
    kind: "Customer telemetry",
    examples: "Events, errors, sessions, release tags, custom properties you define.",
    purpose: "Provide observability to your team.",
    retention: "Plan-defined (14–365 days on default tiers) when the retention job runs.",
  },
  {
    kind: "Billing data",
    examples: "Stripe customer id, subscription status, plan tier (when Stripe is enabled).",
    purpose: "Process payments and enforce plan limits.",
    retention: "While billing is active; governed by your Stripe configuration.",
  },
  {
    kind: "Support correspondence",
    examples: "Emails or messages you send to the project maintainers.",
    purpose: "Answer questions and improve documentation.",
    retention: "As long as needed to resolve the request.",
  },
  {
    kind: "Marketing / product updates",
    examples: "Email address, consent timestamp, subscribe source (footer or registration).",
    purpose: "Send optional release notes and feature announcements on the Hosted Cloud.",
    retention: "Until you unsubscribe via the link in our emails.",
  },
  {
    kind: "Signup attribution",
    examples:
      "UTM campaign tags (source, medium, campaign, content, term) from the page you first landed on, coarse acquisition channel, first landing path (only source/medium/campaign query tags), and the hostname of the referring website (no full referrer URL, path or query). Attribution is collected only if you accepted cookies; stored with your account when you sign up. Without consent we store only a no-consent marker. Project first-telemetry timestamps survive raw telemetry retention to measure activation.",
    purpose: "Understand which channels and campaigns bring new users (aggregate marketing analysis).",
    retention: "Remembered in a cookie for up to 60 days before signup; then kept with your account and deleted when the account is deleted.",
  },
  {
    kind: "Optional onboarding analytics",
    examples: "Coarse setup milestones such as opening Connect, copying instructions and checking a connection. Stored against internal account and project IDs after analytics consent. Never includes API keys or copied contents.",
    purpose: "Identify where users get stuck during setup. Declining analytics does not affect setup.",
    retention: "Deleted when the account or project is deleted.",
  },

];

const hostedServices = [
  {
    name: "Railway",
    role: "API hosting and primary PostgreSQL database",
    note: "API, dashboard, database and its attached volume, and scheduled jobs (retention, alert-rule evaluation, alert webhook delivery): EU West (Amsterdam, Netherlands). Until 9 October 2026 the alert-rule evaluator ran in Southeast Asia (Singapore). An older, unattached database volume remains in Southeast Asia (Singapore). Backup locations unverified.",
  },
  {
    name: "Cloudflare",
    role: "CDN / edge network and R2 avatar storage",
    note: "Avatar bucket telemetry-avatars: Eastern Europe (EEUR) location hint; EU jurisdiction setting unverified. Edge processing is separate from the API/database region.",
  },
  {
    name: "Stripe",
    role: "Billing",
    note: "Used when billing is configured; production activation, data regions and transfer mechanism not independently verified.",
  },
  {
    name: "Resend",
    role: "Email",
    note: "Invites, password reset, contact and optional product updates. Email configured in production; data regions and transfer mechanism unverified.",
  },
  {
    name: "Google Analytics",
    role: "Website analytics",
    note: "Code enables analytics outside /dashboard after cookie consent when a measurement ID is configured or the production site hostname matches telemetry-tracker.com. Live activation and data regions unverified.",
  },
  {
    name: "Sentry",
    role: "Operational error monitoring",
    note: "Enabled for Hosted Cloud service errors. Not the store for customer telemetry. Organization data region unverified.",
  },
];

const rights = [
  "Access personal data your operator holds about you",
  "Correct inaccurate account information",
  "Delete your dashboard account",
  "Export telemetry stored in your deployment",
  "Object to or restrict certain processing, where applicable law provides",
  "Lodge a complaint with your supervisory authority",
];

const toc: { id: string; label: string }[] = [
  { id: "hosted-cloud", label: "Hosted cloud" },
  { id: "controller", label: "1. Who processes data" },
  { id: "what", label: "2. What we collect" },
  { id: "legal", label: "3. Legal basis" },
  { id: "sharing", label: "4. Sharing" },
  { id: "subprocessors", label: "5. Third-party services" },
  { id: "transfers", label: "6. Where data lives" },
  { id: "retention", label: "7. Retention" },
  { id: "security", label: "8. Security" },
  { id: "rights", label: "9. Your rights" },
  { id: "children", label: "10. Children" },
  { id: "changes", label: "11. Changes" },
  { id: "contact", label: "12. Contact" },
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28">
      <h2 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function PrivacyPageContent() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Nav />

      <main id="main-content" className="pt-32">
        <section className="relative overflow-hidden border-b border-border">
          <div aria-hidden className="glow-blue absolute inset-0 opacity-50" />
          <div aria-hidden className="grid-bg absolute inset-0 opacity-[0.3]" />
          <div className="relative mx-auto max-w-6xl px-6 py-20">
            <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Legal</p>
            <h1 className="mt-4 max-w-3xl text-balance text-5xl font-semibold tracking-tight md:text-6xl">
              Privacy Policy
            </h1>
            <p className="mt-5 max-w-2xl text-balance text-base text-muted-foreground md:text-lg">
              How Telemetry Tracker handles personal data when you self-host or use the official
              hosted cloud at telemetry-tracker.com. Written so an engineer can audit it in one
              sitting.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground">
              <span className="rounded-full border border-border bg-surface/70 px-3 py-1 backdrop-blur">
                Effective on publication
              </span>
              <span className="rounded-full border border-border bg-surface/70 px-3 py-1 backdrop-blur">
                Version {VERSION}
              </span>
              <span className="rounded-full border border-border bg-surface/70 px-3 py-1 backdrop-blur">
                Self-hosted & hosted cloud
              </span>
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
              Operating principles
            </p>
            <div className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-border bg-border md:grid-cols-2">
              {principles.map((p) => (
                <div key={p.title} className="bg-background p-6">
                  <h3 className="text-base font-medium text-foreground">{p.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="grid gap-12 lg:grid-cols-[220px_1fr]">
            <aside className="lg:sticky lg:top-28 lg:self-start">
              <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                On this page
              </p>
              <nav className="mt-4 space-y-1 border-l border-border">
                {toc.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className="-ml-px block border-l border-transparent py-1 pl-4 text-sm text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground"
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </aside>

            <article className="max-w-3xl">
              <div className="rounded-2xl border border-border bg-surface/40 p-6 text-sm leading-relaxed text-muted-foreground">
                <p className="text-foreground">
                  <span className="font-medium">In short.</span> Self-hosted deployments are
                  controlled by your operator. On the official Hosted Cloud at{" "}
                  <a href={HOSTED_DASHBOARD_URL} className="underline-offset-4 hover:underline">
                    telemetry-tracker.com
                  </a>
                  , {HOSTED_OPERATOR} processes dashboard account data and stores Customer Data in
                  managed infrastructure. This page describes what the product can process — it does
                  not replace your privacy notices to end users.
                </p>
              </div>

              <div className="mt-12 space-y-14 text-[15px] leading-relaxed text-muted-foreground">
                <Section id="hosted-cloud" title="Official hosted cloud">
                  <p>
                    When you register at{" "}
                    <a href={HOSTED_DASHBOARD_URL} className="text-foreground/85 hover:text-foreground">
                      {HOSTED_DASHBOARD_URL.replace("https://", "")}
                    </a>
                    , {HOSTED_OPERATOR} is the data controller for your dashboard account (email,
                    hashed password, organization membership) and processor of Customer Data you send
                    through ingest (errors, events, sessions, source maps).
                  </p>
                  <p>
                    The Hosted Cloud API and primary PostgreSQL database, including its volume, run
                    on Railway in EU West (Amsterdam, Netherlands). PostgreSQL stores accounts,
                    customer telemetry and source maps; source map contents are stored in a TEXT
                    column. Cloudflare R2 object storage is used for avatars only. The
                    telemetry-avatars bucket has an Eastern Europe (EEUR) location hint; its EU
                    jurisdiction setting has not been verified. Retention follows your plan tier
                    and runs on a scheduled job. The scheduled jobs (retention, alert-rule
                    evaluation and alert webhook delivery) also run on Railway in EU West; until 9
                    October 2026 the alert-rule evaluator, which reads alert rules and project data
                    from the database and sends alert emails, ran in Railway&apos;s Southeast Asia
                    (Singapore) region. See Section 5 for third-party services.
                  </p>
                  <p>
                    Customer telemetry you send through ingest is stored by Telemetry Tracker.
                    Separately, Telemetry Tracker uses Sentry for operational error monitoring of
                    the Hosted Cloud service. Production error events are submitted to Sentry at
                    the EU ingest host <code className="font-mono text-[12px]">ingest.de.sentry.io</code>.
                    That is the ingest endpoint on the production DSN. Before an event is sent,
                    the SDK is configured with default personal-data sending off and a filter that
                    removes common authentication headers, cookies, query strings, request bodies,
                    and Sentry user fields. This describes that configuration. It does not mean later
                    Sentry processing stays in the EU, and it does not mean an error event never
                    contains personal data.
                  </p>
                  {isAffiliateProgramEnabled() ? (
                    <p id="affiliate-applications" className="scroll-mt-28">
                      <span className="text-foreground/85">Affiliate program.</span> When you
                      join at{" "}
                      <Link href="/affiliates" className="text-foreground/85 hover:text-foreground">
                        /affiliates
                      </Link>
                      , {HOSTED_OPERATOR} uses your account details to issue your referral link and
                      stores the version of the affiliate terms you accepted and when you accepted
                      them. We use these records to administer the program, including referrals,
                      commissions and payouts. We also retain historical applications and acceptance
                      records from the former application process.
                    </p>
                  ) : null}
                  <p>
                    Privacy requests for Hosted Cloud accounts:{" "}
                    <ContactEmailLink className="text-foreground/85 hover:text-foreground" />.
                  </p>
                </Section>

                <Section id="controller" title="1. Who processes data">
                  <p>
                    When you run Telemetry Tracker on your own infrastructure,{" "}
                    <span className="text-foreground/85">you or your organization</span> is typically
                    the data controller for dashboard accounts and telemetry stored in your database.
                    When you capture data from your application&apos;s end users, you are the
                    controller of that telemetry; the software acts as a tool under your
                    instructions.
                  </p>
                  <p>
                    Questions about the open-source project itself can be sent to{" "}
                    <ContactEmailLink className="text-foreground/85 hover:text-foreground" />.
                  </p>
                </Section>

                <Section id="what" title="2. What we collect">
                  <p>
                    The product can process four categories of data. What actually lands in your
                    database depends on how you configure SDKs, ingest, and billing.
                  </p>
                  <div className="mt-5 overflow-hidden rounded-xl border border-border">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-surface/60">
                        <tr className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
                          <th className="px-4 py-3 font-medium">Category</th>
                          <th className="px-4 py-3 font-medium">Examples</th>
                          <th className="hidden px-4 py-3 font-medium md:table-cell">Purpose</th>
                          <th className="hidden px-4 py-3 font-medium lg:table-cell">Retention</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {dataTable.map((row) => (
                          <tr key={row.kind} className="align-top">
                            <td className="px-4 py-4 text-foreground">{row.kind}</td>
                            <td className="px-4 py-4">{row.examples}</td>
                            <td className="hidden px-4 py-4 md:table-cell">{row.purpose}</td>
                            <td className="hidden px-4 py-4 font-mono text-xs lg:table-cell">
                              {row.retention}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-5">
                    SDK payloads may include stack traces, custom properties, session identifiers,
                    and user ids when you attach them. Avoid sending secrets, payment data, or
                    unnecessary personal data in events and breadcrumbs.
                  </p>
                  <p className="mt-4">
                    On ingest, Telemetry Tracker redacts <em>common</em> PII and secret patterns
                    (emails, tokens, API keys, known sensitive property keys, and conservative
                    phone/card heuristics) before storage. This is best-effort protection — it does
                    not guarantee detection of every possible personal identifier. You can add
                    project-specific deny-listed keys, optionally scrub{" "}
                    <code className="font-mono text-[12px]">session.user_email</code> to{" "}
                    <code className="font-mono text-[12px]">[email]</code>, and optionally enable
                    client-side scrubbing in the SDK (
                    <code className="font-mono text-[12px]">piiScrub</code>
                    ). Operators remain responsible for what their applications send. See{" "}
                    <a
                      href="https://github.com/Telemetry-Tracker/telemetry-tracker/blob/develop/docs/PII-SCRUBBING.md"
                      className="text-foreground underline underline-offset-2"
                    >
                      PII scrubbing docs
                    </a>
                    .
                  </p>
                </Section>

                <Section id="legal" title="3. Legal basis">
                  <p>
                    If GDPR or similar law applies, your operator typically relies on:
                  </p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5">
                    <li>
                      <span className="text-foreground/85">Contract</span> — to provide the
                      observability service to your team.
                    </li>
                    <li>
                      <span className="text-foreground/85">Legitimate interest</span> — to secure
                      and operate the deployment.
                    </li>
                    <li>
                      <span className="text-foreground/85">Legal obligation</span> — for tax,
                      accounting, or lawful requests where billing is enabled.
                    </li>
                    <li>
                      <span className="text-foreground/85">Consent</span> — where required for
                      optional features you enable, including product update emails when you
                      subscribe on the marketing site or opt in during registration.
                    </li>
                  </ul>
                </Section>

                <Section id="sharing" title="4. Sharing">
                  <p>
                    We do not sell personal data. On a self-hosted deployment, telemetry is not
                    shared with us unless you include reproduction details in support correspondence.
                    On the Hosted Cloud, {HOSTED_OPERATOR} uses third-party services as described in
                    Section 5. Customer telemetry stored by Telemetry Tracker is separate from the
                    operational error events Telemetry Tracker sends to Sentry to monitor the Hosted
                    Cloud service.
                  </p>
                </Section>

                <Section id="subprocessors" title="5. Third-party services">
                  <p>
                    The following services process data for the Hosted Cloud, with configuration
                    and verification limits noted below. Self-hosted deployments use third-party
                    services according to your own configuration.
                  </p>
                  <div className="mt-5 overflow-hidden rounded-xl border border-border">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-surface/60">
                        <tr className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
                          <th className="px-4 py-3 font-medium">Service</th>
                          <th className="px-4 py-3 font-medium">Role</th>
                          <th className="px-4 py-3 font-medium">Hosted Cloud details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {hostedServices.map((s) => (
                          <tr key={s.name}>
                            <td className="px-4 py-3 text-foreground">{s.name}</td>
                            <td className="px-4 py-3">{s.role}</td>
                            <td className="px-4 py-3">{s.note}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-5">
                    The AI brief worker is not enabled in production and is not part of the Hosted
                    Cloud production service. Customer-configured alert webhooks send alert
                    metadata to destinations you choose.
                  </p>
                </Section>

                <Section id="transfers" title="6. Where data lives">
                  <p>
                    Self-hosted: data residency is determined by where you deploy PostgreSQL and
                    the dashboard. On the Hosted Cloud, the API and primary PostgreSQL database
                    (accounts, customer telemetry and source maps), including the database volume,
                    run on Railway in EU West (Amsterdam, Netherlands). Avatars are stored in
                    Cloudflare R2 with an Eastern Europe (EEUR) location hint. These facts describe
                    the API, primary database and avatar storage; they do not establish the location
                    of backups or processing by the edge network and other third-party services.
                    The dashboard and scheduled jobs also run in EU West. Until 9 October 2026 the
                    alert-rule evaluator ran in Southeast Asia (Singapore), and an older, unattached
                    database volume is still stored in that region.
                    Operational error events are submitted to Sentry at{" "}
                    <code className="font-mono text-[12px]">ingest.de.sentry.io</code>. Third-party
                    services may process data in regions described by those providers.
                  </p>
                </Section>

                <Section id="retention" title="7. Retention">
                  <p>
                    Plan tiers define retention windows (14 days on Free, 90 on Pro, 365 on Business).
                    A scheduled retention job deletes telemetry older than your effective plan limit.
                    Self-hosters can also delete projects, rotate API keys, and purge rows directly.
                    On the Hosted Cloud, {HOSTED_OPERATOR} runs retention on your behalf.
                  </p>
                  <p>
                    Self-hosters must schedule the retention job in production — without it,
                    telemetry grows until manual cleanup. See the deployment docs for cron setup.
                  </p>
                </Section>

                <Section id="security" title="8. Security">
                  <ul className="mt-2 list-disc space-y-1.5 pl-5">
                    <li>Terminate TLS at your reverse proxy or load balancer.</li>
                    <li>Dashboard passwords are stored hashed; ingest requires project API keys.</li>
                    <li>
                      Ingest redacts common PII and secret patterns before storage (best-effort;
                      not a guarantee of complete detection). Configure project deny-listed keys,
                      optional session email scrubbing, and optional SDK{" "}
                      <code className="font-mono text-[12px]">piiScrub</code> for additional
                      protection.
                    </li>
                    <li>
                      Disable unauthenticated ingest and open registration in production when
                      appropriate.
                    </li>
                    <li>Store secrets in your platform secret manager, not in git.</li>
                    <li>
                      Report vulnerabilities via{" "}
                      <a
                        href="https://github.com/Telemetry-Tracker/telemetry-tracker/security/advisories/new"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-foreground/85 hover:text-foreground"
                      >
                        GitHub security advisories
                      </a>
                      .
                    </li>
                  </ul>
                </Section>

                <Section id="rights" title="9. Your rights">
                  <p>Subject to your jurisdiction and your operator&apos;s policies, you may have the right to:</p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5">
                    {rights.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                  <p className="mt-4">
                    For a deployment you operate, use dashboard settings and database access. For
                    questions about the open-source project, contact{" "}
                    <ContactEmailLink className="text-foreground/85 hover:text-foreground" />.
                  </p>
                </Section>

                <Section id="children" title="10. Children">
                  <p>
                    The Service is not directed to anyone under 16. Operators should not knowingly
                    collect personal data from children through telemetry payloads. If you believe
                    such data was collected, delete it from your deployment and contact{" "}
                    <ContactEmailLink className="text-foreground/85 hover:text-foreground" /> if you
                    need guidance.
                  </p>
                </Section>

                <Section id="changes" title="11. Changes">
                  <p>
                    Material changes to this policy are reflected on this page with an updated
                    effective date. Your operator may also maintain separate notices for end users
                    of applications instrumented with Telemetry Tracker.
                  </p>
                </Section>

                <Section id="contact" title="12. Contact">
                  <p>
                    Privacy questions about the open-source project:{" "}
                    <ContactEmailLink className="text-foreground/85 hover:text-foreground" /> or the{" "}
                    <Link href="/contact" className="text-foreground/85 hover:text-foreground">
                      contact page
                    </Link>
                    . Questions about data in a specific deployment should go to that deployment&apos;s
                    operator.
                  </p>
                </Section>
              </div>

              <div className="mt-16 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface/40 p-6">
                <div>
                  <p className="text-sm font-medium text-foreground">Running in production?</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    See the production readiness checklist for retention, auth, and HTTPS.
                  </p>
                </div>
                <Link
                  href="/docs"
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-transform hover:scale-[1.02]"
                >
                  Read the docs
                  <svg
                    viewBox="0 0 16 16"
                    className="h-3.5 w-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="M3 8h10M9 4l4 4-4 4" />
                  </svg>
                </Link>
              </div>
            </article>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
