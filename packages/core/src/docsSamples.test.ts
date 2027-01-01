import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, test } from 'vitest';

const core = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(core, '../..');
const guides = [join(core, 'extras/llms.txt'), join(core, 'extras/skills/caper/SKILL.md')];

type Sample = { guide: string; line: number; code: string; virtual: string; imports: number; bodyLine: number };

test('shipped TypeScript samples compile against source', () => {
  const config = ts.readConfigFile(join(core, 'tsconfig.json'), ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, core);
  const samples: Sample[] = [];
  const skips: string[] = [];

  for (const guide of guides) {
    const lines = readFileSync(guide, 'utf8').split('\n');
    for (let index = 0; index < lines.length; index++) {
      const fence = lines[index].match(/^\s*```(ts|tsx)\s*$/);
      if (!fence) continue;
      const end = lines.findIndex((line, at) => at > index && line.trim() === '```');
      if (end < 0) throw new Error(`${relative(repo, guide)}:${index + 1}: unclosed code fence`);
      const line = index + 2;
      const code = lines.slice(index + 1, end).join('\n');
      const skip = lines[index + 1]?.trimStart().match(/^\/\/ no-check: (.+)$/);
      if (skip) skips.push(`${relative(repo, guide)}:${line} ${skip[1]}`);
      else samples.push({ guide, line, code, virtual: join(core, `src/__docsSample${samples.length}.${fence[1]}`), imports: 0, bodyLine: 0 });
      index = end;
    }
  }

  const sources = new Map<string, string>();
  const appModule = join(core, 'src/__docsSampleApp__.ts');
  const sidebarModule = join(core, 'src/__docsSampleSidebar__.ts');
  const viewModule = join(core, 'src/__docsSampleView__.ts');
  sources.set(appModule, `export type MyApplication = import('./index').Application;`);
  sources.set(viewModule, 'export declare function SceneView(scene: unknown): any;');
  sources.set(sidebarModule, `export class Sidebar { constructor(_app: import('./index').Application) {} mount(): void {} }`);
  const fixture = join(core, 'src/__docsSampleFixture__.ts');
  sources.set(fixture, `import * as Core from './index';
import { Container as PixiContainer } from 'pixi.js';
import type { Entity3D, View3D } from '@caperjs/plugin-3d';
import '@caperjs/plugin-klipp';
declare module './utils/types' {
  interface AppTypeOverrides {
    SceneClasses: { level: typeof LevelScene };
    PopupClasses: { confirm: typeof ConfirmPopup };
    EntityClasses: { hero: typeof HeroEntity; car: typeof CarEntity };
  }
}
declare global {
  const view: View3D;
}
class LevelScene extends Core.Scene<{ levelId: number; difficulty: 'easy' | 'hard' } | { id: number }> {}
class ConfirmPopup extends Core.Popup<{ title: string; onOk: () => void }> {}
class HeroEntity extends PixiContainer { constructor(_props?: unknown) { super(); } }
declare const CarEntity: new (props?: { color?: number }) => Entity3D<{ color?: number }>;
`);
  for (const sample of samples) {
    const useScene = /\bthis\./.test(sample.code) && !/\bclass\s+\w+/.test(sample.code);
    const imports = sample.code.match(/^(?:(?:\/\/[^\n]*\n)?import[^\n]*\n)*/)?.[0] ?? '';
    const rawBody = sample.code.slice(imports.length);
    const body = /^(?:plugins|assets):/.test(rawBody.trimStart())
      ? `CaperCore.defineConfig({ id: 'docs', ${rawBody} });`
      : rawBody;
    sample.imports = imports ? imports.split('\n').length - 1 : 0;
    const names = ['defineScene', 'defineConfig', 'defineData', 'defineContexts', 'defineActions', 'defineButtons', 'defineControls', 'definePlugin', 'Focusable', 'Interactive', 'Container', 'Scene', 'SceneAssets', 'ScenePlugins', 'Signal', 'Factory'];
    const declarations = names.filter((name) => new RegExp(`\\b${name}\\b`).test(sample.code) &&
      !new RegExp(`\\bimport\\b[^\\n]*\\b${name}\\b|\\b(?:class|const|let|type|interface|function)\\s+${name}\\b`).test(sample.code))
      .map((name) => name === 'SceneAssets' || name === 'ScenePlugins'
        ? `type ${name} = CaperCore.${name};`
        : `declare const ${name}: typeof CaperCore.${name};`);
    const placeholders = ['actions', 'controls', 'contexts', 'buttons'].filter((name) =>
      !new RegExp(`\\b(?:const|let|var)\\s+${name}\\b`).test(sample.code));
    const header = [`import * as CaperCore from './index';`, 'declare const app: CaperCore.Application;',
      ...placeholders.map((name) => `declare const ${name}: any;`),
      'declare const doDelete: () => void, score: number, cb: (...args: any[]) => void;',
      'declare const KitchenSinkApplication: typeof CaperCore.Application;',
      'declare const Assets: typeof import("pixi.js").Assets;',
      ...(/\bimport\b[^\n]*\bGraphics\b/.test(sample.code) ? [] : ['type Graphics = import("pixi.js").Graphics;']),
      'declare const nameTag: CaperCore.Container;',
      'type GaugeProps = { x?: number };',
      'declare class Gauge extends CaperCore.Container { constructor(props?: GaugeProps); }',
      ...(/\bimport\b[^\n]*\bIFirebasePlugin\b/.test(sample.code) ? [] : ['type IFirebasePlugin = import("@caperjs/plugin-firebase").IFirebasePlugin;']),
      ...declarations].join('\n') + '\n';
    const wrapper = useScene ? 'class Example extends CaperCore.Scene { hero: any; mascot: any; container: any; player: any; _spine: any; store: any; async example() {\n' : '';
    const prefix = `${imports}${header}${wrapper}`;
    sample.bodyLine = prefix.split('\n').length;
    sources.set(sample.virtual, `${prefix}${body}\n${useScene ? '} }' : ''}\n`);
  }

  const options: ts.CompilerOptions = {
    ...parsed.options,
    noEmit: true,
    composite: false,
    rootDir: repo,
    jsx: ts.JsxEmit.Preserve,
    jsxFactory: 'CaperJSX.h',
    paths: { ...parsed.options.paths,
      'pixi.js': ['./node_modules/pixi.js'],
      '@caperjs/core': ['./src/index.ts'],
      '@caperjs/core/vite': ['./build/index.d.mts'],
      '@caperjs/plugin-firebase': ['../plugin-firebase/src/index.ts'],
      '@caperjs/plugin-3d': ['../plugin-3d/src/index.ts'],
      '@caperjs/plugin-klipp': ['../plugin-klipp/src/index.ts'],
      '@caperjs/solid': ['../plugin-solid/src/index.ts'],
      'solid-js': ['../plugin-solid/node_modules/solid-js'],
      '@/MyApplication': ['./src/__docsSampleApp__.ts'],
      '@/ui/sidebar': ['./src/__docsSampleSidebar__.ts'],
      '@/solid-demo/View': ['./src/__docsSampleView__.ts'],
    },
    baseUrl: core,
  };
  const host = ts.createCompilerHost(options);
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => sources.has(name) || fileExists(name);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, languageVersion, onError, shouldCreateNewSourceFile) =>
    sources.has(name) ? ts.createSourceFile(name, sources.get(name)!, languageVersion, true) : getSourceFile(name, languageVersion, onError, shouldCreateNewSourceFile);
  const program = ts.createProgram([join(core, 'src/types/framework.d.ts'), join(repo, 'packages/plugin-solid/jsx.d.ts'), ...sources.keys()], options, host);
  const failures = ts.getPreEmitDiagnostics(program).filter((diagnostic) => diagnostic.file && sources.has(diagnostic.file.fileName)).map((diagnostic) => {
    const sample = samples.find((item) => item.virtual === diagnostic.file!.fileName);
    const generatedLine = diagnostic.file!.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1;
    if (!sample) return `test fixture:${generatedLine}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`;
    const guideLine = sample.line + (generatedLine <= sample.imports ? generatedLine - 1 : sample.imports + generatedLine - sample.bodyLine);
    return `${relative(repo, sample.guide)}:${guideLine}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`;
  });
  expect(failures, `Checked ${samples.length} blocks; skipped ${skips.length}:\n${skips.join('\n')}\n${failures.join('\n')}`).toEqual([]);
}, 60_000);
