-- Per-org daily report settings. Additive; defaults keep today's behaviour
-- (report on, sent to all active admins).
ALTER TABLE "Organization" ADD COLUMN "dailyReportEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Organization" ADD COLUMN "dailyReportRecipients" TEXT[] DEFAULT ARRAY[]::TEXT[];
