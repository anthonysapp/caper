/**
 * The `virtual:caper-config` module plus everything that guards it: TypeScript
 * checking of `caper.config.ts`, the build-time id/bundle/cycle checks, and the
 * generated `caper-app.d.ts` that types scene ids, action names and data keys.
 *
 * Config checking uses the project's TypeScript settings and generated types.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { AST_NODE_TYPES, parse } from '../internal/ast.mjs';
import {
  discoverEntities,
  discoverLocaleKeys,
  discoverPlugins,
  discoverPopups,
  discoverScenes,
  discoverUIs,
} from '../internal/discovery.mjs';
import { checkConfig, formatConfigErrors } from '../internal/configCheck.mjs';
import { cwd, DTS_FILE_NAME, logger } from '../internal/util.mjs';
import { runBuildTimeValidation } from '../internal/validate.mjs';

/** Type-only imports for configured npm plugins that ship declarations. */
export function pluginTypeImports(configObject, plugins) {
  if (configObject?.type !== AST_NODE_TYPES.ObjectExpression) return [];
  const property = configObject.properties.find(
    (p) => p.type === AST_NODE_TYPES.Property && p.key?.name === 'plugins',
  );
  let list = property?.value;
  while (['TSAsExpression', 'TSSatisfiesExpression', 'ParenthesizedExpression'].includes(list?.type)) {
    list = list.expression;
  }
  if (list?.type !== AST_NODE_TYPES.ArrayExpression) return [];

  const listedIds = new Set();
  for (const entry of list.elements) {
    const id = entry?.type === AST_NODE_TYPES.ArrayExpression ? entry.elements[0] : entry;
    if (id?.type === AST_NODE_TYPES.Literal && typeof id.value === 'string') listedIds.add(id.value);
  }

  return [...new Set(plugins
    .filter((p) => p.isLocal === false && p.active !== false && p.hasTypes && listedIds.has(p.id))
    .map((p) => p.name))]
    .sort()
    .map((name) => `import type {} from '${name}';`);
}

const LIST_MODULE_IDS = ['scenes', 'plugins', 'popups', 'entities', 'uis'].map((name) => `\0virtual:caper-${name}`);

/**
 * Drop the discovered-list virtual modules from Vite's module graph so the next page load re-runs
 * discovery. Their content comes from the file system, not from an import Vite can track, so a file
 * added, removed or re-declared under `src/scenes` (etc.) would otherwise keep serving the old list.
 */
function invalidateListModules(server) {
  const graphs = server.environments
    ? Object.values(server.environments).map((environment) => environment.moduleGraph)
    : [server.moduleGraph];
  for (const graph of graphs) {
    for (const id of LIST_MODULE_IDS) {
      const mod = graph?.getModuleById(id);
      if (mod) graph.invalidateModule(mod);
    }
  }
}

const configCheckWorker = path.join(path.dirname(fileURLToPath(import.meta.url)), '../internal/configCheck.worker.mjs');

/** Run each TypeScript check in a worker of its own. A newer check stops the one before it. */
export function createDevConfigChecker(server, root, workerFactory = (gameRoot) =>
  new Worker(configCheckWorker, { workerData: { root: gameRoot } })) {
  const configPath = path.resolve(root, 'caper.config.ts');
  let current;
  let lastFailure;

  server.ws.on('connection', () => {
    if (lastFailure) server.ws.send(lastFailure);
  });

  return () => {
    const previous = current;
    current = undefined;
    previous?.terminate();
    // The page reloads when a check starts. Do not hand it the mistake that was just fixed.
    lastFailure = undefined;
    try {
      const worker = workerFactory(root);
      current = worker;
      let failed = false;
      worker.on('message', (errors) => {
        if (worker !== current || errors.length === 0) return;
        const message = formatConfigErrors(errors);
        logger.error(`[caper] ${message}`);
        lastFailure = {
          type: 'error',
          err: { message, id: configPath, plugin: 'vite-plugin-caper-config', stack: '' },
        };
        server.ws.send(lastFailure);
      });
      worker.on('error', (error) => {
        failed = true;
        if (worker !== current) return;
        logger.warn(`[caper] Config check worker failed: ${error.message}`);
      });
      worker.on('exit', (code) => {
        if (code !== 0 && !failed && worker === current) logger.warn(`[caper] Config check worker exited with code ${code}`);
      });
    } catch (error) {
      logger.warn(`[caper] Config check worker failed: ${error.message}`);
    }
  };
}

export function caperConfigPlugin(isProject = true, manifestUrl = 'assets.json') {
  // vite's resolved project root. Everything below resolves against this rather
  // than process.cwd(), so `vite --root elsewhere` and monorepo invocations from
  // a parent directory find the right caper.config.ts and src/ tree.
  let root = cwd;
  let publicDir;
  let command;
  let assetTypes;
  let runDevCheck;
  const virtualModuleId = 'virtual:caper-config';
  const resolvedVirtualModuleId = '\0' + virtualModuleId;

  async function generateTypes(server, root, publicDir, { quiet = false, checkBundles = true } = {}) {
    if (!isProject) return { types: 'export {}' };

    const configPath = path.resolve(root, 'caper.config.ts');

    let ast;
    try {
      const content = await fs.promises.readFile(configPath, 'utf-8');
      if (!content.trim()) {
        // This can happen during file saves, where the file is temporarily empty.
        return { types: '/* caper.config.ts is empty, skipping augmentation. */' };
      }
      ast = parse(content, { jsx: false });
    } catch (e) {
      if (e.code === 'ENOENT') {
        // This can happen during file saves that do a delete/recreate.
        return { types: '/* caper.config.ts not found, skipping augmentation. */' };
      }
      if (!quiet) {
        logger.error(`[caper] Error parsing caper.config.ts: ${e.message}`);
        if (e.stack) logger.error(e.stack);
      }
      return {
        types: '/* Error parsing caper.config.ts, skipping augmentation. See console for details. */',
        error: e,
      };
    }

    let appClassName = 'Application';
    let appImportPath = '@caperjs/core';
    let dataTypeName = 'Record<string, any>';
    let dataSchemaName = '';
    let hasActions = false;
    let hasContexts = false;
    let breakpointsName = '';

    let configObject;

    for (const node of ast.body) {
      if (
        node.type === AST_NODE_TYPES.ExportNamedDeclaration &&
        node.declaration?.type === AST_NODE_TYPES.VariableDeclaration
      ) {
        // Find data schema
        const dataDecl = node.declaration.declarations.find(
          (d) => d.init?.type === AST_NODE_TYPES.CallExpression && d.init.callee.name === 'defineData',
        );
        if (dataDecl && dataDecl.id.type === AST_NODE_TYPES.Identifier) {
          dataSchemaName = dataDecl.id.name;
          dataTypeName = `typeof ${dataSchemaName}`;
        }

        // Find breakpoints (detect by callee, like defineData — more robust
        // than matching on the variable name).
        const bpDecl = node.declaration.declarations.find(
          (d) => d.init?.type === AST_NODE_TYPES.CallExpression && d.init.callee.name === 'defineBreakpoints',
        );
        if (bpDecl && bpDecl.id.type === AST_NODE_TYPES.Identifier) {
          breakpointsName = bpDecl.id.name;
        }

        // Find actions
        if (node.declaration.declarations.some((d) => d.id.name === 'actions')) {
          hasActions = true;
        }

        // Find contexts
        if (node.declaration.declarations.some((d) => d.id.name === 'contexts')) {
          hasContexts = true;
        }

        // Find defineConfig to get application class
        const configDecl = node.declaration.declarations.find(
          (d) => d.init?.type === AST_NODE_TYPES.CallExpression && d.init.callee.name === 'defineConfig',
        );
        if (configDecl?.init.type === AST_NODE_TYPES.CallExpression) {
          configObject = configDecl.init.arguments[0];
        }
      } else if (
        node.type === AST_NODE_TYPES.ExportDefaultDeclaration &&
        node.declaration.type === AST_NODE_TYPES.CallExpression &&
        node.declaration.callee.name === 'defineConfig'
      ) {
        configObject = node.declaration.arguments[0];
      }
    }

    if (configObject?.type === AST_NODE_TYPES.ObjectExpression) {
      const appProperty = configObject.properties.find(
        (p) =>
          p.type === AST_NODE_TYPES.Property &&
          p.key.name === 'application' &&
          p.value.type === AST_NODE_TYPES.Identifier,
      );

      if (appProperty) {
        const importedAppName = appProperty.value.name;
        const importDecl = ast.body.find(
          (n) =>
            n.type === AST_NODE_TYPES.ImportDeclaration && n.specifiers.some((s) => s.local.name === importedAppName),
        );
        if (importDecl) {
          appClassName = importedAppName;
          appImportPath = importDecl.source.value;
        }
      }
    }

    // Discover scenes, plugins, popups, entities, and locale keys.
    const scenes = await discoverScenes(server, root);
    const plugins = await discoverPlugins(server, root);
    const popups = await discoverPopups(server, root);
    const entities = await discoverEntities(server, root);
    const uis = await discoverUIs(server, root);
    const localeKeys = await discoverLocaleKeys(server, root);

    const sceneIds = scenes.filter((s) => s.active !== false).map((s) => s.id);
    const pluginIds = plugins.filter((p) => p.active !== false).map((p) => p.id);
    const popupIds = popups.filter((p) => p.active !== false).map((p) => p.id);
    const entityIds = entities.filter((e) => e.active !== false).map((e) => e.id);
    const uiIds = uis.filter((u) => u.active !== false).map((u) => u.id);

    // Build-time cross-reference validation. Warnings for typos that would
    // silently fail at runtime (missing bundles, unknown plugin IDs,
    // defaultScene pointing at a non-existent scene, duplicate IDs).
    const warnings = runBuildTimeValidation({
      root,
      manifestUrl,
      publicDir,
      configObject,
      scenes,
      plugins,
      popups,
      entities,
      breakpointsName,
      checkBundles,
    });
    if (!quiet) {
      for (const msg of warnings) console.warn(`\x1b[33m[caper] ${msg}\x1b[0m`);
      if (server?.ws && warnings.length) {
        server.ws.send({
          type: 'error',
          err: {
            message: `caper build-time validation (${warnings.length} warning${warnings.length === 1 ? '' : 's'}):\n`
              + warnings.map((warning) => '  • ' + warning).join('\n'),
            id: configPath,
            plugin: 'vite-plugin-caper-config',
          },
        });
      }
    }

    const sceneIdType = sceneIds.length > 0 ? `\n  | '${sceneIds.join("'\n  | '")}'` : 'string';
    const pluginIdType = pluginIds.length > 0 ? `\n  | '${pluginIds.join("'\n  | '")}'` : 'string';
    const popupIdType = popupIds.length > 0 ? `\n  | '${popupIds.join("'\n  | '")}'` : 'string';
    const entityIdType = entityIds.length > 0 ? `\n  | '${entityIds.join("'\n  | '")}'` : 'string';
    const uiIdType = uiIds.length > 0 ? `\n  | '${uiIds.join("'\n  | '")}'` : 'string';
    const localeKeyType = localeKeys.length > 0 ? `\n  | '${localeKeys.join("'\n  | '")}'` : 'string';

    // Emit a keyed `{ id: typeof import('...').default }` map for each of
    // scenes/popups/entities so the framework can derive typed constructor
    // props via `ConstructorParameters<...>[0]` / `InstanceType<...>` at call
    // sites (`this.add.entity(id, props)` etc). Uses the `@/` alias path the
    // discovery already emits — the generated .d.ts lives inside the user's
    // project so tsconfig `paths` applies.
    const buildClassMap = (items) => {
      const active = items.filter((i) => i.active !== false && i.importPath);
      if (active.length === 0) return '  [id: string]: never;';
      return active
        .map((item) => `  ${JSON.stringify(item.id)}: typeof import('${item.importPath}').default;`)
        .join('\n');
    };

    const sceneClassMap = buildClassMap(scenes);
    const pluginClassMap = buildClassMap(plugins.filter((plugin) => plugin.isLocal ||
      (plugin.hasTypes && pluginTypeImports(configObject, [plugin]).length > 0)));
    const popupClassMap = buildClassMap(popups);
    const entityClassMap = buildClassMap(entities);
    const uiClassMap = buildClassMap(uis);

    const configDir = path.dirname(configPath);
    const dtsDir = path.resolve(configDir, 'src/types');

    let relativeAppPath = appImportPath;
    if (appImportPath.startsWith('.')) {
      relativeAppPath = path.relative(dtsDir, path.resolve(configDir, appImportPath)).replace(/\\/g, '/');
      if (relativeAppPath.endsWith('.ts')) {
        relativeAppPath = relativeAppPath.slice(0, -3);
      }
    }

    const relativeConfigPath = path.relative(dtsDir, configPath).replace(/\\/g, '/').replace(/\.ts$/, '');

    const imports = [];
    if (appClassName === 'Application') {
      imports.push(`import type { Application } from '@caperjs/core';`);
    }
    if (fs.existsSync(configPath)) {
      const configParts = [];
      if (dataSchemaName) {
        configParts.push(dataSchemaName);
      }
      if (hasActions) {
        configParts.push('actions');
      }
      if (hasContexts) {
        configParts.push('contexts');
      }
      if (breakpointsName) {
        configParts.push(breakpointsName);
      }
      if (configParts.length > 0) {
        imports.push(`import type { ${configParts.join(', ')} } from '${relativeConfigPath}';`);
      }
    }
    if (appClassName !== 'Application') {
      imports.push(`import type { ${appClassName} } from '${relativeAppPath}';`);
    }
    imports.push(...pluginTypeImports(configObject, plugins));

    return {
      warnings,
      types: `
// This file is auto-generated by caper. Do not edit.
${imports.join('\n')}
// Data
type AppData = ${dataTypeName};

// Action Contexts
${hasContexts ? 'type AppContexts = (typeof contexts)[number];' : 'type AppContexts = string;'}

// Actions
${hasActions ? 'type AppActionMap = typeof actions;' : 'type AppActionMap = Record<string, any>;'}
${hasActions ? 'type AppActions = keyof AppActionMap;' : 'type AppActions = string;'}

// Scenes
type AppScenes = ${sceneIdType};

// Plugins
type AppPlugins = ${pluginIdType};

// Popups
type AppPopups = ${popupIdType};

// Entities
type AppEntities = ${entityIdType};

// UI Elements
type AppUIs = ${uiIdType};

// Class maps — typeof-import pointers to the real discovered classes. The
// framework uses these with ConstructorParameters<> + InstanceType<> + infer
// to derive typed props and return types for this.add.entity / popups.show /
// scenes.load without any AST type extraction.
type AppSceneClasses = {
${sceneClassMap}
};

type AppPluginClasses = {
${pluginClassMap}
};

type AppPopupClasses = {
${popupClassMap}
};

type AppEntityClasses = {
${entityClassMap}
};

type AppUIClasses = {
${uiClassMap}
};

// Locale keys (flattened dot-paths from src/locales/<reference>.ts)
type AppLocaleKeys = ${localeKeyType};${breakpointsName ? `\n\n// Breakpoints\ntype AppBreakpoints = keyof (typeof ${breakpointsName})['tiers'] & string;\ntype AppBreakpointModes = keyof (typeof ${breakpointsName})['modes'] & string;` : ''}

/**
 * Add type overrides to the framework
 */
declare module '@caperjs/core' {
  interface AppTypeOverrides {
    App: ${appClassName};
    Data: AppData;
    Contexts: AppContexts;
    Actions: AppActions;
    ActionMap: AppActionMap;
    Scenes: AppScenes;
    Plugins: AppPlugins;
    Popups: AppPopups;
    Entities: AppEntities;
    SceneClasses: AppSceneClasses;
    PluginClasses: AppPluginClasses;
    PopupClasses: AppPopupClasses;
    EntityClasses: AppEntityClasses;
    UIs: AppUIs;
    UIClasses: AppUIClasses;
    LocaleKeys: AppLocaleKeys;${breakpointsName ? `\n    Breakpoints: AppBreakpoints;\n    BreakpointModes: AppBreakpointModes;` : ''}
    Eases: Eases;
  }
}
`,
    };
  }

  async function build(msg = `Building ${DTS_FILE_NAME}`, server, shouldCheck = false, { quiet = false, checkBundles = true } = {}) {
    if (!quiet) logger.info(msg);
    const { types, error, warnings = [] } = await generateTypes(server, root, publicDir, { quiet, checkBundles });

    if (error) {
      if (server) {
        server.ws.send({
          type: 'error',
          err: {
            message: error.message,
            stack: error.stack,
            id: path.resolve(root, 'caper.config.ts'),
            plugin: 'vite-plugin-caper-config',
          },
        });
      }
      if (quiet) throw error;
      return;
    }

    const typesDir = path.resolve(root, 'src/types');
    await fs.promises.mkdir(typesDir, { recursive: true });
    await fs.promises.writeFile(path.join(typesDir, DTS_FILE_NAME), types, 'utf-8');

    if (shouldCheck) runDevCheck?.();
    if (server) server.ws.send({ type: 'full-reload' });
    return warnings;
  }

  return {
    name: 'vite-plugin-caper-config',
    api: {
      generateTypes: (options) => build('Generating types from caper.config.ts', undefined, false, options),
    },
    configResolved(config) {
      publicDir = config.publicDir;
      root = config.root;
      command = config.command;
      assetTypes = config.plugins?.find((plugin) => plugin.name === 'vite-plugin-asset-types');
    },
    enforce: 'pre',
    resolveId(id) {
      if (id === virtualModuleId) {
        return resolvedVirtualModuleId;
      }
    },
    async load(id) {
      if (id === resolvedVirtualModuleId) {
        return `
          const configModule = await import('/caper.config.ts');
          export default configModule.default;
        `;
      }
    },
    async buildStart() {
      if (!isProject) return;
      await build('Generating types from caper.config.ts', undefined, true);
    },
    async buildEnd(error) {
      if (!isProject || command !== 'build' || error) return;
      await assetTypes?.api?.generateTypes();
      const errors = checkConfig(root);
      if (errors.length > 0) throw new Error(formatConfigErrors(errors));
    },
    configureServer(server) {
      if (!isProject) return;
      runDevCheck = createDevConfigChecker(server, root);

      const configPath = path.resolve(root, 'caper.config.ts');
      const scenesDir = path.resolve(root, 'src/scenes');
      const pluginsDir = path.resolve(root, 'src/plugins');
      const popupsDir = path.resolve(root, 'src/popups');
      const entitiesDir = path.resolve(root, 'src/entities');
      const uisDir = path.resolve(root, 'src/ui');
      const localesDir = path.resolve(root, 'src/locales');

      const handleFileChange = async (file) => {
        const isScene = file.startsWith(scenesDir);
        const isPlugin = file.startsWith(pluginsDir);
        const isPopup = file.startsWith(popupsDir);
        const isEntity = file.startsWith(entitiesDir);
        const isUI = file.startsWith(uisDir);
        const isLocale = file.startsWith(localesDir);
        const isConfig = file === configPath ||
          (path.dirname(file) === path.resolve(root) && /^tsconfig.*\.json$/.test(path.basename(file)));

        if (!isScene && !isPlugin && !isPopup && !isEntity && !isUI && !isLocale && !isConfig) return;

        const msg = isScene
          ? 'Scene file changed'
          : isPlugin
            ? 'Plugin file changed'
            : isPopup
              ? 'Popup file changed'
              : isEntity
                ? 'Entity file changed'
                : isUI
                  ? 'UI file changed'
                  : isLocale
                    ? 'Locale file changed'
                    : 'Config file changed';
        invalidateListModules(server);
        await build(`${msg}, regenerating types...`, server, true);
      };

      server.watcher.add(configPath);
      server.watcher.add(scenesDir);
      server.watcher.add(pluginsDir);
      server.watcher.add(popupsDir);
      server.watcher.add(entitiesDir);
      server.watcher.add(uisDir);
      server.watcher.add(localesDir);

      server.watcher.on('change', handleFileChange);
      server.watcher.on('add', handleFileChange);
      server.watcher.on('unlink', handleFileChange);
    },
  };
}

/** END PLUGINS */

/** CONFIG */
