import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkConfig, checkProject, formatConfigErrors } from './configCheck.mjs';

const coreSrc = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src');
let root;
// Each check reads all of Caper's types. That takes seconds on a small CI machine.
vi.setConfig({ testTimeout: 30_000 });

function game(source) {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'caper-config-check-'));
  fs.mkdirSync(path.join(root, 'src/types'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src/plugins'), { recursive: true });
  fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      baseUrl: '.', paths: { '@caperjs/core': [path.join(coreSrc, 'index.ts')] },
      module: 'ESNext', moduleResolution: 'Bundler', target: 'ESNext',
      strict: true, skipLibCheck: true,
    },
    include: ['caper.config.ts', 'src/**/*.d.ts'],
  }));
  fs.writeFileSync(path.join(root, 'src/plugins/Crunch.ts'),
    'export default class Crunch { initialize(options: { speed: number; enabled?: boolean }) { return options; } }\n');
  fs.writeFileSync(path.join(root, 'src/plugins/Physics.ts'),
    'export default class Physics { async initialize(options?: Partial<{ gravity: number }>, app?: unknown) { return [options, app]; } }\n');
  fs.writeFileSync(path.join(root, 'src/plugins/Loose.ts'),
    'export default class Loose { initialize(options: unknown, app: unknown) { return [options, app]; } }\n');
  fs.writeFileSync(path.join(root, 'src/types/caper-app.d.ts'), `
import type {} from '@caperjs/core';
declare module '@caperjs/core' {
  interface AppTypeOverrides {
    Scenes: 'start' | 'game';
    Plugins: 'crunch' | 'physics' | 'loose' | 'untyped';
    PluginClasses: {
      crunch: typeof import('../plugins/Crunch').default;
      physics: typeof import('../plugins/Physics').default;
      loose: typeof import('../plugins/Loose').default;
      untyped: never;
    };
  }
}
`);
  fs.writeFileSync(path.join(root, 'caper.config.ts'), source);
  return root;
}

afterEach(() => { if (root) fs.rmSync(root, { recursive: true, force: true }); root = undefined; });

/** Checks the game against a stand-in for Caper: several times faster, for tests that are not about Caper's own types. */
function withoutCoreTypes() {
  fs.writeFileSync(path.join(root, 'core.d.ts'), 'export declare function defineConfig(config: { id: string }): unknown;\n');
  fs.rmSync(path.join(root, 'src/types'), { recursive: true });
  const config = JSON.parse(fs.readFileSync(path.join(root, 'tsconfig.json'), 'utf8'));
  config.compilerOptions.paths['@caperjs/core'] = ['./core.d.ts'];
  fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify(config));
}

const imports = "import { defineConfig } from '@caperjs/core';\n";

describe('checkConfig', () => {
  it('checks the project, or only requested files and their imports', () => {
    game(imports + "export default defineConfig({ id: 'x' });\n");
    withoutCoreTypes();
    fs.writeFileSync(path.join(root, 'src/Good.ts'), "import './Imported';\nexport const good = 1;\n");
    fs.writeFileSync(path.join(root, 'src/Imported.ts'), 'export const value: number = "wrong";\n');
    fs.writeFileSync(path.join(root, 'src/Other.ts'), 'export const other: number = "wrong";\n');
    const config = JSON.parse(fs.readFileSync(path.join(root, 'tsconfig.json'), 'utf8'));
    config.include.push('src/**/*.ts');
    fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify(config));

    const all = checkProject(root);
    expect(all.some((error) => error.file === 'src/Imported.ts')).toBe(true);
    expect(all.some((error) => error.file === 'src/Other.ts')).toBe(true);
    const selected = checkProject(root, ['src/Good.ts']);
    expect(selected.some((error) => error.file === 'src/Other.ts')).toBe(false);
    expect(selected.some((error) => error.file === 'src/Imported.ts')).toBe(false);
  });
  it('checks every tsconfig that tsconfig.json points at', () => {
    game(imports + "export default defineConfig({ id: 'x' });\n");
    withoutCoreTypes();
    const { compilerOptions } = JSON.parse(fs.readFileSync(path.join(root, 'tsconfig.json'), 'utf8'));
    const write = (name, value) => fs.writeFileSync(path.join(root, name), JSON.stringify(value));
    write('tsconfig.json', { files: [], references: [{ path: './tsconfig.node.json' }, { path: './tsconfig.app.json' }] });
    write('tsconfig.node.json', { compilerOptions, include: ['caper.config.ts'] });
    write('tsconfig.app.json', { compilerOptions: { ...compilerOptions, noUnusedLocals: true }, include: ['src'] });
    fs.writeFileSync(path.join(root, 'src/Unused.ts'), 'const unused = 1;\nexport {};\n');
    const unused = expect.objectContaining({ file: 'src/Unused.ts', message: expect.stringContaining("'unused' is declared") });
    expect(checkProject(root)).toContainEqual(unused);
    expect(checkProject(root, ['src/Unused.ts'])).toContainEqual(unused);

    write('tsconfig.app.json', { compilerOptions: { ...compilerOptions, module: 'nope' }, include: ['src'] });
    expect(checkProject(root)).toContainEqual(expect.objectContaining({ file: 'tsconfig.app.json', message: expect.stringContaining('--module') }));
    expect(() => checkConfig(root)).not.toThrow();
    fs.writeFileSync(path.join(root, 'tsconfig.app.json'), '{ "include": [');
    expect(checkProject(root)).toEqual([expect.objectContaining({ file: 'tsconfig.app.json' })]);
  });
  it('reports twelve config mistakes from one TypeScript program', () => {
    const mistakes = [
      ["defualtScene: 'start'", 'defualtScene', true],
      ['resizer: { minwidth: 3 }', 'minwidth', true],
      ["defaultSceneLoadMethod: 'imediate'", 'imediate', true],
      ["defaultScene: 'no-such-scene'", 'no-such-scene'],
      ["plugins: ['no-such-plugin']", 'no-such-plugin'],
      ["assets: { preload: { bundels: ['a'] } }", 'bundels', true],
      ["logger: 'loud'", 'loud'],
      ['accessibilty: false', 'accessibilty', true],
      ['data: { initail: {} }', 'initail', true],
      ["splash: { hideWhen: 'never-ever' }", 'never-ever'],
      ['input: { contrlos: {} }', 'contrlos', true],
      ["i18n: { defaultLocal: 'en' }", 'defaultLocal', true],
    ];
    game(imports + mistakes.map(([body], i) => `export const c${i} = defineConfig({ id: 'x', ${body} });`).join('\n'));
    const errors = checkConfig(root);
    expect(errors).toHaveLength(mistakes.length);
    for (const [index, [, name, nearMatch]] of mistakes.entries()) {
      expect(errors[index].message).toContain(name);
      if (nearMatch) expect(errors[index].message).toContain('Did you mean');
    }
    expect(formatConfigErrors(errors)).toMatch(/^caper\.config\.ts has 12 mistake\(s\):\n  caper\.config\.ts:\d+:\d+  /);
  });

  it('requires id and explains the removed options', () => {
    game(imports + "defineConfig({ defaultScene: 'start' });\n" +
      "defineConfig({ id: 'x', useLayout: true });\n" +
      "defineConfig({ id: 'x', focus: { usePixiAccessibility: true } });\n");
    const errors = checkConfig(root);
    expect(errors).toHaveLength(3);
    expect(errors[0].message).toContain('id');
    expect(errors[1].message).toBe('Layout is always on now. Delete this line.');
    expect(errors[2].message).toContain('accessibility: false');
  });

  it('accepts Pixi options and honors ts-expect-error', () => {
    game(imports + `
defineConfig({ id: 'x', resolution: 2, antialias: true, backgroundColor: 0x123456, useBackBuffer: true });
// @ts-expect-error intentional invalid config
defineConfig({ id: 'x', defualtScene: 'start' });
`);
    expect(checkConfig(root)).toEqual([]);
  });

  it('types known plugin options and allows an unknown class', () => {
    game(imports + `
defineConfig({ id: 'x', plugins: [['crunch', { options: { speed: 2 } }], ['untyped', { options: { anything: true } }], ['loose', { options: { anything: true } }]] });
defineConfig({ id: 'x', plugins: [['physics', { options: { gravity: 2 } }], ['physics', { autoLoad: false }]] });
defineConfig({ id: 'x', plugins: [['crunch', { options: { speeed: 2 } }]] });
defineConfig({ id: 'x', plugins: [['physics', { options: { gravitty: 2 } }]] });
`);
    const errors = checkConfig(root);
    expect(errors).toHaveLength(2);
    expect(errors[0].message).toContain('speeed');
    expect(errors[1].message).toContain('gravitty');
  });

  it("uses core's TypeScript when the game's has no compiler API", () => {
    game(imports + "defineConfig({ id: 'x', defualtScene: 'start' });");
    const stub = path.join(root, 'node_modules/typescript');
    fs.mkdirSync(stub, { recursive: true });
    fs.writeFileSync(path.join(stub, 'package.json'), '{ "name": "typescript", "version": "7.0.0", "main": "index.js" }');
    fs.writeFileSync(path.join(stub, 'index.js'), 'module.exports = { version: "7.0.0" };');
    expect(checkConfig(root)).toHaveLength(1);
  });

  it.each([
    ['the referenced tsconfig that covers the config', ['./tsconfig.node.json', './tsconfig.app.json'], ['caper.config.ts']],
    ['a tsconfig behind another reference', ['./tsconfig.more.json'], ['caper.config.ts']],
    ['the tsconfig that covers src when none covers the config', ['./tsconfig.node.json', './tsconfig.app.json'], ['src']],
  ])('uses %s, and always the generated types', (_name, references, include) => {
    game(imports + "defineConfig({ id: 'x', defaultScene: 'no-such-scene' });\nexport const wrong: OnlyInAssets = 'b';");
    fs.writeFileSync(path.join(root, 'src/types/caper-assets.d.ts'), "declare type OnlyInAssets = 'a';\n");
    const options = JSON.parse(fs.readFileSync(path.join(root, 'tsconfig.json'), 'utf8')).compilerOptions;
    const write = (name, content) => fs.writeFileSync(path.join(root, name), JSON.stringify(content));
    write('tsconfig.json', { files: [], references: references.map((file) => ({ path: file })) });
    write('tsconfig.more.json', { files: [], references: [{ path: './tsconfig.json' }, { path: './tsconfig.app.json' }] });
    write('tsconfig.node.json', { files: ['vite.config.ts'] });
    write('tsconfig.app.json', { compilerOptions: options, include });
    const errors = checkConfig(root);
    expect(errors).toHaveLength(2);
    expect(errors[0].message).toContain('no-such-scene');
    expect(errors[1].message).toContain('"b"');
  });

  it('asks for defineConfig when the default export is a bare object', () => {
    game("export default { id: 'x', defualtScene: 'start', application: MissingClass };");
    expect(checkConfig(root)).toEqual([
      { line: 1, column: 16, message: 'Wrap this object in defineConfig({ ... }). Caper cannot read or check it otherwise.' },
      { line: 1, column: 63, message: "Cannot find name 'MissingClass'." },
    ]);
    game("import type { AppConfig } from '@caperjs/core';\nexport default { id: 'x' } satisfies AppConfig;");
    expect(checkConfig(root)).toEqual([]);
  });

  it('returns no errors without a tsconfig', () => {
    game(imports + "defineConfig({ id: 'x', defualtScene: 'start' });");
    fs.rmSync(path.join(root, 'tsconfig.json'));
    expect(checkConfig(root)).toEqual([]);
  });
});
