import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { ASSET_DTS_FILE_NAME, DTS_FILE_NAME } from './util.mjs';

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

function readTsconfig(ts, tsconfigPath) {
  const { config, error } = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  const project = ts.parseJsonConfigFileContent(config, ts.sys, path.dirname(tsconfigPath));
  if (project.errors.length) throw new Error(project.errors.map((diagnostic) =>
    ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')).join('\n'));
  return project;
}

/** Check the game's tsconfig, or just edited files and caper.config.ts. */
export function checkProject(root, files = []) {
  const tsconfigPath = path.join(root, 'tsconfig.json');
  if (!fs.existsSync(tsconfigPath)) throw new Error('tsconfig.json is missing');
  const ts = loadTypeScript(root);
  const configPath = path.resolve(root, 'caper.config.ts');
  const generated = [DTS_FILE_NAME, ASSET_DTS_FILE_NAME].map((name) => path.resolve(root, 'src/types', name));
  const project = findProject(ts, root, configPath, generated[0]);
  const declarations = project.fileNames.filter((file) => file.endsWith('.d.ts'));
  const selected = files.length
    ? [...files.map((file) => path.resolve(root, file)), configPath, ...declarations, ...generated]
    : [...project.fileNames, configPath, ...generated];
  const roots = [...new Set(selected.filter((file) => fs.existsSync(file)))];
  const program = ts.createProgram({
    rootNames: roots,
    options: { ...project.options, noEmit: true, incremental: false, composite: false },
    projectReferences: project.projectReferences,
  });
  const wanted = new Set([...files.map((file) => path.resolve(root, file)), configPath]);
  const problems = ts.getPreEmitDiagnostics(program)
    .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error
      && (!files.length || !diagnostic.file || wanted.has(path.resolve(diagnostic.file.fileName))))
    .map((diagnostic) => {
      const file = diagnostic.file;
      const position = file?.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
      return {
        file: file ? path.relative(root, file.fileName).replace(/\\/g, '/') : 'tsconfig.json',
        line: (position?.line ?? 0) + 1,
        column: (position?.character ?? 0) + 1,
        message: file === program.getSourceFile(configPath)
          ? removedOptionMessage(ts, file, diagnostic) ?? ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')
          : ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '),
        source: 'types',
      };
    });
  const configFile = program.getSourceFile(configPath);
  const bare = configFile?.statements.find((node) => ts.isExportAssignment(node) && ts.isObjectLiteralExpression(node.expression));
  if (bare) {
    const { line, character } = configFile.getLineAndCharacterOfPosition(bare.expression.getStart(configFile));
    problems.unshift({ file: 'caper.config.ts', line: line + 1, column: character + 1,
      message: 'Wrap this object in defineConfig({ ... }). Caper cannot read or check it otherwise.', source: 'types' });
  }
  // The game's own files first: in a linked setup the list can hold errors from Caper's source too.
  const outside = (problem) => Number(problem.file.startsWith('../'));
  return problems.sort((a, b) => outside(a) - outside(b));
}

/**
 * The settings to check the config with. In a game whose `tsconfig.json` only points at others, that is
 * the one that covers `caper.config.ts`, or else the one that covers the game's own source.
 */
function findProject(ts, root, configPath, appTypes) {
  const projects = new Map();
  const read = (file) => {
    if (projects.has(file) || !fs.existsSync(file)) return;
    const project = readTsconfig(ts, file);
    projects.set(file, project);
    project.projectReferences?.forEach((reference) => read(path.resolve(ts.resolveProjectReferencePath(reference))));
  };
  read(path.join(root, 'tsconfig.json'));
  const all = [...projects.values()];
  const covering = (target) => all.find((project) => project.fileNames.some((file) => path.resolve(file) === target));
  return covering(configPath) ?? covering(appTypes) ?? all[0];
}

/** Typecheck only the app config, with the declarations from its tsconfig and the ones Caper generates. */
export function checkConfig(root) {
  const configPath = path.resolve(root, 'caper.config.ts');
  if (!fs.existsSync(configPath) || !fs.existsSync(path.join(root, 'tsconfig.json'))) return [];

  const ts = loadTypeScript(root);
  const generated = [DTS_FILE_NAME, ASSET_DTS_FILE_NAME].map((name) => path.resolve(root, 'src/types', name));
  const project = findProject(ts, root, configPath, generated[0]);
  const declarations = new Set([
    ...project.fileNames.filter((file) => file.endsWith('.d.ts')).map((file) => path.resolve(file)),
    ...generated.filter((file) => fs.existsSync(file)),
  ]);
  const program = ts.createProgram([configPath, ...declarations], {
    ...project.options,
    noEmit: true,
    skipLibCheck: true,
    incremental: false,
    composite: false,
    noUnusedLocals: false,
    noUnusedParameters: false,
  });
  const file = program.getSourceFile(configPath);
  if (!file) return [];
  const at = (start) => {
    const { line, character } = file.getLineAndCharacterOfPosition(start);
    return { line: line + 1, column: character + 1 };
  };
  const bare = file.statements.find((node) => ts.isExportAssignment(node) && ts.isObjectLiteralExpression(node.expression));
  const unwrapped = bare ? [{
    ...at(bare.expression.getStart(file)),
    message: 'Wrap this object in defineConfig({ ... }). Caper cannot read or check it otherwise.',
  }] : [];
  const errors = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)]
    .filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
    .map((diagnostic) => ({
      ...at(diagnostic.start ?? 0),
      message: removedOptionMessage(ts, file, diagnostic)
        ?? ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '),
    }));
  return [...unwrapped, ...errors];
}

export function formatConfigErrors(errors) {
  return `caper.config.ts has ${errors.length} mistake(s):\n`
    + errors.map(({ line, column, message }) => `  caper.config.ts:${line}:${column}  ${message}`).join('\n');
}
