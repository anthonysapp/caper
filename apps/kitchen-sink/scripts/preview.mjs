// Serves the built demo app for the browser tests.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 400;

/** Runs `test(url)` with `vite preview` up, and stops the server after it. */
export async function withPreview(port, test) {
  if (!existsSync(path.join(appDir, "dist", "index.html"))) {
    throw new Error("dist/index.html not found. Run `pnpm kitchen-sink:build` first");
  }
  const url = `http://localhost:${port}/`;
  const server = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort"], {
    cwd: appDir,
    stdio: "ignore",
  });
  try {
    const start = Date.now();
    while (!(await fetch(url).catch(() => undefined))) {
      if (Date.now() - start > SERVER_TIMEOUT_MS) {
        throw new Error(`vite preview did not respond at ${url} within ${SERVER_TIMEOUT_MS}ms`);
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
    return await test(url);
  } finally {
    server.kill();
  }
}
