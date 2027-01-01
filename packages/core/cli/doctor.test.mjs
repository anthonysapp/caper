import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { agentInit } from './agent.mjs';
import { parseRustcVersion, runChecks, summaryLine } from './doctor.mjs';
import { renderInfoIosPlist, TAURI_PLUGIN_PERMISSIONS } from './native.mjs';

const START_MARKER = '<!-- caper:agent-start -->';
const END_MARKER = '<!-- caper:agent-end -->';

const installedVersion = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8')).version;

let tempDir = null;

afterEach(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  tempDir = null;
});

function makeTempDir() {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'caper-doctor-'));
  return tempDir;
}

function setMtime(file, secondsAgo) {
  const t = Date.now() / 1000 - secondsAgo;
  fs.utimesSync(file, t, t);
}

function find(checks, id) {
  return checks.find((c) => c.id === id);
}

describe('summaryLine', () => {
  it('returns the dry line when every check is ok', () => {
    const checks = [
      { status: 'ok' },
      { status: 'ok' },
      { status: 'ok' },
    ];
    expect(summaryLine(checks)).toBe('✓ 3 checks. Nothing has gone off.');
  });

  it('returns the review line when any check fails', () => {
    const checks = [
      { status: 'ok' },
      { status: 'fail' },
      { status: 'ok' },
    ];
    expect(summaryLine(checks)).toBe('2 passed, 1 to look at.');
  });

  it('returns the review line when any check warns', () => {
    const checks = [
      { status: 'ok' },
      { status: 'warn' },
    ];
    expect(summaryLine(checks)).toBe('1 passed, 1 to look at.');
  });
});

describe('runChecks', () => {
  it('reads tsconfig paths with wildcard strings for the solid check', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/solid': '1.0.0' } }));
    fs.writeFileSync(path.join(cwd, 'tsconfig.json'), JSON.stringify({ compilerOptions: {
      jsx: 'preserve', jsxFactory: 'CaperJSX.h', types: ['@caperjs/solid/jsx'],
      paths: { '@/*': ['src/*'], '@caperjs/core/*': ['../../packages/core/src/*'] },
    } }));
    const checks = await runChecks(cwd, { online: false });
    expect(find(checks, 'solid-tsconfig').status).toBe('ok');
  });
  it('reports failures/warnings for an empty app directory', async () => {
    const cwd = makeTempDir();

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'version').status).toBe('ok');
    expect(find(checks, 'link').status).toBe('fail');
    expect(find(checks, 'app-types').status).toBe('fail');
    expect(find(checks, 'agent').status).toBe('warn');
    expect(find(checks, 'asset-types').status).toBe('warn');
    expect(find(checks, 'asset-manifest').status).toBe('warn');
    expect(find(checks, 'caches').status).toBe('ok');
  });

  it('marks app types ok when fresh and warns after a newer source file', async () => {
    const cwd = makeTempDir();

    fs.mkdirSync(path.join(cwd, 'src/types'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), '// config', 'utf-8');
    fs.writeFileSync(path.join(cwd, 'src/types/caper-app.d.ts'), '// types', 'utf-8');
    setMtime(path.join(cwd, 'caper.config.ts'), 100);
    setMtime(path.join(cwd, 'src/types/caper-app.d.ts'), 50);

    const first = await runChecks(cwd, { online: false });
    expect(find(first, 'app-types').status).toBe('ok');

    fs.mkdirSync(path.join(cwd, 'src/scenes'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'src/scenes/Example.ts'), '// scene', 'utf-8');
    setMtime(path.join(cwd, 'src/scenes/Example.ts'), 10);

    const second = await runChecks(cwd, { online: false });
    expect(find(second, 'app-types').status).toBe('warn');
  });

  it('warns when the agent pointer version does not match the installed version', async () => {
    const cwd = makeTempDir();

    const block = `${START_MARKER}
## Caper agent pointers

This app runs on \`@caperjs/core@0.0.1\`.

- Before engine-facing work, load the \`caper\` skill at \`.claude/skills/caper/SKILL.md\`.
${END_MARKER}`;
    fs.writeFileSync(path.join(cwd, 'AGENTS.md'), block, 'utf-8');
    fs.mkdirSync(path.join(cwd, '.claude/skills/caper'), { recursive: true });
    fs.writeFileSync(path.join(cwd, '.claude/skills/caper/SKILL.md'), '# skill', 'utf-8');

    const checks = await runChecks(cwd, { online: false });
    const agent = find(checks, 'agent');

    expect(agent.status).toBe('warn');
    expect(agent.hint).toContain('@caperjs/core@0.0.1');
  });

  it('reports agent pointers ok when the block and skill are current', async () => {
    const cwd = makeTempDir();

    await agentInit(cwd);

    const checks = await runChecks(cwd, { online: false });
    expect(find(checks, 'agent').status).toBe('ok');
  });

  it('skips the solid tsconfig check when the app does not use @caperjs/solid', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/core': '^1' } }), 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'solid-tsconfig')).toBeUndefined();
  });

  it('names every tsconfig setting a solid app is missing', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/solid': '^1' } }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'tsconfig.json'), '{\n  // solid needs more than this\n  "compilerOptions": { "jsx": "preserve" }\n}\n', 'utf-8');

    const checks = await runChecks(cwd, { online: false });
    const solid = find(checks, 'solid-tsconfig');

    expect(solid.status).toBe('fail');
    expect(solid.hint).toContain('"jsxFactory": "CaperJSX.h"');
    expect(solid.hint).toContain('"@caperjs/solid/jsx" in types');
    expect(solid.hint).not.toContain('"jsx": "preserve"');
  });

  it('passes a solid app whose tsconfig has all three settings', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ devDependencies: { '@caperjs/solid': '^1' } }), 'utf-8');
    fs.writeFileSync(
      path.join(cwd, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { jsx: 'preserve', jsxFactory: 'CaperJSX.h', types: ['@caperjs/core/client', '@caperjs/solid/jsx'] },
      }),
      'utf-8',
    );

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'solid-tsconfig').status).toBe('ok');
  });

  it('resolves solid tsconfig settings inherited through a relative extends', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/solid': '^1' } }), 'utf-8');
    fs.writeFileSync(
      path.join(cwd, 'base.tsconfig.json'),
      JSON.stringify({
        compilerOptions: { jsx: 'preserve', jsxFactory: 'CaperJSX.h', types: ['@caperjs/core/client', '@caperjs/solid/jsx'] },
      }),
      'utf-8',
    );
    fs.writeFileSync(path.join(cwd, 'tsconfig.json'), JSON.stringify({ extends: './base.tsconfig.json' }), 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'solid-tsconfig').status).toBe('ok');
  });

  it("lets the app's own tsconfig override a bad base setting", async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/solid': '^1' } }), 'utf-8');
    fs.writeFileSync(
      path.join(cwd, 'base.tsconfig.json'),
      JSON.stringify({
        compilerOptions: { jsx: 'preserve', jsxFactory: 'Wrong.h', types: ['@caperjs/core/client', '@caperjs/solid/jsx'] },
      }),
      'utf-8',
    );
    fs.writeFileSync(
      path.join(cwd, 'tsconfig.json'),
      JSON.stringify({ extends: './base.tsconfig.json', compilerOptions: { jsxFactory: 'CaperJSX.h' } }),
      'utf-8',
    );

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'solid-tsconfig').status).toBe('ok');
  });

  it("fails when the app's own tsconfig overrides a good base setting with a bad one", async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/solid': '^1' } }), 'utf-8');
    fs.writeFileSync(
      path.join(cwd, 'base.tsconfig.json'),
      JSON.stringify({
        compilerOptions: { jsx: 'preserve', jsxFactory: 'CaperJSX.h', types: ['@caperjs/core/client', '@caperjs/solid/jsx'] },
      }),
      'utf-8',
    );
    fs.writeFileSync(
      path.join(cwd, 'tsconfig.json'),
      JSON.stringify({ extends: './base.tsconfig.json', compilerOptions: { jsxFactory: 'Wrong.h' } }),
      'utf-8',
    );

    const checks = await runChecks(cwd, { online: false });
    const solid = find(checks, 'solid-tsconfig');

    expect(solid.status).toBe('fail');
    expect(solid.hint).toContain('"jsxFactory": "CaperJSX.h"');
  });

  it('resolves solid tsconfig settings from a later entry in an extends array', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/solid': '^1' } }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'first.tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }), 'utf-8');
    fs.writeFileSync(
      path.join(cwd, 'second.tsconfig.json'),
      JSON.stringify({
        compilerOptions: { jsx: 'preserve', jsxFactory: 'CaperJSX.h', types: ['@caperjs/core/client', '@caperjs/solid/jsx'] },
      }),
      'utf-8',
    );
    fs.writeFileSync(path.join(cwd, 'tsconfig.json'), JSON.stringify({ extends: ['./first.tsconfig.json', './second.tsconfig.json'] }), 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'solid-tsconfig').status).toBe('ok');
  });

  it('resolves solid tsconfig settings through a chained extends', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/solid': '^1' } }), 'utf-8');
    fs.writeFileSync(
      path.join(cwd, 'grandparent.tsconfig.json'),
      JSON.stringify({
        compilerOptions: { jsx: 'preserve', jsxFactory: 'CaperJSX.h', types: ['@caperjs/core/client', '@caperjs/solid/jsx'] },
      }),
      'utf-8',
    );
    fs.writeFileSync(path.join(cwd, 'parent.tsconfig.json'), JSON.stringify({ extends: './grandparent.tsconfig.json' }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'tsconfig.json'), JSON.stringify({ extends: './parent.tsconfig.json' }), 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'solid-tsconfig').status).toBe('ok');
  });

  it('does not throw on a broken extends path and falls back to the own tsconfig', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/solid': '^1' } }), 'utf-8');
    fs.writeFileSync(
      path.join(cwd, 'tsconfig.json'),
      JSON.stringify({ extends: './does-not-exist.json', compilerOptions: { jsx: 'preserve' } }),
      'utf-8',
    );

    const checks = await runChecks(cwd, { online: false });
    const solid = find(checks, 'solid-tsconfig');

    expect(solid.status).toBe('fail');
    expect(solid.hint).toContain('"jsxFactory": "CaperJSX.h"');
    expect(solid.hint).toContain('"@caperjs/solid/jsx" in types');
    expect(solid.hint).not.toContain('"jsx": "preserve"');
  });

  function writeInstalled(root, name, pkg) {
    const dir = path.join(root, 'node_modules', name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg), 'utf-8');
  }

  it('emits no 3d rows when the app does not use 3D', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/core': '^1' } }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['firebase'] }\n", 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(checks.filter((c) => c.id.startsWith('3d'))).toEqual([]);
  });

  it('fails 3d-plugin when the config lists 3d and the plugin is not installed', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'app' }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['3d'] }\n", 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, '3d-plugin')).toMatchObject({ status: 'fail', hint: 'npx caper add 3d' });
    expect(find(checks, '3d-engine')).toBeUndefined();
    expect(find(checks, '3d-pixi')).toBeUndefined();
    expect(find(checks, '3d-config')).toMatchObject({ status: 'ok', label: "'3d' is in plugins" });
  });

  it('checks pixi.js against @pixi/3d even when the plugin is missing', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'app' }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['3d'] }\n", 'utf-8');
    writeInstalled(cwd, '@pixi/3d', { version: '0.1.0', peerDependencies: { 'pixi.js': '^8.23.0' } });
    writeInstalled(cwd, 'pixi.js', { version: '8.22.0' });

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, '3d-plugin').status).toBe('fail');
    expect(find(checks, '3d-engine')).toBeUndefined();
    expect(find(checks, '3d-pixi')).toMatchObject({ status: 'fail', label: 'pixi.js 8.22.0, @pixi/3d needs 8.23.0 or newer' });
  });

  it('fails 3d-plugin from a devDependency without a config row when 3d is not listed', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ devDependencies: { '@caperjs/plugin-3d': '^1' } }), 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, '3d-plugin').status).toBe('fail');
    expect(find(checks, '3d-config')).toBeUndefined();
  });

  it('reports a healthy 3d install, including packages resolved from a parent node_modules', async () => {
    const root = makeTempDir();
    const cwd = path.join(root, 'apps/game');
    fs.mkdirSync(cwd, { recursive: true });
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/plugin-3d': '1.0.0' } }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['3d'] }\n", 'utf-8');
    writeInstalled(root, '@caperjs/plugin-3d', { version: '1.2.0', peerDependencies: { '@pixi/3d': '8.1.0', 'pixi.js': '^8.0.0' } });
    writeInstalled(root, '@pixi/3d', { version: '8.1.0', peerDependencies: { 'pixi.js': '^8.23.0' } });
    writeInstalled(root, 'pixi.js', { version: '8.23.0' });

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, '3d-plugin')).toMatchObject({ status: 'ok', label: '@caperjs/plugin-3d 1.2.0' });
    expect(find(checks, '3d-engine')).toMatchObject({ status: 'ok', label: '@pixi/3d 8.1.0' });
    expect(find(checks, '3d-pixi')).toMatchObject({ status: 'ok', label: 'pixi.js 8.23.0' });
    expect(find(checks, '3d-config')).toMatchObject({ status: 'ok', label: "'3d' is in plugins" });
  });

  it('fails 3d-engine when @pixi/3d is missing or a different version', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/plugin-3d': '1.0.0' } }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['3d'] }\n", 'utf-8');
    fs.writeFileSync(path.join(cwd, 'pnpm-lock.yaml'), '', 'utf-8');
    writeInstalled(cwd, '@caperjs/plugin-3d', { version: '1.0.0', peerDependencies: { '@pixi/3d': '8.1.0', 'pixi.js': '^8.0.0' } });

    const missing = await runChecks(cwd, { online: false });
    expect(find(missing, '3d-engine')).toMatchObject({ status: 'fail', label: '@pixi/3d not installed', hint: 'npx caper add 3d' });
    expect(find(missing, '3d-pixi')).toMatchObject({
      status: 'fail',
      label: 'pixi.js missing, @pixi/3d needs 8.0.0 or newer',
      hint: 'pnpm add pixi.js@8.0.0',
    });

    writeInstalled(cwd, '@pixi/3d', { version: '8.0.0', peerDependencies: { 'pixi.js': '~8.5.0' } });
    writeInstalled(cwd, 'pixi.js', { version: '8.4.0' });
    const different = await runChecks(cwd, { online: false });
    expect(find(different, '3d-engine')).toMatchObject({
      status: 'fail',
      label: '@pixi/3d 8.0.0, plugin needs 8.1.0',
      hint: 'pnpm add @pixi/3d@8.1.0',
    });
    expect(find(different, '3d-pixi')).toMatchObject({
      status: 'fail',
      label: 'pixi.js 8.4.0, @pixi/3d needs 8.5.0 or newer',
      hint: 'pnpm add pixi.js@8.5.0',
    });
  });

  it('warns when the plugin does not say which @pixi/3d it needs', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/plugin-3d': '1.0.0' } }), 'utf-8');
    writeInstalled(cwd, '@caperjs/plugin-3d', { version: '1.0.0', peerDependencies: {} });

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, '3d-engine').status).toBe('warn');
    expect(find(checks, '3d-engine').label).toContain('@pixi/3d');
    expect(find(checks, '3d-pixi')).toBeUndefined();
    expect(find(checks, '3d-config')).toMatchObject({
      status: 'warn',
      label: "@caperjs/plugin-3d installed but '3d' is not in plugins",
      hint: 'npx caper add 3d',
    });
  });

  it('fails 3d-config when 3d is listed with autoLoad false', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/plugin-3d': '1.0.0' } }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: [['3d', { autoLoad: false }]] }\n", 'utf-8');
    writeInstalled(cwd, '@caperjs/plugin-3d', { version: '1.0.0', peerDependencies: { '@pixi/3d': '8.1.0' } });
    writeInstalled(cwd, '@pixi/3d', { version: '8.1.0', peerDependencies: { 'pixi.js': '^8.0.0' } });
    writeInstalled(cwd, 'pixi.js', { version: '8.0.0' });

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, '3d-config')).toMatchObject({
      status: 'fail',
      label: "'3d' has autoLoad: false",
      hint: 'remove autoLoad: false: 3D must load before the renderer',
    });
    expect(find(checks, '3d-pixi').status).toBe('ok');
  });

  it('emits no klipp rows when the app does not use klipp', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/core': '^1' } }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['firebase'] }\n", 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(checks.filter((c) => c.id.startsWith('klipp'))).toEqual([]);
  });

  it('fails klipp-plugin when the config lists klipp and the plugin is not installed', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name: 'app' }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['3d', 'klipp'] }\n", 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'klipp-plugin')).toMatchObject({ status: 'fail', hint: 'npx caper add klipp' });
    expect(find(checks, 'klipp-engine')).toBeUndefined();
    expect(find(checks, 'klipp-config')).toMatchObject({ status: 'ok', label: "'klipp' is in plugins, after '3d'" });
  });

  it('reports a healthy klipp install', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/plugin-klipp': '0.7.7' } }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['3d', 'klipp'] }\n", 'utf-8');
    writeInstalled(cwd, '@caperjs/plugin-klipp', { version: '0.7.7', peerDependencies: { '@pmndrs/klipp': '0.17.0' } });
    writeInstalled(cwd, '@pmndrs/klipp', { version: '0.17.0' });

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'klipp-plugin')).toMatchObject({ status: 'ok', label: '@caperjs/plugin-klipp 0.7.7' });
    expect(find(checks, 'klipp-engine')).toMatchObject({ status: 'ok', label: '@pmndrs/klipp 0.17.0' });
    expect(find(checks, 'klipp-config')).toMatchObject({ status: 'ok', label: "'klipp' is in plugins, after '3d'" });
  });

  it('fails klipp-engine when @pmndrs/klipp is missing or a different version', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/plugin-klipp': '0.7.7' } }), 'utf-8');
    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['3d', 'klipp'] }\n", 'utf-8');
    fs.writeFileSync(path.join(cwd, 'pnpm-lock.yaml'), '', 'utf-8');
    writeInstalled(cwd, '@caperjs/plugin-klipp', { version: '0.7.7', peerDependencies: { '@pmndrs/klipp': '0.17.0' } });

    const missing = await runChecks(cwd, { online: false });
    expect(find(missing, 'klipp-engine')).toMatchObject({ status: 'fail', label: '@pmndrs/klipp not installed', hint: 'npx caper add klipp' });

    writeInstalled(cwd, '@pmndrs/klipp', { version: '0.16.0' });
    const different = await runChecks(cwd, { online: false });
    expect(find(different, 'klipp-engine')).toMatchObject({
      status: 'fail',
      label: '@pmndrs/klipp 0.16.0, plugin needs 0.17.0',
      hint: 'pnpm add @pmndrs/klipp@0.17.0',
    });
  });

  it('warns when the plugin does not say which @pmndrs/klipp it needs', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/plugin-klipp': '0.7.7' } }), 'utf-8');
    writeInstalled(cwd, '@caperjs/plugin-klipp', { version: '0.7.7', peerDependencies: {} });

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'klipp-engine').status).toBe('warn');
    expect(find(checks, 'klipp-engine').label).toContain('@pmndrs/klipp');
    expect(find(checks, 'klipp-engine').label).not.toMatch(/needs\s+[^\s]+/);
    expect(find(checks, 'klipp-config')).toMatchObject({
      status: 'warn',
      label: "@caperjs/plugin-klipp installed but 'klipp' is not in plugins",
      hint: 'npx caper add klipp',
    });
  });

  it('warns about an unlisted klipp dependency even before the plugin is installed', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ devDependencies: { '@caperjs/plugin-klipp': '0.7.7' } }), 'utf-8');

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'klipp-config')).toMatchObject({ status: 'warn', hint: 'npx caper add klipp' });
  });

  it('fails klipp-config when klipp is listed without 3d or before it', async () => {
    const cwd = makeTempDir();
    fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/plugin-klipp': '0.7.7' } }), 'utf-8');
    writeInstalled(cwd, '@caperjs/plugin-klipp', { version: '0.7.7', peerDependencies: { '@pmndrs/klipp': '0.17.0' } });
    writeInstalled(cwd, '@pmndrs/klipp', { version: '0.17.0' });

    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['klipp'] }\n", 'utf-8');
    const solo = await runChecks(cwd, { online: false });
    expect(find(solo, 'klipp-config')).toMatchObject({
      status: 'fail',
      hint: "list '3d' before 'klipp' in plugins",
    });

    fs.writeFileSync(path.join(cwd, 'caper.config.ts'), "export default { plugins: ['klipp', '3d'] }\n", 'utf-8');
    const reversed = await runChecks(cwd, { online: false });
    expect(find(reversed, 'klipp-config')).toMatchObject({
      status: 'fail',
      hint: "list '3d' before 'klipp' in plugins",
    });
  });

  it('reports a linked package missing its build', async () => {
    const cwd = makeTempDir();
    const checkout = path.join(cwd, 'checkout');
    fs.mkdirSync(path.join(checkout, 'src'), { recursive: true });
    fs.writeFileSync(path.join(checkout, 'src/a.ts'), '// a', 'utf-8');

    const linkPath = path.join(cwd, 'node_modules/@caperjs/core');
    fs.mkdirSync(path.dirname(linkPath), { recursive: true });
    fs.symlinkSync(checkout, linkPath, 'dir');

    const checks = await runChecks(cwd, { online: false });
    const link = find(checks, 'link');

    expect(link.status).toBe('fail');
    expect(link.label).toContain('linked from');
    expect(link.hint).toContain('pnpm build');
  });

  it('reports a linked package ok when the build is newer than source', async () => {
    const cwd = makeTempDir();
    const checkout = path.join(cwd, 'checkout');

    fs.mkdirSync(path.join(checkout, 'src'), { recursive: true });
    fs.writeFileSync(path.join(checkout, 'src/a.ts'), '// a', 'utf-8');
    setMtime(path.join(checkout, 'src/a.ts'), 50);

    fs.mkdirSync(path.join(checkout, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(checkout, 'lib/caper.mjs'), '// build', 'utf-8');
    setMtime(path.join(checkout, 'lib/caper.mjs'), 10);

    const linkPath = path.join(cwd, 'node_modules/@caperjs/core');
    fs.mkdirSync(path.dirname(linkPath), { recursive: true });
    fs.symlinkSync(checkout, linkPath, 'dir');

    const checks = await runChecks(cwd, { online: false });
    const link = find(checks, 'link');

    expect(link.status).toBe('ok');
    expect(link.label).toContain('linked from');
  });
});

describe('parseRustcVersion', () => {
  it('parses a normal rustc --version line', () => {
    expect(parseRustcVersion('rustc 1.98.1 (48a229cea 2026-09-01)')).toBe('1.98.1');
  });

  it('returns null for garbage input', () => {
    expect(parseRustcVersion('command not found')).toBeNull();
    expect(parseRustcVersion('')).toBeNull();
    expect(parseRustcVersion(undefined)).toBeNull();
  });
});

function writeTauriConf(cwd, overrides = {}) {
  fs.mkdirSync(path.join(cwd, 'src-tauri'), { recursive: true });
  fs.writeFileSync(
    path.join(cwd, 'src-tauri/tauri.conf.json'),
    JSON.stringify(
      {
        identifier: 'dev.caper.my-game',
        build: {
          frontendDist: '../dist',
          devUrl: 'http://localhost:3123',
          beforeDevCommand: 'pnpm vite --port 3123',
          beforeBuildCommand: 'pnpm run build',
        },
        app: { windows: [{ title: 'My Game', width: 1280, height: 720 }], security: { csp: null } },
        ...overrides,
      },
      null,
      2,
    ),
    'utf-8',
  );
}

function writeTauriCli(cwd, version) {
  const dir = path.join(cwd, 'node_modules/@tauri-apps/cli');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: '@tauri-apps/cli', version }), 'utf-8');
}

function makeRun(responses) {
  return (cmd, args) => {
    const key = `${cmd} ${args.join(' ')}`;
    if (key in responses) {
      const value = responses[key];
      if (value instanceof Error) throw value;
      return value;
    }
    throw new Error(`unstubbed command in test: ${key}`);
  };
}

describe('runChecks native rows', () => {
  it('are absent when src-tauri does not exist', async () => {
    const cwd = makeTempDir();

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'native-rust')).toBeUndefined();
    expect(find(checks, 'native-tauri-cli')).toBeUndefined();
    expect(find(checks, 'native-identifier')).toBeUndefined();
    expect(find(checks, 'native-dev-port')).toBeUndefined();
    expect(find(checks, 'native-xcode-clt')).toBeUndefined();
  });

  it('report rustc ok when the version is new enough', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, {
      online: false,
      run: makeRun({ 'rustc --version': 'rustc 1.98.1 (48a229cea 2026-09-01)' }),
    });

    const rust = find(checks, 'native-rust');
    expect(rust.status).toBe('ok');
    expect(rust.label).toContain('1.98.1');
  });

  it('fails rustc when the version is below 1.88.0', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, {
      online: false,
      run: makeRun({ 'rustc --version': 'rustc 1.87.0 (abc 2025-01-01)' }),
    });

    const rust = find(checks, 'native-rust');
    expect(rust.status).toBe('fail');
    expect(rust.hint).toMatch(/rustup/);
  });

  it('fails rustc when it is not installed', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, {
      online: false,
      run: makeRun({ 'rustc --version': new Error('command not found') }),
    });

    const rust = find(checks, 'native-rust');
    expect(rust.status).toBe('fail');
    expect(rust.hint).toMatch(/rustup\.rs/);
  });

  it('reports native-tauri-cli ok when @tauri-apps/cli major 2 is resolvable', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    expect(find(checks, 'native-tauri-cli').status).toBe('ok');
  });

  it('fails native-tauri-cli when @tauri-apps/cli is missing', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    const tauriCli = find(checks, 'native-tauri-cli');
    expect(tauriCli.status).toBe('fail');
    expect(tauriCli.hint).toMatch(/caper native init/);
  });

  it('warns native-tauri-cli on a non-2 major version', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '1.6.0');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    expect(find(checks, 'native-tauri-cli').status).toBe('warn');
  });

  it('fails native-identifier on the tauri placeholder', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd, { identifier: 'com.tauri.dev' });
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    expect(find(checks, 'native-identifier').status).toBe('fail');
  });

  it('warns native-identifier on the dev.caper.* default', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd, { identifier: 'dev.caper.my-game' });
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    const identifier = find(checks, 'native-identifier');
    expect(identifier.status).toBe('warn');
    expect(identifier.hint).toMatch(/before shipping/);
  });

  it('passes native-identifier for a real identifier', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd, { identifier: 'dev.caperjs.kitchensink' });
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    expect(find(checks, 'native-identifier').status).toBe('ok');
  });

  it('fails native-identifier when tauri.conf.json is unreadable', async () => {
    const cwd = makeTempDir();
    fs.mkdirSync(path.join(cwd, 'src-tauri'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'src-tauri/tauri.conf.json'), '{ not json', 'utf-8');
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    expect(find(checks, 'native-identifier').status).toBe('fail');
  });

  it('warns native-dev-port when beforeDevCommand port differs from devUrl', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd, {
      build: {
        frontendDist: '../dist',
        devUrl: 'http://localhost:3123',
        beforeDevCommand: 'pnpm vite --port 3200',
        beforeBuildCommand: 'pnpm run build',
      },
    });
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    expect(find(checks, 'native-dev-port').status).toBe('warn');
  });

  it('warns native-dev-port when devUrl is the shared default port 3000', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd, {
      build: {
        frontendDist: '../dist',
        devUrl: 'http://localhost:3000',
        beforeDevCommand: 'pnpm vite',
        beforeBuildCommand: 'pnpm run build',
      },
    });
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    const devPort = find(checks, 'native-dev-port');
    expect(devPort.status).toBe('warn');
    expect(devPort.hint).toMatch(/collides/);
  });

  it('passes native-dev-port for a consistent non-3000 port', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd, {
      build: {
        frontendDist: '../dist',
        devUrl: 'http://localhost:3123',
        beforeDevCommand: 'pnpm vite --port 3123',
        beforeBuildCommand: 'pnpm run build',
      },
    });
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    expect(find(checks, 'native-dev-port').status).toBe('ok');
  });

  it('reports native-xcode-clt ok on darwin when xcode-select succeeds', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, {
      online: false,
      platform: 'darwin',
      run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()', 'xcode-select -p': '/Library/Developer/CommandLineTools' }),
    });

    expect(find(checks, 'native-xcode-clt').status).toBe('ok');
  });

  it('fails native-xcode-clt on darwin when xcode-select fails', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, {
      online: false,
      platform: 'darwin',
      run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()', 'xcode-select -p': new Error('not installed') }),
    });

    expect(find(checks, 'native-xcode-clt').status).toBe('fail');
  });

  it('omits native-xcode-clt on non-darwin platforms', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, {
      online: false,
      platform: 'linux',
      run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }),
    });

    expect(find(checks, 'native-xcode-clt')).toBeUndefined();
  });
});

function writePluginAppPkg(cwd) {
  fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ dependencies: { '@caperjs/plugin-tauri': '^1' } }), 'utf-8');
}

function writeCargoToml(cwd, { withStorePlugin = true } = {}) {
  fs.writeFileSync(
    path.join(cwd, 'src-tauri/Cargo.toml'),
    withStorePlugin ? '[dependencies]\ntauri-plugin-store = "2"\n' : '[dependencies]\ntauri = "2"\n',
    'utf-8',
  );
}

function writeCapabilities(cwd, permissions = ['core:default', ...TAURI_PLUGIN_PERMISSIONS]) {
  fs.mkdirSync(path.join(cwd, 'src-tauri/capabilities'), { recursive: true });
  fs.writeFileSync(
    path.join(cwd, 'src-tauri/capabilities/default.json'),
    JSON.stringify({ $schema: '../gen/schemas/desktop-schema.json', identifier: 'default', windows: ['main'], permissions }),
    'utf-8',
  );
}

describe('runChecks native-plugin row', () => {
  it('is absent when src-tauri exists but the app does not depend on @caperjs/plugin-tauri', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    expect(find(checks, 'native-plugin')).toBeUndefined();
  });

  it('is absent when the app depends on the plugin but src-tauri does not exist', async () => {
    const cwd = makeTempDir();
    writePluginAppPkg(cwd);

    const checks = await runChecks(cwd, { online: false });

    expect(find(checks, 'native-plugin')).toBeUndefined();
  });

  it('fails when Cargo.toml is unreadable', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');
    writePluginAppPkg(cwd);

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });
    const row = find(checks, 'native-plugin');

    expect(row.status).toBe('fail');
    expect(row.label).toContain('Cargo.toml');
    expect(row.hint).toMatch(/caper native plugin/);
  });

  it('fails when Cargo.toml is missing tauri-plugin-store', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');
    writePluginAppPkg(cwd);
    writeCargoToml(cwd, { withStorePlugin: false });

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });
    const row = find(checks, 'native-plugin');

    expect(row.status).toBe('fail');
    expect(row.hint).toMatch(/caper native plugin/);
  });

  it('warns when window permissions are missing from capabilities/default.json', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');
    writePluginAppPkg(cwd);
    writeCargoToml(cwd);
    writeCapabilities(cwd, ['core:default']);

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });
    const row = find(checks, 'native-plugin');

    expect(row.status).toBe('warn');
    expect(row.label).toContain('core:window:allow-set-fullscreen');
  });

  it('fails when capabilities/default.json is unreadable', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');
    writePluginAppPkg(cwd);
    writeCargoToml(cwd);
    // no capabilities/default.json written

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });
    const row = find(checks, 'native-plugin');

    expect(row.status).toBe('fail');
    expect(row.hint).toMatch(/caper native plugin/);
  });

  it('is ok when Cargo.toml has the store plugin and all window permissions are present', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');
    writePluginAppPkg(cwd);
    writeCargoToml(cwd);
    writeCapabilities(cwd);

    const checks = await runChecks(cwd, { online: false, run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()' }) });

    expect(find(checks, 'native-plugin').status).toBe('ok');
  });
});

describe('runChecks native-android rows', () => {
  const STOCK_ACTIVITY = 'package x.y.z\n\nclass MainActivity : TauriActivity()\n';

  function scaffoldAndroid(cwd, { buildRs = 'fn main() { tauri_build::build() }\n', activity = STOCK_ACTIVITY } = {}) {
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');
    fs.writeFileSync(path.join(cwd, 'src-tauri/build.rs'), buildRs, 'utf-8');
    const javaDir = path.join(cwd, 'src-tauri/gen/android/app/src/main/java/x/y/z');
    fs.mkdirSync(javaDir, { recursive: true });
    fs.writeFileSync(path.join(javaDir, 'MainActivity.kt'), activity, 'utf-8');
    const bin = path.join(cwd, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'rustup'), '', 'utf-8');
    const ndk = path.join(cwd, 'ndk');
    const java = path.join(cwd, 'java');
    fs.mkdirSync(ndk);
    fs.mkdirSync(java);
    return { bin, ndk, java };
  }

  const allTargets = 'aarch64-linux-android\narmv7-linux-androideabi\ni686-linux-android\nx86_64-linux-android\n';

  function check(cwd, env, responses = { 'rustup target list --installed': allTargets }, loadConfig = () => ({}), extra = {}) {
    return runChecks(cwd, {
      ...extra,
      loadConfig,
      online: false,
      platform: 'linux',
      env,
      homedir: path.join(cwd, 'home'),
      run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()', ...responses }),
    });
  }

  it('are absent when src-tauri/gen/android does not exist', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');

    const checks = await check(cwd, {});

    for (const id of ['native-android-rust', 'native-android-ndk', 'native-android-java', 'native-android-16kb', 'native-android-bars']) {
      expect(find(checks, id)).toBeUndefined();
    }
  });

  it('are all ok on a fully set-up app', async () => {
    const cwd = makeTempDir();
    const { bin, ndk, java } = scaffoldAndroid(cwd, {
      buildRs: 'fn main() { println!("cargo:rustc-link-arg=-Wl,-z,max-page-size=16384"); }\n',
      activity: 'controller.hide(WindowInsetsCompat.Type.systemBars())',
    });

    const checks = await check(cwd, { PATH: bin, NDK_HOME: ndk, JAVA_HOME: java });

    for (const id of ['native-android-rust', 'native-android-ndk', 'native-android-java', 'native-android-16kb', 'native-android-bars']) {
      expect(find(checks, id).status).toBe('ok');
    }
  });

  it('fails native-android-rust when a target is missing', async () => {
    const cwd = makeTempDir();
    const { bin, ndk, java } = scaffoldAndroid(cwd);

    const checks = await check(cwd, { PATH: bin, NDK_HOME: ndk, JAVA_HOME: java }, { 'rustup target list --installed': 'aarch64-linux-android\n' });

    const row = find(checks, 'native-android-rust');
    expect(row.status).toBe('fail');
    expect(row.label).toMatch(/armv7-linux-androideabi/);
    expect(row.hint).toMatch(/caper native android/);
  });

  it('warns native-android-rust when Homebrew rustc comes first on the real PATH', async () => {
    const cwd = makeTempDir();
    const { bin, ndk, java } = scaffoldAndroid(cwd);
    const brew = '/opt/homebrew/bin';
    const exists = (p) => p === path.join(brew, 'rustc') || (!p.startsWith(brew) && fs.existsSync(p));

    const checks = await check(cwd, { PATH: `${brew}:${bin}`, NDK_HOME: ndk, JAVA_HOME: java }, undefined, undefined, { exists });

    const row = find(checks, 'native-android-rust');
    expect(row.status).toBe('warn');
    expect(row.label).toMatch(/Homebrew's rustc comes first on PATH/);
    expect(row.hint).toBe(`export PATH="${bin}:$PATH"`);
  });

  it('keeps native-android-rust ok when rustup comes before Homebrew rustc', async () => {
    const cwd = makeTempDir();
    const { bin, ndk, java } = scaffoldAndroid(cwd);
    const brew = '/opt/homebrew/bin';
    fs.writeFileSync(path.join(bin, 'rustc'), '', 'utf-8');
    const exists = (p) => p === path.join(brew, 'rustc') || (!p.startsWith(brew) && fs.existsSync(p));

    const checks = await check(cwd, { PATH: `${bin}:${brew}`, NDK_HOME: ndk, JAVA_HOME: java }, undefined, undefined, { exists });

    expect(find(checks, 'native-android-rust').status).toBe('ok');
  });

  it('fails native-android-rust when rustup cannot be found', async () => {
    const cwd = makeTempDir();
    const { ndk, java } = scaffoldAndroid(cwd);

    const checks = await check(cwd, { PATH: path.join(cwd, 'nowhere'), NDK_HOME: ndk, JAVA_HOME: java }, {});

    expect(find(checks, 'native-android-rust').status).toBe('fail');
  });

  it('passes native-android-ndk / -java when unset but resolvable, since the scripts set them', async () => {
    const cwd = makeTempDir();
    const { bin, java } = scaffoldAndroid(cwd);
    const sdk = path.join(cwd, 'sdk');
    fs.mkdirSync(path.join(sdk, 'ndk/27.0.12077973'), { recursive: true });
    fs.mkdirSync(path.join(sdk, 'ndk/27.1.12297006'), { recursive: true });

    const checks = await check(cwd, { PATH: bin, ANDROID_HOME: sdk, JAVA_HOME: java });

    const ndk = find(checks, 'native-android-ndk');
    expect(ndk.status).toBe('ok');
    expect(ndk.label).toContain(path.join(sdk, 'ndk/27.1.12297006'));
    expect(ndk.hint).toBeUndefined();
    expect(find(checks, 'native-android-java').status).toBe('ok');
  });

  it('fails native-android-ndk / -java when neither set nor resolvable', async () => {
    const cwd = makeTempDir();
    const { bin } = scaffoldAndroid(cwd);

    const checks = await check(cwd, { PATH: bin });

    expect(find(checks, 'native-android-ndk').status).toBe('fail');
    expect(find(checks, 'native-android-java').status).toBe('fail');
  });

  it('fails native-android-java when JAVA_HOME points at a missing directory', async () => {
    const cwd = makeTempDir();
    const { bin, ndk } = scaffoldAndroid(cwd);

    const checks = await check(cwd, { PATH: bin, NDK_HOME: ndk, JAVA_HOME: path.join(cwd, 'gone') });

    expect(find(checks, 'native-android-java').status).toBe('fail');
  });

  it('fails native-android-16kb and warns native-android-bars on the stock files', async () => {
    const cwd = makeTempDir();
    const { bin, ndk, java } = scaffoldAndroid(cwd);

    const checks = await check(cwd, { PATH: bin, NDK_HOME: ndk, JAVA_HOME: java });

    const pageSize = find(checks, 'native-android-16kb');
    expect(pageSize.status).toBe('fail');
    expect(pageSize.hint).toMatch(/caper native android/);
    expect(find(checks, 'native-android-bars').status).toBe('warn');
  });

  describe('native-android-orientation', () => {
    const MANIFEST = '<manifest>\n  <application>\n    <activity\n      android:name=".MainActivity"\n      android:exported="true">\n    </activity>\n  </application>\n</manifest>\n';
    const manifestPath = (cwd) => path.join(cwd, 'src-tauri/gen/android/app/src/main/AndroidManifest.xml');
    const writeManifest = (cwd, value) =>
      fs.writeFileSync(
        manifestPath(cwd),
        value ? MANIFEST.replace('android:name=".MainActivity"', `android:name=".MainActivity"\n      android:screenOrientation="${value}"`) : MANIFEST,
        'utf-8',
      );

    async function orientationRow(cwd, loadConfig) {
      const { bin, ndk, java } = fs.existsSync(path.join(cwd, 'bin')) ? { bin: path.join(cwd, 'bin'), ndk: path.join(cwd, 'ndk'), java: path.join(cwd, 'java') } : scaffoldAndroid(cwd);
      return find(await check(cwd, { PATH: bin, NDK_HOME: ndk, JAVA_HOME: java }, undefined, loadConfig), 'native-android-orientation');
    }

    it('is absent when src-tauri/gen/android does not exist', async () => {
      const cwd = makeTempDir();
      writeTauriConf(cwd);
      writeTauriCli(cwd, '2.11.4');
      const checks = await check(cwd, {}, undefined, () => ({ orientation: 'portrait' }));
      expect(find(checks, 'native-android-orientation')).toBeUndefined();
    });

    it('is ok with no orientation lock when neither side sets one', async () => {
      const cwd = makeTempDir();
      scaffoldAndroid(cwd);
      writeManifest(cwd);
      const row = await orientationRow(cwd, () => ({}));
      expect(row.status).toBe('ok');
      expect(row.label).toMatch(/no orientation lock/);
    });

    it('is ok when the manifest matches caper.config', async () => {
      const cwd = makeTempDir();
      scaffoldAndroid(cwd);
      writeManifest(cwd, 'sensorLandscape');
      expect((await orientationRow(cwd, () => ({ orientation: 'landscape' }))).status).toBe('ok');
    });

    it('warns with the caper native android hint on a mismatch', async () => {
      const cwd = makeTempDir();
      scaffoldAndroid(cwd);
      writeManifest(cwd, 'portrait');
      const row = await orientationRow(cwd, () => ({ orientation: 'landscape' }));
      expect(row.status).toBe('warn');
      expect(row.hint).toBe('caper native android');
    });

    it('warns when caper.config sets an orientation the manifest lacks', async () => {
      const cwd = makeTempDir();
      scaffoldAndroid(cwd);
      writeManifest(cwd);
      const row = await orientationRow(cwd, () => ({ orientation: 'portrait' }));
      expect(row.status).toBe('warn');
      expect(row.hint).toBe('caper native android');
    });

    it('warns when the manifest has a lock but caper.config sets none', async () => {
      const cwd = makeTempDir();
      scaffoldAndroid(cwd);
      writeManifest(cwd, 'portrait');
      const row = await orientationRow(cwd, () => ({}));
      expect(row.status).toBe('warn');
      expect(row.hint).toMatch(/caper\.config\.ts/);
    });

    it('warns when caper.config orientation cannot be read', async () => {
      const cwd = makeTempDir();
      scaffoldAndroid(cwd);
      writeManifest(cwd);
      const row = await orientationRow(cwd, () => {
        throw new Error('boom');
      });
      expect(row.status).toBe('warn');
      expect(row.label).toMatch(/could not read caper\.config\.ts orientation/);
    });
  });
});

describe('runChecks native-ios rows', () => {
  const IOS_IDS = ['native-ios-xcode', 'native-ios-rust', 'native-ios-tools', 'native-ios-team', 'native-ios-plist', 'native-ios-orientation'];
  const allTargets = 'aarch64-apple-ios\naarch64-apple-ios-sim\nx86_64-apple-ios\n';
  const XCODE = '/Applications/Xcode.app/Contents/Developer\n';

  function scaffoldIos(cwd, { conf = {}, plist = renderInfoIosPlist(undefined), tools = ['rustup', 'pod', 'xcodegen'] } = {}) {
    writeTauriConf(cwd, conf);
    writeTauriCli(cwd, '2.11.4');
    fs.mkdirSync(path.join(cwd, 'src-tauri/gen/apple'), { recursive: true });
    if (plist !== null) fs.writeFileSync(path.join(cwd, 'src-tauri/Info.ios.plist'), plist, 'utf-8');
    const bin = path.join(cwd, 'bin');
    fs.mkdirSync(bin);
    for (const tool of tools) fs.writeFileSync(path.join(bin, tool), '', 'utf-8');
    return bin;
  }

  function check(cwd, { env, responses = {}, loadConfig = () => ({}), platform = 'darwin', exists } = {}) {
    return runChecks(cwd, {
      loadConfig,
      online: false,
      platform,
      env: env ?? { PATH: path.join(cwd, 'bin') },
      homedir: path.join(cwd, 'home'),
      // Only the temp dir is real: the machine's own /opt/homebrew must not leak into tests.
      exists: exists ?? ((p) => p.startsWith(cwd) && fs.existsSync(p)),
      run: makeRun({ 'rustc --version': 'rustc 1.98.1 ()', 'xcode-select -p': XCODE, 'rustup target list --installed': allTargets, ...responses }),
    });
  }

  it('are absent when src-tauri/gen/apple does not exist', async () => {
    const cwd = makeTempDir();
    writeTauriConf(cwd);
    writeTauriCli(cwd, '2.11.4');
    const checks = await check(cwd);
    for (const id of IOS_IDS) expect(find(checks, id)).toBeUndefined();
  });

  it('are absent off macOS', async () => {
    const cwd = makeTempDir();
    scaffoldIos(cwd);
    const checks = await check(cwd, { platform: 'linux' });
    for (const id of IOS_IDS) expect(find(checks, id)).toBeUndefined();
  });

  it('are all ok on a fully set-up app', async () => {
    const cwd = makeTempDir();
    scaffoldIos(cwd, { conf: { bundle: { iOS: { developmentTeam: 'ABCDE12345' } } } });
    const checks = await check(cwd);
    for (const id of IOS_IDS) expect(find(checks, id).status).toBe('ok');
    expect(find(checks, 'native-ios-team').label).toContain('ABCDE12345');
  });

  it('fails native-ios-xcode with the xcode-select hint when only the Command Line Tools are selected', async () => {
    const cwd = makeTempDir();
    scaffoldIos(cwd);
    const row = find(await check(cwd, { responses: { 'xcode-select -p': '/Library/Developer/CommandLineTools\n' } }), 'native-ios-xcode');
    expect(row.status).toBe('fail');
    expect(row.hint).toMatch(/sudo xcode-select -s \/Applications\/Xcode\.app/);
  });

  it('fails native-ios-rust when a target is missing, and when rustup is missing', async () => {
    const cwd = makeTempDir();
    scaffoldIos(cwd);
    const row = find(await check(cwd, { responses: { 'rustup target list --installed': 'aarch64-apple-ios\n' } }), 'native-ios-rust');
    expect(row.status).toBe('fail');
    expect(row.label).toMatch(/aarch64-apple-ios-sim/);
    expect(row.hint).toMatch(/caper native ios/);

    fs.rmSync(path.join(cwd, 'bin/rustup'));
    expect(find(await check(cwd), 'native-ios-rust').status).toBe('fail');
  });

  it('warns native-ios-rust when Homebrew rustc comes first on the real PATH', async () => {
    const cwd = makeTempDir();
    const bin = scaffoldIos(cwd);
    const brew = '/opt/homebrew/bin';
    const exists = (p) => p === path.join(brew, 'rustc') || (p.startsWith(cwd) && fs.existsSync(p));
    const row = find(await check(cwd, { env: { PATH: `${brew}:${bin}` }, exists }), 'native-ios-rust');
    expect(row.status).toBe('warn');
    expect(row.hint).toBe(`export PATH="${bin}:$PATH"`);
  });

  it('fails native-ios-tools naming the missing tools', async () => {
    const cwd = makeTempDir();
    scaffoldIos(cwd, { tools: ['rustup'] });
    const row = find(await check(cwd), 'native-ios-tools');
    expect(row.status).toBe('fail');
    expect(row.label).toMatch(/pod[\s\S]*xcodegen/);
    expect(row.hint).toMatch(/brew install cocoapods xcodegen/);
  });

  it('warns native-ios-team when no team is set, and takes APPLE_DEVELOPMENT_TEAM', async () => {
    const cwd = makeTempDir();
    const bin = scaffoldIos(cwd);
    const row = find(await check(cwd), 'native-ios-team');
    expect(row.status).toBe('warn');
    expect(row.label).toMatch(/Simulator/);
    expect(row.hint).toBe('caper native ios --team <ID>');

    const fromEnv = find(await check(cwd, { env: { PATH: bin, APPLE_DEVELOPMENT_TEAM: 'ENV1234567' } }), 'native-ios-team');
    expect(fromEnv.status).toBe('ok');
    expect(fromEnv.label).toContain('ENV1234567');
  });

  it('warns native-ios-plist when Info.ios.plist is missing or keeps the status bar', async () => {
    const cwd = makeTempDir();
    scaffoldIos(cwd, { plist: null });
    const row = find(await check(cwd), 'native-ios-plist');
    expect(row.status).toBe('warn');
    expect(row.hint).toBe('caper native ios');
  });

  describe('native-ios-orientation', () => {
    it('is ok when caper.config matches Info.ios.plist', async () => {
      const cwd = makeTempDir();
      scaffoldIos(cwd, { plist: renderInfoIosPlist('landscape') });
      const row = find(await check(cwd, { loadConfig: () => ({ orientation: 'landscape' }) }), 'native-ios-orientation');
      expect(row.status).toBe('ok');
      expect(row.label).toMatch(/landscape/);
    });

    it('warns with the caper native ios hint on a mismatch or a missing lock', async () => {
      const cwd = makeTempDir();
      scaffoldIos(cwd, { plist: renderInfoIosPlist('portrait') });
      const mismatch = find(await check(cwd, { loadConfig: () => ({ orientation: 'landscape' }) }), 'native-ios-orientation');
      expect(mismatch.status).toBe('warn');
      expect(mismatch.hint).toBe('caper native ios');

      fs.writeFileSync(path.join(cwd, 'src-tauri/Info.ios.plist'), renderInfoIosPlist(undefined), 'utf-8');
      const missing = find(await check(cwd, { loadConfig: () => ({ orientation: 'portrait' }) }), 'native-ios-orientation');
      expect(missing.status).toBe('warn');
      expect(missing.hint).toBe('caper native ios');
    });

    it('warns when Info.ios.plist locks but caper.config sets none', async () => {
      const cwd = makeTempDir();
      scaffoldIos(cwd, { plist: renderInfoIosPlist('portrait') });
      const row = find(await check(cwd), 'native-ios-orientation');
      expect(row.status).toBe('warn');
      expect(row.hint).toMatch(/caper\.config\.ts/);
    });

    it('warns when caper.config orientation cannot be read', async () => {
      const cwd = makeTempDir();
      scaffoldIos(cwd);
      const row = find(
        await check(cwd, {
          loadConfig: () => {
            throw new Error('boom');
          },
        }),
        'native-ios-orientation',
      );
      expect(row.status).toBe('warn');
      expect(row.label).toMatch(/could not read caper\.config\.ts orientation/);
    });
  });
});
