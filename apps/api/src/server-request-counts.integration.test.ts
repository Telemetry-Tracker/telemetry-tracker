import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { OrgRole } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { pruneServerRequests } from "./jobs/server-request-retention.js";
import { prisma } from "./lib/db.js";
import { hashPassword } from "./lib/password.js";
import {
  analyticsIntakePath, oldestWebAnalyticsDay, redactCollectorNotFoundLog,
  SERVER_REQUEST_COUNTS_BATCH_PATH, shiftUtcDays, utcDay, utcDayString, webAnalyticsSettingsInput,
} from "./lib/web-analytics-config.js";
import { issueServerRequestCredential, parseServerRequestBatch, parseServerRequestRoutes, readServerRequestCredential, serverRequestSettingsInput } from "./lib/server-request-counts.js";

it("does not accept raw dimensions, altered windows or browser credentials", () => {
  const now = new Date("2026-12-19T23:59:58Z");
  const batch = { day: "2026-12-19", batchId: randomUUID(), counts: [{ routeId: "home", count: 10 }] };
  expect(parseServerRequestBatch(batch, now)).toMatchObject(batch);
  for (const bad of [
    {...batch, ip:"192.0.2.1"}, {...batch, projectId:randomUUID()}, {...batch, referrer:"raw"}, {...batch, ua:"bad"},
    {...batch, day:"2026-12-20"}, {...batch, day:"2026-12-16"}, {...batch, day:"2026-11-31"},
    {...batch, counts:[{routeId:"/private-url?query=fixture",count:3}]},
    {...batch, counts:[{routeId:"home",count:3,userId:"fixture"}]},
    {...batch, counts:[{routeId:"home",count:1},{routeId:"home",count:2}]},
    {...batch, counts:[{routeId:"home",count:0}]}, {...batch, counts:[{routeId:"home",count:100001}]},
    {...batch, counts:[{routeId:"home",count:2.5}]}, {...batch, batchId:"user-1000"},
  ]) expect(parseServerRequestBatch(bad, now)).toBeNull();
  const cred = issueServerRequestCredential(randomUUID());
  expect(readServerRequestCredential(`Bearer ${cred.token}`)?.digest).toBe(cred.digest);
  expect(readServerRequestCredential(`Bearer ${cred.digest}`)).toBeNull();
  expect(analyticsIntakePath(`${SERVER_REQUEST_COUNTS_BATCH_PATH}?private=not-logged`)).toBe(SERVER_REQUEST_COUNTS_BATCH_PATH);
  expect(redactCollectorNotFoundLog(JSON.stringify({msg:`Route OPTIONS:${SERVER_REQUEST_COUNTS_BATCH_PATH}?private=not-logged not found`}) + "\n"))
    .not.toContain("private=");
});

const expandedRoutes = Array.from({ length: 161 }, (_, i) => ({
  id: `page_${String(i + 1).padStart(3, "0")}`.padEnd(64, "x"),
  label: "站".repeat(64), category: "頁".repeat(32),
}));
const fullAllowlist = expandedRoutes.slice(0, 160);
const asCount = ({ id }: { id: string }) => ({ routeId: id, count: 1 });

it("allows 160 server settings routes without widening browser settings or the 50-entry server batch", () => {
  expect(serverRequestSettingsInput.safeParse({ enabled: true, routes: fullAllowlist }).success).toBe(true);
  expect(serverRequestSettingsInput.safeParse({ enabled: true, routes: expandedRoutes }).success).toBe(false);
  expect(serverRequestSettingsInput.safeParse({ enabled: true, routes: [...fullAllowlist.slice(1), fullAllowlist[1]] }).success).toBe(false);
  expect(parseServerRequestRoutes(fullAllowlist)).toEqual(fullAllowlist);
  expect(parseServerRequestRoutes(expandedRoutes)).toEqual([]);
  expect(webAnalyticsSettingsInput.safeParse({ enabled: true, allowedOrigins: ["https://example.test"], routes: fullAllowlist }).success).toBe(false);
  const now = new Date("2026-12-19T23:59:58Z");
  const batch = { day: "2026-12-19", batchId: randomUUID(), counts: fullAllowlist.slice(0, 50).map(asCount) };
  expect(parseServerRequestBatch(batch, now)?.counts).toHaveLength(50);
  expect(parseServerRequestBatch({ ...batch, counts: fullAllowlist.slice(0, 51).map(asCount) }, now)).toBeNull();
});

describe.skipIf(process.env.RUN_DB_INTEGRATION_TESTS !== "true")("Server document counts through HTTP and PostgreSQL", () => {
  const orgId = randomUUID(), otherOrg = randomUUID();
  const projectId = randomUUID(), otherProject = randomUUID();
  const ownerId = randomUUID(), viewerId = randomUUID(), outsiderId = randomUUID();
  const base = `/api/v1/projects/${projectId}/server-request-counts`;
  const external = `/api/v1/projects/${otherProject}/server-request-counts`;
  const browserReport = `/api/v1/projects/${projectId}/web-analytics`;
  const today = utcDay(new Date());
  const day = utcDayString(today);
  const routes = [{ id:"home", label:"Home", category:"Pages" }, { id:"docs",label:"Docs",category:"Pages" }];
  let app:FastifyInstance;
  const tokens: Record<string,string> = {};
  const request = (method: "GET"|"PUT"|"POST"|"DELETE", url: string, who?: string, payload?: object) =>
    app.inject({method,url,headers:who?{authorization:`Bearer ${tokens[who]}`}:{}, ...(payload ? {payload} : {})});
  const collect = (token: string, batch: object, headers = {}, url = SERVER_REQUEST_COUNTS_BATCH_PATH) =>
    app.inject({method:"POST",url,headers:{authorization:`Bearer ${token}`,"content-type":"application/json",...headers},payload:batch});

  beforeAll(async () => {
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ENABLED","false");
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_MAX_BATCHES_PER_MINUTE","120");
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ALLOWED_PROJECT_IDS",projectId);
    await prisma.organization.createMany({data:[{id:orgId,name:"Document counts synthetic"},{id:otherOrg,name:"Outsider synthetic"}]});
    await prisma.project.createMany({data:[
      {id:projectId,name:"Origin synthetic",slug:"docs-test",organization_id:orgId},
      {id:otherProject,name:"Other docs synthetic",slug:"other-docs-test",organization_id:otherOrg},
    ]});
    app = await createApp();
    const password = "test-document-counts-password";
    for (const [id, organization_id, role] of [[ownerId,orgId,OrgRole.OWNER],[viewerId,orgId,OrgRole.VIEWER],[outsiderId,otherOrg,OrgRole.OWNER]] as const) {
      const email = `server-aggregate-${id}@test.invalid`;
      await prisma.user.create({data:{id,email,password_hash:hashPassword(password), memberships:{create:{organization_id,role}}}});
      const login = await app.inject({method:"POST",url:"/api/auth/login",payload:{email,password}});
      expect(login.statusCode).toBe(200);
      tokens[id]=login.json<{sessionId:string}>().sessionId;
    }
  },30_000);
  afterAll(async () => {
    vi.unstubAllEnvs();
    await app?.close();
    await prisma.organization.deleteMany({where:{id:{in:[orgId,otherOrg]}}});
    await prisma.user.deleteMany({where:{id:{in:[ownerId,viewerId,outsiderId]}}});
    await prisma.$disconnect();
  });

  it("uses explicit owner opt-in, once-visible credential, exact scope and concurrency-safe retry; no mixing", async () => {
    const initial=await request("GET",`${base}/settings`,ownerId);
    expect(initial.json()).toEqual({enabled:false,available:false,tokenConfigured:false,canManageSettings:true,routes:[]});
    const batch = { day,batchId:randomUUID(),counts:[{routeId:"home",count:20},{routeId:"docs",count:5}] };
    expect((await collect("bogus",batch)).statusCode).toBe(404);
    expect((await request("PUT",`${base}/settings`,ownerId,{enabled:true,routes})).statusCode).toBe(409);
    vi.stubEnv("TT_SERVER_REQUEST_COUNTS_ENABLED","true");
    expect((await request("PUT",`${base}/settings`,viewerId,{enabled:true,routes})).statusCode).toBe(403);
    expect((await request("POST",`${base}/credential`,outsiderId)).statusCode).toBe(403);
    expect((await request("GET",`${external}/report`,ownerId)).statusCode).toBe(403);
    const issued=await request("POST",`${base}/credential`,ownerId);
    expect(issued.statusCode).toBe(200);
    expect(issued.headers["cache-control"]).toContain("no-store");
    const {token}=issued.json<{token:string}>();
    expect(token).toContain(`TTDOC1.${projectId}.`);
    const stored=await prisma.serverRequestSettings.findUniqueOrThrow({where:{project_id:projectId}});
    expect(stored.token_digest).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(token);
    expect((await collect(token,batch)).statusCode).toBe(403);
    expect((await request("PUT",`${base}/settings`,ownerId,{enabled:true,routes})).statusCode).toBe(200);
    expect((await request("GET",`${base}/settings`,viewerId)).json()).not.toHaveProperty("token");
    const invalid = [
      collect(token,batch,{origin:"https://site.test"}),
      collect(token,batch,{cookie:"fixture=present"}),
      collect(token,batch,{},`${SERVER_REQUEST_COUNTS_BATCH_PATH}?raw=data`),
      collect(token,{...batch,projectId:otherProject}),
      collect(token,{...batch,counts:[{routeId:"unknown",count:2}]}),
      collect("normal-ingest-key",batch),
    ];
    expect((await Promise.all(invalid)).map(r=>r.statusCode)).toEqual([400,400,400,400,403,401]);
    const statuses=await Promise.all(Array.from({length:4},()=>collect(token,batch)));
    expect(statuses.every(r=>r.statusCode===204&&r.headers["access-control-allow-origin"]===undefined)).toBe(true);
    expect((await collect(token,{...batch,counts:[{routeId:"docs",count:5},{routeId:"home",count:20}]})).statusCode).toBe(204);
    expect((await collect(token,{...batch,counts:[{routeId:"home",count:21}]})).statusCode).toBe(409);
    expect((await collect(token,{...batch,batchId:randomUUID(),counts:[{routeId:"home",count:2}]})).statusCode).toBe(204);
    await prisma.webAnalyticsDaily.create({data:{project_id:projectId,day:today,route_id:"home",pageviews:9n}});
    const report=await request("GET",`${base}/report?from=${day}&to=${day}`,viewerId);
    expect(report.json()).toEqual({from:day,to:day,retentionDays:90,totals:{documentRequests:27},daily:[{day,documentRequests:27}],
      routes:[{...routes[0],documentRequests:22},{...routes[1],documentRequests:5}]});
    expect((await request("GET",`${browserReport}?from=${day}&to=${day}`,viewerId)).json()).toMatchObject({totalPageviews:9});
    expect((await app.inject({method:"GET",url:`${base}/report`,headers:{authorization:`Bearer ${token}`}})).statusCode).toBe(401);
    expect((await request("PUT",`${base}/settings`,ownerId,{enabled:false,routes})).statusCode).toBe(200);
    expect((await collect(token,batch)).statusCode).toBe(403);
    expect((await request("GET",`${base}/report?from=${day}&to=${day}`,viewerId)).json().totals.documentRequests).toBe(27);
    expect((await request("PUT",`${base}/settings`,ownerId,{enabled:true,routes})).statusCode).toBe(200);
    const rotated=(await request("POST",`${base}/credential`,ownerId)).json<{token:string}>().token;
    expect(rotated).not.toBe(token);
    expect((await collect(token,batch)).statusCode).toBe(401);
    expect((await collect(rotated,batch)).statusCode).toBe(204);
    expect((await request("DELETE",`${base}/credential`,ownerId)).statusCode).toBe(204);
    expect((await collect(rotated,batch)).statusCode).toBe(401);
  },30_000);

  it("keeps the pilot's foreign customer setup and pre-DB intake closed, retaining reads/pause/revoke", async () => {
    const { token, digest } = issueServerRequestCredential(otherProject);
    await prisma.serverRequestSettings.create({data:{project_id:otherProject,enabled:true,routes,token_digest:digest}});
    await prisma.serverRequestDaily.create({data:{project_id:otherProject,day:today,route_id:"home",document_requests:7n}});
    const scopedOut=await request("GET",`${external}/settings`,outsiderId);
    expect(scopedOut.json()).toMatchObject({available:false,tokenConfigured:true,canManageSettings:true});
    expect((await request("PUT",`${external}/settings`,outsiderId,{enabled:true,routes})).statusCode).toBe(409);
    expect((await request("POST",`${external}/credential`,outsiderId)).statusCode).toBe(409);
    const db=vi.spyOn(prisma,"$transaction");
    try {
      expect((await collect(token,{day,batchId:randomUUID(),counts:[{routeId:"home",count:2}]})).statusCode).toBe(401);
      expect(db).not.toHaveBeenCalled();
    } finally { db.mockRestore(); }
    const report=await request("GET",`${external}/report?from=${day}&to=${day}`,outsiderId);
    expect(report.json()).toMatchObject({totals:{documentRequests:7}});
    expect((await request("PUT",`${external}/settings`,outsiderId,{enabled:false,routes})).statusCode).toBe(200);
    expect((await request("DELETE",`${external}/credential`,outsiderId)).statusCode).toBe(204);
    expect((await prisma.serverRequestSettings.findUniqueOrThrow({where:{project_id:otherProject}})).token_digest).toBeNull();
    await prisma.serverRequestDaily.deleteMany({where:{project_id:otherProject}});
  });

  it("saves the full UTF-8 allowlist, accepts chunked counted routes, and retains all reported routes", async () => {
    // Fresh app/limiter so prior scopes and rate-limit assertions remain independent.
    await app.close();
    app = await createApp();
    const settings = { enabled: true, routes: fullAllowlist };
    expect(Buffer.byteLength(JSON.stringify(settings))).toBeGreaterThan(16 * 1024);
    expect((await request("PUT", `${base}/settings`, ownerId, { ...settings, routes: expandedRoutes })).statusCode).toBe(400);
    expect((await request("PUT", `${base}/settings`, ownerId, settings)).statusCode).toBe(200);
    expect((await request("GET", `${base}/settings`, viewerId)).json().routes).toEqual(fullAllowlist);
    const { token } = (await request("POST", `${base}/credential`, ownerId)).json<{token:string}>();
    expect((await collect(token, { day, batchId: randomUUID(), counts: fullAllowlist.slice(0,51).map(asCount) })).statusCode).toBe(400);
    for (let cursor = 0; cursor < fullAllowlist.length; cursor += 50) {
      expect((await collect(token, { day, batchId: randomUUID(), counts: fullAllowlist.slice(cursor, cursor + 50).map(asCount) })).statusCode).toBe(204);
    }
    expect((await collect(token, { day, batchId: randomUUID(), counts: [asCount(expandedRoutes[160])] })).statusCode).toBe(403);
    const report = await request("GET", `${base}/report?from=${day}&to=${day}`, viewerId);
    expect(report.statusCode).toBe(200);
    const payload = report.json();
    expect(payload.routes).toHaveLength(162); // Includes the two previously counted routes.
    expect(payload.routes).toContainEqual({ ...fullAllowlist[159], documentRequests: 1 });
    expect(payload.routes).toContainEqual({ id: "home", label: "home", category: "Other", documentRequests: 22 });
    expect(payload.totals).toEqual({ documentRequests: 187 });
  }, 30_000);

  it("holds only recent receipt IDs and deletes aged independent document rows", async () => {
    const oldest=oldestWebAnalyticsDay(today);
    const out=shiftUtcDays(oldest,-1);
    const retired=shiftUtcDays(today,-7);
    await prisma.serverRequestDaily.createMany({data:[
      {project_id:otherProject,day:out,route_id:"home",document_requests:1n},
      {project_id:otherProject,day:oldest,route_id:"home",document_requests:1n},
    ]});
    await prisma.serverRequestBatchReceipt.createMany({data:[
      {project_id:otherProject,day:retired,flush_id:randomUUID(),batch_digest:"f".repeat(64)},
      {project_id:otherProject,day:today,flush_id:randomUUID(),batch_digest:"f".repeat(64)},
    ]});
    expect(await pruneServerRequests(prisma,{now:today,dryRun:true})).toMatchObject({documentRows:1,batchReceipts:1});
    expect(await pruneServerRequests(prisma,{now:today})).toMatchObject({documentRows:1,batchReceipts:1});
    expect(await prisma.serverRequestDaily.count({where:{project_id:otherProject}})).toBe(1);
    expect(await prisma.serverRequestBatchReceipt.count({where:{project_id:otherProject}})).toBe(1);
    expect(await prisma.webAnalyticsDaily.count({where:{project_id:projectId}})).toBe(1);
  });
});
