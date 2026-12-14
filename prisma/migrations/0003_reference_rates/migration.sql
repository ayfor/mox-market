-- S2.9 Reference rates (0003_reference_rates). Generated offline with
-- prisma migrate diff from origin/main's schema; additive only.
-- One transaction (S0.1 ADV.2, S0.1d25): a failure part-way leaves nothing.
BEGIN;

-- CreateTable
CREATE TABLE "reference_rates" (
    "series" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "rate_e4" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reference_rates_pkey" PRIMARY KEY ("series","date")
);

-- Hand-added (S2.9d6): the stored rate stays inside the cron's bounds.
ALTER TABLE "reference_rates" ADD CONSTRAINT "reference_rates_rate_e4_check" CHECK ("rate_e4" BETWEEN 5000 AND 30000);

-- Row level security, no policy (S0.1d24): Supabase's anon and authenticated
-- roles can neither read nor write it through the Data API. The owning role,
-- which the app uses, is not subject to it.
ALTER TABLE "reference_rates" ENABLE ROW LEVEL SECURITY;

COMMIT;
