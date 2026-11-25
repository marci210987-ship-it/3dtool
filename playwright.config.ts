import os from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

// Eigener Programmordner für die Tests, damit Einstellungen, Vorlagen und Exporte des Benutzers unberührt bleiben.
const TEST_HOME = path.join(os.tmpdir(), "cadstudio-e2e-home");

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 180000,
  expect: { timeout: 15000 },
  // Ein Dienst mit gemeinsamem Zustand (Vorlagen, zuletzt geöffnete Projekte): Tests nacheinander
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:1429",
    headless: true,
    viewport: { width: 1400, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "python -m sidecar.server",
      url: "http://127.0.0.1:47329/health",
      reuseExistingServer: false,
      timeout: 60000,
      env: {
        ...(process.env as Record<string, string>),
        CADSTUDIO_HOME: TEST_HOME,
        CADSTUDIO_PORT: "47329",
        CADSTUDIO_ALLOWED_ORIGINS: "http://localhost:1429,http://127.0.0.1:1429",
        PYTHONUTF8: "1",
      },
    },
    {
      command: "npm run dev -- --port 1429",
      url: "http://localhost:1429",
      reuseExistingServer: false,
      timeout: 60000,
      env: { ...(process.env as Record<string, string>), VITE_API: "http://127.0.0.1:47329" },
    },
  ],
});
