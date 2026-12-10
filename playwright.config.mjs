import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

// Reuse pre-installed Chromium binary on Tower if present (zero extra download)
const cachedChrome = path.join(os.homedir(), ".cache/ms-playwright/chromium-1255/chrome-linux64/chrome");
const executablePath = fs.existsSync(cachedChrome) ? cachedChrome : undefined;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.mjs",
  timeout: 30_000,
  retries: 0,
  workers: 3,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true,
    launchOptions: executablePath ? { executablePath } : {},
  },
  webServer: {
    command: "node e2e/server.mjs",
    url: "http://127.0.0.1:4173/",
    reuseExistingServer: true,
    timeout: 15_000,
  },
});
