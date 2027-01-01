// Thumbnail capture for the kitchen-sink demo scenes.
//
// Serves the already-built dist/ via `vite preview`, opens it in headless
// Chromium at 1280x800, visits every scene (except `start`) through the
// public window.Caper bridge, and writes an 800x500 JPEG per scene to
// assets/thumbs{m}/<scene-id>.jpg. Manual only: not part of build or CI.
// Run with: node scripts/thumbs.mjs (after `pnpm kitchen-sink:build`).

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, "..");
const distIndex = path.join(appDir, "dist", "index.html");
const outDir = path.join(appDir, "assets", "thumbs{m}");

const PORT = 4174;
const URL = `http://localhost:${PORT}/?thumb=1`;
const SERVER_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 400;
const BOOT_TIMEOUT_MS = 30_000;
const SCENE_TIMEOUT_MS = 30_000;

// Settle time after a scene finishes loading, before the shot.
const SETTLE_MS = 1500;
const SETTLE_OVERRIDES = {
  spine: 3000,
  rive: 3000,
};

if (!existsSync(distIndex)) {
  console.error("dist/index.html not found — run `pnpm kitchen-sink:build` first");
  process.exit(1);
}

async function waitForServer(url, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res) return true;
    } catch {
      // connection refused / not up yet — keep polling
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return false;
}

async function main() {
  const child = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], {
    cwd: appDir,
    stdio: "ignore",
  });

  let browser;
  let currentId = "(boot)";

  try {
    const serverUp = await waitForServer(URL, SERVER_TIMEOUT_MS);
    if (!serverUp) {
      console.error(`vite preview did not respond at ${URL} within ${SERVER_TIMEOUT_MS}ms`);
      process.exitCode = 1;
      return;
    }

    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    // Any page or console error during a capture fails the run, naming the scene it happened in.
    const errors = [];
    page.on("pageerror", (err) => {
      errors.push({ id: currentId, message: `page error: ${err.message || String(err)}` });
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        errors.push({ id: currentId, message: `console error: ${msg.text()}` });
      }
    });

    await page.goto(URL);

    await page.waitForFunction(() => window.Caper?.ready, null, { timeout: BOOT_TIMEOUT_MS });
    await page.evaluate(() => window.Caper.ready());
    // Wait for the first scene (the default) to finish loading, past the splash.
    await page.waitForFunction(() => window.Caper.app?.scenes?.currentScene?.id, null, {
      timeout: BOOT_TIMEOUT_MS,
    });

    const ids = await page.evaluate(() => window.Caper.app.scenes.list.map((s) => s.id));
    const sceneIds = ids.filter((id) => id !== "start" && id !== "screen-reader");

    mkdirSync(outDir, { recursive: true });

    for (const id of sceneIds) {
      currentId = id;
      const loaded = await page.evaluate(
        ({ id, timeoutMs }) =>
          new Promise((resolve) => {
            const scenes = window.Caper.app.scenes;
            const timer = setTimeout(() => {
              conn.disconnect();
              resolve(false);
            }, timeoutMs);
            const conn = scenes.onSceneChangeComplete.connect(({ current }) => {
              if (current !== id) return;
              clearTimeout(timer);
              conn.disconnect();
              resolve(true);
            });
            location.hash = id;
          }),
        { id, timeoutMs: SCENE_TIMEOUT_MS },
      );
      if (!loaded) {
        throw new Error(`scene "${id}" did not finish loading within ${SCENE_TIMEOUT_MS}ms`);
      }

      await page.waitForTimeout(SETTLE_OVERRIDES[id] ?? SETTLE_MS);

      const png = await page.screenshot({ type: "png" });
      const dataUrl = await page.evaluate(async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 800;
        canvas.height = 500;
        canvas.getContext("2d").drawImage(img, 0, 0, 800, 500);
        return canvas.toDataURL("image/jpeg", 0.82);
      }, png.toString("base64"));

      const file = path.join(outDir, `${id}.jpg`);
      writeFileSync(file, Buffer.from(dataUrl.split(",")[1], "base64"));
      console.log(`  ${id} -> ${path.relative(appDir, file)}`);
    }

    if (errors.length) {
      for (const { id, message } of errors) {
        console.error(`  ${id}: ${message}`);
      }
      const scenes = [...new Set(errors.map((e) => e.id))].join(", ");
      console.error(`FAIL — ${errors.length} page/console error(s) during capture in: ${scenes}`);
      process.exitCode = 1;
      return;
    }

    console.log(`PASS — captured ${sceneIds.length} thumbnails`);
  } catch (err) {
    console.error(`FAIL — thumbnail capture failed at scene "${currentId}": ${err.message || err}`);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    child.kill();
  }
}

await main();
