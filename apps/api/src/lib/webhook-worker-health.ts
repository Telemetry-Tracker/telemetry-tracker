import { createServer } from "node:http";
import type { Server } from "node:http";

/** Readiness represents a completed worker iteration, not merely an open port. */
export function createWorkerReadiness(staleMs: number, now: () => number = Date.now) {
  let lastCompleted: number | null = null;
  let draining = false;
  let iterationStarted: number | null = null;
  let failed = false;
  return {
    started() { iterationStarted = now(); },
    completed() { lastCompleted = now(); iterationStarted = null; failed = false; },
    failure() { failed = true; iterationStarted = null; },
    drain() { draining = true; },
    ready() {
      if (draining || failed || lastCompleted === null) return false;
      const reference = iterationStarted ?? lastCompleted;
      return now() - reference <= staleMs;
    },
  };
}

export async function listenWorkerHealth(
  readiness: ReturnType<typeof createWorkerReadiness>, port: number, host: string,
): Promise<Server> {
  const server = createServer((req, res) => {
    if (req.method !== "GET" || req.url !== "/health") {
      res.writeHead(404).end();
      return;
    }
    const ok = readiness.ready();
    res.writeHead(ok ? 200 : 503, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ ok }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  return server;
}
