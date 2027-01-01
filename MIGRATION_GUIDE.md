# Migration guide

Breaking changes between Caper versions, newest first. Each entry says what changed and what to do.

## 0.9.0

**A misspelled option in `add.*` and `make.*` is a type error.** `this.add.sprite({ assset: 'hero' })` compiled and did
nothing. Now TypeScript stops it and suggests the right name. This check does not change a running game. The options that
work now, listed below, can.

- Your own field on an object: set it after you create the object.
- `cacheAsTexture` and `setMask` are methods: call them on the object.
- These never did anything, so remove them: `autoResize`, `autoUpdate` and `priority` on `flexContainer` and `uiCanvas`,
  `defaultAnimation` on `animatedSprite` (use `animation`), `paused` on `spine` (`spineAnimation` has it), and
  `resolution` on `bitmapText`.
- `onLoop`, `onComplete` and `onFrameChange` on `animatedSprite` were replaced by Caper when you added the sprite. Connect
  to `onAnimationLoop`, `onAnimationComplete` and `onAnimationFrameChange`.
- `anchor` on `spine` and `spineAnimation` threw. Use `pivot`.

**Options that were ignored now work:** `autoLayoutChildren` on `add.uiCanvas`, `anchor` on `add.animatedSprite`,
`textureStyle` on `add.text` and `add.htmlText`, a number or an array as `tilePosition` and `tileScale`, `style.fill` on an
`Input` after its error is gone, and `fontName` for captions. `add.sprite({ texture })` no longer logs a missing asset.

**Captions no longer look for a font file.** They always showed Arial, because `fontName` was ignored and the build put
the font in the wrong folder. Arial is now the documented default. The font that came with Caper is gone: it had no
apostrophe, no dash and only French accents. For your own font set both `fontFile` and `fontName`.

**The `useLayout` option is gone. Layout is always on.** `FlexContainer`, `UICanvas` and `Input` need it,
and the app template already turned it on.

- Delete `useLayout` from `caper.config.ts`. Until you do, the dev server, `vite build` and `tsc` point at the line.
- A game that never used layout now downloads about 60 KB more (compressed).
- Two rows refreshed at the same moment now both measure their text. Before, the second one could stay squashed.
  If you added a delay or a second `updateLayout()` to work around that, remove it.

**`caper.config.ts` is now checked, and a mistake fails the build.** A typo, a wrong value, an unknown scene or plugin
id, or a wrong plugin option shows up in the dev server and stops `vite build`. Both name the line.

- `id` is now required in `defineConfig`, and a bare `export default { ... }` must be wrapped in `defineConfig({ ... })`.
- Plugin options are typed from the plugin's `initialize`, where they used to accept anything.
- `scenes`, `sceneImportList`, `scenesLocation` and `container` never did anything here, and are now marked deprecated.
- Only this one file is checked, not the rest of the app. To let a line through, put `// @ts-expect-error` above it.
- The check needs a `tsconfig.json` next to the config. Without one it is skipped.

**Every control now has a real button in the page, for screen readers and the Tab key.** The buttons are invisible and
ignore the mouse. Tested with TalkBack on an Android emulator. Not yet tested with VoiceOver on a real iPhone. They cover each `Button`, each `Input`, each object made with `Focusable`, and each other object with
`accessible = true`.

- Delete `usePixiAccessibility` from `focus` in `caper.config.ts`. To turn the page buttons off, set
  `accessibility: false`.
- `Button`, `Input` and `Focusable` objects now start with `accessible = true`, so you no longer have to add them to
  `app.focus`. Set `accessible: false` on one that is only a picture.
- A panel that waits outside the screen needs `visible = false`, or Tab finds its buttons.
- Controls no longer start with the name "Focusable" and the hint "Press enter to focus". A control with visible text is
  named after it. Give the others an `accessibleTitle`. In dev, Caper warns about the ones you missed.
- Tab now leaves the game after the last control, as on any web page. It used to go round. A game that handles Tab
  itself, and calls `preventDefault`, sees no change.
- Enter and Space on a focused control no longer reach your own `keydown` listeners. Before, one press could do two
  things.
- A control in a focus layer is only listed while that layer is the current one. When you take it out of the layer it is
  listed again, so hide a closed menu with `visible = false`.
- A focus layer does not hide the controls that are in no layer. Behind a menu of your own that is not a popup, set
  `accessibleChildren = false` on the container of the game.

**Caper's build warnings and errors now print.** They were silenced by mistake. If a build shows a new `[caper]` or
`Caper asset types` line, the problem was already there.

**A paused game stays paused when its tab comes back.** After `app.pause()`, hiding and showing the tab no
longer restarts sound and timers. `app.audio.paused` now says only whether the game paused the sound. It is no
longer `true` just because the tab is hidden.

**Particles only send what you say will move.** Caper used to send every particle's color, size, rotation and
texture to the graphics card on each frame. Now only the position goes out every frame, which makes a big
`ParticleContainer` 3 to 4 times cheaper.

- If your particles change color, size, rotation or texture while they fly, name it when you create the container:
  `dynamicProperties: { color: true, vertex: true, rotation: true, uvs: true }` (`color` is tint and alpha, `vertex`
  is size, `uvs` is texture; list only the ones you use).
- For a one-off change, call `particles.update()` afterwards, with no argument.

**`hud.add.*` on a `UICanvas` no longer compiles.** It always threw at runtime. Use `hud.addElement(child, { align })`,
with `hud.make.*` to build the child.

**Destroying an object stops its own animations, and only those.**

- Anything started with `animate`, `shake`, `pulse` or `bob` on it is stopped. Before, GSAP kept moving the destroyed
  object and threw an error on every frame. Code that waits for such a tween goes on, and its `onComplete` is not called.
- Before, destroying any plain object also stopped every animation in the game that was registered with `addAnimation`.
  If you started some again to work around that, remove it.

**New, all optional:**

- `this.add.scrollBox({ width, height })` is a list that scrolls by drag, wheel and keyboard. Put its children on
  `box.content`.
- Buttons take `text: 'Play'` and `action: 'play'`, short for `textLabel` and `actions.click`. (`label` is still the debug name.)
- `app.motion.reduced` turns off the shake, pulse and bob effects, and the shake of klipp's camera. It is off by default.
  Set it from your settings screen, or use `motion: { reduced: 'system' }` in the config to follow the player's device.
  `{ always: true }` on a call keeps that one.

**A new game made with pnpm passes its type check.** The shared tsconfig named `vite-plugin-pwa`, which pnpm hides from
the game. Its types now come with `@caperjs/core/client`.

**New commands, nothing to change.** `npx caper check` after an edit and `npx caper verify` before you call work done.
`npx caper` alone lists every command, and `caper doctor --json` prints only JSON.
`npx caper agent init --hooks` makes Claude Code, Codex, Cursor and Antigravity run them on their own.

## 0.8.0

**`pixi.js` peer dependency is now `8.23.0`** (was `8.22.0`). Caper pins Pixi exactly.

- Update your app: `pnpm add pixi.js@8.23.0` alongside the Caper update.
- Upstream behavior change in Pixi 8.23.0: an interactive ancestor now receives each global pointer,
  mouse or touch move (`globalpointermove`, `globalmousemove`, `globaltouchmove`) **once**, not twice.
  If you counted or throttled those events around the double fire, remove that workaround.
- This is the minimum Pixi version for `@pixi/3d`, which the new experimental `@caperjs/plugin-3d` builds on.

**`UICanvas` applies `padding` and the safe area on its first layout.** Before, a `padding` passed to
`uiCanvas({ padding })` only took effect after the first window resize. If you added manual offsets to
make up for that, remove them.

## From dill-pixel

Caper is a fork of [dill-pixel](https://github.com/relishinc/dill-pixel). The main differences:

- **Package scope.** The framework is `@caperjs/core`; first-party plugins are `@caperjs/plugin-*`
  (and `@caperjs/solid`).
- **One plugin contract.** Storage adapters are no longer a separate type. Anything that was a storage
  adapter (for example Firebase) is a regular plugin listed in `plugins: [...]`.
- **Dropped plugins.** `physics-matter`, `physics-snap` and `springroll` are gone. Crunch is the
  first-party physics plugin.
- **Build tooling is a Vite preset.** An app's `vite.config.ts` is `plugins: [caper()]` from
  `@caperjs/core/vite`, and it runs plain `vite` / `vite build`.
- **No `src/index.ts` needed.** The preset injects the runtime entry into `index.html`.
- **Pixi v8 only**, pinned to an exact version.
