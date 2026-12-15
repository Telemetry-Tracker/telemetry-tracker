ALTER TABLE "User" ADD COLUMN "signup_invited" BOOLEAN;
CREATE TABLE "OnboardingStep" (
  "user_id" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "project_id" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE,
  "step" TEXT NOT NULL CHECK ("step" IN ('connect_opened', 'existing_key_selected', 'setup_copied', 'verification_started', 'verification_timed_out', 'verification_failed', 'verification_confirmed')),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("user_id", "project_id", "step")
);
CREATE INDEX "OnboardingStep_project_id_idx" ON "OnboardingStep"("project_id");
