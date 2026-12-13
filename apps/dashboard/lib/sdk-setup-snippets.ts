import { HOSTED_API_URL } from "@/lib/hosted-cloud";

/**
 * Install and setup snippets reused by /docs/nextjs and acquisition landing pages.
 * Canonical App Router path: server layout + client TrackPageView (hosted ingest).
 */
export const nextInstall = `pnpm add @telemetry-tracker/next
# or
npm install @telemetry-tracker/next`;

/** Browser-only env for hosted Next.js (required for TelemetryProvider). */
export const nextEnvLocal = `# .env.local
# Create a project key under Settings → API keys (shown once).
NEXT_PUBLIC_TELEMETRY_INGEST_URL=${HOSTED_API_URL}
NEXT_PUBLIC_TELEMETRY_API_KEY=tt_live_<publicId>_<secret>
NEXT_PUBLIC_TELEMETRY_APP=my-next-app`;


/** Prefill .env.local for the API keys dashboard (secret only when freshly created). */
export function buildNextEnvLocal(apiKey: string, app = "my-next-app", ingestUrl = HOSTED_API_URL): string {
  return `# .env.local — paste into your Next.js app
NEXT_PUBLIC_TELEMETRY_INGEST_URL=${ingestUrl}
NEXT_PUBLIC_TELEMETRY_API_KEY=${apiKey}
NEXT_PUBLIC_TELEMETRY_APP=${app}`;
}

/** Optional server-only env for instrumentation.ts (do not prefix with NEXT_PUBLIC_). */
export const nextEnvLocalServer = `# Optional — only if you add instrumentation.ts for App Router server errors
TELEMETRY_INGEST_URL=${HOSTED_API_URL}
TELEMETRY_API_KEY=tt_live_<publicId>_<secret>
TELEMETRY_APP=my-next-app`;

export const nextProviderSetup = `// app/layout.tsx
import { TelemetryProvider } from "@telemetry-tracker/next";
import { TrackPageView } from "./track-page-view";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <TelemetryProvider
          config={{
            ingestUrl:
              process.env.NEXT_PUBLIC_TELEMETRY_INGEST_URL ??
              "${HOSTED_API_URL}",
            app: process.env.NEXT_PUBLIC_TELEMETRY_APP ?? "my-next-app",
            apiKey: process.env.NEXT_PUBLIC_TELEMETRY_API_KEY,
            // Must match the release used for the source-map upload (e.g. the commit SHA).
            release: process.env.NEXT_PUBLIC_TELEMETRY_RELEASE,
          }}
        >
          <TrackPageView />
          {children}
        </TelemetryProvider>
      </body>
    </html>
  );
}`;

export const nextTrackPageView = `// app/track-page-view.tsx
"use client";

import { usePathname } from "next/navigation";
import { useTrackPage } from "@telemetry-tracker/next";

export function TrackPageView() {
  const pathname = usePathname();
  useTrackPage(pathname);
  return null;
}`;

export const nextErrorBoundary = `import { TelemetryErrorBoundary } from "@telemetry-tracker/next";

<TelemetryErrorBoundary fallback={<div>Something went wrong</div>}>
  <YourComponent />
</TelemetryErrorBoundary>`;

/** Optional verification helper — not part of production setup. */
export const nextDocsCheckButton = `// app/docs-check-button.tsx  (optional — delete after verifying ingest)
"use client";

import { trackError } from "@telemetry-tracker/next";

export function DocsCheckButton() {
  return (
    <button
      type="button"
      onClick={() => {
        trackError(new Error("docs-check"), { page: "/" });
      }}
    >
      Send docs-check error
    </button>
  );
}`;

/** Optional throwaway page for verification — not a production homepage. */
export const nextDocsCheckPage = `// Optional temporary page — e.g. app/docs-check/page.tsx (not your real homepage)
import { DocsCheckButton } from "../docs-check-button";

export default function DocsCheckPage() {
  return (
    <main>
      <h1>Telemetry Tracker docs check</h1>
      <DocsCheckButton />
    </main>
  );
}`;

export const nextTestError = `import { trackError } from "@telemetry-tracker/next";

trackError(new Error("docs-check"), { page: "/" });`;
export const nextInstrumentation = `// instrumentation.ts
import { createOnRequestError } from "@telemetry-tracker/next/server";

export const onRequestError = createOnRequestError({
  ingestUrl: process.env.TELEMETRY_INGEST_URL ?? "${HOSTED_API_URL}",
  apiKey: process.env.TELEMETRY_API_KEY,
  app: process.env.TELEMETRY_APP ?? "my-next-app",
  environment: process.env.NODE_ENV,
});`;

export const reactInstall = `pnpm add @telemetry-tracker/core
# or
npm install @telemetry-tracker/core`;

export const reactSetup = `import { init, trackEvent, trackError, screen, identify } from "@telemetry-tracker/core";

init({
  ingestUrl: "${HOSTED_API_URL}",
  app: "my-app",
  apiKey: "tt_live_<publicId>_<secret>",
});

trackEvent("button_click", { id: "submit" });
trackError(new Error("Something broke"), { page: "/checkout" });
screen("/home");
identify("user-123");`;

export const reactTestError = `import { trackError } from "@telemetry-tracker/core";

trackError(new Error("Test error from React"), { page: "/" });`;

export const nodeInstall = `pnpm add @telemetry-tracker/node
# or
npm install @telemetry-tracker/node`;

export const nodeSetup = `import { init, trackEvent, trackError } from "@telemetry-tracker/node";

init({
  ingestUrl: process.env.TELEMETRY_INGEST_URL || "${HOSTED_API_URL}",
  app: "my-api",
  apiKey: process.env.TELEMETRY_API_KEY,
  platform: "node",
});

trackEvent("server_started", { version: "1.0.0" });
trackError(new Error("DB connection failed"), { db: "primary" });`;

export const nodeMiddleware = `import { middleware } from "@telemetry-tracker/node";

const telemetryMiddleware = middleware({ trackRequestBody: false });

// Express-style
app.use((req, res, next) => {
  telemetryMiddleware(req, res, () => {
    next();
  });
});`;

export const nodeExpressErrorHandler = `import express from "express";
import { init, middleware, trackError } from "@telemetry-tracker/node";

init({
  ingestUrl: process.env.TELEMETRY_INGEST_URL || "${HOSTED_API_URL}",
  app: "my-api",
  apiKey: process.env.TELEMETRY_API_KEY,
});

const app = express();
app.use(middleware());

// ... your routes ...

// Error-handling middleware: four arguments, registered after all routes.
app.use((err, req, res, next) => {
  trackError(err, { method: req.method, url: req.originalUrl });
  next(err); // keep Express's default error response (or send your own)
});`;

export const nodeCommonJs = `// CommonJS file (.cjs, or "type" is not "module"): load the ESM package with import()
async function main() {
  const { init, trackEvent, flush } = await import("@telemetry-tracker/node");
  init({ ingestUrl: process.env.TELEMETRY_INGEST_URL || "${HOSTED_API_URL}", app: "my-script", apiKey: process.env.TELEMETRY_API_KEY });
  trackEvent("script_finished");
  await flush();
}

main();`;

export const nodeTestError = `import { trackError } from "@telemetry-tracker/node";

trackError(new Error("Test error from Node.js"), { route: "/health" });`;

export const reactNativeInstall = `pnpm add @telemetry-tracker/react-native
# or
npm install @telemetry-tracker/react-native`;

export const reactNativeSetup = `import { Platform } from "react-native";
import Constants from "expo-constants";
import { init } from "@telemetry-tracker/react-native";

init({
  ingestUrl: "${HOSTED_API_URL}",
  app: "my-rn-app",
  apiKey: "tt_live_<publicId>_<secret>",
  platform: Platform.OS === "web" ? "web" : Platform.OS,
  environment: __DEV__ ? "development" : "production",
  release: Constants.expoConfig?.version ?? "1.0.0",
});`;

export const reactNativeTestError = `import { trackError } from "@telemetry-tracker/react-native";

trackError(new Error("Test error from React Native"), { screen: "Home" });`;

export const reactNativeScreen = `import { screen } from "@telemetry-tracker/react-native";

screen("Home");
screen("Profile");`;
