import { assertTestDatabase } from "./test-safety-guard.mts";

/** Integration tests require an explicit local database and an isolated login. */
export function getIntegrationTestDatabaseUrl(): string {
  const value = process.env.TEST_DATABASE_URL?.trim();
  if (!value) {
    throw new Error("TEST_DATABASE_URL is required for integration/security tests; no database fallback is allowed.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid PostgreSQL URL.");
  }
  if (!url.username || decodeURIComponent(url.username) !== "test_admin") {
    throw new Error("TEST_DATABASE_URL must use the isolated test_admin database role.");
  }
  assertTestDatabase(value);
  return value;
}
