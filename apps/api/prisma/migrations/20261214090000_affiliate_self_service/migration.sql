ALTER TABLE "Affiliate" ADD COLUMN "user_id" TEXT;

CREATE UNIQUE INDEX "Affiliate_user_id_key" ON "Affiliate"("user_id");

ALTER TABLE "Affiliate" ADD CONSTRAINT "Affiliate_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AffiliateTermsAcceptance" (
  "affiliate_id" TEXT NOT NULL,
  "terms_version" TEXT NOT NULL,
  "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AffiliateTermsAcceptance_pkey" PRIMARY KEY ("affiliate_id", "terms_version"),
  CONSTRAINT "AffiliateTermsAcceptance_affiliate_id_fkey"
    FOREIGN KEY ("affiliate_id") REFERENCES "Affiliate"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
