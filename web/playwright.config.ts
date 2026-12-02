import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const smokeURL = process.env.ATLAS_SMOKE_MANAGED_URL;
const browserMatrix = process.env.ATLAS_SMOKE_BROWSER_MATRIX === "1";
if (smokeURL && !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(smokeURL)) {
  throw new Error("ATLAS_SMOKE_MANAGED_URL must point to a local smoke server");
}

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 1,
  projects: browserMatrix
    ? (["chromium", "firefox", "webkit"] as const).map((browserName) => ({
        name: browserName,
        use: { browserName },
      }))
    : undefined,
  globalSetup: smokeURL ? "./atlas-smoke-assets.mjs" : undefined,
  webServer: smokeURL
    ? {
        command:
          process.platform === "win32"
            ? ".\\atlas-smoke-api.exe"
            : "./atlas-smoke-api",
        cwd: fileURLToPath(new URL("../", import.meta.url)),
        url: `${smokeURL}/ready`,
        reuseExistingServer: false,
        stderr: "pipe",
      }
    : undefined,
  use: {
    baseURL: smokeURL || process.env.E2E_BASE_URL || "http://127.0.0.1:8080",
    channel: browserMatrix
      ? undefined
      : process.env.PLAYWRIGHT_CHANNEL ||
        (process.env.CI ? undefined : "msedge"),
    headless: true,
    actionTimeout: 15000,
    screenshot: smokeURL ? "on" : "only-on-failure",
    trace: "retain-on-failure",
    viewport: { width: 1440, height: 1000 },
  },
  reporter: [["list"], ["html", { open: "never" }]],
});
