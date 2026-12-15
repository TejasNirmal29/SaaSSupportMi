import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./notification-tests",
  testMatch: "**/*.spec.js",
  use: { baseURL: "http://127.0.0.1:4175", browserName: "chromium",
    launchOptions: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE } : {} },
  webServer: { command: "npm run dev -- --host 127.0.0.1 --port 4175 --strictPort",
    url: "http://127.0.0.1:4175/notification-tests/", reuseExistingServer: false, timeout: 120000 },
});
