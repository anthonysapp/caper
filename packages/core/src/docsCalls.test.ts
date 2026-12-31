import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, test } from 'vitest';

const core = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(core, '../..');
const files = [join(repo, 'README.md'), join(core, 'README.md')];

function addFiles(dir: string, include: (name: string) => boolean): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) addFiles(path, include);
    else if (include(entry.name)) files.push(path);
  }
}

for (const name of readdirSync(join(repo, 'packages'))) {
  if (name.startsWith('plugin-')) {
    const readme = join(repo, 'packages', name, 'README.md');
    if (ts.sys.fileExists(readme)) files.push(readme);
  }
}
addFiles(join(core, 'extras'), () => true);
addFiles(join(repo, 'docs/wiki'), (name) => name.endsWith('.md'));
addFiles(join(core, 'cli'), (name) => name.startsWith('add') && name.endsWith('.mjs'));
addFiles(join(core, 'src'), (name) => name.endsWith('.ts') && !name.endsWith('.d.ts') && name !== 'docsCalls.test.ts');
files.push(join(repo, 'apps/kitchen-sink/src/scenes/framework/LevelScene.ts'));

test('documented app members exist on Application', () => {
  const exceptions = new Map([
    ['app.solid', 'explicit statement that Solid adds no app property'],
    ['app.X', 'placeholder column heading for plugin accessors'],
    ['app.make.x', 'placeholder for any factory method'],
    ['app.func.doX', 'placeholder for any core function'],
    ['app.signal.onX', 'placeholder for any core signal'],
    ['app.apk', 'file name'],
    ['app.security', 'key in tauri.conf.json'],
    ['app.security.csp', 'key in tauri.conf.json'],
    ['app.make.gauge', 'method registered by the ShapesPlugin in that example'],
  ]);
  const calls: { path: string; line: number; call: string }[] = [];
  for (const file of files) {
    const path = relative(repo, file);
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      if (path.includes('/src/') && !/^\s*(?:\/\/|\*|\/\*)/.test(line)) return;
      for (const match of line.matchAll(/\bapp\.([\w$]+)(?:\.([\w$]+))?/g)) {
        if (match[0] === 'app.d.ts' || exceptions.has(match[0])) continue;
        calls.push({ path, line: index + 1, call: match[0] });
      }
      if (path === 'packages/core/extras/llms.txt') {
        const row = line.match(/^\| `[^`]+` \| `(app\.\w+)` \| (.*) \|$/);
        if (row) {
          for (const member of row[2].split('. ')[0].split(', scene-scoped')[0].matchAll(/`([A-Za-z_$][\w$]*)(?:\([^`]*\))?`/g)) {
            calls.push({ path, line: index + 1, call: `${row[1]}.${member[1]}` });
          }
        }
      }
    });
  }

  const config = ts.readConfigFile(join(core, 'tsconfig.json'), ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, core);
  const virtual = join(core, 'src/__docsCalls__.ts');
  const source = `import type { Application } from './core/Application';\ndeclare const app: Application;\n${calls.map(({ call }) => `void ${call};`).join('\n')}`;
  const host = ts.createCompilerHost(parsed.options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, languageVersion, onError, shouldCreateNewSourceFile) =>
    name === virtual ? ts.createSourceFile(name, source, languageVersion) : getSourceFile(name, languageVersion, onError, shouldCreateNewSourceFile);
  const program = ts.createProgram([virtual], { ...parsed.options, noEmit: true }, host);
  const errors = ts.getPreEmitDiagnostics(program).filter((diagnostic) => diagnostic.file?.fileName === virtual && (diagnostic.code === 2339 || diagnostic.code === 2551));
  const bad = errors.map((diagnostic) => {
    const line = diagnostic.file!.getLineAndCharacterOfPosition(diagnostic.start!).line - 2;
    const { path, line: sourceLine, call } = calls[line];
    return `${path}:${sourceLine} ${call}`;
  });
  expect(bad, bad.join('\n')).toEqual([]);
}, 15_000);
