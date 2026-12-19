import { webAnalyticsScopeRoutes } from "./routes/web-analytics-scope.js";
import { dailyUniqueManagementRoutes, dailyUniqueProducerRoutes } from "./routes/daily-unique-visitors.js";
import { redactTelegramSecret } from "./lib/telegram-webhook-secret.js";
import { checkInManagementRoutes, checkInPingRoutes } from "./routes/checkins.js";
import { redactCheckInSecrets } from "./lib/checkin-secrets.js";
import { signupStatsRoutes } from "./routes/signup-stats.js";
import cors, { type FastifyCorsOptionsDelegateCallback } from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { clientIpKeyGenerator, ingestKeyGenerator, registerIpDiagnostics } from "./lib/client-ip.js";
import { prisma } from "./lib/db.js";
import { buildHealthResponse } from "./lib/health.js";
import { resolveCorsOptionsForRequest } from "./lib/cors-config.js";
import { genReqId, registerObservabilityHooks } from "./lib/observability.js";
import { registerSecurityHeaders } from "./lib/security-headers.js";
import {
  rateLimitMaxApi,
  rateLimitMaxAuth,
  rateLimitMaxIngest,
  rateLimitMaxMcp,
  rateLimitMaxPublic,
  RATE_LIMIT_WINDOW_MS,
} from "./lib/rate-limit-env.js";
import { ingestRoutes } from "./routes/ingest.js";
import { apiRoutes } from "./routes/api.js";
import { authRoutes } from "./routes/auth.js";
import { contactRoutes } from "./routes/contact.js";
import { marketingRoutes } from "./routes/marketing.js";
import { projectDashboardRoutes } from "./routes/project-dashboard.js";
import { billingRoutes } from "./routes/billing.js";
import { affiliatesAdminRoutes } from "./routes/affiliates-admin.js";
import { affiliateEnrollmentRoutes } from "./routes/affiliate-enrollment.js";
import { briefRoutes } from "./routes/brief.js";
import { registerStripeWebhookIfConfigured } from "./routes/stripe-webhook.js";

import { mcpRoutes } from "./routes/mcp.js";
import { mcpTokenRoutes } from "./routes/mcp-tokens.js";
import { webAnalyticsCollectorRoutes, webAnalyticsManagementRoutes } from "./routes/web-analytics.js";
import { analyticsIntakePath, DAILY_UNIQUE_VISITORS_FINALIZED_PATH, DAILY_UNIQUE_VISITORS_READINESS_PATH, redactCollectorNotFoundLog, SERVER_REQUEST_COUNTS_BATCH_PATH } from "./lib/web-analytics-config.js";
import { serverRequestIntakeRoutes, serverRequestManagementRoutes } from "./routes/server-request-counts.js";
import { workspaceWebAnalyticsRoutes } from "./routes/workspace-web-analytics.js";

const PAYLOAD_LIMIT = 200 * 1024; // 200 KB

/**
 * Build the Fastify app (no listen). Used by the server entrypoint and Vitest `inject()`.
 */
export async function createApp(): Promise<FastifyInstance> {
  const isTest = process.env.NODE_ENV === "test";

  const app = Fastify({
    logger: isTest ? false : {
      serializers: {
        req(request) { return { method: request.method, url: analyticsIntakePath(request.url) ?? redactCheckInSecrets(request.url ?? ""), id: request.id }; },
        err(error) { return { type: error.name, message: redactCheckInSecrets(error.message ?? ""), stack: redactCheckInSecrets(error.stack ?? "") }; },
      },
      // Filter the serialized line too, including arbitrary log fields/messages.
      stream: { write(line) { process.stdout.write(redactCollectorNotFoundLog(redactTelegramSecret(redactCheckInSecrets(line)))); } },
    },
    bodyLimit: PAYLOAD_LIMIT,
    genReqId,
  });

  registerObservabilityHooks(app);
  registerIpDiagnostics(app);
  registerSecurityHeaders(app);
  // Dedicated read credentials never fall through to legacy unauthenticated reads.
  app.addHook("onRequest", async (request, reply) => {
    const intake = analyticsIntakePath(request.url);
    if (/^Bearer\s+TTDOC1\./i.test(request.headers.authorization ?? "") &&
      intake !== SERVER_REQUEST_COUNTS_BATCH_PATH && intake !== DAILY_UNIQUE_VISITORS_FINALIZED_PATH &&
      intake !== DAILY_UNIQUE_VISITORS_READINESS_PATH) {
      return reply.code(401).send({ error: "Document count credentials are accepted only on document count intake" });
    }
    if (/^Bearer\s+tt_read_/i.test(request.headers.authorization ?? "") && request.url.split("?")[0] !== "/mcp") {
      return reply.code(401).send({ error: "Read tokens are accepted only on /mcp" });
    }
  });

  const corsDelegator: FastifyCorsOptionsDelegateCallback = (req, callback) => {
    callback(null, resolveCorsOptionsForRequest(req));
  };

  await app.register(cors, { delegator: corsDelegator });

  await registerStripeWebhookIfConfigured(app, { isTest });
  await app.register(async function mcpScope(f) {
    await f.register(rateLimit, {
      max: rateLimitMaxMcp(isTest),
      timeWindow: RATE_LIMIT_WINDOW_MS,
      keyGenerator: clientIpKeyGenerator,
    });
    await f.register(mcpRoutes);
  });
  await app.register(signupStatsRoutes);
  await app.register(webAnalyticsCollectorRoutes);
  await app.register(serverRequestIntakeRoutes);
  await app.register(dailyUniqueProducerRoutes);

  await app.register(
    async function publicSurface(f) {
      await f.register(rateLimit, {
        max: rateLimitMaxPublic(isTest),
        timeWindow: RATE_LIMIT_WINDOW_MS,
        keyGenerator: clientIpKeyGenerator,
      });
      // Set HEALTH_CHECK_DATABASE=true in production (or staging) to verify DB connectivity; omit in dev if you prefer a dependency-free /health.
      // Optional HEALTH_DETAILED=true adds uptime and Node version (no secrets). See DEPLOYMENT.md.
      f.get("/health", async (_req, reply) => {
        const { statusCode, body } = await buildHealthResponse(prisma);
        return reply.code(statusCode).send(body);
      });
      f.get("/", async (_req, reply) =>
        reply.code(200).send({ service: "telemetry-api", ok: true })
      );
    }
  );

  await app.register(
    async function ingestScope(f) {
      await f.register(rateLimit, {
        max: rateLimitMaxIngest(isTest),
        timeWindow: RATE_LIMIT_WINDOW_MS,
        keyGenerator: ingestKeyGenerator,
      });
      await f.register(ingestRoutes);
    },
    { prefix: "/ingest" }
  );

  await app.register(async function checkInScope(f) {
    await f.register(rateLimit, { max: 600, timeWindow: RATE_LIMIT_WINDOW_MS, keyGenerator: clientIpKeyGenerator });
    await f.register(checkInPingRoutes);
  }, { prefix: "/checkin" });

  await app.register(
    async function authScope(f) {
      await f.register(rateLimit, {
        max: rateLimitMaxAuth(isTest),
        timeWindow: RATE_LIMIT_WINDOW_MS,
        keyGenerator: clientIpKeyGenerator,
      });
      await f.register(authRoutes);
    },
    { prefix: "/api" }
  );

  await app.register(
    async function contactScope(f) {
      await f.register(rateLimit, {
        max: rateLimitMaxPublic(isTest),
        timeWindow: RATE_LIMIT_WINDOW_MS,
        keyGenerator: clientIpKeyGenerator,
      });
      await f.register(contactRoutes);
      await f.register(marketingRoutes);
      await f.register(affiliateEnrollmentRoutes);
    },
    { prefix: "/api" }
  );

  await app.register(
    async function apiScope(f) {
      await f.register(rateLimit, {
        max: rateLimitMaxApi(isTest),
        timeWindow: RATE_LIMIT_WINDOW_MS,
        keyGenerator: clientIpKeyGenerator,
      });
      await f.register(apiRoutes);
      await f.register(projectDashboardRoutes);
      await f.register(webAnalyticsManagementRoutes);
      await f.register(webAnalyticsScopeRoutes);
      await f.register(serverRequestManagementRoutes);
      await f.register(workspaceWebAnalyticsRoutes);
      await f.register(dailyUniqueManagementRoutes);
      await f.register(checkInManagementRoutes);
      await f.register(briefRoutes);
      await f.register(mcpTokenRoutes);
      await f.register(billingRoutes);
      await f.register(affiliatesAdminRoutes);
    },
    { prefix: "/api" }
  );

  return app;
}
