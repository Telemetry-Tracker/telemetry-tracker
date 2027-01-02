import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/app/components/docs/CodeBlock";
import { DocsAlsoSee } from "@/app/components/docs/DocsAlsoSee";
import { DocsArticle } from "@/app/components/docs/DocsArticle";
import { HOSTED_API_URL } from "@/lib/hosted-cloud";
import {
  nextDocsCheckButton,
  nextDocsCheckPage,
  nextEnvLocal,
  nextEnvLocalServer,
  nextErrorBoundary,
  nextInstall,
  nextInstrumentation,
  nextProviderSetup,
  nextTrackPageView,
} from "@/lib/sdk-setup-snippets";

export const metadata: Metadata = {
  title: "Next.js",
  description: "Integrate Telemetry Tracker with Next.js",
  alternates: { canonical: "./" },
};

export default function DocsNextJsPage() {
  return (
    <DocsArticle
      title="Next.js"
      lede={
        <p>
          Use <code>@telemetry-tracker/next</code> for App Router apps. The package provides a
          provider, error boundary, page-view hook, and (from 1.3.2) an optional server entry for{" "}
          <code>instrumentation.ts</code>. After <code>init()</code>, uncaught browser errors and
          unhandled promise rejections are reported automatically. Settings → API keys can copy a
          prefilled <code>.env.local</code> when you create a key.
        </p>
      }
    >
      <p><a href="/docs/sdk-privacy">What we collect: SDK data &amp; privacy labels</a></p>

      <h2>1. Install</h2>
      <CodeBlock code={nextInstall} lang="bash" />

      <h2>2. API key and ingest URL</h2>
      <p>
        Hosted ingest is <code>{HOSTED_API_URL}</code>. Create a project key under{" "}
        <strong>Settings → API keys</strong> (the secret is shown once; use{" "}
        <strong>Copy Next.js .env.local</strong> there when available). For browser setup:
      </p>
      <CodeBlock code={nextEnvLocal} lang="bash" caption=".env.local (browser)" />
      <p>
        <code>NEXT_PUBLIC_TELEMETRY_API_KEY</code> is intentional for client-side ingest (it is
        bundled into the browser). Without <code>apiKey</code>, hosted ingest returns{" "}
        <code>401</code>. Without <code>ingestUrl</code> pointing at the API host, the SDK posts to
        your app origin and you get <code>404</code>. See{" "}
        <Link href="/docs/hosted-cloud" className="text-brand hover:underline">
          Hosted cloud
        </Link>{" "}
        for account and project setup.
      </p>
      <p>
        Server-only variables (no <code>NEXT_PUBLIC_</code> prefix) are needed only if you add{" "}
        <code>instrumentation.ts</code> below — skip them for browser-only setup:
      </p>
      <CodeBlock code={nextEnvLocalServer} lang="bash" caption=".env.local (optional server)" />

      <h2>3. Setup</h2>
      <p>
        Use a <strong>server</strong> root layout with <code>TelemetryProvider</code>, and a small{" "}
        <code>&quot;use client&quot;</code> helper for <code>usePathname()</code> /{" "}
        <code>useTrackPage</code>. Keep these two files in your app. Do not call{" "}
        <code>usePathname</code> inside the server layout.
      </p>
      <CodeBlock code={nextProviderSetup} lang="tsx" caption="app/layout.tsx" />
      <CodeBlock code={nextTrackPageView} lang="tsx" caption="app/track-page-view.tsx" />
      <p>
        <strong>Next.js 15.3 and later:</strong> call <code>init()</code> in{" "}
        <code>instrumentation-client.ts</code> instead of using the provider. It runs before
        hydration, so it also reports crashes during the first render, which happen before the
        provider starts the SDK. Copy the files from the{" "}
        <Link href="/error-tracking/nextjs#setup" className="text-brand hover:underline">
          Next.js error tracking guide
        </Link>
        .
      </p>

      <h2>4. Verify your first error</h2>
      <p>
        Do this before you leave setup. Temporarily add a client button that calls{" "}
        <code>trackError(new Error(&quot;docs-check&quot;))</code>, run the app, click it, then open{" "}
        <Link href="/dashboard/issues" className="text-brand hover:underline">
          Issues
        </Link>
        . In the network panel you should see <code>/ingest/session</code> and{" "}
        <code>/ingest/error</code> return <code>204</code>. Delete the temporary files afterward —
        they are not part of production setup.
      </p>
      <CodeBlock code={nextDocsCheckButton} lang="tsx" caption="optional verification button" />
      <CodeBlock code={nextDocsCheckPage} lang="tsx" caption="optional temporary route" />

      <h2>5. Source maps (readable stacks)</h2>
      <p>
        Next.js does not emit browser source maps by default. Set{" "}
        <code>productionBrowserSourceMaps: true</code> in <code>next.config.ts</code>, keep the SDK{" "}
        <code>release</code> equal to the value you upload (for example the git SHA), and upload{" "}
        <code>.next/static</code> with <code>base_url</code>{" "}
        <code>https://your-domain/_next/static</code>. Prefer pinning the GitHub Action to a full
        commit SHA. Full steps, Turbopack notes, and quota:{" "}
        <Link href="/docs/source-maps" className="text-brand hover:underline">
          Source maps
        </Link>
        .
      </p>

      <h2>Next.js Web Vitals monitoring</h2>
      <p>
        <code>TelemetryProvider</code> enables browser LCP, INP, CLS and TTFB capture by default,
        where supported, with no extra package. Open <strong>Performance</strong> for p75 values,
        ratings, trends and slow pages; <strong>Overview</strong> shows a snapshot. To opt out,
        add <code>webVitals: false</code> to the provider’s existing <code>config</code> object
        before initialization. Server instrumentation does not collect browser Web Vitals.
        Each reported metric event counts as one ingest unit. See the{" "}
        <Link href="/docs/sdk#sdk-web-vitals-heading" className="text-brand hover:underline">
          SDK reference
        </Link>{" "}
        for metric availability, page-lifecycle limits and privacy considerations. For a complete
        Next.js monitoring overview covering errors, Web Vitals, releases and alerts, see{" "}
        <Link href="/monitoring/nextjs" className="text-brand hover:underline">
          Next.js monitoring
        </Link>
        .
      </p>

      <h2>Server-side error tracking with Next.js App Router</h2>
      <p>
        Skip this section for browser-only setup. <code>onRequestError</code> was added in{" "}
        <strong>Next.js 15</strong>. The browser provider above still works on Next.js 14.{" "}
        <code>@telemetry-tracker/next/server</code> (published with{" "}
        <code>@telemetry-tracker/next@1.3.2</code>, digest handling fixed in{" "}
        <code>1.3.3</code>) exports <code>createOnRequestError</code> for{" "}
        <code>instrumentation.ts</code>. Next.js calls it for uncaught App Router errors in Server
        Components, Route Handlers, and Server Actions. The helper uses <code>fetch</code> only (Node
        and Edge). It never throws into Next.js, does not forward request headers, and strips query
        strings from the path. It reports a given Error object once, and it skips a second call in
        the same turn that carries the same digest. A later request with that digest is reported
        again. It does not report errors you catch, browser errors, or build failures. Use{" "}
        <code>TELEMETRY_API_KEY</code> (server-only) — do not expose a server-only secret via{" "}
        <code>NEXT_PUBLIC_*</code>. Seeing only a digest in production is covered in{" "}
        <Link
          href="/error-tracking/nextjs/server-components-render-error"
          className="text-brand hover:underline"
        >
          the Server Components render error guide
        </Link>
        .
      </p>
      <CodeBlock code={nextInstrumentation} lang="ts" caption="instrumentation.ts (optional)" />

      <h2>React render errors</h2>
      <p>
        Wrap parts of your tree with <code>TelemetryErrorBoundary</code> to report React render
        errors (and optionally show a fallback):
      </p>
      <CodeBlock code={nextErrorBoundary} lang="tsx" />

      <h2>Custom events and identify</h2>
      <p>
        Import <code>trackEvent</code>, <code>screen</code>, and <code>identify</code> from{" "}
        <code>@telemetry-tracker/next</code> when needed.
      </p>
      <CodeBlock
        code={`import { trackEvent, screen, identify } from "@telemetry-tracker/next";

trackEvent("signup_clicked", { source: "hero" });
screen("/settings");
identify(user.id);  // after login
identify(null);     // on logout`}
        lang="ts"
      />

      <DocsAlsoSee
        links={[
          { href: "/error-tracking/nextjs", label: "Next.js error tracking guide" },
          {
            href: "/error-tracking/nextjs/server-components-render-error",
            label: "Server Components render error",
          },
          { href: "/docs/source-maps", label: "Source maps" },
          { href: "/docs/migrate-from-sentry", label: "Migrate from Sentry" },
          { href: "/error-tracking/react", label: "React error tracking" },
          { href: "/docs/hosted-cloud", label: "Hosted cloud getting started" },
          { href: "/docs/sdk-privacy", label: "SDK data & privacy labels" },
        ]}
      />
    </DocsArticle>
  );
}
