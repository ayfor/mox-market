-- F5 Recommendation Log (S5.1, 0002_recommendation_log). Generated offline
-- with prisma migrate diff from origin/main's schema (S5.1d3); additive only.
-- One transaction (S0.1 ADV.2, S0.1d25): a failure part-way leaves nothing.
BEGIN;

-- CreateTable
CREATE TABLE "recommendation_log" (
    "id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "card_id" TEXT NOT NULL,
    "set_code" TEXT NOT NULL,
    "finish" TEXT NOT NULL,
    "applied_finish" TEXT,
    "asking_price_cents" INTEGER NOT NULL,
    "market_price_cents" INTEGER,
    "kind" TEXT NOT NULL,
    "confidence" TEXT NOT NULL,
    "params_version" TEXT NOT NULL,
    "category" JSONB,
    "raw_kind" TEXT NOT NULL,
    "adjusted_kind" TEXT,
    "disagreed" BOOLEAN NOT NULL DEFAULT false,
    "disagreed_at" TIMESTAMP(3),
    "disagree_reason" VARCHAR(200),

    CONSTRAINT "recommendation_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recommendation_log_created_at_idx" ON "recommendation_log"("created_at");

-- CreateIndex
CREATE INDEX "recommendation_log_kind_params_version_idx" ON "recommendation_log"("kind", "params_version");

-- Row level security, no policy (S0.1d24): Supabase's anon and authenticated
-- roles can neither read nor write the log through the Data API. The owning
-- role, which the app uses, is not subject to it.
ALTER TABLE "recommendation_log" ENABLE ROW LEVEL SECURITY;

COMMIT;
