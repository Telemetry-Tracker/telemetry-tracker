CREATE TABLE "ServerRequestSettings" (
    "project_id" TEXT PRIMARY KEY REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "routes" JSONB NOT NULL DEFAULT '[]',
    "token_digest" VARCHAR(64)
);

CREATE TABLE "ServerRequestDaily" (
    "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "day" DATE NOT NULL,
    "route_id" VARCHAR(64) NOT NULL,
    "document_requests" BIGINT NOT NULL DEFAULT 0 CHECK ("document_requests" >= 0),
    PRIMARY KEY ("project_id", "day", "route_id")
);
CREATE INDEX "ServerRequestDaily_day_project_id_route_id_idx" ON "ServerRequestDaily"("day", "project_id", "route_id");

CREATE TABLE "ServerRequestBatchReceipt" (
    "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "flush_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "batch_digest" VARCHAR(64) NOT NULL,
    PRIMARY KEY ("project_id", "flush_id")
);
CREATE INDEX "ServerRequestBatchReceipt_day_project_id_flush_id_idx" ON "ServerRequestBatchReceipt"("day", "project_id", "flush_id");
