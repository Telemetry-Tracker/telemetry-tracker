CREATE TABLE "IngestRateBucket" (
    "project_id" TEXT NOT NULL,
    "tokens" DOUBLE PRECISION NOT NULL,
    "refilled_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "IngestRateBucket_pkey" PRIMARY KEY ("project_id"),
    CONSTRAINT "IngestRateBucket_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
