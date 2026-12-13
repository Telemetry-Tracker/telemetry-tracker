import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { afterAll, beforeAll, expect, it, describe } from "vitest";
import { createProjectApiKey } from "./lib/create-project-api-key.js";
import { prisma } from "./lib/db.js";

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("ingest across independent API processes", () => {
  const processes: ChildProcess[] = [];
  const replicas: string[] = [];
  let organizationId: string;
  let projectId: string;
  let key: string;

  beforeAll(async () => {
    const org = await prisma.organization.create({
      data: { name: "Synthetic replicas", projects: { create: { name: "Ingest", slug: "ingest" } } },
      include: { projects: true },
    });
    organizationId = org.id;
    projectId = org.projects[0]!.id;
    const issued = await createProjectApiKey(prisma, projectId, { name: "replica fixture", allowedApp: "fixture" });
    if (!issued.ok) throw new Error("Could not issue fixture API key");
    key = issued.key.fullKey;

    await Promise.all(Array.from({ length: 2 }, async () => {
      const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
        import { createApp } from "./src/app.ts";
        const app = await createApp();
        const address = await app.listen({ host: "127.0.0.1", port: 0 });
        process.send(address);
      `], {
        env: { ...process.env, NODE_ENV: "test", INGEST_RATE_LIMIT_STORE: "postgres" },
        stdio: ["ignore", "ignore", "inherit", "ipc"],
      });
      processes.push(child);
      await new Promise<void>((resolve, reject) => {
        child.once("message", (address) => {
          replicas.push(String(address));
          resolve();
        });
        child.once("error", reject);
        child.once("exit", (code) => reject(new Error(`Fixture API exited with code ${code}`)));
      });
    }));
  }, 20_000);

  afterAll(async () => {
    await Promise.all(processes.map(async (child) => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }));
    if (organizationId) await prisma.organization.delete({ where: { id: organizationId } });
  });

  function ingest(replica: number, name: string) {
    return fetch(replicas[replica] + "/ingest/event", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ app: "fixture", name, properties: { privateNote: "synthetic" } }),
    });
  }

  it("observes a committed policy change on both replicas on the next request", async () => {
    expect((await ingest(0, "warm-a")).status).toBe(204);
    expect((await ingest(1, "warm-b")).status).toBe(204);
    await prisma.project.update({
      where: { id: projectId },
      data: { pii_scrub_settings: { denyKeys: ["privateNote"] } },
    });
    expect((await ingest(0, "policy-a")).status).toBe(204);
    expect((await ingest(1, "policy-b")).status).toBe(204);
    const events = await prisma.event.findMany({
      where: { project_id: projectId, name: { startsWith: "policy-" } },
    });
    expect(events).toHaveLength(2);
    for (const event of events) expect(event.properties).toEqual({ privateNote: "[redacted]" });
  });

  it("shares the remaining project capacity across concurrent requests to both processes", async () => {
    // A future fixture timestamp temporarily prevents refill, making the assertion deterministic.
    const bucket = { tokens: 4, refilled_at: new Date(Date.now() + 60_000) };
    await prisma.ingestRateBucket.upsert({
      where: { project_id: projectId },
      update: bucket,
      create: { project_id: projectId, ...bucket },
    });
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => ingest(i % 2, "replica-limit")));
    expect(results.filter((response) => response.status === 204)).toHaveLength(4);
    expect(results.filter((response) => response.status === 429)).toHaveLength(8);
    await Promise.all(results.filter((response) => response.status === 429)
      .map(async (response) => expect(await response.json()).toMatchObject({ code: "ingest_rps" })));
    expect(await prisma.event.count({ where: { project_id: projectId, name: "replica-limit" } })).toBe(4);
  });
});
