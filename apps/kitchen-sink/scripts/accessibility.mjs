// Tests the page buttons of the demo's "Keyboard and screen reader" scene in a real browser.
//
// Run with: node scripts/accessibility.mjs (after `pnpm kitchen-sink:build`).
// Options: --url <address> uses a running dev server, --browser webkit uses the engine of Safari.

import assert from "node:assert/strict";
import { parseArgs } from "node:util";

import * as playwright from "playwright";

import { withPreview } from "./preview.mjs";

const { values: options } = parseArgs({
  options: { url: { type: "string" }, browser: { type: "string", default: "chromium" } },
});

const CONTROLS = ["Play", "Sound: on", "Continue", "Volume", "Your name", "Open popup", "Plain object"];
const STOPS = CONTROLS.filter((name) => name !== "Continue");

async function openScene(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, hasTouch: true });
  page.setDefaultTimeout(15_000);
  page.errors = [];
  page.on("pageerror", (error) => page.errors.push(error.message));
  await page.goto(`${url}#screen-reader`);
  await page.waitForFunction(() => globalThis.Caper?.app?.scenes?.currentScene?.count, null, { timeout: 30_000 });
  await page.getByRole("button", { name: "Play" }).waitFor({ state: "attached" });
  // The page around the game: something to Tab to before it and after it.
  await page.evaluate(() => {
    const link = (id) => Object.assign(document.createElement("button"), { id, textContent: id, tabIndex: 0 });
    document.querySelector(".caper-page-buttons").before(link("before"));
    document.querySelector(".caper-page-buttons").after(link("after"));
    globalThis.shortcuts = [];
    addEventListener("keydown", (event) => globalThis.shortcuts.push(event.key));
  });
  return page;
}

const state = (page) =>
  page.evaluate(() => {
    const scene = globalThis.Caper.app.scenes.currentScene;
    return { ...scene.count, volume: scene.volume };
  });
const active = (page) =>
  page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.id ?? "");
const until = (page, name) =>
  page
    .waitForFunction((name) => (document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.id) === name, name)
    .catch(async () => assert.equal(await active(page), name, "focus"));
const button = (page, name) => page.locator(".caper-page-buttons").getByRole("button", { name, exact: true });
/** What a screen reader sends for a press: a click on the element, with no pointer. */
const press = (page, name) => button(page, name).evaluate((element) => element.click());
const listed = (page) => page.locator(".caper-page-buttons").getByRole("button").evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
/** The middle of a control on the screen, from the game's own numbers. */
const place = (page, name) =>
  button(page, name).evaluate((element) => {
    const { canvas, renderer } = globalThis.Caper.app;
    const on = canvas.getBoundingClientRect();
    const scale = on.width / renderer.screen.width;
    const { x, y, width, height } = element.container.getBounds();
    const real = { x: on.x + x * scale, y: on.y + y * scale, width: width * scale, height: height * scale };
    const box = element.getBoundingClientRect();
    return { real, off: Math.max(...Object.keys(real).map((key) => Math.abs(real[key] - box[key]))) };
  });

const tests = {
  "lists every control with its name, in the order of the scene": async (page) => {
    assert.deepEqual(await listed(page), CONTROLS);
    assert.equal(await page.locator(".caper-page-buttons p").textContent(), "Play 0, plain 0, popup 0, volume 50");
  },

  "a screen reader press counts once": async (page) => {
    await press(page, "Play");
    await press(page, "Plain object");
    await press(page, "Play");
    assert.deepEqual(await state(page), { play: 2, plain: 1, popup: 0, volume: 50 });
  },

  "a finger finds the buttons after a screen reader press, and each real touch still counts once": async (page) => {
    const catches = () => button(page, "Play").evaluate((element) => element.style.pointerEvents);
    const { real } = await place(page, "Play");
    const tap = async (play) => {
      await page.touchscreen.tap(real.x + real.width / 2, real.y + real.height / 2);
      await page.waitForTimeout(700);
      assert.equal((await state(page)).play, play, `after touch ${play}`);
    };
    await tap(1);
    assert.equal(await catches(), "none");
    await press(page, "Play");
    await page.waitForTimeout(700);
    await press(page, "Play");
    await page.waitForTimeout(100);
    assert.equal(await catches(), "auto");
    for (const play of [4, 5, 6]) await tap(play);
    // Playwright's taps are faster than any finger. This one is not.
    await button(page, "Play").evaluate(async (element) => {
      const send = (type) => element.dispatchEvent(new PointerEvent(type, { pointerType: "touch", bubbles: true }));
      send("pointerdown");
      await new Promise((done) => setTimeout(done, 60));
      send("pointerup");
      element.click();
    });
    assert.equal(await catches(), "none");
    await tap(8);
    // A touch on the button that has the focus of the keyboard.
    await button(page, "Play").focus();
    await tap(9);
  },

  "a press by the iPhone's screen reader counts once: it touches the game, and then clicks the button": async (page) => {
    // The order of events in WebKit's AccessibilityObject::press().
    const pressLikeIPhone = (name) =>
      button(page, name).evaluate((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const at = { clientX: x + width / 2, clientY: y + height / 2, bubbles: true, cancelable: true, composed: true };
        const under = document.elementFromPoint(at.clientX, at.clientY);
        const touch = { ...at, pointerType: "touch", pointerId: 9, isPrimary: true, button: 0 };
        under.dispatchEvent(new PointerEvent("pointerdown", { ...touch, buttons: 1 }));
        under.dispatchEvent(new PointerEvent("pointerup", touch));
        element.focus();
        for (const type of ["mousedown", "mouseup", "click"]) element.dispatchEvent(new MouseEvent(type, at));
      });
    for (const play of [1, 2, 3]) {
      await pressLikeIPhone("Play");
      if (play === 1) assert.equal(await button(page, "Volume").evaluate((element) => element.style.pointerEvents), "auto");
      assert.equal((await state(page)).play, play);
      await page.waitForTimeout(300);
    }
    await pressLikeIPhone("Sound: on");
    await button(page, "Sound: off").waitFor({ state: "attached" });
    await pressLikeIPhone("Your name");
    await page.waitForFunction(() => document.activeElement?.tagName === "INPUT");
    await page.keyboard.type("Ada");
    await pressLikeIPhone("Open popup");
    await until(page, "Confirm");
    assert.deepEqual((await listed(page)).sort(), ["Cancel", "Close", "Confirm"]);
    await pressLikeIPhone("Cancel");
    await until(page, "Open popup");
    assert.deepEqual(await state(page), { play: 3, plain: 0, popup: 1, volume: 50 });
  },

  "says that a disabled button is disabled, and ignores a press": async (page) => {
    assert.equal(await button(page, "Continue").getAttribute("aria-disabled"), "true");
    assert.equal(await button(page, "Play").getAttribute("aria-disabled"), null);
    await press(page, "Continue");
    assert.equal((await state(page)).play, 0);
  },

  "follows a label that changes": async (page) => {
    await press(page, "Sound: on");
    await button(page, "Sound: off").waitFor({ state: "attached" });
  },

  "a popup hides what is behind it, takes the focus, and gives it back": async (page) => {
    for (const close of ["Escape", "Cancel"]) {
      await button(page, "Open popup").focus();
      await page.keyboard.press("Enter");
      await until(page, "Confirm");
      assert.deepEqual((await listed(page)).sort(), ["Cancel", "Close", "Confirm"]);
      if (close === "Escape") await page.keyboard.press("Escape");
      else await press(page, close);
      await until(page, "Open popup");
      assert.equal((await listed(page)).length, CONTROLS.length);
    }
    assert.equal((await state(page)).popup, 2);
  },

  "Tab visits every control, and leaves the game at both ends": async (page) => {
    for (const [from, key, stops, to] of [
      ["before", "Tab", STOPS, "after"],
      ["after", "Shift+Tab", [...STOPS].reverse(), "before"],
    ]) {
      await page.locator(`#${from}`).focus();
      const seen = [];
      for (let i = 0; i < stops.length + 1; i++) {
        await page.keyboard.press(key);
        seen.push(await active(page));
      }
      assert.deepEqual(seen, [...stops, to]);
    }
  },

  "Enter and Space press once, and the game's shortcuts do not see them": async (page) => {
    await button(page, "Play").focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    await button(page, "Plain object").focus();
    await page.keyboard.press("Enter");
    assert.deepEqual(await state(page), { play: 2, plain: 1, popup: 0, volume: 50 });
    assert.deepEqual(await page.evaluate(() => globalThis.shortcuts), []);
    // With no page button in focus, the keys belong to the game.
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("Enter");
    assert.deepEqual(await page.evaluate(() => globalThis.shortcuts), ["Enter"]);
    assert.equal((await state(page)).plain, 1);
  },

  "a game that handles Tab itself keeps it": async (page) => {
    await page.evaluate(() => addEventListener("keydown", (event) => event.key === "Tab" && event.preventDefault()));
    await button(page, "Play").focus();
    await page.keyboard.press("Tab");
    assert.equal(await active(page), "Play");
  },

  "a text field takes typing, and Tab and Enter go on from its control": async (page) => {
    const value = () =>
      page.locator(".caper-page-buttons button").evaluateAll((all) => all.find((one) => one.ariaLabel === "Your name").container.value);
    const field = () => page.waitForFunction(() => document.activeElement?.tagName === "INPUT");
    await button(page, "Volume").focus();
    await page.keyboard.press("Tab");
    await field();
    await page.keyboard.type("Ann");
    await page.keyboard.press("Tab");
    await until(page, "Open popup");
    assert.equal(await value(), "Ann");
    await page.keyboard.press("Shift+Tab");
    await field();
    await page.keyboard.press("Shift+Tab");
    await until(page, "Volume");

    // The same for a player who clicked the field.
    const { real } = await place(page, "Your name");
    await page.mouse.click(real.x + real.width / 2, real.y + real.height / 2);
    await field();
    await page.keyboard.press("Tab");
    await until(page, "Open popup");
    assert.equal(await value(), "Ann");
  },

  "the mouse goes to the game: clicks and drags work": async (page) => {
    const play = (await place(page, "Play")).real;
    await page.mouse.click(play.x + play.width / 2, play.y + play.height / 2);
    const volume = (await place(page, "Volume")).real;
    await page.mouse.move(volume.x + 10, volume.y + volume.height / 2);
    await page.mouse.down();
    await page.mouse.move(volume.x + volume.width * 0.9, volume.y + volume.height / 2, { steps: 5 });
    await page.mouse.up();
    const { play: pressed, volume: dragged } = await state(page);
    assert.equal(pressed, 1);
    assert.ok(dragged > 80, `volume ${dragged}`);
    assert.equal(await active(page), "");
  },

  "Tab reaches a control that is off the screen, and the page does not move": async (page) => {
    const corner = () =>
      page.evaluate(() => {
        const { x, y } = globalThis.Caper.app.canvas.getBoundingClientRect();
        return [x, y];
      });
    // Caper makes the game as large as its frame with the border, so with one it can always move a little.
    await page.evaluate(() => (globalThis.Caper.app.canvas.parentElement.style.border = "0"));
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.waitForTimeout(300);
    const before = await corner();
    for (const [x, y] of [[3000, 0], [0, 3000], [-3000, 0]]) {
      await page.evaluate(
        ([x, y]) => {
          const scene = globalThis.Caper.app.scenes.currentScene;
          const far = scene.add.container({ x, y, accessible: true, accessibleTitle: "Far away", eventMode: "static" });
          far.add.graphics().rect(0, 0, 100, 40).fill(0xffffff);
          globalThis.far = far;
        },
        [x, y],
      );
      await button(page, "Far away").waitFor({ state: "attached" });
      await button(page, "Plain object").focus();
      await page.keyboard.press("Tab");
      await until(page, "Far away");
      assert.deepEqual(await corner(), before, `control at ${x}, ${y}`);
      await page.evaluate(() => globalThis.far.destroy());
      await button(page, "Far away").waitFor({ state: "detached" });
    }
  },

  "the page buttons lie on top of the controls, wherever the game is on the page": async (page) => {
    for (const style of ["", "margin: 37px 0 0 53px", "position: absolute; left: 20px; top: 90px; transform: scale(0.5)"]) {
      await page.evaluate((style) => {
        globalThis.Caper.app.canvas.parentElement.style.cssText += `;${style}`;
      }, style);
      await page.waitForTimeout(300);
      for (const name of ["Play", "Plain object"]) {
        const { off } = await place(page, name);
        assert.ok(off < 1, `${name} is ${off.toFixed(1)} px off with "${style}"`);
      }
    }
  },
};

async function run(url) {
  const browser = await playwright[options.browser].launch();
  const queue = Object.entries(tests);
  let failed = 0;
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, test] = next;
      const page = await openScene(browser, url);
      try {
        await test(page);
        assert.deepEqual(page.errors, []);
        console.log(`pass  ${name}`);
      } catch (error) {
        failed++;
        console.error(`FAIL  ${name}\n${error.message}`);
      }
      await page.close();
    }
  };
  try {
    // Each page runs the whole demo, so only two at a time.
    await Promise.all([worker(), worker()]);
  } finally {
    await browser.close();
  }
  console.log(`${Object.keys(tests).length - failed} of ${Object.keys(tests).length} passed in ${options.browser}`);
  return failed;
}

const failed = options.url ? await run(options.url) : await withPreview(4174, run);
process.exitCode = failed ? 1 : 0;
