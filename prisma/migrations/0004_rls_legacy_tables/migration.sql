-- S0.4 Row level security on the tables 0001 to 0003 left open
-- (0004_rls_legacy_tables). Hand-written; schema.prisma is unchanged because
-- Prisma does not model row level security and its drift diff ignores it.
-- Row level security, no policy (S0.1d24), as 0001 to 0003 did for their own
-- tables: Supabase's anon and authenticated roles can neither read nor write
-- these through the Data API. The owning role, which the app and prisma
-- migrate use, is not subject to it, and nothing here forces it on the owner.
-- IF EXISTS: a database built from these files without Prisma has no
-- _prisma_migrations. One transaction (S0.1 ADV.2, S0.1d25).
-- SET LOCAL lock_timeout (S0.4d2, Critique MIG-1): each ALTER takes an ACCESS
-- EXCLUSIVE lock. If another session holds one of these tables, the ALTER
-- fails after 10 s inside Prisma's own session, the transaction rolls back
-- and Prisma exits, instead of waiting with no bound. The setting ends at
-- COMMIT.
BEGIN;

SET LOCAL lock_timeout = '10s';

ALTER TABLE "tracked_cards" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "price_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

COMMIT;
