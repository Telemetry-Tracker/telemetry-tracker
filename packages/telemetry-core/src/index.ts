import { readDeviceContext } from "./device-context.js";
import {
  installWebVitals,
  setWebVitalsCaptureEnabled,
  WEB_VITAL_EVENT_NAME,
  type WebVitalEventProperties,
} from "./web-vitals.js";
import { scrubPiiRecord, scrubPiiText } from "./pii-scrub.js";
import {
  buildSanitizedScriptErrorContext,
  clearSanitizedGlobalErrorDedupe,
  createSanitizedGlobalErrorDedupeStore,
  isSanitizedBrowserScriptError,
  sanitizedGlobalErrorDedupeKey,
  shouldReportSanitizedGlobalError,
  type SanitizedGlobalErrorDedupeStore,
} from "./sanitized-script-error.js";

import { SDK_VERSION } from "./version.js";
import { toReportableError } from "./to-reportable-error.js";

export { SDK_VERSION };
export { toReportableError } from "./to-reportable-error.js";
export { scrubPiiText, scrubPiiRecord } from "./pii-scrub.js";
export { installVueErrorHandler, type VueAppLike } from "./vue.js";
export {
  WEB_VITAL_EVENT_NAME,
  installWebVitals,
  rateWebVital,
  buildWebVitalProperties,
  setWebVitalsCaptureEnabled,
  isWebVitalsCaptureEnabled,
  type WebVitalEventProperties,
  type WebVitalMetricName,
  type WebVitalRating,
} from "./web-vitals.js";
export {
  SANITIZED_GLOBAL_ERROR_DEDUPE_WINDOW_MS,
  SANITIZED_GLOBAL_ERROR_MAX_PER_WINDOW,
  isSanitizedBrowserScriptError,
  sanitizedGlobalErrorDedupeKey,
  shouldReportSanitizedGlobalError,
  clearSanitizedGlobalErrorDedupe,
  createSanitizedGlobalErrorDedupeStore,
  buildSanitizedScriptErrorContext,
} from "./sanitized-script-error.js";

const ANON_STORAGE_KEY = "tacko_telemetry_anon_id";

/** In-flight ingest promises so a later fatal flush can await trackError(e); throw e. */
const errorDedupByConfig = new WeakMap<TelemetryConfig, {
  inFlight: WeakMap<object, Promise<void>>;
  reported: WeakSet<object>;
}>();

let anonymousId: string | null = null;

let fallbackIdSeq = 0;

function bytesToUuid(bytes: Uint8Array): string {
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Prefer Web Crypto; fall back for Node/RN hosts without a global crypto polyfill. */
function generateUUID(): string {
  const webCrypto = typeof globalThis !== "undefined" ? globalThis.crypto : undefined;
  if (webCrypto && typeof webCrypto.randomUUID === "function") {
    return webCrypto.randomUUID();
  }
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    return bytesToUuid(bytes);
  }
  // Constrained runtimes: unique analytics IDs without Math.random (CodeQL insecure-randomness).
  const bytes = new Uint8Array(16);
  let n = (Date.now() ^ (++fallbackIdSeq * 0x9e3779b9)) >>> 0;
  for (let i = 0; i < 16; i++) {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    bytes[i] = n & 0xff;
  }
  return bytesToUuid(bytes);
}

export function getAnonymousId(): string {
  if (anonymousId) return anonymousId;
  if (typeof localStorage !== "undefined") {
    try {
      const stored = localStorage.getItem(ANON_STORAGE_KEY);
      if (stored) {
        anonymousId = stored;
        return anonymousId;
      }
    } catch (_) {}
  }
  anonymousId = generateUUID();
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(ANON_STORAGE_KEY, anonymousId);
    } catch (_) {}
  }
  return anonymousId;
}

export type TelemetryPiiScrubConfig =
  | boolean
  | {
      /** Extra property/context keys to redact (case-insensitive). */
      denyKeys?: string[];
    };

export type TelemetryConfig = {
  ingestUrl: string;
  app: string;
  /** Project API key (`tt_live_<publicId>_<secret>`). Required in production ingest. */
  apiKey?: string;
  platform?: string;
  environment?: string;
  release?: string;
  /** Flush interval in ms. Default 5000. Set 0 to disable batching. */
  batchInterval?: number;
  /** Max queue size before flush. Default 10. */
  batchSize?: number;
  /** Capture Core Web Vitals (LCP, INP, CLS, TTFB) in browser. Default true. */
  webVitals?: boolean;
  /**
   * Optional client-side PII scrubbing before send (default off).
   * Complements server ingest scrubbing — never rely on this alone.
   * See https://github.com/Telemetry-Tracker/telemetry-tracker/blob/develop/docs/PII-SCRUBBING.md
   */
  piiScrub?: TelemetryPiiScrubConfig;
};

let config: TelemetryConfig | null = null;
let userId: string | null = null;
let userEmail: string | null = null;
let identityUpdatedAt: Date | null = null;
let browserHandlersInstalled = false;
let sessionLifecycleInstalled = false;
let sessionId: string | null = null;
let sessionStartedAt: Date | null = null;
/** Rate-limits identical sanitized "Script error." reports within a time window. */
const sanitizedGlobalErrorDedupe: SanitizedGlobalErrorDedupeStore =
  createSanitizedGlobalErrorDedupeStore();
/** Prevents window.onerror from re-entering while we report an error. */
let reportingGlobalError = false;

const DEFAULT_BATCH_INTERVAL = 5000;
const DEFAULT_BATCH_SIZE = 10;
const MAX_BATCH_EVENTS = 100; // /ingest/batch enforces this server limit.

type QueuedEvent = {
  name: string;
  user_id: string | null;
  session_id: string | undefined;
  properties?: Record<string, unknown>;
};
const eventQueue: QueuedEvent[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;

function ensureUrlFromCfg(cfg: TelemetryConfig, path: string): string {
  const base = cfg.ingestUrl.replace(/\/$/, "");
  return `${base}${path}`;
}

function buildSessionPayload(cfg: TelemetryConfig, endedAt?: Date): Record<string, unknown> {
  const device = readDeviceContext();
  return {
    session_id: sessionId,
    app: cfg.app,
    platform: cfg.platform ?? undefined,
    environment: cfg.environment ?? undefined,
    release: cfg.release ?? undefined,
    user_id: userId ?? undefined,
    user_email: userEmail ?? undefined,
    anonymous_id: getAnonymousId(),
    sdk_version: SDK_VERSION,
    country: device.country ?? undefined,
    device_browser: device.device_browser ?? undefined,
    device_os: device.device_os ?? undefined,
    started_at: sessionStartedAt?.toISOString(),
    ended_at: endedAt?.toISOString(),
    identity_updated_at: identityUpdatedAt?.toISOString(),
  };
}

const MAX_DIRECT_REQUESTS = 16;
const TRANSPORT_TIMEOUT_MS = 15_000;
let activeDirectRequests = 0;
let lastOverflowWarning = -Infinity;

function warnTransportOverflow(): void {
  const now = Date.now();
  if (now - lastOverflowWarning < TRANSPORT_TIMEOUT_MS) return;
  lastOverflowWarning = now;
  console.warn("[telemetry] transport capacity exceeded; dropping new telemetry");
}

async function fetchIngest(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TRANSPORT_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function sendDirect(url: string, init: RequestInit): Promise<void> {
  if (activeDirectRequests >= MAX_DIRECT_REQUESTS) {
    warnTransportOverflow();
    return;
  }
  activeDirectRequests++;
  try {
    const response = await fetchIngest(url, init);
    if (!response.ok) console.warn("[telemetry] ingest failed:", response.status);
  } catch (error) {
    console.warn("[telemetry] send error:", error);
  } finally {
    activeDirectRequests--;
  }
}

async function postSession(
  cfg: TelemetryConfig, endedAt?: Date, keepalive?: boolean
): Promise<void> {
  if (!sessionId) return;
  try {
    await sendDirect(ensureUrlFromCfg(cfg, "/ingest/session"), {
      method: "POST",
      headers: buildIngestHeaders(cfg),
      body: JSON.stringify(buildSessionPayload(cfg, endedAt)),
      ...(keepalive ? { keepalive: true } : {}),
    });
  } catch (error) {
    console.warn("[telemetry] session send error:", error);
  }
}

function postSessionKeepalive(endedAt: Date): void {
  const cfg = getConfigOrNull();
  if (cfg) void postSession(cfg, endedAt, true);
}

/** End the current session via keepalive POST and clear in-memory session state. */
function closeSessionKeepalive(endedAt: Date): void {
  if (!sessionId) return;
  postSessionKeepalive(endedAt);
  sessionId = null;
  sessionStartedAt = null;
  identityUpdatedAt = null;
  clearSanitizedGlobalErrorDedupe(sanitizedGlobalErrorDedupe);
}

function startSession(): void {
  const cfg = getConfigOrNull();
  if (!cfg) return;
  clearSanitizedGlobalErrorDedupe(sanitizedGlobalErrorDedupe);
  sessionId = generateUUID();
  sessionStartedAt = new Date();
  void postSession(cfg);
}

function installBrowserSessionLifecycle(): void {
  if (sessionLifecycleInstalled) return;
  if (
    typeof window === "undefined" ||
    typeof window.addEventListener !== "function" ||
    typeof document === "undefined"
  )
    return;
  sessionLifecycleInstalled = true;

  window.addEventListener("pagehide", (event: Event) => {
    if ((event as PageTransitionEvent).persisted) return;
    flushEventsKeepalive();
    closeSessionKeepalive(new Date());
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushEventsKeepalive();
    }
  });

  window.addEventListener("pageshow", (event: Event) => {
    if ((event as PageTransitionEvent).persisted) return;
    if (!sessionId) {
      startSession();
    }
  });
}

export function getSessionId(): string | null {
  return sessionId;
}

/** End the current session and clear the in-memory session id. */
export function endSession(): void {
  const cfg = getConfigOrNull();
  if (!cfg || !sessionId) return;
  const ended = new Date();
  void postSession(cfg, ended);
  sessionId = null;
  sessionStartedAt = null;
  identityUpdatedAt = null;
  clearSanitizedGlobalErrorDedupe(sanitizedGlobalErrorDedupe);
}

/**
 * Report a browser-sanitized Script error without shipping a fabricated SDK stack.
 * Rate-limited so one quirk cannot flood ingest.
 */
function reportSanitizedScriptError(
  message: string,
  filename: string,
  lineno: number,
  colno: number,
  nowMs: number = Date.now()
): void {
  const key = sanitizedGlobalErrorDedupeKey(message, filename, lineno, colno);
  if (!shouldReportSanitizedGlobalError(sanitizedGlobalErrorDedupe, key, nowMs)) {
    return;
  }
  // Keep message via Error for ingestError/PII scrub, but clear stack so the
  // handler's own frame is never persisted as the throw site.
  const err = new Error(message);
  try {
    err.stack = undefined;
  } catch {
    /* some engines freeze stack — still better than inventing frames in context */
  }
  trackError(err, buildSanitizedScriptErrorContext(filename, lineno, colno));
}

/** Only install in real browser environments; skip in React Native / Node even if `window` is polyfilled. */
function installBrowserErrorHandlers(): void {
  if (browserHandlersInstalled) return;
  if (
    typeof window === "undefined" ||
    typeof window.addEventListener !== "function"
  )
    return;
  browserHandlersInstalled = true;

  window.onerror = (
    message: string | Event,
    source?: string,
    lineno?: number,
    colno?: number,
    error?: Error
  ): boolean => {
    const cfg = getConfigOrNull();
    if (!cfg) return false;
    if (reportingGlobalError) return false;

    reportingGlobalError = true;
    try {
      if (isSanitizedBrowserScriptError(message, source, lineno, colno, error)) {
        const msg = typeof message === "string" ? message.trim() : "Script error.";
        reportSanitizedScriptError(msg, source ?? "", lineno ?? 0, colno ?? 0);
        return false;
      }

      const err =
        error && error instanceof Error
          ? error
          : new Error(typeof message === "string" ? message : String(message));
      trackError(err, {
        source: "window.onerror",
        filename: source,
        lineno,
        colno,
      });
    } catch (_) {
      // Never let reporting throw back into the page or re-enter onerror.
    } finally {
      reportingGlobalError = false;
    }
    return false; // let other handlers run
  };

  window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent): void => {
    const cfg = getConfigOrNull();
    if (!cfg) return;
    if (reportingGlobalError) return;
    reportingGlobalError = true;
    try {
      const reason = event.reason;
      const err =
        reason instanceof Error ? reason : new Error(reason != null ? String(reason) : "Unhandled rejection");
      trackError(err, { source: "unhandledrejection" });
    } catch (_) {
      // Swallow — do not rethrow into another global handler.
    } finally {
      reportingGlobalError = false;
    }
  });
}

export function init(c: TelemetryConfig): void {
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
  // Preserve identity only if it was set via identify() before ANY session started
  // (sessionId === null AND identityUpdatedAt !== null).
  // This supports identify-before-init while clearing stale identity from previous sessions.
  const hadSession = sessionId !== null;
  const preserveIdentity = !hadSession && identityUpdatedAt !== null;
  const preservedUserId = preserveIdentity ? userId : null;
  const preservedUserEmail = preserveIdentity ? userEmail : null;
  const preservedIdentityTimestamp = preserveIdentity ? identityUpdatedAt : null;
  
  if (config) flushEvents();
  if (sessionId) {
    endSession(); // This clears identityUpdatedAt
  }
  
  // Restore preserved identity or clear stale identity from previous session
  userId = preservedUserId;
  userEmail = preservedUserEmail;
  identityUpdatedAt = preservedIdentityTimestamp;
  
  config = { ...c };
  warnIfMissingApiKey(config);
  getAnonymousId(); // ensure anonymous id exists and is persisted (browser) or set in memory (Node)
  const interval = c.batchInterval ?? DEFAULT_BATCH_INTERVAL;
  if (interval > 0 && typeof setInterval !== "undefined") {
    flushTimer = setInterval(flushEvents, interval);
    const t = flushTimer as unknown as { unref?: () => void };
    if (typeof t.unref === "function") t.unref();
  }
  installBrowserErrorHandlers();
  startSession();
  installBrowserSessionLifecycle();
  setWebVitalsCaptureEnabled(c.webVitals !== false);
  if (c.webVitals !== false) {
    installBrowserWebVitals();
  }
}

/**
 * Stop ingesting: flush/end session, clear config and batch timer.
 * Browser error and session listeners stay installed but no-op while config is unset.
 */
export function shutdown(): void {
  flushEvents();
  if (flushTimer) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
  endSession();
  config = null;
  clearSanitizedGlobalErrorDedupe(sanitizedGlobalErrorDedupe);
  setWebVitalsCaptureEnabled(false);
}

function installBrowserWebVitals(): void {
  installWebVitals((properties: WebVitalEventProperties) => {
    trackEvent(WEB_VITAL_EVENT_NAME, properties);
  });
}

export type IdentifyTraits = {
  email?: string | null;
};

export function identify(id: string | null, traits?: IdentifyTraits): void {
  userId = id;
  if (traits && "email" in traits) {
    userEmail = traits.email ?? null;
  }
  identityUpdatedAt = new Date();
  const cfg = getConfigOrNull();
  if (cfg && sessionId) {
    void postSession(cfg);
  }
}

function getConfig(): TelemetryConfig {
  if (!config) throw new Error("telemetry-core: init() must be called first");
  return config;
}

function ensureUrl(url: string): string {
  const base = getConfig().ingestUrl.replace(/\/$/, "");
  return `${base}${url}`;
}

/** Headers for ingest POST requests (Authorization + Content-Type). */
export function buildIngestHeaders(cfg: Pick<TelemetryConfig, "apiKey">): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const key = cfg.apiKey?.trim();
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

function warnIfMissingApiKey(cfg: TelemetryConfig): void {
  if (cfg.apiKey?.trim()) return;
  const env = cfg.environment?.toLowerCase();
  if (env === "development" || env === "dev" || env === "test") return;
  console.warn(
    "[telemetry] apiKey is not set — ingest requests will fail unless the server allows unauthenticated ingest."
  );
}

async function send(path: string, body: Record<string, unknown>): Promise<void> {
  const cfg = getConfig();
  try {
    await sendDirect(ensureUrl(path), {
      method: "POST",
      headers: buildIngestHeaders(cfg),
      body: JSON.stringify({
        ...body,
        app: cfg.app,
        platform: cfg.platform ?? undefined,
        environment: cfg.environment ?? undefined,
        release: cfg.release ?? undefined,
        anonymous_id: getAnonymousId(),
        sdk_version: SDK_VERSION,
      }),
    });
  } catch (e) {
    console.warn("[telemetry] send error:", e);
  }
}

const MAX_CONCURRENT_EVENT_BATCHES = 4;
const MAX_WAITING_EVENT_BATCHES = 32;
const MAX_PENDING_EVENTS = 1_000;
const MAX_EVENT_BATCH_CHARS = 200 * 1024;
type EventBatch = { config: TelemetryConfig; body: string; count: number };
const waitingBatches: EventBatch[] = [];
let waitingEventCount = 0;

/** Batch requests still in flight, so flush() can await them. */
const inFlightBatches = new Set<Promise<unknown>>();

function pumpEventBatches(keepalive: boolean): void {
  while (waitingBatches.length > 0 && inFlightBatches.size < MAX_CONCURRENT_EVENT_BATCHES) {
    const batch = waitingBatches.shift()!;
    waitingEventCount -= batch.count;
    sendEventBatch(batch, keepalive);
  }
}

function flushEvents(keepalive = false): void {
  const cfg = getConfigOrNull();
  if (cfg && eventQueue.length > 0) {
    const events = eventQueue.splice(0, eventQueue.length);
    try {
      const body = serializeEventBatch(cfg, events);
      if (waitingBatches.length >= MAX_WAITING_EVENT_BATCHES || body.length > MAX_EVENT_BATCH_CHARS) {
        warnTransportOverflow();
      } else {
        waitingBatches.push({ config: cfg, body, count: events.length });
        waitingEventCount += events.length;
      }
    } catch (e) {
      console.warn("[telemetry] batch send error:", e);
    }
  }
  pumpEventBatches(keepalive);
}

/** Number of events queued but not yet sent. */
export function pendingEventCount(): number {
  return eventQueue.length + waitingEventCount;
}

/** Send all queued events and wait for every batch request to settle. Never rejects. */
let drainingBatches: Promise<void> | undefined;

export function flush(): Promise<void> {
  flushEvents();
  if (inFlightBatches.size === 0) return Promise.resolve();
  drainingBatches ??= (async () => {
    while (inFlightBatches.size > 0) {
      await Promise.allSettled([...inFlightBatches]);
    }
  })().finally(() => { drainingBatches = undefined; });
  return drainingBatches;
}

/** Tab hide / unload cannot wait for active network requests to settle. */
function flushEventsKeepalive(): void {
  flushEvents(true);
}

function serializeEventBatch(cfg: TelemetryConfig, batch: QueuedEvent[]): string {
  const anonId = getAnonymousId();
  const events = batch.map((e) => ({
    app: cfg.app,
    platform: cfg.platform,
    environment: cfg.environment,
    release: cfg.release,
    name: e.name,
    user_id: e.user_id ?? undefined,
    session_id: e.session_id,
    anonymous_id: anonId,
    sdk_version: SDK_VERSION,
    properties: e.properties,
  }));
  return JSON.stringify({ events });
}

function sendEventBatch(batch: EventBatch, keepalive: boolean): void {
  const base = batch.config.ingestUrl.replace(/\/$/, "");
  try {
    const p: Promise<unknown> = fetchIngest(`${base}/ingest/batch`, {
      method: "POST",
      headers: buildIngestHeaders(batch.config),
      body: batch.body,
      ...(keepalive ? { keepalive: true } : {}),
    })
      .then((response) => {
        if (!response.ok) console.warn("[telemetry] batch ingest failed:", response.status);
      })
      .catch((e) => console.warn("[telemetry] batch send error:", e))
      .finally(() => {
        inFlightBatches.delete(p);
        pumpEventBatches(false);
      });
    inFlightBatches.add(p);
  } catch (e) {
    console.warn("[telemetry] batch send error:", e);
  }
}

function resolveClientPiiScrub(
  cfg: TelemetryConfig | null
): { denyKeys?: string[] } | null {
  // Opt-in only: omitted / false / null → no client scrubbing.
  if (cfg?.piiScrub == null || cfg.piiScrub === false) return null;
  if (cfg.piiScrub === true) return {};
  if (typeof cfg.piiScrub === "object") {
    // `{ denyKeys: [] }` still enables default pattern/key scrubbing (no extra keys).
    return {
      ...(cfg.piiScrub.denyKeys && cfg.piiScrub.denyKeys.length > 0
        ? { denyKeys: cfg.piiScrub.denyKeys }
        : {}),
    };
  }
  return null;
}

/** @internal exported for tests */
export { resolveClientPiiScrub };

function scrubEventProperties(
  cfg: TelemetryConfig | null,
  properties: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  const opts = resolveClientPiiScrub(cfg);
  if (!opts || properties === undefined) return properties;
  return scrubPiiRecord(properties, opts);
}

export function trackEvent(
  name: string,
  properties?: Record<string, unknown>
): void {
  const cfg = getConfigOrNull();
  const interval = cfg?.batchInterval ?? DEFAULT_BATCH_INTERVAL;
  const batchSize = Math.min(cfg?.batchSize ?? DEFAULT_BATCH_SIZE, MAX_BATCH_EVENTS);
  if (pendingEventCount() >= MAX_PENDING_EVENTS) {
    warnTransportOverflow();
    return;
  }
  const scrubbedProperties = scrubEventProperties(cfg, properties ?? undefined);
  const item: QueuedEvent = {
    name,
    user_id: userId,
    session_id: sessionId ?? undefined,
    properties: scrubbedProperties,
  };
  if (interval > 0 && typeof setInterval !== "undefined") {
    eventQueue.push(item);
    if (eventQueue.length >= batchSize) flushEvents();
  } else {
    send("/ingest/event", {
      name: item.name,
      user_id: item.user_id ?? undefined,
      session_id: item.session_id,
      properties: item.properties,
    }).catch(() => {});
  }
}

export function trackError(
  error: unknown,
  context?: Record<string, unknown>
): void {
  void ingestError(error, context);
}

/** Send an error and resolve after the ingest request settles. Fatal handlers await this. */
export function ingestError(
  error: unknown,
  context?: Record<string, unknown>
): Promise<void> {
  try {
    const cfg = getConfigOrNull();
    if (!cfg) return Promise.resolve();

    const err = toReportableError(error);

    let dedup = errorDedupByConfig.get(cfg);
    if (!dedup) {
      dedup = { inFlight: new WeakMap(), reported: new WeakSet() };
      errorDedupByConfig.set(cfg, dedup);
    }
    const { inFlight, reported } = dedup;
    const existing = inFlight.get(err);
    if (existing) return existing;

    if (reported.has(err)) {
      return Promise.resolve();
    }
    if (activeDirectRequests >= MAX_DIRECT_REQUESTS) {
      warnTransportOverflow();
      return Promise.resolve();
    }

    let message = err.message;
    let stack = err.stack;
    let scrubbedContext = context ?? undefined;
    // Sanitized browser Script errors must never persist a synthetic handler stack.
    if (scrubbedContext && scrubbedContext.sanitized === true) {
      stack = undefined;
    }
    const scrubOpts = resolveClientPiiScrub(cfg);
    if (scrubOpts) {
      message = scrubPiiText(message);
      if (stack != null) stack = scrubPiiText(stack);
      if (scrubbedContext != null) {
        scrubbedContext = scrubPiiRecord(scrubbedContext, scrubOpts);
      }
    }

    // Non-mutating dedupe — safe for Object.freeze / seal / preventExtensions.
    reported.add(err);

    const pending = send("/ingest/error", {
      message,
      stack: stack ?? undefined,
      context: scrubbedContext,
      user_id: userId ?? undefined,
      session_id: sessionId ?? undefined,
    })
      .catch(() => {})
      .finally(() => {
        inFlight.delete(err);
      });

    inFlight.set(err, pending);
    return pending;
  } catch {
    // Never let telemetry-internal failures escape into the caller's crash path.
    return Promise.resolve();
  }
}

export function screen(name: string): void {
  trackEvent("$screen", { name });
}

export function getUserId(): string | null {
  return userId;
}

export function getConfigOrNull(): TelemetryConfig | null {
  return config;
}
