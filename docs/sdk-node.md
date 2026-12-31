# @telemetry-tracker/node

Node.js integration: automatic reporting of `uncaughtException` and `unhandledRejection`, plus optional request middleware. Uses `@telemetry-tracker/core` under the hood; all payloads include anonymous id and SDK version (see [telemetry-core](sdk-core.md)).

## Install

In a monorepo workspace:

```bash
pnpm add @telemetry-tracker/node
```

Requires `@telemetry-tracker/core` **^1.5.0** (provides `ingestError` for fatal flushes).

## Node.js versions, ESM and CommonJS

`@telemetry-tracker/node` is an ES module package (`"type": "module"`). It supports Node.js 18 and newer.

- **ESM (`import`)**: works on Node.js 18+.
- **CommonJS `require()`**: Node.js loads ES modules with synchronous `require()` from **Node.js 20.19.0** and **Node.js 22.12.0** (and later releases) without flags. On those versions `require("@telemetry-tracker/node")` returns the same exports as `import`. On Node.js 18, Node.js 20 before 20.19, and when Node.js is started with `--no-experimental-require-module` (or `--no-require-module` on newer releases), `require()` throws `ERR_REQUIRE_ESM`.
- **CommonJS async fallback**: on every supported Node.js version, CommonJS code can load the SDK with dynamic `import()`:

```js
// CommonJS (Node.js 18+). Top-level await is not available in .cjs files.
(async () => {
  const telemetry = await import("@telemetry-tracker/node");

  telemetry.init({ ingestUrl: "https://...", app: "api" });
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

Do not expect `require()` to work on Node.js 18 or on Node.js 20 before 20.19. Use `await import()` there, or upgrade Node.js. TypeScript types are exported through the `types` condition and resolve with `module` and `moduleResolution` set to `NodeNext` (or `Node16`).

The repository apps and development tooling require Node.js 20+ (root `engines` and CI); the published SDK packages keep Node.js 18+ ESM support.

## Setup

Call **`init(config)`** once at process startup (e.g. before starting your HTTP server). This will:

- Initialize the core SDK.
- Register `process.on("uncaughtException")` and `process.on("unhandledRejection")` to report those errors, flush ingest (up to 2s), then exit.

```ts
import { init, trackEvent, trackError } from "@telemetry-tracker/node";

init({
  ingestUrl: "https://your-api.example.com",
  app: "my-backend",
  apiKey: process.env.TELEMETRY_API_KEY,
  platform: "node",  // default
  // exitOnUnhandledRejection: true, // default — report, flush, exit(1)
});
```

## API

| Export | Description |
|--------|-------------|
| `init(config)` | Initialize SDK and install global error handlers. |
| `identify(userId)` | Set current user id (e.g. from request context). |
| `trackEvent(name, properties?)` | Send a named event. |
| `trackError(error, context?)` | Report an error. |
| `getConfig()` | Current config or null. |
| `middleware(opts?)` | Optional generic middleware that tracks `$request` events (method, url, duration). |

Config extends [telemetry-core](sdk-core.md#initconfig) and requires `app`; `platform` defaults to `"node"`.

| Option | Default | Description |
|--------|---------|-------------|
| `exitOnUnhandledRejection` | `true` | After reporting an unhandled rejection, flush and `process.exit(1)` (Node’s default since v15). Set `false` to only report and keep running. |
| `fatalFlushTimeoutMs` | `2000` | Max wait for fatal ingest before exit. Cleared when ingest settles (does not keep the process alive). |

## Global error handlers

After `init()`:

- **uncaughtException**: Error is reported with `{ source: "uncaughtException" }`, ingest is flushed (≤ `fatalFlushTimeoutMs`, default 2s), then the process exits with code 1. Non-Error throws (`null`, strings, objects, …) are normalized first.
- **unhandledRejection**: Reason is reported with `{ source: "unhandledRejection" }`. By default the process then flushes and exits with code 1 (same as Node without the SDK). Set `exitOnUnhandledRejection: false` to keep the legacy “report only” behaviour.

With `node --unhandled-rejections=strict`, rejections are also raised as uncaught exceptions; the SDK still reports once and exits 1 (in-flight ingest is awaited if you already called `trackError(err)` before rethrowing).

You can still use `trackError` in try/catch for extra context.

## Request middleware

`middleware(opts?)` returns a generic middleware function with signature:

```ts
(req, res, next) => void
```

`duration_ms` is measured from middleware entry until the **response** emits `finish` or `close` (not the request body `end`). `next()` is called exactly once.

Options:

- `trackRequestBody` (default `false`): when true, includes `req.body` in the `$request` event properties (use carefully — may contain PII).

```ts
import { init, middleware } from "@telemetry-tracker/node";

init({ ingestUrl: "...", app: "api" });

const telemetryMiddleware = middleware({ trackRequestBody: false });

// Express
app.use(telemetryMiddleware);
```

For Express you’d typically do `app.use(telemetryMiddleware)` if the middleware calls `next()` and matches Express’ (req, res, next) shape. Our middleware is generic and may need a thin wrapper to match your framework’s expectations. For **NestJS**, see [sdk-nestjs.md](sdk-nestjs.md).
