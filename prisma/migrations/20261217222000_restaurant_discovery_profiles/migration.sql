-- Restaurant profile, verification and discovery filters.
ALTER TABLE "venues"
  ADD COLUMN "phone" VARCHAR(32),
  ADD COLUMN "website" VARCHAR(500),
  ADD COLUMN "cuisine_tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "features" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "price_level" INTEGER,
  ADD COLUMN "is_verified" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "verified_at" TIMESTAMPTZ(3);

ALTER TABLE "venues"
  ADD CONSTRAINT "venues_price_level_check" CHECK ("price_level" IS NULL OR "price_level" BETWEEN 1 AND 4),
  ADD CONSTRAINT "venues_website_https_check" CHECK ("website" IS NULL OR "website" ~ '^https://');

CREATE INDEX "venues_verified_rating_idx" ON "venues"("is_verified", "rating_average" DESC, "review_count" DESC);
CREATE INDEX "venues_price_level_idx" ON "venues"("price_level");
CREATE INDEX "venues_cuisine_tags_gin_idx" ON "venues" USING GIN ("cuisine_tags");
CREATE INDEX "venues_features_gin_idx" ON "venues" USING GIN ("features");
