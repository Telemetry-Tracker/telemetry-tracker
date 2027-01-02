// @vitest-environment jsdom
import { createElement, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shutdown, TelemetryProvider, trackEvent } from "./index";

type Sent = { path: string; body: Record<string, any> };

const config = { ingestUrl: "https://api.example.com", app: "web", apiKey: "k", webVitals: false };

let sent: Sent[];
let root: Root;
let crash: () => void;

const sentTo = (path: string) => sent.filter((s) => s.path === path).map((s) => s.body);

function Page() {
  const [crashed, setCrashed] = useState(false);
  useLayoutEffect(() => {
    crash = () => setCrashed(true);
  }, []);
  if (crashed) throw new Error("render crash");
  return null;
}

const app = (overrides = {}) =>
  createElement(TelemetryProvider, {
    config: { ...config, ...overrides },
    children: createElement(Page),
  });

beforeEach(() => {
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options: RequestInit) => {
      sent.push({ path: new URL(url).pathname, body: JSON.parse(String(options.body)) });
      return new Response(null, { status: 204 });
    })
  );
  root = createRoot(document.createElement("div"), {
    // What Next.js does for an error that no error file catches: reportError -> window.onerror.
    onUncaughtError: (error) => {
      window.onerror?.(String(error), "page.js", 1, 1, error as Error);
    },
  });
});

afterEach(() => {
  flushSync(() => root.unmount());
  shutdown();
  vi.unstubAllGlobals();
});

describe("TelemetryProvider", () => {
  it("reports a render crash that unmounts the provider", () => {
    flushSync(() => root.render(app()));
    flushSync(() => crash());
    expect(sentTo("/ingest/error")).toMatchObject([
      { message: "render crash", app: "web", context: { source: "window.onerror" } },
    ]);
  });

  it("keeps the session open after unmount, until shutdown()", () => {
    flushSync(() => root.render(app()));
    flushSync(() => root.render(null));
    expect(sentTo("/ingest/session")).toHaveLength(1);

    shutdown();
    const sessions = sentTo("/ingest/session");
    expect(sessions).toHaveLength(2);
    expect(sessions[1].session_id).toBe(sessions[0].session_id);
    expect(sessions[1].ended_at).toBeDefined();
  });

  it("sends queued events to the old app when the config changes", () => {
    flushSync(() => root.render(app()));
    trackEvent("queued");
    flushSync(() => root.render(app({ app: "other" })));

    expect(sentTo("/ingest/batch")).toMatchObject([{ events: [{ name: "queued", app: "web" }] }]);
    expect(sentTo("/ingest/session").map((s) => [s.app, Boolean(s.ended_at)])).toEqual([
      ["web", false],
      ["web", true],
      ["other", false],
    ]);
  });
});
