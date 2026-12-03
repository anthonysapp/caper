# Build: Vite Preset & Asset Pipeline
> Part of the Caper core wiki. Index: [Home](Home.md)

## Purpose

`packages/core/build/` is Caper's entire build-time surface. It is published as the
`@caperjs/core/vite` subpath export (`packages/core/package.json:31`) and is plain
`.mjs` — never compiled, never bundled, imported directly by an app's
`vite.config.ts`.

The module is deep in the sense that matters here: an app author writes
`plugins: [caper()]` and gets sixteen Vite plugins, an AssetPack run, two generated
`.d.ts` files, five virtual modules, an auto-injected HTML entry, and an optional
service worker. Caper contributes **only** through Vite's own mechanisms, so plugin
ordering, config merging and precedence are Vite's rules rather than Caper's
(`packages/core/build/index.mjs:9`).

Three seams organise the folder. **`index.mjs` + `defaults.mjs`** are the
composition root and the Vite config Caper contributes as *defaults*, never
overrides. **`internal/`** holds pure-ish helpers with no Vite plugin objects in
them — source parsing, filesystem discovery, path constants, schema, validation —
and must never import from `plugins/` (`internal/manifest.mjs:5` records why: that
dependency once ran backwards and hid a missing import until a real production build
failed). **`plugins/`** holds the Vite adapters, each thin: capture `config.root` in
`configResolved`, delegate to `internal/`.

## Consumer interface

Everything an app author must know.

**The preset.** `caper(options?)` returns a `PluginOption[]`
(`packages/core/build/index.mjs:109`).

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import { caper } from '@caperjs/core/vite';
export default defineConfig({ plugins: [caper()] });
```

Then plain `vite` / `vite build`. There is no `caper build` command.

**`caper()` options** (`packages/core/build/index.mjs:89`):

| Option | Meaning |
| --- | --- |
| `assets` | AssetPack pixi-pipes overrides, deep-merged over Caper's defaults. |
| `assets: false` | Drops the whole asset pipeline: no AssetPack run, no `caper-assets.d.ts`, no png prune. |
| `assets.manifestUrl` | Manifest filename, default `assets.json`. Threaded into the manifest pipe too (`assetpack.mjs:177`). |
| `assets.pngFallback` | `true` keeps the png twins a production build otherwise prunes. |
| `pwa` | `vite-plugin-pwa` options merged over Caper's PWA defaults. Absent means no service worker. Two sub-keys are Caper's own, stripped before the plugin sees them: `autoRegister` (default `true`) and `update` — `'prompt'` (default, DOM banner), `'auto'` (reload immediately), `'manual'` (no UI; the game listens to `app.onPwaUpdateAvailable`). The web manifest's `orientation` defaults to `caper.config.ts`'s `orientation` (else `'any'`); `pwa.manifest.orientation` still wins. |
| `solid` | `true` compiles `.tsx` with `@caperjs/solid`'s Solid JSX plugin. Absent or `false` imports nothing. An object forwards `include` (default `['**/*.tsx']`). See [Solid JSX](#solid-jsx). |

**`caper.config.ts`** is the app's runtime config, validated by a Zod schema
(`internal/schema.mjs:20` — `.loose()` at the top level, so unknown keys pass, but
known keys are typed). It is read **three different ways** and each matters:
AST-parsed at `caper()` construction time for boolean build flags
(`internal/buildFlags.mjs:12`: `useWasm`, plus the `orientation` lock, read from
`orientation: 'portrait'` or `orientation: { lock: 'portrait', ... }`, which becomes
the PWA manifest's default `orientation`; the native CLI reads the same key through
`readConfigOrientation`); AST-parsed on every dts
regeneration to find `defineConfig` / `defineData` / `defineBreakpoints` / `actions`
/ `contexts` / the `application` class (`plugins/caperConfig.mjs:142`); and actually
*evaluated* via `server.ssrLoadModule` in dev only (`caperConfig.mjs:62`, see
[The SSR stub](#the-ssr-stub)).

**Client types.** Apps add `"@caperjs/core/client"` to their tsconfig `types` array.
That file (`packages/core/client.d.ts`) is three lines: `declare module
'caper-runtime'` plus the ambient `__CAPER_APP_NAME` / `__CAPER_APP_VERSION`
globals.

**Build defines** come from `readAppIdentity()` (`build/defaults.mjs:32`), which
prefers `npm_package_*` env vars and falls back to reading `package.json` — a bare
`vite build` from a shell sets no `npm_package_*`, and used to bake `undefined`
into the bundle.

**Environment variables.** `SW_DEV=true` enables the service worker in dev
(`plugins/pwa.mjs:150`; off by default because a SW serves stale assets in a project
whose assets rebuild on save). `SW_DESTROY=true` ships a self-destroying worker
(`pwa.mjs:146`). `NODE_ENV` is a **fallback only** for production-ness
(`assetpack.mjs:144`) — Vite's `resolvedConfig.isProduction` is the authority.

**Generated files**, both written into the app's `src/types/`: `caper-app.d.ts`
(scene/plugin/popup/entity/UI ids, class maps, locale keys, breakpoints, action
names, data schema — `caperConfig.mjs:306`) and `caper-assets.d.ts` (every bundle,
texture, frame, font, audio clip and JSON file as a literal type —
`assetTypes.mjs:155`). Both `declare module '@caperjs/core'` and augment
`AppTypeOverrides` / `AssetTypeOverrides`. They are build artefacts — regenerate
rather than edit.

### Solid JSX

`caper({ solid: true })` adds `vite-plugin-solid`, configured for Caper's
universal renderer (`generate: 'universal'`, `moduleName: '@caperjs/solid'`), so
an app can write display trees as JSX.

**The dependency arrow only points one way.** Core never depends on any Solid
package. The plugin itself is `@caperjs/solid/vite`
(`packages/plugin-solid/vite.mjs`), which the app gets by installing
`@caperjs/solid`; core only knows the specifier and imports it lazily when the
flag is on (`packages/core/build/plugins/solid.mjs:20`). Flag off means zero new
imports. Missing package means a thrown `[caper] solid: true requires
@caperjs/solid to be installed`.

**Resolution starts at the app root, not at core.** Under pnpm (and any other
non-hoisted layout) `@caperjs/solid` is not a sibling of `@caperjs/core`, so a
bare `import('@caperjs/solid/vite')` from inside the preset would miss even in an
app that has it installed. The loader builds a `createRequire` on the app root
(`process.cwd()`) instead. The entry is a **promise** in the plugin array — Vite
awaits and flattens those, so an app's config stays `plugins: [caper()]`.

**Scenes cannot be `.tsx`.** Discovery parses every scene with oxc in `lang: 'ts'`
mode (`build/internal/ast.mjs:38`) — no JSX — so a scene file containing JSX
throws before it is ever registered. The scene stays `.ts` and its `compose()`
returns a view function imported from a sibling `.tsx`.

**Three tsconfig settings are required** in the app: `"jsx": "preserve"`,
`"jsxFactory": "CaperJSX.h"`, and `"@caperjs/solid/jsx"` in `compilerOptions.types`.
`jsxFactory` is a type-lookup root only — `vite-plugin-solid` does the real
compile; the name exists because a transitive `@types/react` would otherwise
shadow the global `JSX` namespace, and `jsxImportSource` only works in `react-jsx`
mode. `caper doctor` checks all three whenever the app depends on `@caperjs/solid`.

## Pipeline anatomy

| File | Responsibility |
| --- | --- |
| `index.mjs` | Composition root. Assembles the plugin array in a fixed order; reads build flags at module load. |
| `defaults.mjs` | The Vite config Caper contributes, expressed as gap-filling defaults (`fillMissing`). Also `readAppIdentity()`. |
| `assetpack.mjs` | AssetPack pixi-pipes defaults, the deep merge for overrides, the `fontWeights` pipe, the `bitmapFontPassthrough` pipe (auto-detects `.fnt`/`.xml` bitmap fonts and ships them + their referenced texture pages byte-identical — no mipmap, no compression, no cache-bust rename — because pre-rasterized fonts carry exact pixel metrics), and the `vite-plugin-assetpack` adapter. |
| `internal/paths.mjs` | `SOURCE_DIRS`, `CAPER_CONFIG_FILE`, `APP_ENTRY_FILE`. One contract, two consumers (discovery + `optimizeDeps.entries`). |
| `internal/util.mjs` | Logger, `debounce`, `delay`, the two dts filenames, module-load `cwd`. |
| `internal/ast.mjs` | oxc-parser wrapper plus the extractors: exported constants (with `define*()` unwrapping), default-exported class, `defineConfig` object. |
| `internal/buildFlags.mjs` | Boolean flags read out of `caper.config.ts` before anything can execute it. |
| `internal/discovery.mjs` | Crawls `SOURCE_DIRS`, parses each `.ts`, returns descriptor records for scenes / local plugins / npm plugins / popups / entities / UI / locale keys. |
| `internal/manifest.mjs` | Reads AssetPack's `assets.json` and returns the bundle-name set. |
| `internal/schema.mjs` | Zod schema for `caper.config.ts`. |
| `internal/validate.mjs` | Cross-reference checks over discovery + config AST + manifest, plus `detectCycle`. All warnings, never errors. |
| `plugins/runtime.mjs` | The `caper-runtime` virtual module, and the `transformIndexHtml` hook that injects it. |
| `plugins/viewport.mjs` | Amends the app's `<meta name="viewport">` with `viewport-fit=cover`. |
| `plugins/lists.mjs` | Five virtual-module plugins: `virtual:caper-{scenes,plugins,popups,entities,uis}`. |
| `plugins/caperConfig.mjs` | `virtual:caper-config`, `caper-app.d.ts` generation, SSR validation, the dev watcher. |
| `plugins/assetTypes.mjs` | `caper-assets.d.ts` from the manifest; watches the manifest in dev. |
| `plugins/pruneFallbacks.mjs` | Deletes png twins from a production `dist`, rewriting the manifest to match. |
| `plugins/pwa.mjs` | PWA defaults, icon discovery, workbox strategy, and the runtime snippet appended to `caper-runtime`. |
| `plugins/devHelper.mjs` | Echoes an app's `caper:show-error` websocket message back as Vite's own `error` event. |

**Plugin order** is asserted verbatim in `build/assets.test.mjs:100`. It is not
incidental: `caper:defaults` first, then `caper:dedupe`, then runtime and viewport
(both `transformIndexHtml` `order: 'pre'`), then the five list plugins, then the
asset trio, then config, then dev-helper, then PWA.

**Dev-server start** (`vite`):

1. `caper()` runs while the app's `vite.config.ts` is still evaluating.
   `readCaperBuildFlags()` AST-parses `caper.config.ts` at module load
   (`index.mjs:30`) — Vite fixes a config's plugin list at creation, so
   `wasm()` has to be decided here or not at all.
2. `caper:defaults` `config()` returns only the keys the project left unset
   (`defaults.mjs:178`).
3. `configResolved` captures `config.root` / `config.publicDir` in every plugin.
   `caperPwaDefaultsPlugin` runs `order: 'pre'` so it can mutate the PWA options
   object *before* `vite-plugin-pwa` snapshots it (`plugins/pwa.mjs:181`).
4. `buildStart`: AssetPack starts in watch mode (`assetpack.mjs:246`);
   `assetTypesPlugin` waits 500ms for the manifest then writes `caper-assets.d.ts`;
   `caperConfigPlugin` discovers everything, validates, writes `caper-app.d.ts`.
5. `configureServer`: the config plugin watches `caper.config.ts` and five source
   dirs; the asset-types plugin watches the manifest; the dev-helper subscribes to
   `caper:show-error`.
6. Browser requests `/`. `transformIndexHtml` (`order: 'pre'`) injects
   `viewport-fit=cover` and `<script type="module">import("caper-runtime")</script>`.
7. `caper-runtime` loads, pulling the five virtual list modules and
   `virtual:caper-config` — each `load()` triggers a fresh discovery crawl.
8. `create(config)` boots the app; `src/main.ts`'s default export, if any, is
   awaited; `signalCaperReady(app)` fires.

**Production build** (`vite build`):

1–3 as above (no server, so `validateCaperConfig` is skipped entirely).
4. `buildStart`: AssetPack runs once to completion (`assetpack.mjs:256`);
   `caper-app.d.ts` and `caper-assets.d.ts` are written.
5. Rolldown bundles. `caper-globals` is external; GSAP gets its own chunk
   (`defaults.mjs:118`).
6. `buildEnd`: asset types regenerated from the final manifest.
7. `closeBundle`, `order: 'pre'`: `caper:prune-png-fallbacks` deletes png twins from
   `dist/assets` and rewrites `assets.json`. It must run before `vite-plugin-pwa`,
   which globs `dist` to build its precache list (`plugins/pruneFallbacks.mjs:118`).

## Discovery & virtual modules

**How things are found.** `internal/discovery.mjs` walks the directories in
`SOURCE_DIRS` (`internal/paths.mjs:13`) and **parses** each `.ts` file rather than
importing it. The reason is the same one behind the SSR stub: importing a project
module pulls in `@caperjs/core`, whose `@pixi/sound` and GSAP dependencies run
browser-only top-level side effects that throw under Node
(`internal/ast.mjs:7`).

A file qualifies when it has a **default-exported class**
(`internal/ast.mjs:219`, three accepted forms). Metadata comes from
`findExportedConstants` (`internal/ast.mjs:122`), which reads exported consts and
then *flattens* any value produced by a `define*()` helper onto the top level. The
flattening rule keys on **what the export is** — a call to one of
`DEFINE_HELPER_NAMES` (`internal/ast.mjs:120`) — not what it is named. The previous
version matched a hardcoded list of export names, so `defineUI` was silently ignored
and every UI element registered under its class name (`internal/ast.test.mjs:20`).
File-level exports win over the wrapper; earlier wrappers win over later ones.

Per-kind behaviour:

| Kind | Directory | Emit default | Extra rule |
| --- | --- | --- | --- |
| Scene | `src/scenes` | dynamic | Carries `assets`, `plugins`, `debug*`, `autoUnloadAssets` through to the list. |
| Local plugin | `src/plugins` | dynamic | Requires an actual `definePlugin()` wrapper in the file (`discovery.mjs:145`), not just a default class. Carries `requires` and `phase` through to the list. |
| npm plugin | `package.json` deps | dynamic always | Any `@caperjs/plugin-*` dependency; id is the suffix (`discovery.mjs:219`). `requires` and `phase` come from the `caper` field of the installed package's own `package.json` (found by walking up `node_modules` from the project root); the plugin module is never imported at build time. Packages with a `types` field also feed `pluginTypeImports` for `caper-app.d.ts`. |
| Popup | `src/popups` | dynamic | `show()` is async, so code-splitting is free. |
| Entity | `src/entities` | **static** | `this.add.entity(id, props)` must construct synchronously. |
| UI | `src/ui` | **static** | Same reason. |
| Locale | `src/locales` | n/a | Reference file is `en.ts` or first alphabetically; leaves flattened to dot-paths. |

`dynamic: false` on any of the first six flips the emit mode. A dynamic entry is
represented by a sentinel object with `isFunction: true` and a `toString()` that
renders `() => import('…')` (`discovery.mjs:91`) — the list generators branch on
that flag.

**The virtual modules.** `plugins/lists.mjs` turns descriptors into source.
`createClassListPlugin` (`lists.mjs:21`) is the shared factory; scenes and plugins
have their own generators because their record shapes differ. Each plugin resolves
`virtual:caper-x` to `\0virtual:caper-x` and regenerates on every `load()` — there
is no cache, so a discovery result is never stale, at the cost of re-crawling.

`caper-runtime` (`plugins/runtime.mjs:52`) is the seam between build and runtime. It
imports all five lists, installs the `Caper` global, sets `Caper.__dev` from
`import.meta.env.DEV` (real here because this module is transformed in the
*consumer's* Vite context — inside the pre-built framework lib it has already been
compiled away), then bootstraps from `virtual:caper-config`. `transformIndexHtml`
injects it only when the HTML does not already mention `caper-runtime` or a legacy
`src/index.(ts|js)` script (`runtime.mjs:28`), so existing apps keep working.

**Generated `caper-app.d.ts`.** Beyond the id unions, it emits `{ id: typeof
import('@/…').default }` class maps for scenes/popups/entities/UI
(`caperConfig.mjs:253`) using the `@/` alias, so `ConstructorParameters<>` and
`InstanceType<>` at framework call sites derive real prop types without any AST
type extraction. It lives inside the app so the app's tsconfig `paths` applies.
`pluginTypeImports()` (`caperConfig.mjs`) also appends one `import type {} from
'@caperjs/plugin-x'` line per npm plugin that discovery finds in `package.json`, is listed in
the config `plugins` AST (string or tuple), and is installed with a `package.json` `types` entry
(`discovery.mjs`). That loads each plugin's `FactoryMethodOverrides` augmentation (e.g.
`this.add.view3d`) with no scene import. Listed but not installed plugins get no line; apps with
none of these get a byte-identical file.

**HMR behaviour.** `configureServer` (`caperConfig.mjs:439`) watches
`caper.config.ts` plus `src/{scenes,plugins,popups,entities,ui,locales}`, so editing
a UI file regenerates `caper-app.d.ts` the same as any other discovered kind.
Any add/change/unlink of a watched path first invalidates the five list virtual modules
(`virtual:caper-scenes`, `-plugins`, `-popups`, `-entities`, `-uis`; `invalidateListModules`
in `caperConfig.mjs`), then regenerates the dts, re-runs validation, and sends a
**`full-reload`**, not an HMR update. The invalidation is what makes a file added, removed or
re-declared while the server runs show up without a restart: the lists are built from the
file system, so Vite cannot tell on its own that they went stale. The asset-types
plugin does the same on manifest change (`assetTypes.mjs:392`), and AssetPack's
watcher sends one per completed rebuild batch (`assetpack.mjs:252`), because Vite
does not reload for changes under `publicDir`.

## The SSR stub

**Why it exists.** `validateCaperConfig` (`plugins/caperConfig.mjs:26`) is the one
place that *executes* the app's config rather than parsing it, via
`server.ssrLoadModule` — that way the project's TypeScript and path aliases resolve
exactly as they do for the app itself.

But `caper.config.ts` imports `@caperjs/core`, whose built entry
(`lib/caper.mjs` → `lib/registries-*.js`) bundles `@pixi/sound` and GSAP. Both run
**browser-only top-level side effects** during module init, so the load throws under
Vite SSR (Node, no DOM) and aborts — silently, since the `catch` returns `false`
without reporting.

**How it works** (`caperConfig.mjs:47`):

1. Record whether `document` / `window` already exist on `globalThis`.
2. Install a stub **only for whichever is missing** — never overwrite a real DOM
   (jsdom, happy-dom, a future Vite DOM environment). `document.createElement()`
   returns `{ canPlayType: () => '', style: {} }`: `canPlayType` satisfies
   `@pixi/sound`'s `utils/supported.mjs` format probe, `style` satisfies GSAP
   CSSPlugin's `'transform' in tempDiv.style` check (any object works — contents are
   never read). `addEventListener` / `removeEventListener` are no-ops.
   `globalThis.window = globalThis`, because `@pixi/sound`'s `WebAudioContext` /
   `SoundLibrary` singletons read `window` at module top level.
3. `await server.ssrLoadModule(configPath)`, then `finally`: delete whichever
   globals this call installed.

**How to extend it.** When a new dependency adds a browser-only top-level side
effect, the symptom is dev-mode config validation quietly not happening —
`caper.config.ts` schema errors stop appearing in the overlay while everything else
works. Reproduce it directly rather than guessing, with
`node -e "import('.../node_modules/@caperjs/core/lib/caper.mjs')"`, read the thrown
`ReferenceError`, and add the narrowest possible property to the stub object at
`caperConfig.mjs:50`. Keep it minimal — the stub is a lie, and a richer lie is a
worse one. This constraint is also recorded in the repo `CLAUDE.md`, and it is why
`internal/ast.mjs` exists at all: build flags and discovery parse source instead of
importing it, so they never need the stub.

## Asset pipeline

**AssetPack integration** (`build/assetpack.mjs`). `assetpackPlugin` is a thin
adapter: `configResolved` derives the output path from Vite's `publicDir`,
`buildStart` either starts `AssetPack.watch()` (serve) or `AssetPack.run()` (build),
`buildEnd` stops the watcher.

Gotcha: dev and production build **separate AssetPack caches but share one output
folder** (Vite's `publicDir`) — a cache hit only means "my inputs are unchanged," not
"the folder still matches my last output." Without help, switching modes (e.g. `vite`
then `vite build`) leaves the shared folder holding the *other* mode's files while the
manifest still lists the current mode's (hashed vs. unhashed) names — every asset
request misses, silently, exit code 0. `internal/outputMarker.mjs` fixes this: a small
marker file inside AssetPack's cache folder (`.assetpack/caper-output-mode.json`, not
the output folder) records which mode last wrote the shared folder; `assetpackPlugin`
checks it before each `AssetPack.run()`/`watch()` and forces a cache-less rebuild
(`{ cache: false }`) whenever the mode changed, or the marker's missing, or the output
folder's empty.

The interesting part is `resolvePixiPipesConfig` (`assetpack.mjs:156`), the only
place the merge is observable. Caper's defaults encode four deliberate departures
from AssetPack's: **retina-first resolutions** `{ high: 2, default: 1, low: 0.5 }`
(raw art is authored at 2x); **quality-first webp** (`quality: 92, alphaQuality: 100,
smartSubsample`, because the upstream default rings on anti-aliased UI edges);
**both audio outputs re-encoded** to the same 128kbps target (AssetPack *copies* the
mp3 while re-encoding the ogg to 32kbps mono — and pixi's resolver prefers ogg, so
desktop played the worst copy of a file the project also shipped at ten times the
size, `assetpack.mjs:62`); and the **`fontWeights` pipe**, inserted before the
webfont pipe to convert a `{weight=bold}` filename tag into the `weights: string[]`
array `loadWebFont` expects (`assetpack.mjs:19`).

**AVIF (opt-in).** `caper({ assets: { compression: { avif: true } } })` adds an
`.avif` next to every `.webp`. Pixi checks AVIF support at start and loads AVIF
first, so devices without it get the same WebP as today; no runtime change is needed.
`true` resolves to Caper's tuned settings (`tunedAvif`: quality 75, chroma 4:4:4,
because AssetPack's stock quality 50 smears crisp UI edges); an object such as
`{ quality: 60 }` is passed through as given. Costs: longer image builds, and a
bigger `dist` because both formats ship. The type generator, the PNG prune and the
PWA globs all handle `.avif`. Experimental, off by default until phone load time is
measured.

Three compression rules worth knowing: the **png fallback is lossless** (`palette: false`
is explicit, because sharp drops to a 256-colour palette whenever `quality` or `effort`
is set; a game that wants a palette png sets `palette: true`); **`compression: false`
removes the compress pipes** outright, so images ship untouched (AssetPack's own merge
would put its stock settings back); and **`compression.etc` throws**, because PixiJS
cannot load the `.etc.ktx` files AssetPack writes for it.

Merge semantics: deep for plain objects, replace for arrays and scalars, and
`resolutions` is in `REPLACE_WHOLE` (`assetpack.mjs:116`) because it is a *set of
tiers* — merging `{ default: 1, low: 0.5 }` would put `high: 2` back and render 1x
art at half size. Dev overrides only the effort/CPU knobs, never quality, so dev
pixels match production (`assetpack.mjs:88`).

**Asset types** (`plugins/assetTypes.mjs`). Categorises every manifest asset by
extension and `data.tags`, emits flat unions (`AssetTextures`) and per-bundle maps
(`AssetTexturesIn<'menu'>`), and reads TPS `.json` files off disk for frame names
(`assetTypes.mjs:82`). A `models` category covers `.glb` / `.gltf`; when the manifest has at
least one, `caper-assets.d.ts` gains `AssetModels`, bundle maps, and `Model: AssetModels` in
`AssetTypeOverrides`. With no models the generated file is unchanged.

**PNG pruning** (`plugins/pruneFallbacks.mjs`). AssetPack emits every image twice and
lists webp first, so the png half is dead weight — 5.8MB of a 43MB build in one real
case. `planPngPrune` is pure (manifest in, delete-list out) and handles the two
formats that reference images *by name* rather than as manifest entries:
texture-packer `*.png.json` (`meta.image` plus `related_multi_packs`, which cycle and
need the `seen` set) and spine `*.png.atlas`. A png is only dropped when a non-png
`src` survives it, so a `{nc}`-tagged image is never deleted.

**PWA** (`plugins/pwa.mjs`). Three parts:

- `caperPwaPlugins()` — `vite-plugin-pwa` with Caper's defaults under the project's
  options, plus `caperPwaDefaultsPlugin` for the parts only knowable after
  `configResolved` (icons found in `publicDir`).
- The workbox strategy: **precache the shell, runtime-cache the art.** A game's
  `public/assets` is tens of megabytes; precaching it turns "install" into a full
  download, and workbox would skip anything over its 2MB default anyway. Crucially
  `assets.json` is `NetworkFirst` and ordered *ahead* of the `CacheFirst` rule
  (`pwa.mjs:106`) — a stale manifest points at hashed files an atomic deploy has
  already deleted, and every lookup 404s.
- `pwaRuntimeSnippet()` — appended to `caper-runtime`, installs `Caper.pwa` and (by
  default) registers the worker. This is why `injectRegister: false`: exactly one
  thing registers. The old arrangement added a `caper-pwa` rollup input that nothing
  imported, so registration never ran and the API was dead.

**`api` seams for the CLI.** Three plugins expose Vite's standard `api` field so
`caper types` (`cli/types.mjs`) can run the generators outside a server:
`vite-plugin-assetpack.api.runOnce()`, `vite-plugin-caper-config.api.generateTypes()`
and `vite-plugin-asset-types.api.generateTypes()`. The CLI reaches them through
`vite.resolveConfig(...)` on the app's own `vite.config` (which runs `configResolved`,
so the closures' `root`/`publicDir` are set). Keep hook behaviour and `api` behaviour
identical when touching these.

## Native (Tauri)

> The whole native story (CLI, runtime plugin, Android steps, gotchas) lives in
> [native-tauri.md](native-tauri.md). This section covers only what the Vite preset does.

**Detection.** The Tauri CLI runs an app's `vite` / `vite build` as a child
process and sets `TAURI_ENV_PLATFORM` (`windows|macos|linux|ios|android`,
always set under `tauri dev` / `tauri build`) and, for mobile dev on a device
only, `TAURI_DEV_HOST` (the LAN IP). `tauriDefaults(env = process.env)`
(`defaults.mjs`) returns `{}` when `TAURI_ENV_PLATFORM` is unset, otherwise:

```js
{
  clearScreen: false,
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  server: {
    open: false,
    strictPort: true,
    host: host || false, // host = TAURI_DEV_HOST
    ...(host ? { hmr: { protocol: 'ws', host, port: 1421 } } : {}),
    watch: { ignored: ['**/src-tauri/**'] },
  },
}
```

`caperDefaults` overlays this onto `caperDefaultValues` *before* the
`fillMissing` call, so it **overrides** caper's own browser-facing server
defaults (`open: true`, `host: true`) rather than merely filling their gaps —
Tauri owns the window chrome, so a browser tab popping open alongside it, or
the dev server refusing a LAN connection under `strictPort`, are both wrong.
**Project config still wins**: `fillMissing` runs on the overlaid result the
same as always, so a project's own `server.port`/`server.open` survive
untouched. `envPrefix` and `server.watch.ignored` are arrays, which
`fillMissing` always contributes (per its own array rule above) — vite then
concatenates them with whatever the project set, so `envPrefix` ends up a
correct superset rather than replacing a project's own prefixes. No
`build.target`/`minify`/`sourcemap` or native-flag `define` is set here —
Vite's own defaults already suit every Tauri webview, and native branching is
runtime-only (`isTauri`, below).

**PWA auto-skip.** Service workers cannot register on Tauri's
`tauri://localhost` origin, and the PWA defaults force `base: '/'`. When
`TAURI_ENV_PLATFORM` is set and the `pwa` option is present, `caperPluginList`
(`index.mjs`) drops the PWA plugin entirely — no `vite-plugin-pwa`, and no
`pwaRuntimeSnippet()` appended to `caper-runtime`, so no `virtual:pwa-register`
import ships — and logs one info line explaining why.

**Runtime flag.** `isTauri` (`src/utils/platform.ts`) is `true` when
`'__TAURI_INTERNALS__' in window`, guarded by `typeof window !== 'undefined'`
so it is safe to evaluate under the [SSR stub](#the-ssr-stub). Re-exported from
`@caperjs/core` the same way as `isTouch`/`isMobile`.

**Game-surface CSS.** `extras/css/fullscreen.css` disables browser gestures
that fight a native shell: `overscroll-behavior: none` on `html`/`body`,
`user-select`/`-webkit-touch-callout: none` on `#caper-game-container`, and
`touch-action: none` on its `canvas` — scoped to the game container rather
than `body` so an app's scrollable, selectable HTML chrome outside the
container (kitchen-sink's UI shell) still works normally.

## Invariants & gotchas

- **`internal/` never imports `plugins/`.** Convention only; the reverse is fine.
- **Every plugin threads `root`.** `process.cwd()` is only *usually* the project
  root; it differs under `vite --root elsewhere` or a monorepo invocation from a
  parent. `internal/discovery.mjs:6` documents this; `devServer.test.mjs:14` asserts
  it by deliberately *not* calling `process.chdir()`.
- **`readCaperBuildFlags()` is the exception** and cannot be fixed. It runs at
  `index.mjs:30` module load, resolving against module-level `cwd`
  (`buildFlags.mjs:12`), because Vite fixes the plugin list when the config object is
  created — no hook can add `wasm()` later. `useWasm` therefore ignores `--root`.
- **`caperDefaults` fills gaps, never overrides.** Vite deep-merges a plugin's
  returned partial *over* the existing config, so returning a value unconditionally
  would beat the project's own. Arrays are the deliberate exception — Vite
  concatenates them, which is what keeps `resolve.dedupe` containing pixi even when a
  project adds its own entries (`defaults.mjs:11`).
- **Deduping is load-bearing, twice.** `caper:dedupe` (`index.mjs:52`) covers
  `@caperjs/core` itself; `resolve.dedupe` in the defaults covers pixi/gsap/sound.
  Two copies split pixi's global registries and break every cross-boundary
  `instanceof`. Related: `@pixi/ui` is excluded from prebundling
  (`defaults.mjs:145`) because esbuild inlines its own pixi copy into the dep chunk.
- **`optimizeDeps.entries` is derived from `SOURCE_DIRS`**, so the dep scanner and
  the discovery crawl can never disagree. Without it the cold scan prebundles
  *nothing* — the runtime entry is injected at `transformIndexHtml` time, which the
  scanner never runs, and scenes arrive as dynamic imports it cannot follow.
- **All build-time validation is warnings.** `runBuildTimeValidation`
  (`internal/validate.mjs:13`) never fails a build; it `console.warn`s in yellow ANSI
  and posts only the *first* warning to the browser overlay.
- **`vite-plugin-static-copy` runs with `silent: true`** (`index.mjs:65`). Without
  it the plugin *throws* when its glob matches nothing, so any install layout that
  does not put Caper's source at exactly that path fails the build over an optional
  captions font.
- **Discovery matches `.ts` and `.tsx`** — the regex at `discovery.mjs:40` is
  `/\.tsx?$/`, in line with `optimizeDeps.entries`'s glob, so a `.tsx` scene is
  discovered like any other.
- **Static-import identifiers are suffixed with their index** (`lists.mjs:28`), so
  two entities named `Foo.ts` in different subdirectories emit `Foo_0` / `Foo_1`
  instead of colliding on a bare `import Foo from …`. Same for UI and for local
  plugins with `dynamic: false`.
- **Every dts regeneration is a full page reload**, including a one-character scene
  edit. There is no HMR path for discovered code.
- **`loadManifestBundleNames(root, manifestUrl)` takes both as arguments**
  (`internal/manifest.mjs:18`) and `internal/validate.mjs:26` passes the real
  `root`/`manifestUrl` through, so bundle-reference validation honours `--root`
  and a custom `assets.manifestUrl`.
- **`assetTypesPlugin` computes `ispPwaEnabled` in `configResolved`**
  (`plugins/assetTypes.mjs:402`), by which point Vite has flattened nested plugin
  arrays, so a `vite-plugin-pwa` entry is detected correctly; `env` is imported from
  `internal/util.mjs` so the `closeBundle` PWA branch has what it needs.
- **Test layers are stratified.** `isolatedImports.test.mjs` imports each module in a
  fresh child process (cycles, TDZ); `devServer.test.mjs` boots a real Vite server
  against `test/fixtures/app` (serve-only plugins); `prodBuild.test.mjs` runs a real
  build. The last exists because a missing import in `internal/validate.mjs` passed
  both other layers.

## Recipes

### Add a build plugin

1. Write it in `plugins/`, exporting a factory. Capture `config.root` /
   `config.publicDir` in `configResolved` — never read `process.cwd()`.
2. Delegate real work to a pure function in `internal/` so it is testable without a
   Vite server, the way `planPngPrune` and `withViewportFitCover` are.
3. Add it to `caperPluginList` in `index.mjs` at the position its hook ordering
   demands, then update the verbatim order assertion in `assets.test.mjs:100`.
4. If it only runs in `serve`, add a case to `devServer.test.mjs`; if only in
   `build`, to `prodBuild.test.mjs`.

### Add a new discovered kind

Say `src/systems`, ids typed as `AppSystems`:

1. Add `systems: 'src/systems'` to `SOURCE_DIRS` (`internal/paths.mjs:13`). This
   alone extends `optimizeDeps.entries`.
2. Add a `defineSystem` identity helper in `src/utils/define.ts` **and** its name to
   `DEFINE_HELPER_NAMES` (`internal/ast.mjs:120`), or the wrapper's `id` will not
   flatten.
3. Add `discoverSystems()` to `internal/discovery.mjs` — for a plain class-file kind
   this is one call to `discoverLocalClassFiles({ dir, kind, server, root,
   defaultDynamic })`. Choose `defaultDynamic: false` if the factory must construct
   synchronously.
4. Add `systemListPlugin()` in `plugins/lists.mjs` via `createClassListPlugin`, and
   register it in `index.mjs`.
5. Import the new virtual module in the `caper-runtime` snippet
   (`plugins/runtime.mjs:54`) and hang the list off `Caper`.
6. In `plugins/caperConfig.mjs`: call the discoverer, build the id union and the
   class map, add both to the `AppTypeOverrides` block — and add the directory to
   both the watcher list and `handleFileChange` (`caperConfig.mjs:443`).
7. Add duplicate-id checking in `internal/validate.mjs:96`.
8. Extend the fixture at `packages/core/test/fixtures/app` and assert the virtual
   module in `devServer.test.mjs`.

### Debug config-load failures

Symptoms and where to look:

- **Schema errors never appear in the overlay, but the app runs.** `ssrLoadModule`
  is throwing and being swallowed at `caperConfig.mjs:63` — almost always a new
  browser-only top-level side effect in a dependency, see
  [The SSR stub](#the-ssr-stub). Log inside that `catch` to see the real error.
- **`caper-app.d.ts` full of `/* … skipping augmentation. */`.** The AST parse
  failed. The comment says which case: empty file (a mid-save race), `ENOENT` (a
  delete/recreate save), or a real parse error. Only the last is a bug.
- **Ids resolve to the class name instead of the declared `id`.** The `define*()`
  wrapper is not being flattened — check the callee is in `DEFINE_HELPER_NAMES`.
- **A scene/entity is simply not found.** In order: is it under the exact
  `SOURCE_DIRS` path; does it have a *default-exported class*; is the file `.ts`
  or `.tsx`; for local plugins, is there a literal `definePlugin(` call.
- **Reproducing outside Vite.** Every module under `build/` is plain ESM with no
  Vite dependency at import time, so importing `internal/discovery.mjs` in bare Node
  and calling `discoverScenes(null, '/path/to/app')` is the fastest way to see what
  discovery actually returns.
