import { Prisma } from "@prisma/client.ts";

function todayPrefix(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}${mm}${dd}`;
}

export async function generateTicketNo(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<string> {
  // Per-org advisory lock derived from org id hash
  const lockKey =
    Math.abs(
      [...organizationId].reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0),
    ) || 1001;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockKey})`;

  const today = todayPrefix();

  const result = await tx.$queryRaw<[{ next_val: bigint }]>`
    SELECT COALESCE(MAX(
      CAST(REGEXP_REPLACE("ticketNo", '^TKT-\\d{8}-(\\d+)$', '\\1') AS BIGINT)
    ), 0) + 1 AS next_val
    FROM tickets
    WHERE "organizationId" = ${organizationId}
      AND "ticketNo" ~ ${`^TKT-${today}-\\d+$`}
  `;

  const seq = Number(result[0].next_val);
  return `TKT-${today}-${String(seq).padStart(3, "0")}`;
}
