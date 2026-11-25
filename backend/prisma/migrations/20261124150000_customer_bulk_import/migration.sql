CREATE TABLE "customer_import_batches" (
  "organizationId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "requestHash" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "result" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actorUserId" TEXT,
  CONSTRAINT "customer_import_batches_pkey" PRIMARY KEY ("organizationId", "idempotencyKey"),
  CONSTRAINT "customer_import_batches_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "customer_import_batches_actorUserId_fkey"
    FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "customer_import_batches_organizationId_createdAt_idx"
  ON "customer_import_batches"("organizationId", "createdAt");

CREATE INDEX "customer_import_batches_organizationId_payloadHash_idx"
  ON "customer_import_batches"("organizationId", "payloadHash");
