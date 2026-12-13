import { readDeviceContext } from "./device-context.js";
import { installWebVitals, setWebVitalsCaptureEnabled, WEB_VITAL_EVENT_NAME, } from "./web-vitals.js";
import { scrubPiiRecord, scrubPiiText } from "./pii-scrub.js";
import { buildSanitizedScriptErrorContext, clearSanitizedGlobalErrorDedupe, createSanitizedGlobalErrorDedupeStore, isSanitizedBrowserScriptError, sanitizedGlobalErrorDedupeKey, shouldReportSanitizedGlobalError, } from "./sanitized-script-error.js";
import { SDK_VERSION } from "./version.js";
import { toReportableError } from "./to-reportable-error.js";
export { SDK_VERSION };
export { toReportableError } from "./to-reportable-error.js";
export { scrubPiiText, scrubPiiRecord } from "./pii-scrub.js";
export { installVueErrorHandler } from "./vue.js";
export { WEB_VITAL_EVENT_NAME, installWebVitals, rateWebVital, buildWebVitalProperties, setWebVitalsCaptureEnabled, isWebVitalsCaptureEnabled, } from "./web-vitals.js";
export { SANITIZED_GLOBAL_ERROR_DEDUPE_WINDOW_MS, SANITIZED_GLOBAL_ERROR_MAX_PER_WINDOW, isSanitizedBrowserScriptError, sanitizedGlobalErrorDedupeKey, shouldReportSanitizedGlobalError, clearSanitizedGlobalErrorDedupe, createSanitizedGlobalErrorDedupeStore, buildSanitizedScriptErrorContext, } from "./sanitized-script-error.js";
const ANON_STORAGE_KEY = "tacko_telemetry_anon_id";
/** In-flight ingest promises so a later fatal flush can await trackError(e); throw e. */
const errorDedupByConfig = new WeakMap();
let anonymousId = null;
let fallbackIdSeq = 0;
function bytesToUuid(bytes) {
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
/** Prefer Web Crypto; fall back for Node/RN hosts without a global crypto polyfill. */
function generateUUID() {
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
export function getAnonymousId() {
    if (anonymousId)
        return anonymousId;
    if (typeof localStorage !== "undefined") {
        try {
            const stored = localStorage.getItem(ANON_STORAGE_KEY);
            if (stored) {
                anonymousId = stored;
                return anonymousId;
            }
        }
        catch (_) { }
    }
    anonymousId = generateUUID();
    if (typeof localStorage !== "undefined") {
        try {
            localStorage.setItem(ANON_STORAGE_KEY, anonymousId);
        }
        catch (_) { }
    }
    return anonymousId;
}
let config = null;
let userId = null;
let userEmail = null;
let identityUpdatedAt = null;
let browserHandlersInstalled = false;
let sessionLifecycleInstalled = false;
let sessionId = null;
let sessionStartedAt = null;
/** Rate-limits identical sanitized "Script error." reports within a time window. */
const sanitizedGlobalErrorDedupe = createSanitizedGlobalErrorDedupeStore();
/** Prevents window.onerror from re-entering while we report an error. */
let reportingGlobalError = false;
const DEFAULT_BATCH_INTERVAL = 5000;
const DEFAULT_BATCH_SIZE = 10;
const MAX_BATCH_EVENTS = 100; // /ingest/batch enforces this server limit.
const eventQueue = [];
let flushTimer = null;
function ensureUrlFromCfg(cfg, path) {
    const base = cfg.ingestUrl.replace(/\/$/, "");
    return `${base}${path}`;
}
function buildSessionPayload(cfg, endedAt) {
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
const TRANSPORT_TIMEOUT_MS = 15000;
let activeDirectRequests = 0;
let lastOverflowWarning = -Infinity;
function warnTransportOverflow() {
    const now = Date.now();
    if (now - lastOverflowWarning < TRANSPORT_TIMEOUT_MS)
        return;
    lastOverflowWarning = now;
    console.warn("[telemetry] transport capacity exceeded; dropping new telemetry");
}
async function fetchIngest(url, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TRANSPORT_TIMEOUT_MS);
    try {
        return await fetch(url, { ...init, signal: controller.signal });
    }
    finally {
        clearTimeout(timer);
    }
}
async function sendDirect(url, init) {
    if (activeDirectRequests >= MAX_DIRECT_REQUESTS) {
        warnTransportOverflow();
        return;
    }
    activeDirectRequests++;
    try {
        const response = await fetchIngest(url, init);
        if (!response.ok)
            console.warn("[telemetry] ingest failed:", response.status);
    }
    catch (error) {
        console.warn("[telemetry] send error:", error);
    }
    finally {
        activeDirectRequests--;
    }
}
async function postSession(cfg, endedAt, keepalive) {
    if (!sessionId)
        return;
    try {
        await sendDirect(ensureUrlFromCfg(cfg, "/ingest/session"), {
            method: "POST",
            headers: buildIngestHeaders(cfg),
            body: JSON.stringify(buildSessionPayload(cfg, endedAt)),
            ...(keepalive ? { keepalive: true } : {}),
        });
    }
    catch (error) {
        console.warn("[telemetry] session send error:", error);
    }
}
function postSessionKeepalive(endedAt) {
    const cfg = getConfigOrNull();
    if (cfg)
        void postSession(cfg, endedAt, true);
}
/** End the current session via keepalive POST and clear in-memory session state. */
function closeSessionKeepalive(endedAt) {
    if (!sessionId)
        return;
    postSessionKeepalive(endedAt);
    sessionId = null;
    sessionStartedAt = null;
    identityUpdatedAt = null;
    clearSanitizedGlobalErrorDedupe(sanitizedGlobalErrorDedupe);
}
function startSession() {
    const cfg = getConfigOrNull();
    if (!cfg)
        return;
    clearSanitizedGlobalErrorDedupe(sanitizedGlobalErrorDedupe);
    sessionId = generateUUID();
    sessionStartedAt = new Date();
    void postSession(cfg);
}
function installBrowserSessionLifecycle() {
    if (sessionLifecycleInstalled)
        return;
    if (typeof window === "undefined" ||
        typeof window.addEventListener !== "function" ||
        typeof document === "undefined")
        return;
    sessionLifecycleInstalled = true;
    window.addEventListener("pagehide", (event) => {
        if (event.persisted)
            return;
        flushEventsKeepalive();
        closeSessionKeepalive(new Date());
    });
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
            flushEventsKeepalive();
        }
    });
    window.addEventListener("pageshow", (event) => {
        if (event.persisted)
            return;
        if (!sessionId) {
            startSession();
        }
    });
}
export function getSessionId() {
    return sessionId;
}
/** End the current session and clear the in-memory session id. */
export function endSession() {
    const cfg = getConfigOrNull();
    if (!cfg || !sessionId)
        return;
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
function reportSanitizedScriptError(message, filename, lineno, colno, nowMs = Date.now()) {
    const key = sanitizedGlobalErrorDedupeKey(message, filename, lineno, colno);
    if (!shouldReportSanitizedGlobalError(sanitizedGlobalErrorDedupe, key, nowMs)) {
        return;
    }
    // Keep message via Error for ingestError/PII scrub, but clear stack so the
    // handler's own frame is never persisted as the throw site.
    const err = new Error(message);
    try {
        err.stack = undefined;
    }
    catch {
        /* some engines freeze stack — still better than inventing frames in context */
    }
    trackError(err, buildSanitizedScriptErrorContext(filename, lineno, colno));
}
/** Only install in real browser environments; skip in React Native / Node even if `window` is polyfilled. */
function installBrowserErrorHandlers() {
    if (browserHandlersInstalled)
        return;
    if (typeof window === "undefined" ||
        typeof window.addEventListener !== "function")
        return;
    browserHandlersInstalled = true;
    window.onerror = (message, source, lineno, colno, error) => {
        const cfg = getConfigOrNull();
        if (!cfg)
            return false;
        if (reportingGlobalError)
            return false;
        reportingGlobalError = true;
        try {
            if (isSanitizedBrowserScriptError(message, source, lineno, colno, error)) {
                const msg = typeof message === "string" ? message.trim() : "Script error.";
                reportSanitizedScriptError(msg, source ?? "", lineno ?? 0, colno ?? 0);
                return false;
            }
            const err = error && error instanceof Error
                ? error
                : new Error(typeof message === "string" ? message : String(message));
            trackError(err, {
                source: "window.onerror",
                filename: source,
                lineno,
                colno,
            });
        }
        catch (_) {
            // Never let reporting throw back into the page or re-enter onerror.
        }
        finally {
            reportingGlobalError = false;
        }
        return false; // let other handlers run
    };
    window.addEventListener("unhandledrejection", (event) => {
        const cfg = getConfigOrNull();
        if (!cfg)
            return;
        if (reportingGlobalError)
            return;
        reportingGlobalError = true;
        try {
            const reason = event.reason;
            const err = reason instanceof Error ? reason : new Error(reason != null ? String(reason) : "Unhandled rejection");
            trackError(err, { source: "unhandledrejection" });
        }
        catch (_) {
            // Swallow — do not rethrow into another global handler.
        }
        finally {
            reportingGlobalError = false;
        }
    });
}
export function init(c) {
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
    if (config)
        flushEvents();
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
        const t = flushTimer;
        if (typeof t.unref === "function")
            t.unref();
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
export function shutdown() {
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
function installBrowserWebVitals() {
    installWebVitals((properties) => {
        trackEvent(WEB_VITAL_EVENT_NAME, properties);
    });
}
export function identify(id, traits) {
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
function getConfig() {
    if (!config)
        throw new Error("telemetry-core: init() must be called first");
    return config;
}
function ensureUrl(url) {
    const base = getConfig().ingestUrl.replace(/\/$/, "");
    return `${base}${url}`;
}
/** Headers for ingest POST requests (Authorization + Content-Type). */
export function buildIngestHeaders(cfg) {
    const headers = { "Content-Type": "application/json" };
    const key = cfg.apiKey?.trim();
    if (key) {
        headers.Authorization = `Bearer ${key}`;
    }
    return headers;
}
function warnIfMissingApiKey(cfg) {
    if (cfg.apiKey?.trim())
        return;
    const env = cfg.environment?.toLowerCase();
    if (env === "development" || env === "dev" || env === "test")
        return;
    console.warn("[telemetry] apiKey is not set — ingest requests will fail unless the server allows unauthenticated ingest.");
}
async function send(path, body) {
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
    }
    catch (e) {
        console.warn("[telemetry] send error:", e);
    }
}
const MAX_CONCURRENT_EVENT_BATCHES = 4;
const MAX_WAITING_EVENT_BATCHES = 32;
const MAX_PENDING_EVENTS = 1000;
const MAX_EVENT_BATCH_CHARS = 200 * 1024;
const waitingBatches = [];
let waitingEventCount = 0;
/** Batch requests still in flight, so flush() can await them. */
const inFlightBatches = new Set();
function pumpEventBatches(keepalive) {
    while (waitingBatches.length > 0 && inFlightBatches.size < MAX_CONCURRENT_EVENT_BATCHES) {
        const batch = waitingBatches.shift();
        waitingEventCount -= batch.count;
        sendEventBatch(batch, keepalive);
    }
}
function flushEvents(keepalive = false) {
    const cfg = getConfigOrNull();
    if (cfg && eventQueue.length > 0) {
        const events = eventQueue.splice(0, eventQueue.length);
        try {
            const body = serializeEventBatch(cfg, events);
            if (waitingBatches.length >= MAX_WAITING_EVENT_BATCHES || body.length > MAX_EVENT_BATCH_CHARS) {
                warnTransportOverflow();
            }
            else {
                waitingBatches.push({ config: cfg, body, count: events.length });
                waitingEventCount += events.length;
            }
        }
        catch (e) {
            console.warn("[telemetry] batch send error:", e);
        }
    }
    pumpEventBatches(keepalive);
}
/** Number of events queued but not yet sent. */
export function pendingEventCount() {
    return eventQueue.length + waitingEventCount;
}
/** Send all queued events and wait for every batch request to settle. Never rejects. */
let drainingBatches;
export function flush() {
    flushEvents();
    if (inFlightBatches.size === 0)
        return Promise.resolve();
    drainingBatches ?? (drainingBatches = (async () => {
        while (inFlightBatches.size > 0) {
            await Promise.allSettled([...inFlightBatches]);
        }
    })().finally(() => { drainingBatches = undefined; }));
    return drainingBatches;
}
/** Tab hide / unload cannot wait for active network requests to settle. */
function flushEventsKeepalive() {
    flushEvents(true);
}
function serializeEventBatch(cfg, batch) {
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
function sendEventBatch(batch, keepalive) {
    const base = batch.config.ingestUrl.replace(/\/$/, "");
    try {
        const p = fetchIngest(`${base}/ingest/batch`, {
            method: "POST",
            headers: buildIngestHeaders(batch.config),
            body: batch.body,
            ...(keepalive ? { keepalive: true } : {}),
        })
            .then((response) => {
            if (!response.ok)
                console.warn("[telemetry] batch ingest failed:", response.status);
        })
            .catch((e) => console.warn("[telemetry] batch send error:", e))
            .finally(() => {
            inFlightBatches.delete(p);
            pumpEventBatches(false);
        });
        inFlightBatches.add(p);
    }
    catch (e) {
        console.warn("[telemetry] batch send error:", e);
    }
}
function resolveClientPiiScrub(cfg) {
    // Opt-in only: omitted / false / null → no client scrubbing.
    if (cfg?.piiScrub == null || cfg.piiScrub === false)
        return null;
    if (cfg.piiScrub === true)
        return {};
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
function scrubEventProperties(cfg, properties) {
    const opts = resolveClientPiiScrub(cfg);
    if (!opts || properties === undefined)
        return properties;
    return scrubPiiRecord(properties, opts);
}
export function trackEvent(name, properties) {
    const cfg = getConfigOrNull();
    const interval = cfg?.batchInterval ?? DEFAULT_BATCH_INTERVAL;
    const batchSize = Math.min(cfg?.batchSize ?? DEFAULT_BATCH_SIZE, MAX_BATCH_EVENTS);
    if (pendingEventCount() >= MAX_PENDING_EVENTS) {
        warnTransportOverflow();
        return;
    }
    const scrubbedProperties = scrubEventProperties(cfg, properties ?? undefined);
    const item = {
        name,
        user_id: userId,
        session_id: sessionId ?? undefined,
        properties: scrubbedProperties,
    };
    if (interval > 0 && typeof setInterval !== "undefined") {
        eventQueue.push(item);
        if (eventQueue.length >= batchSize)
            flushEvents();
    }
    else {
        send("/ingest/event", {
            name: item.name,
            user_id: item.user_id ?? undefined,
            session_id: item.session_id,
            properties: item.properties,
        }).catch(() => { });
    }
}
export function trackError(error, context) {
    void ingestError(error, context);
}
/** Send an error and resolve after the ingest request settles. Fatal handlers await this. */
export function ingestError(error, context) {
    try {
        const cfg = getConfigOrNull();
        if (!cfg)
            return Promise.resolve();
        const err = toReportableError(error);
        let dedup = errorDedupByConfig.get(cfg);
        if (!dedup) {
            dedup = { inFlight: new WeakMap(), reported: new WeakSet() };
            errorDedupByConfig.set(cfg, dedup);
        }
        const { inFlight, reported } = dedup;
        const existing = inFlight.get(err);
        if (existing)
            return existing;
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
            if (stack != null)
                stack = scrubPiiText(stack);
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
            .catch(() => { })
            .finally(() => {
            inFlight.delete(err);
        });
        inFlight.set(err, pending);
        return pending;
    }
    catch {
        // Never let telemetry-internal failures escape into the caller's crash path.
        return Promise.resolve();
    }
}
export function screen(name) {
    trackEvent("$screen", { name });
}
export function getUserId() {
    return userId;
}
export function getConfigOrNull() {
    return config;
}
