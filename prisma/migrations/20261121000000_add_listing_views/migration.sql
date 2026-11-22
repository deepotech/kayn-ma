-- Migration: add_listing_views
-- Created: 2026-11-21
-- Description:
--   Adds a `views` counter column to the `Listing` table.
--   This column tracks how many times a listing detail page has been visited.
--   It is used for analytics and future listing ranking/sorting.
--
-- Context:
--   The `views` field was implemented in the functional remediation (Bug 5)
--   and was applied to the local test database via raw SQL.
--   This migration makes the change formal and deployable.
--
-- Safety:
--   - `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` is used to prevent failure
--     if the column already exists (e.g., on a database where the raw SQL
--     was already applied manually).
--   - `DEFAULT 0` ensures no NULL values and no backfill cost.
--   - This operation is non-destructive and does not lock the table on
--     PostgreSQL 14+ for `ADD COLUMN` with a constant default.

ALTER TABLE "Listing"
ADD COLUMN IF NOT EXISTS "views" INTEGER NOT NULL DEFAULT 0;

-- Index for future use: sorting/filtering by view count
-- (Optional - can be added separately if needed for performance)
-- CREATE INDEX IF NOT EXISTS "Listing_views_idx" ON "Listing"("views" DESC);
