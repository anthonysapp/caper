import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const coreRequire = createRequire(import.meta.url);
const removedOptions = { useLayout: 'Layout is always on now. Delete this line.' };

/** The game's own TypeScript, or core's when the game has none or a version without the compiler API. */
function loadTypeScript(root) {
  try {
    const ts = createRequire(path.join(root, 'package.json'))('typescript');
    if (typeof ts.createProgram === 'function') return ts;
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND' && error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error;
  }
  return coreRequire('typescript');
}

/** What to say when the error is on an option that Caper removed. */
function removedOptionMessage(ts, file, diagnostic) {
  const covers = (node) => node.getStart(file) <= diagnostic.start && diagnostic.start < node.end;
  let message;
  const visit = (node) => {
    if (!covers(node)) return;
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name)) message = removedOptions[node.name.text];
    ts.forEachChild(node, visit);
  };
  if (diagnostic.start != null) ts.forEachChild(file, visit);
  return message;
}

/** Typecheck only the app config, with ambient declarations from its tsconfig. */
export function checkConfig(root) {
  const configPath = path.join(root, 'caper.config.ts');
  const tsconfigPath = path.join(root, 'tsconfig.json');
  if (!fs.existsSync(configPath) || !fs.existsSync(tsconfigPath)) return [];

  const ts = loadTypeScript(root);
  const tsconfig = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
  if (tsconfig.error) throw new Error(ts.flattenDiagnosticMessageText(tsconfig.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(tsconfig.config, ts.sys, root);
  const declarations = parsed.fileNames.filter((file) => file.endsWith('.d.ts'));
  const program = ts.createProgram([configPath, ...declarations], {
    ...parsed.options,
    noEmit: true,
    skipLibCheck: true,
    incremental: false,
    composite: false,
    noUnusedLocals: false,
    noUnusedParameters: false,
  });
  const file = program.getSourceFile(configPath);
  if (!file) return [];
  return [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)]
    .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
    .map((diagnostic) => {
      const position = file.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
      return {
        line: position.line + 1,
        column: position.character + 1,
        message: removedOptionMessage(ts, file, diagnostic)
          ?? ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '),
      };
    });
}

export function formatConfigErrors(errors) {
  return `caper.config.ts has ${errors.length} mistake(s):\n`
    + errors.map(({ line, column, message }) => `  caper.config.ts:${line}:${column}  ${message}`).join('\n');
}
