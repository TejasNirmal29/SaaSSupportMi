import dotenv from "dotenv";
import pg from "pg";
import { fileURLToPath } from "node:url";

const args = new Set(process.argv.slice(2));
if (!process.env.DATABASE_URL && (!process.env.NODE_ENV || process.env.NODE_ENV === "development")) {
  dotenv.config({ path: fileURLToPath(new URL("../.env.development", import.meta.url)), quiet: true });
}
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required.");
const url = new URL(connectionString);
if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("PostgreSQL URL required.");
const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
const apply = args.has("--apply");
if (apply && (!local || (process.env.NODE_ENV && process.env.NODE_ENV !== "development")) && !args.has("--confirm-production")) {
  throw new Error("Non-local writes require explicit --confirm-production.");
}
const pool = new pg.Pool({ connectionString, max: 1,
  ...(process.env.DB_SSL === "true" ? { ssl: { rejectUnauthorized: true, ...(process.env.DB_SSL_CA ? { ca: process.env.DB_SSL_CA } : {}) } } : {}) });
try {
  const count = async () => Number((await pool.query('SELECT count(*) AS n FROM "tickets" WHERE "publicId" IS NULL')).rows[0].n);
  const before = await count();
  console.log(`Tickets missing public IDs: ${before}`);
  if (apply) {
    let total = 0;
    let cursor = null;
    for (;;) {
      const result = await pool.query(`WITH batch AS (
        SELECT id FROM "tickets" WHERE "publicId" IS NULL AND ($1::text IS NULL OR id > $1)
        ORDER BY id LIMIT 500 FOR UPDATE SKIP LOCKED
      ), updated AS (
        UPDATE "tickets" t SET "publicId" = 'SM-' || upper(replace(gen_random_uuid()::text, '-', ''))
        FROM batch WHERE t.id = batch.id AND t."publicId" IS NULL RETURNING t.id
      ) SELECT count(*) AS n, max(id) AS last_id FROM updated`, [cursor]);
      const count = Number(result.rows[0].n);
      total += count;
      if (!count) break;
      cursor = result.rows[0].last_id;
    }
    const remaining = await count();
    console.log(`Backfilled: ${total}; remaining: ${remaining}`);
    if (remaining) process.exitCode = 1;
  } else console.log("Dry run only. Pass --apply to backfill.");
} finally { await pool.end(); }
