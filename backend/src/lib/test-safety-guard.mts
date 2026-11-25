/**
 * Test Environment Safety Guard
 * Prevents any destructive or test operation from executing against non-test databases.
 */
export function assertTestDatabase(databaseUrl?: string): void {
  const url = databaseUrl || process.env.DATABASE_URL;
  if (!url) {
    throw new Error("[SAFETY GUARD ERROR] No DATABASE_URL provided for test execution.");
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("[SAFETY GUARD ERROR] Invalid test database URL format.");
  }

  const dbName = parsed.pathname.replace(/^\//, "");
  const host = parsed.hostname;
  const user = decodeURIComponent(parsed.username).toLowerCase();

  // Integration suites require an explicitly named, local disposable database.
  const isTestDbName = dbName.toLowerCase().includes("test");
  const isLocalHost = host === "127.0.0.1" || host === "localhost";

  // STRICT PROHIBITIONS:
  // Must NOT be the production/development database 'saassupportmi' (unless it has _test suffix)
  if (dbName.toLowerCase() === "saassupportmi") {
    throw new Error(
      `[CRITICAL SAFETY GUARD] Attempted to run test against production/dev database '${dbName}'. Execution aborted!`
    );
  }

  if (!isTestDbName) {
    throw new Error(
      `[CRITICAL SAFETY GUARD] Database '${dbName}' is not explicitly named as a test database. Execution aborted!`
    );
  }

  if (!user.includes("test")) {
    throw new Error(
      "[CRITICAL SAFETY GUARD] Integration database user must be explicitly designated for testing.",
    );
  }

  if (!isLocalHost) {
    throw new Error(
      `[CRITICAL SAFETY GUARD] Database host '${host}' is not localhost. Remote test execution blocked!`
    );
  }
}

export function requireTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "[TEST PREFLIGHT] TEST_DATABASE_URL is required; integration tests never fall back to DATABASE_URL.",
    );
  }
  assertTestDatabase(url);
  return url;
}
