import { AssetPack, Logger } from '@assetpack/core';
import { pixiPipes } from '@assetpack/core/pixi';
import process from 'node:process';
import path from 'path';
import { outputModeKey, shouldBypassCache, writeMarker } from './internal/outputMarker.mjs';

const cwd = process.cwd();

/**
 * AssetPack pipe that reads a {weight=<value>} filename tag and converts
 * it into the `weights` array that PixiJS's loadWebFont expects.
 *
 * Usage: name the font file with both tags, e.g.
 *   SpaceGrotesk-Bold{family=SpaceGrotesk}{weight=bold}{wf}.ttf
 *
 * AssetPack extracts `weight` as a scalar; PixiJS needs `weights` as a
 * string[].  This pipe bridges the two.  Runs before the webfont pipe so
 * the metadata is in place before any transform.
 */
function fontWeights() {
  return {
    folder: false,
    name: 'font-weights',
    defaultOptions: null,
    tags: { weight: 'weight' },
    test(asset) {
      return asset.allMetaData[this.tags.weight] !== undefined;
    },
    async transform(asset) {
      const raw = asset.allMetaData[this.tags.weight];
      asset.metaData.weights = (Array.isArray(raw) ? raw : [raw]).map(String);
      return [asset];
    },
  };
}

/**
 * Pipes an exempted asset must not enter. AssetPack's `mergePipeOptions` reads
 * `asset.settings[pipe.name]` and treats `false` as "skip this pipe for this
 * asset" — the same per-asset switch the `assetSettings` config exposes, only
 * set programmatically here because the page names are inside the font file,
 * not in anything an app author could glob.
 *
 * `cache-buster` is the one that actually breaks production, and it is also the
 * one no tag can turn off (`cacheBuster().test` is `!asset.isFolder`, full
 * stop), which is why this uses settings rather than the `nomip`/`nc` tags.
 */
const BITMAP_FONT_SKIPPED_PIPES = ['mipmap', 'compress', 'cache-buster'];

/** Both text `.fnt` and XML bitmap fonts name their pages as `file="…png"`. */
const fontPagePattern = /file="([^"]+\.png)"/g;

const toPosix = (value) => value.replace(/\\/g, '/');
const dirOf = (value) => toPosix(value).replace(/\/[^/]*$/, '');
const baseOf = (value) => toPosix(value).replace(/^.*\//, '');

/**
 * AssetPack pipe that keeps pre-rasterized bitmap fonts out of the image
 * pipeline entirely — no resolution variants, no webp conversion, no
 * cache-bust rename — for the descriptor and every texture page it names.
 *
 * A `.fnt` hardcodes `page id=0 file="Syncopate.png"` and PixiJS fetches that
 * exact name relative to the descriptor's own URL; the manifest is never
 * consulted for it. So the moment assetpack hashes the page to
 * `Syncopate-MPx5Vw.webp`, the loader asks for a file that no longer exists,
 * gets vite's SPA fallback HTML back, and the app fails to boot. Resizing is
 * just as fatal in the other direction: the glyph rects in the descriptor are
 * exact pixel coordinates into that one image.
 *
 * Detection is automatic — no folder tagging asked of app authors. `start` runs
 * against the whole asset tree before any transform, which is the only point
 * where a font's descriptor can be read in time to exempt its siblings.
 */
export function bitmapFontPassthrough() {
  return {
    folder: false,
    name: 'bitmap-font-passthrough',
    defaultOptions: null,
    async start(rootAsset) {
      const files = new Map();
      const descriptors = [];

      const walk = (asset) => {
        if (!asset.isFolder) {
          files.set(toPosix(asset.path), asset);
          if (/\.(fnt|xml)$/i.test(asset.path)) descriptors.push(asset);
        }
        for (const child of asset.children ?? []) walk(child);
      };
      walk(rootAsset);

      const exempt = (asset) => {
        asset.settings = { ...asset.settings };
        for (const pipe of BITMAP_FONT_SKIPPED_PIPES) asset.settings[pipe] = false;
      };

      for (const descriptor of descriptors) {
        let text;
        try {
          // A deleted asset is still on the tree, and a binary .fnt decodes to
          // noise — either way the page match below simply finds nothing.
          text = descriptor.buffer.toString('utf8');
        } catch {
          continue;
        }

        const pages = [...text.matchAll(fontPagePattern)].map((match) => match[1]);
        // No page reference means it is not a bitmap font — an ordinary .xml
        // data file must keep its cache-bust hash.
        if (!pages.length) continue;

        exempt(descriptor);
        const directory = dirOf(descriptor.path);
        for (const page of pages) {
          const sibling = files.get(`${directory}/${baseOf(page)}`);
          if (sibling) exempt(sibling);
        }
      }
    },
  };
}

const defaultManifestUrl = 'assets.json';

const COMPRESS_PIPES = new Set(['compress', 'spine-atlas-compress', 'texture-packer-compress']);

const defaultPixiPipesConfig = {
  // Retina-first: raw art is authored at 2x native game pixels. AssetPack
  // treats the source as the largest resolution listed, so this emits @2x
  // plus downscaled 1x and 0.5x. Apps whose art is authored at 1x override
  // `resolutions` via `caper({ assets: { resolutions } })` (or tag individual
  // assets {fix}).
  resolutions: { high: 2, default: 1, low: 0.5 },
  // Quality-first compression: the upstream webp default (quality 80, lossy
  // alpha) rings on anti-aliased UI edges, and browsers load .webp over .png.
  // alphaQuality 100 makes the alpha channel lossless (kills edge halos);
  // quality 92 + smartSubsample tame RGB bleed. The png fallback is lossless:
  // `palette: false` is explicit because sharp switches to a 256-colour palette
  // whenever `quality` or `effort` is set (AssetPack's own default sets quality),
  // which bands gradients. A game that wants a palette png sets `palette: true`.
  // effort 6 only costs prod builds — dev rebuilds override the effort knobs below.
  compression: {
    jpg: true,
    png: { palette: false },
    webp: { quality: 92, alphaQuality: 100, smartSubsample: true, effort: 6 },
  },
  texturePacker: {
    nameStyle: 'relative',
    removeFileExtension: true,
    texturePacker: { nameStyle: 'relative', removeFileExtension: true },
  },
  // AssetPack's audio defaults are a trap: the mp3 output has
  // `recompress: false`, so an mp3 source is *copied* — a 320kbps master ships
  // untouched, cover art included — while the ogg twin is re-encoded down to
  // 32kbps mono. Since pixi's resolver prefers ogg, desktop ends up playing the
  // worst copy of a file the project also ships at ten times the size. Both
  // outputs get the same music-grade target instead, and `noVideo` drops the
  // embedded cover art ffmpeg would otherwise copy into every output.
  audio: {
    outputs: [
      {
        formats: ['.mp3'],
        recompress: true,
        options: { audioBitrate: 128, audioChannels: 2, audioFrequency: 44100, noVideo: true },
      },
      {
        formats: ['.ogg'],
        recompress: true,
        options: { audioBitrate: 128, audioChannels: 2, audioFrequency: 44100, noVideo: true },
      },
    ],
  },
  webfont: {},
  manifest: { trimExtensions: true, createShortcuts: true, output: defaultManifestUrl },
};

// What `compression: { avif: true }` means. AssetPack's stock AVIF is sharp at
// quality 50, which smears crisp UI edges; 75 holds them. Chroma is pinned to
// 4:4:4 (sharp's current default) so a sharp upgrade cannot quietly switch to
// 4:2:0, which bleeds colour around thin lines. An object value is the game's
// own choice and is passed through untouched.
const tunedAvif = { quality: 75, chromaSubsampling: '4:4:4' };

// Effort/CPU knobs only — quality options are untouched, so dev output pixels
// match production; dev rebuilds just spend less time squeezing bytes.
const devCompressionEffort = {
  png: { compressionLevel: 1 },
  webp: { effort: 0 },
  avif: { effort: 0 },
};

function devCompression(compression) {
  if (!compression) return compression;
  const result = { ...compression };
  for (const [format, effort] of Object.entries(devCompressionEffort)) {
    const current = result[format];
    // An absent format stays absent: AVIF is opt-in, so dev must not switch it on.
    if (current === false || current === undefined) continue;
    result[format] = { ...(current === true ? {} : current), ...effort };
  }
  return result;
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Keys whose value is one whole decision rather than a bag of options, so an
 * override replaces it outright instead of merging into it.
 *
 * `resolutions` is the important one, and AssetPack's own `pixiPipes()` makes the
 * same exception ("don't merge the resolutions, just overwrite them"): the object
 * is a *set of tiers*, so merging `{ default: 1, low: 0.5 }` into caper's
 * retina-first default would silently put `high: 2` back and render 1x art at
 * half size.
 */
const REPLACE_WHOLE = new Set(['resolutions']);

/**
 * Deep-merge `overrides` over `base`: plain objects recurse, everything else
 * (arrays, scalars, `false`) replaces. Deep so that overriding one knob keeps
 * its siblings — `{ compression: { png: false } }` must not silently discard
 * caper's webp settings. Arrays replace rather than merge because the arrays
 * here are whole specifications (an audio `outputs` list), not sets to extend.
 */
function deepMerge(base, overrides) {
  if (!isPlainObject(overrides)) return overrides === undefined ? base : overrides;
  const out = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    const mergeable = isPlainObject(value) && isPlainObject(base?.[key]) && !REPLACE_WHOLE.has(key);
    out[key] = mergeable ? deepMerge(base[key], value) : value;
  }
  return out;
}

/**
 * Whether this is a production build.
 *
 * Vite is the authority here, not `process.env.NODE_ENV`: nothing guarantees
 * vite sets that variable, and depending on it silently shipped a kitchen-sink
 * build with no cache-busting hashes and dev-effort compression. Callers pass
 * `resolvedConfig.isProduction` from `configResolved`; the NODE_ENV read is only
 * a fallback for direct callers outside a vite build.
 */
function resolveIsProduction(isProduction) {
  return isProduction ?? process.env.NODE_ENV === 'production';
}

/**
 * Caper's pixi-pipes defaults with a project's overrides merged in, plus the two
 * environment-dependent adjustments: cache-busting in production, and cheaper
 * compression effort in dev.
 *
 * Exported for tests — the merged pipes themselves are opaque, so this plain
 * object is the only place the merge is observable.
 */
export function resolvePixiPipesConfig(overrides = {}, { cacheBust, isProduction } = {}) {
  const config = deepMerge(defaultPixiPipesConfig, overrides);
  const production = resolveIsProduction(isProduction);

  // AssetPack writes `.etc.ktx`, which pixi's resolver never picks (it knows
  // `etc2`), and writes nothing at all unless astc, bc7 or basis is also on.
  if (config.compression?.etc) {
    throw new Error(
      '[caper] assets.compression.etc is not supported: PixiJS cannot load the files AssetPack writes for it. Remove the option.',
    );
  }

  if (config.compression?.avif === true) {
    config.compression = { ...config.compression, avif: { ...tunedAvif } };
  }

  if (cacheBust !== undefined) {
    config.cacheBust = cacheBust;
  }
  if (config.cacheBust === undefined) {
    config.cacheBust = production;
  }
  if (!production) {
    config.compression = devCompression(config.compression);
  }
  return config;
}

export const assetpackConfig = (manifestUrl = defaultManifestUrl, pixiPipesConfig = {}, env = {}) => {
  const resolved = resolvePixiPipesConfig(pixiPipesConfig, env);

  // A custom manifest filename has to reach the manifest pipe too, or the file
  // gets written as assets.json while everything else looks for the new name.
  if (!pixiPipesConfig?.manifest?.output) {
    resolved.manifest = { ...resolved.manifest, output: manifestUrl };
  }

  let pipes = pixiPipes({ ...resolved });

  // `pixiPipes` merges our config over its own defaults and loses a `false`, so
  // `compression: false` would run the compress pipes with AssetPack's stock
  // settings. Off means off: take them out.
  if (resolved.compression === false) {
    pipes = pipes.filter((pipe) => !COMPRESS_PIPES.has(pipe.name));
  }

  // Insert fontWeights before the webfont pipe so that the {weight} tag
  // is converted to a weights[] array before webfont processes the asset.
  const wfIdx = pipes.findIndex((p) => p.name === 'webfont');
  pipes.splice(wfIdx >= 0 ? wfIdx : 0, 0, fontWeights());

  // Position is irrelevant — this one only has a `start` hook, and AssetPack
  // runs every pipe's `start` before the first asset is transformed.
  pipes.unshift(bitmapFontPassthrough());

  return {
    manifestUrl,
    entry: './assets',
    logLevel: 'info',
    pipes,
  };
};

export default assetpackConfig;

export function assetpackPlugin(manifestUrl = defaultManifestUrl, pixiPipesConfig = {}) {
  let mode;
  let ap;
  let apConfig;
  let isBuilding = false;
  let server;

  let isProduction;

  async function getConfig() {
    if (!apConfig) {
      apConfig = assetpackConfig(manifestUrl, pixiPipesConfig, { isProduction });
    }
  }

  // AssetPack caches by config hash, and dev/production get separate cache
  // files but share one output folder (vite's publicDir). A cache hit only
  // means "my inputs are unchanged" -- it says nothing about whether the
  // other mode overwrote the shared folder since. The marker records which
  // mode last wrote the folder, so a mode switch forces a cache-less run
  // instead of silently leaving the folder out of sync with the manifest.
  function markerPath() {
    return path.join(apConfig.cacheLocation || '.assetpack', 'caper-output-mode.json');
  }

  function prepareRun() {
    const key = outputModeKey({ isProduction, pixiPipesConfig, manifestUrl });
    const bypass = shouldBypassCache({ markerPath: markerPath(), outputDir: apConfig.output, key });
    if (bypass) {
      Logger.info(
        'Caper assetpack plugin:: output folder was not last written by this mode, rebuilding assets without cache',
      );
    }
    return { config: bypass ? { ...apConfig, cache: false } : apConfig, key };
  }

  function markRun(key) {
    writeMarker({ markerPath: markerPath(), key, outputDir: apConfig.output });
  }

  return {
    name: 'vite-plugin-assetpack',
    api: {
      runOnce: async () => {
        await getConfig();
        const { config, key } = prepareRun();
        await new AssetPack(config).run();
        markRun(key);
      },
    },
    async configResolved(resolvedConfig) {
      mode = resolvedConfig.command;
      // Captured before getConfig() below, which is what consumes it.
      isProduction = resolvedConfig.isProduction;
      if (!resolvedConfig.publicDir) return;
      await getConfig();
      if (apConfig.output) return;
      const publicDir = resolvedConfig.publicDir.replace(resolvedConfig.root, '');
      const outputPath = path.join(publicDir, 'assets');
      apConfig.output = path.isAbsolute(publicDir)
        ? path.join('.', outputPath).replace(/\\/g, '/')
        : `./${outputPath}`.replace(/\\/g, '/');
      // on windows, for some reason, the output path is ./C:/Users/.../assets
      // so we need to remove the first two characters
      if (apConfig.output.indexOf('./C') === 0) {
        apConfig.output = apConfig.output.substr(2);
      }
    },
    buildStart: async () => {
      if (isBuilding) return;
      isBuilding = true;
      // Load config if not already loaded
      await getConfig();
      if (mode === 'serve') {
        if (ap) return;
        const { config, key } = prepareRun();
        ap = new AssetPack(config);
        // Vite does not reload the page when files under publicDir change, so
        // without this the browser keeps serving stale assets after a rebuild.
        // One reload per completed rebuild batch; the initial pass is skipped
        // (the server isn't listening yet).
        let initial = true;
        await ap.watch(() => {
          if (initial) {
            initial = false;
            markRun(key);
            return;
          }
          const hot = server?.environments?.client?.hot ?? server?.ws;
          hot?.send({ type: 'full-reload', path: '*' });
          Logger.info('Caper assetpack plugin:: assets rebuilt, reloading page');
        });
      } else {
        const { config, key } = prepareRun();
        await new AssetPack(config).run();
        markRun(key);
      }
      isBuilding = false;
    },
    configureServer(devServer) {
      server = devServer;
    },
    buildEnd: async () => {
      if (ap) {
        await ap.stop();
        ap = undefined;
      }
    },
  };
}
