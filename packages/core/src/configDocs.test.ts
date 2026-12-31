import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, test } from 'vitest';

const core = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const optionFiles = new Map([
  ['IApplicationOptions', 'core/interfaces/IApplicationOptions.ts'],
  ['SplashOptions', 'plugins/SceneManagerPlugin.ts'],
  ['ResizerPluginOptions', 'plugins/ResizerPlugin.ts'],
  ['i18nOptions', 'plugins/i18nPlugin.ts'],
  ['CaptionsOptions', 'plugins/captions/CaptionsPlugin.ts'],
  ['FocusManagerPluginOptions', 'plugins/focus/FocusManagerPlugin.ts'],
  ['InputManagerOptions', 'plugins/input/InputPlugin.ts'],
  ['IDataAdapterOptions', 'plugins/DataAdapter.ts'],
  ['AssetLoadingOptions', 'utils/types.ts'],
  ['GSAPPluginOptions', 'plugins/GSAPPlugin.ts'],
  ['BreakpointsConfig', 'plugins/breakpoints/types.ts'],
  ['GesturePluginOptions', 'plugins/gesture/types.ts'],
]);

test('config options have hover text, defaults, and compiling examples', () => {
  const config = ts.readConfigFile(join(core, 'tsconfig.json'), ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, core);
  const virtual = join(core, 'src/__configDocs__.ts');
  const statements = [
    "import { defineConfig } from './core/config';",
    'declare const Splash: any, Transition: any, MyGame: any, EN: any;',
    'declare const actions: any, controls: any, initialData: any, breakpoints: any;',
  ];
  const examples: { option: string; first: number; last: number }[] = [];
  const failures: string[] = [];

  for (const [typeName, path] of optionFiles) {
    const file = ts.createSourceFile(path, ts.sys.readFile(join(core, 'src', path))!, ts.ScriptTarget.Latest, true);
    const declaration = file.statements.find(
      (node): node is ts.InterfaceDeclaration | ts.TypeAliasDeclaration =>
        (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) && node.name.text === typeName,
    );
    if (!declaration) throw new Error(`Missing ${typeName} in ${path}`);
    const members = ts.isInterfaceDeclaration(declaration)
      ? declaration.members
      : ts.isTypeLiteralNode(declaration.type)
        ? declaration.type.members
        : [];
    const checkMembers = (properties: ts.NodeArray<ts.TypeElement> | readonly ts.TypeElement[], parent = ''): void => {
      for (const member of properties) {
        if (!ts.isPropertySignature(member)) continue;
        const name = member.name.getText(file);
        const option = typeName === 'IApplicationOptions' ? name : `${typeName}.${parent}${name}`;
        const docs = (member as ts.PropertySignature & { jsDoc?: ts.NodeArray<ts.JSDoc> }).jsDoc ?? [];
        const tags = ts.getJSDocTags(member);
        const tag = (kind: string) => tags.find((item) => item.tagName.text === kind);
        const description = docs.map((doc) => doc.comment).filter(Boolean).join(' ') || tag('deprecated')?.comment;
        if (!description) failures.push(`${option}: missing description`);
        if (typeName !== 'IApplicationOptions') {
          if (member.type && ts.isTypeLiteralNode(member.type)) checkMembers(member.type.members, `${parent}${name}.`);
          continue;
        }
        if (tag('deprecated')) continue;
        if (!tag('default')) failures.push(`${option}: missing @default`);
        const example = tag('example');
        if (!example?.comment) {
          failures.push(`${option}: missing @example`);
          continue;
        }
        const code = typeof example.comment === 'string' ? example.comment : example.comment.map((part) => part.text).join('');
        const first = statements.length + 1;
        statements.push(`defineConfig({ ...{ id: 'x' }, ${code} });`);
        examples.push({ option, first, last: statements.length });
      }
    };
    checkMembers(members);
  }

  const source = statements.join('\n');
  const host = ts.createCompilerHost(parsed.options);
  const original = host.getSourceFile.bind(host);
  host.getSourceFile = (name, languageVersion, onError, shouldCreateNewSourceFile) =>
    name === virtual ? ts.createSourceFile(name, source, languageVersion) : original(name, languageVersion, onError, shouldCreateNewSourceFile);
  const program = ts.createProgram([...parsed.fileNames, virtual], { ...parsed.options, noEmit: true }, host);
  for (const diagnostic of ts.getPreEmitDiagnostics(program)) {
    if (diagnostic.file?.fileName !== virtual) continue;
    const line = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1;
    const option = examples.find((item) => item.first <= line && line <= item.last)?.option ?? 'example setup';
    failures.push(`${option}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`);
  }
  expect(failures, failures.join('\n')).toEqual([]);
}, 30_000);
