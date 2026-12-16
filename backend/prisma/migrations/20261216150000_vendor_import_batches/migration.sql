CREATE TABLE "vendor_import_batches" (
    "organizationId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "vendor_import_batches_pkey" PRIMARY KEY ("organizationId", "idempotencyKey"),
    CONSTRAINT "vendor_import_batches_organizationId_fkey" FOREIGN KEY ("organizationId")
      REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
