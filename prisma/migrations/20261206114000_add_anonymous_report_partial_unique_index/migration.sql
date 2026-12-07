-- Create partial unique index for anonymous report deduplication across instances
CREATE UNIQUE INDEX "Report_listingId_reporterIp_anon_key"
ON "Report" ("listingId", "reporterIp")
WHERE "reporterId" IS NULL;
