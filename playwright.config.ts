import path from "node:path";
import { defineConfig } from "@playwright/test";

const PORT = 3123;

/**
 * End-to-end tests run against a production build (`npm run build && next start`).
 * Chrome's fake camera plays tests/.tmp/face.mjpeg, which tests/global-setup.ts builds from
 * the smiling fixture, so "Take a photo" captures a face without any real hardware.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/global-setup.ts",
  timeout: 90_000,
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "chrome", // the Chrome installed on this machine
    permissions: ["camera"],
    launchOptions: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        `--use-file-for-fake-video-capture=${path.resolve(__dirname, "tests/.tmp/face.mjpeg")}`,
      ],
    },
  },
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 300_000,
  },
});
