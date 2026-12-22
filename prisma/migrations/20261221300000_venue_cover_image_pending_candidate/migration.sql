ALTER TABLE "venues"
  ADD COLUMN "cover_image_pending_url" VARCHAR(500);

-- If a non-production environment applied the first moderation migration before
-- this candidate/approved-image split, preserve its pending URL as the candidate.
UPDATE "venues"
SET "cover_image_pending_url" = "cover_url"
WHERE "cover_image_status" = 'PENDING' AND "cover_url" IS NOT NULL;
