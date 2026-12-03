# Caper Kitchen Sink

The reference / integration-test app for [Caper](../../README.md). Exercises every plugin, every UI primitive, the asset pipeline, the scene manager, popups, entities, signals, and storage. If this runs end-to-end, the framework works.

## Development

```sh
pnpm install            # from the repo root
pnpm kitchen-sink:dev   # vite dev server, http://localhost:3000
```

## The shell

- Home (`src/scenes/Start.ts`): a shop front with the Caper label, three featured demos and "The shelf", a filterable grid in a `ScrollBox`. Routing is by URL hash (`#start`, `#<demo-id>`).
- Demo frame (`src/shell/`, `src/ui/front/`): a top bar, the demo canvas, and a Controls / Code / Uses panel (`DemoPanel`).
- Add a demo: write a scene in `src/scenes/<group>/` that extends `DemoScene` (`src/shell/DemoScene.ts`), add a row to `src/shell/catalog.ts`, describe its panel in `demo()`, then run `pnpm --filter caper-kitchen-sink thumbs` to shoot its thumbnail.
- Plain words in buttons and instructions; shop words only in titles.
- Smoke test: `node scripts/smoke.mjs` after a build.

## What's in here

- `src/scenes/` — every framework feature gets its own demo scene (UI, audio, physics, accessibility, animation, store, etc.)
- `src/plugins/` — local example plugins (e.g. `TestPlugin`) wired through discovery
- `src/popups/` — example popup with focus management + animations
- `src/entities/` — example entities used by the physics scenes
- `src/locales/` — i18n examples
- `caper.config.ts` — the canonical config: every plugin registered, default scene, asset bundles, actions, contexts, data schema

## Purpose

- Used to develop the framework — every architectural change in `packages/core` is verified here before commit
- Doubles as a reference implementation: copy patterns out of here to bootstrap your own Caper game

## 3D demo assets (`assets/models{m}/`)

AssetPack scans all of `./assets`, so attribution lives here rather than beside the `.glb` (a
`.md` in `assets/` would enter the manifest).

- **RobotExpressive** (`robot.glb`), by Tomás Laulhé (Quaternius), with modifications by Don McCurdy.
  **CC0 1.0**. Source: the three.js examples,
  <https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/RobotExpressive>. Unmodified file.
  Clips: `Idle`, `Walking`, `Running`, `Dance`, `Jump`, `Wave`, `ThumbsUp`, `Punch`, `Yes`, `No`, `Sitting`,
  `Standing`, `WalkJump`, `Death`.
