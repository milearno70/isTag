-- Partner applications can be submitted before a site visit has confirmed the venue address.
ALTER TABLE "partner_applications"
  ALTER COLUMN "district" DROP NOT NULL,
  ALTER COLUMN "address" DROP NOT NULL;
