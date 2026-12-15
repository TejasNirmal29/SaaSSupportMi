import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./mfa-tests", workers: 1, timeout: 30000,
  use: { baseURL: "http://127.0.0.1:4185", browserName: "chromium",
    launchOptions: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE } : {} },
  webServer: { command: "npm run dev -- --host 127.0.0.1 --port 4185 --strictPort",
    url: "http://127.0.0.1:4185/mfa-tests/", reuseExistingServer: false,
    env: { VITE_BASE_URL: "http://127.0.0.1:4185/api" } },
});
