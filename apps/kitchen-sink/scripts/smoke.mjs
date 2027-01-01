// Headless boot smoke test for the kitchen-sink demo app.
//
// Serves the already-built dist/ via `vite preview`, loads it in headless
// Chromium, and asserts the Caper app actually boots (window.Caper.apps
// gains an entry) with no page errors, no console errors, and a canvas
// present. Run with: node scripts/smoke.mjs (after `pnpm kitchen-sink:build`).

import { chromium } from "playwright";

import { withPreview } from "./preview.mjs";

const BOOT_TIMEOUT_MS = 20_000;

async function smoke(url) {
  const failures = [];
  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage();

    const pageErrors = [];
    const consoleErrors = [];

    page.on("pageerror", (err) => {
      pageErrors.push(err.stack || err.message || String(err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto(url);

    try {
      await page.waitForFunction(() => window.Caper?.apps?.size > 0, null, { timeout: BOOT_TIMEOUT_MS });
    } catch {
      failures.push("boot not detected (window.Caper.apps never gained an entry)");
    }

    if ((await page.locator("canvas").count()) === 0) {
      failures.push("no <canvas> element found on the page");
    }
    if (pageErrors.length > 0) {
      failures.push(`${pageErrors.length} page error(s): ${pageErrors.join(" | ")}`);
    }
    if (consoleErrors.length > 0) {
      failures.push(`${consoleErrors.length} console error(s): ${consoleErrors.join(" | ")}`);
    }
  } finally {
    await browser.close();
  }

  if (failures.length === 0) {
    console.log("PASS — kitchen-sink booted headlessly with no errors");
  } else {
    console.error("FAIL — kitchen-sink smoke test failed:");
    for (const reason of failures) {
      console.error(`  - ${reason}`);
    }
    process.exitCode = 1;
  }
}

await withPreview(4173, smoke);
