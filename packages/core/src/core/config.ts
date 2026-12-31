import { IPlugin, PluginListItem } from '../plugins/Plugin';
import { type AppTypeOverrides, ImportList, type ImportListItem, Logger } from '../utils';
import { AppConfig } from './types';

type PluginId = AppTypeOverrides['Plugins'];
type PluginClasses = AppTypeOverrides extends { PluginClasses: infer Classes } ? Classes : {};
/** What the plugin's `initialize` takes. `any` for a plugin whose class is not known. */
type PluginOptions<Id extends PluginId> = Id extends keyof PluginClasses
  ? [PluginClasses[Id]] extends [never]
    ? any
    : PluginClasses[Id] extends abstract new (...args: any[]) => {
          initialize: (options: infer Options, ...rest: any[]) => any;
        }
      ? Partial<NonNullable<Options>>
      : any
  : any;

export type PluginConfig = PluginId | {
  [Id in PluginId]: [Id, { autoLoad?: boolean; options?: PluginOptions<Id> }];
}[PluginId];

/**
 * Resolves the config's plugin list (which may be a mix of IDs and `[id, opts]`
 * tuples) against the discovered plugin registry injected by the Vite runtime
 * plugin. Plugin discovery now includes everything formerly registered as a
 * "storage adapter" — unified into a single list.
 */
export async function generatePluginList<T extends IPlugin = IPlugin>(plugins: PluginConfig[]): Promise<ImportList<T>> {
  const pluginsList: PluginListItem[] =
    ((globalThis as unknown as { Caper?: { get?: (key: string) => unknown } }).Caper?.get?.(
      'pluginsList',
    ) as PluginListItem[] | undefined) ?? [];

  return plugins
    .map((plugin) => {
      // A bare string entry matches on the whole id — indexing `[0]` into it
      // would compare against its first character. Only tuple entries carry
      // the id in slot 0.
      const id = Array.isArray(plugin) ? plugin[0] : plugin;
      const p = pluginsList.find((p) => p.id === id);
      if (!p) {
        Logger.warn(`Plugin ${plugin} not found`);
        return null;
      }
      const pluginAsArray = plugin as [string, { autoLoad?: boolean; options?: any }];
      return {
        id: p.id,
        path: p.path,
        module: p.module,
        requires: p.requires ?? [],
        phase: p.phase,
        options: pluginAsArray[1]?.options,
        autoLoad: pluginAsArray[1]?.autoLoad === false ? false : true,
      };
    })
    .filter(Boolean) as ImportList<T>;
}

export function defineConfig(config: AppConfig) {
  return config;
}

/** Validate and select the plugins that must initialize before Pixi's renderer. */
export function getPreRendererPlugins<T extends ImportListItem>(
  items: T[],
  scenes?: ReadonlyArray<{ id: string; plugins?: string[] }>,
): T[] {
  const pre = items.filter((item) => item.phase === 'pre-renderer');
  const byId = new Map(items.map((item) => [item.id, item]));
  const problems: string[] = [];

  for (const item of pre) {
    if (item.autoLoad === false) {
      problems.push(
        `Plugin '${item.id}' must load before the renderer is created, so it cannot be marked autoLoad: false. Remove autoLoad: false from its entry in plugins[] in caper.config.ts.`,
      );
    }
    for (const scene of scenes ?? []) {
      if (scene.plugins?.includes(item.id)) {
        problems.push(
          `Plugin '${item.id}' must load before the renderer is created, so it cannot be loaded by a scene. Remove '${item.id}' from the plugins list of scene '${scene.id}' (it is already loaded at startup).`,
        );
      }
    }
    for (const required of item.requires ?? []) {
      const dependency = byId.get(required);
      if (dependency && dependency.phase !== 'pre-renderer') {
        problems.push(
          `Plugin '${item.id}' loads before the renderer but requires '${required}', which loads after it. A pre-renderer plugin can only require other pre-renderer plugins.`,
        );
      }
    }
  }

  if (problems.length > 0) {
    throw new Error(`Caper bootstrap failed:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }
  return pre;
}

/**
 * Topologically sort the active plugin list by each item's `requires` field
 * so dependencies initialize before dependents. Throws on missing required
 * plugin or on cycle. Used by `Application.registerPlugins()` at bootstrap.
 *
 * Behavior:
 *   - If `B.requires = ['A']`, A is initialized before B regardless of the
 *     order they appear in `caper.config.ts plugins[]`.
 *   - If `B.requires = ['A']` but A is not in the active plugin list, this
 *     throws with an error message that names B, names A, and tells the
 *     user to add A to `caper.config.ts plugins[]`. We deliberately do NOT
 *     auto-register the missing dep — the config file is the single source
 *     of truth for what plugins run, and silently inserting transitive
 *     deps would make it stop being trustworthy.
 *   - If `B.requires = ['A']` and A is a built-in plugin already registered
 *     on the app (default plugins register before config plugins), the
 *     requirement is already satisfied — it is skipped rather than sorted,
 *     since A is not part of `items` and cannot be ordered against it. Pass
 *     the registered ids via `registeredIds`.
 *   - If a cycle exists (A→B→A), throws with the cycle path printed.
 *
 * Stable order: items with no dependencies preserve their original
 * relative order from `caper.config.ts`. Only items participating in a
 * `requires` chain get reordered.
 */
export function sortPluginsByRequires<T extends ImportList<IPlugin>[number]>(
  items: T[],
  registeredIds?: ReadonlySet<string>,
): T[] {
  if (items.length === 0) return [];

  const byId = new Map<string, T>();
  for (const it of items) byId.set(it.id, it);

  // Requirements pointing at plugins that aren't in `items` but are already
  // registered on the app (the built-ins) are satisfied — drop them so they
  // neither throw below nor contribute to the topo-sort.
  const requiresOf = (it: T): string[] =>
    (it.requires ?? []).filter((req) => byId.has(req) || !registeredIds?.has(req));

  // Verify every required id is present in the active set. Collect ALL
  // missing deps before throwing so the user can fix them in one pass
  // rather than play whack-a-mole.
  const missing: Array<{ from: string; required: string }> = [];
  for (const it of items) {
    for (const req of requiresOf(it)) {
      if (!byId.has(req)) missing.push({ from: it.id, required: req });
    }
  }
  if (missing.length > 0) {
    const lines = missing.map(
      (m) => `  - Plugin '${m.from}' requires '${m.required}' which is not registered.`,
    );
    const fix =
      `\nAdd the missing plugin id(s) to plugins[] in caper.config.ts:\n  ` +
      [...new Set(missing.map((m) => `'${m.required}'`))].join(', ');
    throw new Error(`Caper bootstrap failed:\n${lines.join('\n')}${fix}`);
  }

  // Kahn's algorithm with deterministic tie-breaking by original index.
  const indexOf = new Map<string, number>();
  items.forEach((it, i) => indexOf.set(it.id, i));

  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>(); // id → [ids that require it]
  for (const it of items) {
    const requires = requiresOf(it);
    inDegree.set(it.id, requires.length);
    for (const req of requires) {
      if (!dependents.has(req)) dependents.set(req, []);
      dependents.get(req)!.push(it.id);
    }
  }

  // Ready queue, ordered by original index for stability.
  const ready: string[] = [];
  for (const it of items) {
    if (inDegree.get(it.id) === 0) ready.push(it.id);
  }
  ready.sort((a, b) => indexOf.get(a)! - indexOf.get(b)!);

  const result: T[] = [];
  while (ready.length > 0) {
    const id = ready.shift()!;
    result.push(byId.get(id)!);
    for (const dep of dependents.get(id) ?? []) {
      inDegree.set(dep, inDegree.get(dep)! - 1);
      if (inDegree.get(dep) === 0) {
        // Insert in original-index order to keep stable.
        const idx = indexOf.get(dep)!;
        let i = 0;
        while (i < ready.length && indexOf.get(ready[i])! < idx) i++;
        ready.splice(i, 0, dep);
      }
    }
  }

  if (result.length !== items.length) {
    // Cycle: find one and report it.
    const remaining = items.filter((it) => !result.includes(it)).map((it) => it.id);
    const cyclePath = findCyclePath(remaining, byId);
    throw new Error(
      `Caper bootstrap failed: plugin dependency cycle detected: ${cyclePath.join(' → ')}\n` +
        `Plugins involved: ${remaining.join(', ')}`,
    );
  }

  return result;
}

function findCyclePath<T extends { id: string; requires?: string[] }>(
  remainingIds: string[],
  byId: Map<string, T>,
): string[] {
  // DFS from each remaining node until we revisit a node on the current path.
  const onStack = new Set<string>();
  const path: string[] = [];
  const remaining = new Set(remainingIds);

  function dfs(id: string): string[] | null {
    if (onStack.has(id)) {
      const startIdx = path.indexOf(id);
      return [...path.slice(startIdx), id];
    }
    if (!remaining.has(id)) return null;
    onStack.add(id);
    path.push(id);
    for (const req of byId.get(id)?.requires ?? []) {
      const found = dfs(req);
      if (found) return found;
    }
    path.pop();
    onStack.delete(id);
    return null;
  }

  for (const id of remainingIds) {
    const found = dfs(id);
    if (found) return found;
  }
  return remainingIds;
}
