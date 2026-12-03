import { describe, expect, it } from 'vitest';
import { assetpackConfig, bitmapFontPassthrough, resolvePixiPipesConfig } from './assetpack.mjs';
import { caper } from './index.mjs';

const names = (options) =>
  caper(options)
    .flat()
    .map((plugin) => plugin.name);

describe('assets option', () => {
  it('keeps caper defaults when overriding one section', () => {
    const config = resolvePixiPipesConfig({
      audio: { outputs: [{ formats: ['.mp3'], recompress: true }] },
    });
    expect(config.audio.outputs).toHaveLength(1);
    expect(config.resolutions).toEqual({ high: 2, default: 1, low: 0.5 });
    expect(config.texturePacker.nameStyle).toBe('relative');
    expect(config.compression.webp.alphaQuality).toBe(100);
  });

  it('merges into a nested section rather than replacing it', () => {
    const config = resolvePixiPipesConfig({ compression: { png: false } });
    expect(config.compression.png).toBe(false);
    // The sibling formats survive — this is the whole reason the merge is deep.
    expect(config.compression.webp.quality).toBe(92);
    expect(config.compression.jpg).toBe(true);
  });

  it('replaces resolutions outright, since it is a set of tiers', () => {
    // Merging here would put caper's `high: 2` back and render 1x art at half
    // size — the exact regression the kitchen-sink fingerprint caught.
    const config = resolvePixiPipesConfig({ resolutions: { default: 1, low: 0.5 } });
    expect(config.resolutions).toEqual({ default: 1, low: 0.5 });
    expect(config.resolutions.high).toBeUndefined();
  });

  it('replaces arrays wholesale instead of merging by index', () => {
    const config = resolvePixiPipesConfig({
      audio: { outputs: [{ formats: ['.ogg'] }] },
    });
    expect(config.audio.outputs).toEqual([{ formats: ['.ogg'] }]);
  });

  it('honours an explicit cacheBust over the production default', () => {
    expect(resolvePixiPipesConfig({}, { cacheBust: true }).cacheBust).toBe(true);
    expect(resolvePixiPipesConfig({}, { cacheBust: false }).cacheBust).toBe(false);
  });

  it("takes production-ness from vite's resolved config, not NODE_ENV", () => {
    // Depending on NODE_ENV shipped a build with no cache-busting hashes and
    // dev-effort compression, because nothing guarantees vite sets it.
    const saved = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'development';
      const prod = resolvePixiPipesConfig({}, { isProduction: true });
      expect(prod.cacheBust).toBe(true);
      expect(prod.compression.webp.effort).toBe(6);

      process.env.NODE_ENV = 'production';
      const dev = resolvePixiPipesConfig({}, { isProduction: false });
      expect(dev.cacheBust).toBe(false);
      expect(dev.compression.webp.effort).toBe(0);
    } finally {
      process.env.NODE_ENV = saved;
    }
  });

  it('falls back to NODE_ENV when vite is not the caller', () => {
    const saved = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'development';
      expect(resolvePixiPipesConfig({}).compression.webp.effort).toBe(0);
      process.env.NODE_ENV = 'production';
      expect(resolvePixiPipesConfig({}).compression.webp.effort).toBe(6);
    } finally {
      process.env.NODE_ENV = saved;
    }
  });
});

describe('avif toggle', () => {
  const tuned = { quality: 75, chromaSubsampling: '4:4:4' };
  const prod = { isProduction: true };
  const dev = { isProduction: false };
  const webpProd = { quality: 92, alphaQuality: 100, smartSubsample: true, effort: 6 };

  it('is off by default', () => {
    expect(resolvePixiPipesConfig({}, prod).compression.avif).toBeUndefined();
    expect(resolvePixiPipesConfig({}, dev).compression.avif).toBeUndefined();
    expect(resolvePixiPipesConfig({}, dev).compression).not.toHaveProperty('avif');
  });

  it('resolves `avif: true` to the tuned settings in production', () => {
    const config = resolvePixiPipesConfig({ compression: { avif: true } }, prod);
    expect(config.compression.avif).toEqual(tuned);
    expect(config.compression.webp).toEqual(webpProd);
    expect(config.compression.png).toEqual({ palette: false });
  });

  it('adds dev effort on top of the tuned settings in dev', () => {
    const config = resolvePixiPipesConfig({ compression: { avif: true } }, dev);
    expect(config.compression.avif).toEqual({ ...tuned, effort: 0 });
    expect(config.compression.webp).toEqual({ ...webpProd, effort: 0 });
    expect(config.compression.png).toEqual({ palette: false, compressionLevel: 1 });
  });

  it("passes a game's own avif object through as given", () => {
    const config = resolvePixiPipesConfig({ compression: { avif: { quality: 60 } } }, prod);
    expect(config.compression.avif).toEqual({ quality: 60 });
    expect(config.compression.webp).toEqual(webpProd);
  });

  it('keeps `avif: false` off, with no dev effort', () => {
    expect(resolvePixiPipesConfig({ compression: { avif: false } }, prod).compression.avif).toBe(false);
    const config = resolvePixiPipesConfig({ compression: { avif: false } }, dev);
    expect(config.compression.avif).toBe(false);
    expect(config.compression.webp).toEqual({ ...webpProd, effort: 0 });
  });
});

describe('compression fixes', () => {
  const prod = { isProduction: true };
  const dev = { isProduction: false };

  it('keeps the fallback png lossless: sharp palette mode is off in prod and dev', () => {
    // sharp switches to a 256-colour palette whenever `quality` or `effort` is set
    // without an explicit `palette: false`.
    for (const env of [prod, dev]) {
      const { png } = resolvePixiPipesConfig({}, env).compression;
      expect(png.palette).toBe(false);
      expect(png).not.toHaveProperty('quality');
      expect(png).not.toHaveProperty('effort');
    }
  });

  it('`compression: false` removes every compress pipe', () => {
    const names = (config) => assetpackConfig(undefined, config, prod).pipes.map((pipe) => pipe.name);
    const off = names({ compression: false });
    expect(off).not.toContain('compress');
    expect(off).not.toContain('spine-atlas-compress');
    expect(off).not.toContain('texture-packer-compress');
    expect(names({})).toEqual(expect.arrayContaining(['compress', 'spine-atlas-compress', 'texture-packer-compress']));
  });

  it('rejects `compression.etc`, which pixi cannot load', () => {
    expect(() => resolvePixiPipesConfig({ compression: { etc: true } }, prod)).toThrow(/etc/);
    expect(() => resolvePixiPipesConfig({ compression: { etc: false } }, prod)).not.toThrow();
  });
});

describe('caper() plugin list', () => {
  it('starts with the defaults hook', () => {
    expect(names()[0]).toBe('caper:defaults');
  });

  it('includes the asset plugins by default', () => {
    expect(names()).toContain('vite-plugin-assetpack');
    expect(names()).toContain('vite-plugin-asset-types');
  });

  it('omits both asset plugins when assets is false', () => {
    const list = names({ assets: false });
    expect(list).not.toContain('vite-plugin-assetpack');
    expect(list).not.toContain('vite-plugin-asset-types');
    // ...and keeps everything else.
    expect(list).toContain('vite-plugin-caper-runtime');
    expect(list).toContain('vite-plugin-scenes');
  });

  it('keeps a stable plugin order', () => {
    expect(names()).toEqual([
      'caper:defaults',
      'caper:dedupe',
      'vite-plugin-caper-runtime',
      'vite-plugin-caper-viewport',
      'vite-plugin-static-copy:serve',
      'vite-plugin-static-copy:build',
      'vite-plugin-plugins',
      'vite-plugin-scenes',
      'vite-plugin-popups',
      'vite-plugin-entities',
      'vite-plugin-uis',
      'vite-plugin-assetpack',
      'vite-plugin-asset-types',
      'caper:prune-png-fallbacks',
      'vite-plugin-caper-config',
      'vite-plugin-caper-dev-helper',
    ]);
  });
});

describe('bitmap font passthrough', () => {
  /** Minimal stand-in for AssetPack's Asset: enough shape for the start hook. */
  const asset = (filePath, contents) => ({
    path: filePath,
    isFolder: contents === undefined,
    children: [],
    settings: undefined,
    get buffer() {
      if (contents === undefined) throw new Error('folders have no buffer');
      return Buffer.from(contents);
    },
  });

  const tree = (...files) => {
    const root = asset('/assets');
    root.children = files;
    return root;
  };

  const skipped = { mipmap: false, compress: false, 'cache-buster': false };

  it('exempts a .fnt and the page it names from resize, compression and cache-busting', async () => {
    const fnt = asset('/assets/fonts/Syncopate.fnt', 'info face="Syncopate"\npage id=0 file="Syncopate.png"\n');
    const page = asset('/assets/fonts/Syncopate.png', 'png-bytes');
    const other = asset('/assets/art/logo.png', 'png-bytes');

    await bitmapFontPassthrough().start(tree(fnt, page, other));

    expect(fnt.settings).toMatchObject(skipped);
    expect(page.settings).toMatchObject(skipped);
    // Ordinary art still gets the full pipeline.
    expect(other.settings).toBeUndefined();
  });

  it('follows every page a multi-page font names', async () => {
    const fnt = asset('/assets/fonts/Big.fnt', 'page id=0 file="Big_0.png"\npage id=1 file="Big_1.png"\n');
    const p0 = asset('/assets/fonts/Big_0.png', 'a');
    const p1 = asset('/assets/fonts/Big_1.png', 'b');

    await bitmapFontPassthrough().start(tree(fnt, p0, p1));

    expect(p0.settings).toMatchObject(skipped);
    expect(p1.settings).toMatchObject(skipped);
  });

  it('handles XML bitmap fonts, and leaves other xml alone', async () => {
    const xmlFont = asset('/assets/fonts/Xml.xml', '<font><pages><page id="0" file="Xml.png" /></pages></font>');
    const page = asset('/assets/fonts/Xml.png', 'a');
    const data = asset('/assets/data/levels.xml', '<levels><level id="1" /></levels>');

    await bitmapFontPassthrough().start(tree(xmlFont, page, data));

    expect(xmlFont.settings).toMatchObject(skipped);
    expect(page.settings).toMatchObject(skipped);
    expect(data.settings).toBeUndefined();
  });

  it('only claims pages that sit beside the descriptor', async () => {
    const fnt = asset('/assets/fonts/A.fnt', 'page id=0 file="A.png"');
    const elsewhere = asset('/assets/art/A.png', 'a');

    await bitmapFontPassthrough().start(tree(fnt, elsewhere));

    expect(elsewhere.settings).toBeUndefined();
  });

  it('is wired into the pipes assetpack runs', () => {
    const pipes = assetpackConfig().pipes;
    expect(pipes.map((pipe) => pipe.name)).toContain('bitmap-font-passthrough');
  });
});
