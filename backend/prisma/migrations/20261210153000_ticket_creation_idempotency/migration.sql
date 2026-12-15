ALTER TABLE "tickets" ADD COLUMN "createRequestKey" TEXT;
CREATE UNIQUE INDEX "tickets_organizationId_createRequestKey_key"
  ON "tickets"("organizationId", "createRequestKey");
