import { defineConfig } from "@playwright/test";
import path from "node:path";

if (!process.env.TEST_DATABASE_URL) throw new Error("TEST_DATABASE_URL is required for live notification tests");
export default defineConfig({
  testDir: "./notification-live-tests", workers: 1, timeout: 60000,
  globalTeardown: "./notification-live-tests/teardown.js",
  use: { baseURL: "http://127.0.0.1:4175", browserName: "chromium",
    launchOptions: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE } : {} },
  webServer: [
    { command: "npx tsx scripts/notification-e2e-server.mts", cwd: path.resolve("../backend"),
      url: "http://127.0.0.1:4176/health", reuseExistingServer: false, timeout: 120000,
      env: { NODE_ENV: "test", DATABASE_URL: process.env.TEST_DATABASE_URL,
        JWT_SECRET: "isolated-notification-e2e-jwt", PASSWORD_RESET_SECRET: "isolated-notification-e2e-reset" } },
    { command: "npm run dev -- --host 127.0.0.1 --port 4175 --strictPort", url: "http://127.0.0.1:4175/notification-tests/",
      reuseExistingServer: false, timeout: 120000, env: { VITE_BASE_URL: "http://127.0.0.1:4176/api" } },
  ],
});
