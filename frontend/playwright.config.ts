import { defineConfig, devices } from "@playwright/test";

// Ports of their own, so that a running development server and its database are never touched.
const WEB_PORT = 4173;
const API_PORT = 8100;
const ORIGIN = `http://localhost:${WEB_PORT}`;
const SESSION = "test-results/session.json";

export default defineConfig({
  testDir: "e2e",
  // Not *.spec.ts or *.test.ts, because Vitest would pick those up.
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // No retries: a test that only passes sometimes should be noticed.
  retries: 0,
  workers: 2,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: ORIGIN,
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    trace: "retain-on-failure",
    // For machines that bring their own Chromium instead of `playwright install`.
    launchOptions: { executablePath: process.env.E2E_CHROMIUM },
  },
  projects: [
    { name: "login", testMatch: "session.setup.ts" },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], storageState: SESSION },
      dependencies: ["login"],
    },
    {
      name: "phone",
      testMatch: "pages.e2e.ts",
      use: { ...devices["Pixel 7"], colorScheme: "dark", storageState: SESSION },
      dependencies: ["login"],
    },
  ],
  webServer: [
    {
      command: "sh e2e/api.sh",
      url: `http://localhost:${API_PORT}/api/health`,
      env: {
        E2E_API_PORT: String(API_PORT),
        E2E_DB_PORT: "55432",
        E2E_ORIGIN: ORIGIN,
        E2E_PASSWORD: "demo-password-1234",
      },
      timeout: 120_000,
      // The script removes its database container when it gets the signal.
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
    {
      // The production build, not the dev server: that is what people get.
      command: `pnpm build && pnpm preview --port ${WEB_PORT} --strictPort`,
      url: ORIGIN,
      env: { API_URL: `http://localhost:${API_PORT}` },
      timeout: 120_000,
    },
  ],
});
