import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const rawUrl = process.env.TEST_DATABASE_URL?.trim();
const rawMigrationUrl = process.env.TEST_DATABASE_MIGRATION_URL?.trim();
if (!rawUrl || !rawMigrationUrl) {
  console.error("TEST_DATABASE_URL and TEST_DATABASE_MIGRATION_URL are required. Integration tests never fall back to DATABASE_URL or .env.development.");
  process.exit(2);
}

let url, migrationUrl;
try {
  url = new URL(rawUrl);
  migrationUrl = new URL(rawMigrationUrl);
} catch {
  console.error("TEST_DATABASE_URL and TEST_DATABASE_MIGRATION_URL must be valid PostgreSQL URLs.");
  process.exit(2);
}
const dbName = decodeURIComponent(url.pathname.replace(/^\//, "")).toLowerCase();
const username = decodeURIComponent(url.username);
const migrationDbName = decodeURIComponent(migrationUrl.pathname.replace(/^\//, "")).toLowerCase();
if (!/^postgres(?:ql)?:$/.test(url.protocol) || !["localhost", "127.0.0.1", "::1"].includes(url.hostname) || username !== "test_admin" || !dbName.includes("test") || dbName === "saassupportmi") {
  console.error("Refusing integration tests: TEST_DATABASE_URL must target a loopback test database using test_admin.");
  process.exit(2);
}
if (!/^postgres(?:ql)?:$/.test(migrationUrl.protocol) || !["localhost", "127.0.0.1", "::1"].includes(migrationUrl.hostname) || migrationDbName !== dbName || !migrationUrl.username) {
  console.error("Refusing migrations: TEST_DATABASE_MIGRATION_URL must be a credentialed loopback URL for the same test database.");
  process.exit(2);
}

const testEnv = { ...process.env, NODE_ENV: "test", DATABASE_URL: rawUrl, TEST_DATABASE_URL: rawUrl };
const migrationEnv = { ...testEnv, DATABASE_URL: rawMigrationUrl };
const run = (args, env) => spawnSync(process.execPath, args, { stdio: "inherit", env });
const migration = run([resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], migrationEnv);
if (migration.status !== 0) process.exit(migration.status ?? 1);
const tests = run([
  resolve("node_modules/vitest/vitest.mjs"), "run", "--config", "vitest.integration.config.ts",
  ...process.argv.slice(2),
], testEnv);
process.exit(tests.status ?? 1);
