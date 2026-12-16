import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:4173";
const apiURL = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:5000/api/v1";
const servers = [];

if (!process.env.PLAYWRIGHT_BASE_URL) {
  servers.push({
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  });
}
if (process.env.PLAYWRIGHT_START_API === "true") {
  servers.push({
    command: "npm --prefix ../backend run start",
    url: `${apiURL.replace(/\/$/, "")}/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  });
}

/**
 * Smoke suite against the built SPA (vite preview) or an external URL via PLAYWRIGHT_BASE_URL.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  webServer: servers.length ? servers : undefined,
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"],
    ...(process.env.PLAYWRIGHT_USE_SYSTEM_CHROME ? { channel: "chrome" } : {}),
  } }],
});
