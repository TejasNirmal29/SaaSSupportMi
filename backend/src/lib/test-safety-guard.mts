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
    throw new Error("[SAFETY GUARD ERROR] Invalid database URL format; credentials are redacted.");
  }

  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const port = parsed.port;
  const host = parsed.hostname;

  // Dedicated test port check and database name check
  const isDedicatedTestPort = port === "55435";
  const isTestDbName = dbName.toLowerCase().includes("test");
  const isLocalHost = host === "127.0.0.1" || host === "localhost" || host === "::1";

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("[SAFETY GUARD ERROR] Only PostgreSQL test URLs are allowed.");
  }

  // STRICT PROHIBITIONS:
  // Must NOT be the production/development database 'saassupportmi' (unless it has _test suffix)
  if (dbName.toLowerCase() === "saassupportmi") {
    throw new Error(
      `[CRITICAL SAFETY GUARD] Attempted to run test against production/dev database '${dbName}'. Execution aborted!`
    );
  }

  // Must NOT connect to default postgres port 5432 if dbName is not explicitly a test database
  if (port === "5432" && !isTestDbName) {
    throw new Error(
      `[CRITICAL SAFETY GUARD] Attempted to connect to port 5432 with non-test database '${dbName}'. Execution aborted!`
    );
  }

  if (!isTestDbName && !isDedicatedTestPort) {
    throw new Error(
      `[CRITICAL SAFETY GUARD] Database '${dbName}' on port ${port} is not recognized as a designated test environment. Execution aborted!`
    );
  }

  if (!isLocalHost) {
    throw new Error(
      `[CRITICAL SAFETY GUARD] Database host '${host}' is not localhost. Remote test execution blocked!`
    );
  }
}
