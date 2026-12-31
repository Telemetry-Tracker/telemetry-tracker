# @telemetry-tracker/node

Node.js SDK: uncaught exceptions, request middleware and cron check-ins. Part of [Telemetry Tracker](https://telemetry-tracker.com), open-source error tracking and product analytics.

## Install

```bash
npm i @telemetry-tracker/node
```

## Quick start

```ts
import { init, middleware, trackError } from "@telemetry-tracker/node";

init({
  ingestUrl: "https://api.telemetry-tracker.com",
  app: "my-backend",
  apiKey: process.env.TELEMETRY_API_KEY,
});

app.use(middleware()); // Express / Connect style (req, res, next)
```

NestJS: `app.useGlobalInterceptors(new TelemetryInterceptor())` reports controller exceptions (Nest catches them before the process handlers). See [sdk-nestjs.md](https://github.com/Telemetry-Tracker/telemetry-tracker/blob/main/docs/sdk-nestjs.md).

Full guide: [sdk-node.md](https://github.com/Telemetry-Tracker/telemetry-tracker/blob/main/docs/sdk-node.md)

License: see the [repository](https://github.com/Telemetry-Tracker/telemetry-tracker).

## CommonJS and `require()`

The SDK is an ES module package. `import` works on Node.js 18 and newer. Synchronous `require("@telemetry-tracker/node")` works on Node.js 20.19+ and 22.12+, where Node enables `require(esm)`; on Node.js 18 or Node.js 20 before 20.19 it throws `ERR_REQUIRE_ESM`. From CommonJS on those versions, use dynamic `import()`:

```js
(async () => {
  const { init, trackEvent, flush } = await import("@telemetry-tracker/node");
  // use init, trackEvent and flush here
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

See the [Node.js guide](https://github.com/Telemetry-Tracker/telemetry-tracker/blob/main/docs/sdk-node.md) for details.

## Short-lived scripts and jobs

Events are batched. In a cron job, CLI or script, call `await flush()` after the last `trackEvent()` (requires 1.4.2 or later). The SDK also flushes on `beforeExit`, but not after `process.exit()`.

```js
import { init, trackEvent, flush } from "@telemetry-tracker/node";
trackEvent("daily_report_finished");
await flush();
```
