# Migration guide

Breaking changes between Caper versions, newest first. Each entry says what changed and what to do.

## Next release

**The `useLayout` option is gone. Layout is always on.** `FlexContainer`, `UICanvas` and `Input` need it,
and the app template already turned it on.

- Delete `useLayout` from `caper.config.ts`. Until you do, the dev server and `tsc` point at the line. (`tsc` suggests
  `layout` instead. Ignore that.)
- A game that never used layout now downloads about 60 KB more (compressed).
- Two rows refreshed at the same moment now both measure their text. Before, the second one could stay squashed.
  If you added a delay or a second `updateLayout()` to work around that, remove it.

**A paused game stays paused when its tab comes back.** After `app.pause()`, hiding and showing the tab no
longer restarts sound and timers. `app.audio.paused` now says only whether the game paused the sound. It is no
longer `true` just because the tab is hidden.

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
