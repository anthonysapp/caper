import { dim, green, red, yellow } from 'kleur/colors';

import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { compareVersions as compareReleases, isPlainVersion, listedPluginIds, readInstalledPackage, readPluginConfig } from './addPlugin.mjs';
import { installedHookAgents } from './agentHooks.mjs';

import {
  ANDROID_MANIFEST,
  ANDROID_RUST_TARGETS,
  ANDROID_SCREEN_ORIENTATION,
  findMainActivity,
  INFO_IOS_PLIST,
  IOS_RUST_TARGETS,
  isFullXcode,
  missingRustTargets,
  packageManagerFor,
  readManifestOrientation,
  readOrientation,
  readPlistOrientation,
  resolveAndroidEnv,
  resolveIosEnv,
  rustToolchainOnPath,
  TAURI_PLUGIN_PERMISSIONS,
} from './native.mjs';

/**
 * `caper doctor` — one-shot health report for a Caper app.
 *
 * Answers the recurring agent questions: which caper is active, is it current,
 * are generated types fresh, and are the agent pointers installed.
 */

const START_MARKER = '<!-- caper:agent-start -->';
const END_MARKER = '<!-- caper:agent-end -->';

const readInstalledVersion = () => {
  const url = new URL('../package.json', import.meta.url);
  const pkgPath = url.protocol === 'file:' ? fileURLToPath(url.href) : path.resolve(process.cwd(), 'package.json');
  return JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).version;
};

const rel = (cwd, p) => {
  const r = path.relative(cwd, p);
  return r.startsWith('..') ? r : `.${path.sep}${r}`;
};

const newestMtime = (dirOrFile) => {
  if (!fs.existsSync(dirOrFile)) return null;
  const stat = fs.statSync(dirOrFile);
  if (stat.isFile()) return stat.mtime;
  if (!stat.isDirectory()) return null;
  let newest = null;
  for (const entry of fs.readdirSync(dirOrFile)) {
    if (entry === 'node_modules' || entry === '.git') continue;
    const childNewest = newestMtime(path.join(dirOrFile, entry));
    if (childNewest && (!newest || childNewest > newest)) newest = childNewest;
  }
  return newest;
};

const compareVersions = (a, b) => {
  const ap = a.split('.').map(Number);
  const bp = b.split('.').map(Number);
  for (let i = 0; i < Math.max(ap.length, bp.length); i++) {
    const av = ap[i] ?? 0;
    const bv = bp[i] ?? 0;
    if (av < bv) return -1;
    if (av > bv) return 1;
  }
  return 0;
};

const npmLatestVersion = (pkg, timeoutMs = 5000) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    execFile('npm', ['view', pkg, 'version'], { timeout: timeoutMs }, (err, stdout) => {
      clearTimeout(timer);
      resolve(err || !stdout ? null : stdout.trim());
    });
  });

const readJson = (file) => {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch {
    return null;
  }
};

/** tsconfig.json is JSON with comments and trailing commas often enough to matter. */
const readJsonc = (file) => {
  if (!fs.existsSync(file)) return null;
  try {
    const ts = createRequire(import.meta.url)('typescript');
    const parsed = ts.parseConfigFileTextToJson(file, fs.readFileSync(file, 'utf-8'));
    return parsed.error ? null : parsed.config;
  } catch {
    return null;
  }
};

const push = (checks, id, status, label, hint) => {
  checks.push({ id, status, label, ...(hint ? { hint } : {}) });
};

/** `rustc --version` output -> `"1.98.1"`, or `null` when unparseable. */
export function parseRustcVersion(output) {
  const match = /rustc (\d+\.\d+\.\d+)/.exec(String(output ?? ''));
  return match ? match[1] : null;
}

/** The default injectable command runner for the native-toolchain checks. */
const defaultDoctorRun = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf-8', ...opts });

/**
 * `@tauri-apps/cli`'s version, resolved by walking up from `cwd` looking for
 * `node_modules/@tauri-apps/cli/package.json` (monorepo: it may live several
 * levels above the app). A manual walk rather than `require.resolve`, which
 * also considers global/module-loader search paths we don't want here.
 */
function resolveTauriCliVersion(cwd) {
  let current = path.resolve(cwd);
  for (;;) {
    const candidate = path.join(current, 'node_modules/@tauri-apps/cli/package.json');
    if (fs.existsSync(candidate)) {
      try {
        return JSON.parse(fs.readFileSync(candidate, 'utf-8')).version;
      } catch {
        return null;
      }
    }
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

/**
 * Resolve a tsconfig `extends` entry to an absolute config file path,
 * TypeScript-style: relative specs resolve against the extending config's
 * directory, everything else resolves node-module-style (bare package name,
 * `+ .json`, `+ /tsconfig.json`) rooted at that same config file so an app's
 * own node_modules is used. Returns null (never throws) when nothing resolves.
 */
const resolveExtendsSpec = (spec, fromConfigFile) => {
  const fromDir = path.dirname(fromConfigFile);
  const isRelative = spec.startsWith('./') || spec.startsWith('../') || path.isAbsolute(spec);

  if (isRelative) {
    const base = path.isAbsolute(spec) ? spec : path.resolve(fromDir, spec);
    if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
    const withJson = base.endsWith('.json') ? base : `${base}.json`;
    return fs.existsSync(withJson) ? withJson : null;
  }

  const require = createRequire(fromConfigFile);
  const candidates = [spec, `${spec}.json`, `${spec}/tsconfig.json`];
  for (const candidate of candidates) {
    try {
      return require.resolve(candidate);
    } catch {
      // try the next candidate
    }
  }
  // Some bare specs are effectively relative paths, or node-module resolution
  // fails for other plausible reasons — fall back to filesystem paths relative
  // to the extending config's directory before giving up.
  for (const candidate of candidates) {
    const asPath = path.resolve(fromDir, candidate);
    if (fs.existsSync(asPath) && fs.statSync(asPath).isFile()) return asPath;
  }
  return null;
};

/**
 * Effective `compilerOptions` for a tsconfig, walking `extends` (string or
 * array, TS 5 style) like `tsc` does: the own config's fields override
 * wholesale, later array entries beat earlier ones, and each base can itself
 * extend further (recursion). Cycle-guarded per ancestor chain and depth
 * capped; unreadable/unresolvable bases are silently skipped so doctor never
 * crashes on a weird config.
 */
const resolveEffectiveCompilerOptions = (configFile, ancestors = new Set(), depth = 0) => {
  if (depth > 10) return {};

  let real;
  try {
    real = fs.realpathSync(configFile);
  } catch {
    real = configFile;
  }
  if (ancestors.has(real)) return {};

  const config = readJsonc(configFile);
  if (!config) return {};

  const nextAncestors = new Set(ancestors);
  nextAncestors.add(real);

  let inherited = {};
  if (config.extends) {
    const specs = Array.isArray(config.extends) ? config.extends : [config.extends];
    for (const spec of specs) {
      const resolved = resolveExtendsSpec(spec, configFile);
      if (!resolved) continue;
      const baseOptions = resolveEffectiveCompilerOptions(resolved, nextAncestors, depth + 1);
      inherited = { ...inherited, ...baseOptions };
    }
  }

  return { ...inherited, ...(config.compilerOptions ?? {}) };
};

export async function runChecks(
  cwd,
  {
    online = true,
    run = defaultDoctorRun,
    platform = process.platform,
    env = process.env,
    homedir = os.homedir(),
    loadConfig = undefined,
    exists = fs.existsSync,
  } = {},
) {
  const checks = [];
  const installedVersion = readInstalledVersion();
  const nodeModulesCaper = path.join(cwd, 'node_modules/@caperjs/core');

  push(checks, 'version', 'ok', `@caperjs/core ${installedVersion}`);

  if (online) {
    const latest = await npmLatestVersion('@caperjs/core');
    if (!latest) push(checks, 'npm', 'warn', 'latest on npm', 'lookup failed (offline?)');
    else if (compareVersions(installedVersion, latest) < 0) {
      push(checks, 'npm', 'warn', `latest on npm ${latest}`, 'pnpm update @caperjs/core@latest');
    } else push(checks, 'npm', 'ok', `latest on npm ${latest}`);
  }

  if (!fs.existsSync(nodeModulesCaper)) {
    push(checks, 'link', 'fail', '@caperjs/core not in node_modules', 'pnpm install');
  } else {
    let real;
    try {
      real = fs.realpathSync(nodeModulesCaper);
    } catch {
      push(checks, 'link', 'fail', 'node_modules/@caperjs/core is broken', 'pnpm install');
    }
    if (real) {
      if (real.startsWith(path.join(cwd, 'node_modules') + path.sep)) {
        push(checks, 'link', 'ok', 'registry build');
      } else {
        const buildFile = path.join(real, 'lib/caper.mjs');
        const label = `linked from ${rel(cwd, real)}`;
        if (!fs.existsSync(buildFile)) {
          push(checks, 'link', 'fail', label, 'pnpm build in linked package');
        } else {
          const srcMtime = newestMtime(path.join(real, 'src'));
          const stale = srcMtime && srcMtime > fs.statSync(buildFile).mtime;
          push(checks, 'link', stale ? 'warn' : 'ok', label, stale ? 'engine source edited after last build; run pnpm build there' : undefined);
        }
      }
    }
  }

  const appTypesFile = path.join(cwd, 'src/types/caper-app.d.ts');
  if (!fs.existsSync(appTypesFile)) {
    push(checks, 'app-types', 'fail', 'generated app types missing', 'npx caper types');
  } else {
    const sources = ['caper.config.ts', 'src/scenes', 'src/plugins', 'src/popups', 'src/entities', 'src/ui', 'src/locales'].map((s) => path.join(cwd, s));
    const newestSource = sources.reduce((best, s) => {
      const m = newestMtime(s);
      return m && (!best || m > best) ? m : best;
    }, null);
    const stale = newestSource && newestSource > fs.statSync(appTypesFile).mtime;
    push(checks, 'app-types', stale ? 'warn' : 'ok', stale ? 'generated app types stale' : 'generated app types fresh', stale ? 'npx caper types (or restart dev server)' : undefined);
  }

  const assetTypesFile = path.join(cwd, 'src/types/caper-assets.d.ts');
  const assetsManifest = path.join(cwd, 'public/assets/assets.json');
  if (fs.existsSync(assetTypesFile)) push(checks, 'asset-types', 'ok', 'generated asset types present');
  else push(checks, 'asset-types', 'warn', 'generated asset types missing', 'npx caper types (app may have assets: false)');
  if (fs.existsSync(assetsManifest)) push(checks, 'asset-manifest', 'ok', 'asset manifest present');
  else push(checks, 'asset-manifest', 'warn', 'asset manifest missing', 'asset pipeline has not run; npx caper types or pnpm dev once');

  const agentContext = ['AGENTS.md', 'CLAUDE.md'].find((name) => fs.existsSync(path.join(cwd, name)));
  if (!agentContext) {
    push(checks, 'agent', 'warn', 'agent context missing', 'npx caper agent init');
  } else {
    const contents = fs.readFileSync(path.join(cwd, agentContext), 'utf-8');
    const start = contents.indexOf(START_MARKER);
    const end = contents.indexOf(END_MARKER);
    if (start === -1 || end === -1 || end <= start) {
      push(checks, 'agent', 'warn', 'agent pointers not installed', 'npx caper agent init');
    } else {
      const block = contents.slice(start, end + END_MARKER.length);
      const versionMatch = block.match(/@caperjs\/core@(\d+\.\d+\.\d+)/);
      const skillMatch = block.match(/load the `caper` skill at `([^`]+)`/);
      const hints = [];
      if (versionMatch && versionMatch[1] !== installedVersion) {
        hints.push(`pointer is @caperjs/core@${versionMatch[1]}; re-run npx caper agent init`);
      }
      if (skillMatch) {
        if (!fs.existsSync(path.join(cwd, skillMatch[1].replace(/\//g, path.sep)))) {
          hints.push(`skill file missing at ${skillMatch[1]}; npx caper agent init`);
        }
      } else hints.push('skill path not found in pointer block; npx caper agent init');
      push(checks, 'agent', hints.length ? 'warn' : 'ok', 'agent pointers', hints.length ? hints.join('; ') : undefined);
    }
  }

  const peerDeps = ['pixi.js', 'gsap', '@pixi/sound', 'vite'];
  const required = new Set(['pixi.js', 'vite']);
  let peerStatus = 'ok';
  // Direct lookup rather than require.resolve: pixi.js's `exports` map does not
  // expose ./package.json, so resolve() throws even when it is installed.
  const peerResults = peerDeps.map((pkg) => {
    try {
      const pkgJsonPath = path.join(cwd, 'node_modules', pkg, 'package.json');
      return `${pkg}@${JSON.parse(fs.readFileSync(pkgJsonPath, 'utf-8')).version}`;
    } catch {
      if (required.has(pkg)) peerStatus = 'fail';
      else if (peerStatus === 'ok') peerStatus = 'warn';
      return `${pkg} missing`;
    }
  });
  push(checks, 'peers', peerStatus, `peer deps: ${peerResults.join(', ')}`, peerStatus !== 'ok' ? 'pnpm install' : undefined);

  // Solid JSX only typechecks with three tsconfig settings, and none of them can
  // be defaulted from caper's base config: `jsxFactory` is a type-lookup root
  // that exists because a transitive @types/react would otherwise shadow the
  // global JSX namespace. Apps without @caperjs/solid never see this check.
  const appPkg = readJson(path.join(cwd, 'package.json'));
  const appDeps = { ...appPkg?.dependencies, ...appPkg?.devDependencies };
  if (appDeps['@caperjs/solid']) {
    const tsconfigPath = path.join(cwd, 'tsconfig.json');
    const tsconfig = readJsonc(tsconfigPath);
    if (!tsconfig) {
      push(checks, 'solid-tsconfig', 'fail', 'solid tsconfig unreadable', 'tsconfig.json is missing or not parseable');
    } else {
      const compilerOptions = resolveEffectiveCompilerOptions(tsconfigPath);
      const missing = [];
      if (compilerOptions.jsx !== 'preserve') missing.push('"jsx": "preserve"');
      if (compilerOptions.jsxFactory !== 'CaperJSX.h') missing.push('"jsxFactory": "CaperJSX.h"');
      if (!compilerOptions.types?.includes('@caperjs/solid/jsx')) missing.push('"@caperjs/solid/jsx" in types');
      push(
        checks,
        'solid-tsconfig',
        missing.length ? 'fail' : 'ok',
        missing.length ? 'solid tsconfig incomplete' : 'solid tsconfig',
        missing.length ? `add ${missing.join(', ')} to tsconfig.json compilerOptions` : undefined,
      );
    }
  }

  // 3D is opt-in. Rows appear when the app depends on the plugin, or caper.config.ts
  // lists '3d' (including an entry that refuses to auto-load).
  const configPath = path.join(cwd, 'caper.config.ts');
  let configSource = '';
  try {
    configSource = fs.readFileSync(configPath, 'utf-8');
  } catch {
    // No config, or unreadable: nothing is listed.
  }
  // Versions come from package.json files on disk: anything that is not a plain version is treated as
  // unreadable, so it is never compared or printed.
  const installed = (name) => {
    const info = readInstalledPackage(cwd, name);
    return info && { ...info, version: isPlainVersion(info.version) ? info.version : undefined };
  };
  const config3d = readPluginConfig(configSource, '3d');
  const wants3d = Boolean(appDeps['@caperjs/plugin-3d']) || config3d === 'listed' || config3d === 'auto-load-false';
  if (wants3d) {
    const pm = packageManagerFor(cwd);
    const plugin = installed('@caperjs/plugin-3d');
    const pixi3d = installed('@pixi/3d');
    if (!plugin?.version) {
      push(checks, '3d-plugin', 'fail', '@caperjs/plugin-3d not installed', 'npx caper add 3d');
    } else {
      push(checks, '3d-plugin', 'ok', `@caperjs/plugin-3d ${plugin.version}`);
    }

    const pixiFloor = (raw) => {
      if (typeof raw !== 'string') return null;
      const match = /^(\d+\.\d+\.\d+)/.exec(raw.replace(/^[~^]/, ''));
      return match ? match[1] : null;
    };

    if (plugin) {
      const pin = plugin.peerDependencies?.['@pixi/3d'];
      if (!isPlainVersion(pin)) {
        push(checks, '3d-engine', 'warn', 'could not read the @pixi/3d version @caperjs/plugin-3d needs');
      } else if (!pixi3d?.version) {
        push(checks, '3d-engine', 'fail', '@pixi/3d not installed', 'npx caper add 3d');
      } else if (pixi3d.version !== pin) {
        push(checks, '3d-engine', 'fail', `@pixi/3d ${pixi3d.version}, plugin needs ${pin}`, `${pm} add @pixi/3d@${pin}`);
      } else {
        push(checks, '3d-engine', 'ok', `@pixi/3d ${pixi3d.version}`);
      }
    }

    const floor = pixiFloor(pixi3d?.peerDependencies?.['pixi.js']) ?? pixiFloor(plugin?.peerDependencies?.['pixi.js']);
    if (floor) {
      const pixi = installed('pixi.js');
      if (!pixi?.version) {
        push(checks, '3d-pixi', 'fail', `pixi.js missing, @pixi/3d needs ${floor} or newer`, `${pm} add pixi.js@${floor}`);
      } else if (compareReleases(pixi.version, floor) < 0) {
        push(checks, '3d-pixi', 'fail', `pixi.js ${pixi.version}, @pixi/3d needs ${floor} or newer`, `${pm} add pixi.js@${floor}`);
      } else {
        push(checks, '3d-pixi', 'ok', `pixi.js ${pixi.version}`);
      }
    }

    if (config3d === 'listed') {
      push(checks, '3d-config', 'ok', "'3d' is in plugins");
    } else if (config3d === 'auto-load-false') {
      push(checks, '3d-config', 'fail', "'3d' has autoLoad: false", 'remove autoLoad: false: 3D must load before the renderer');
    } else if (plugin) {
      push(checks, '3d-config', 'warn', "@caperjs/plugin-3d installed but '3d' is not in plugins", 'npx caper add 3d');
    }
  }

  // Klipp is opt-in. Rows appear when the app depends on the plugin, or caper.config.ts lists 'klipp'.
  const configKlipp = readPluginConfig(configSource, 'klipp');
  const wantsKlipp = Boolean(appDeps['@caperjs/plugin-klipp']) || configKlipp === 'listed' || configKlipp === 'auto-load-false';
  if (wantsKlipp) {
    const pm = packageManagerFor(cwd);
    const plugin = installed('@caperjs/plugin-klipp');
    const engine = installed('@pmndrs/klipp');
    if (!plugin?.version) {
      push(checks, 'klipp-plugin', 'fail', '@caperjs/plugin-klipp not installed', 'npx caper add klipp');
    } else {
      push(checks, 'klipp-plugin', 'ok', `@caperjs/plugin-klipp ${plugin.version}`);
    }

    if (plugin) {
      const pin = plugin.peerDependencies?.['@pmndrs/klipp'];
      if (!isPlainVersion(pin)) {
        push(checks, 'klipp-engine', 'warn', 'could not read the @pmndrs/klipp version @caperjs/plugin-klipp needs');
      } else if (!engine?.version) {
        push(checks, 'klipp-engine', 'fail', '@pmndrs/klipp not installed', 'npx caper add klipp');
      } else if (engine.version !== pin) {
        push(checks, 'klipp-engine', 'fail', `@pmndrs/klipp ${engine.version}, plugin needs ${pin}`, `${pm} add @pmndrs/klipp@${pin}`);
      } else {
        push(checks, 'klipp-engine', 'ok', `@pmndrs/klipp ${engine.version}`);
      }
    }

    if (configKlipp === 'listed' || configKlipp === 'auto-load-false') {
      const order = listedPluginIds(configSource);
      if (!order.includes('3d') || order.indexOf('klipp') <= order.indexOf('3d')) {
        push(checks, 'klipp-config', 'fail', "'klipp' must load after '3d'", "list '3d' before 'klipp' in plugins");
      } else {
        push(checks, 'klipp-config', 'ok', "'klipp' is in plugins, after '3d'");
      }
    } else if (plugin || appDeps['@caperjs/plugin-klipp']) {
      push(checks, 'klipp-config', 'warn', "@caperjs/plugin-klipp installed but 'klipp' is not in plugins", 'npx caper add klipp');
    }
  }

  // Native (Tauri) toolchain — only relevant to apps that ran `caper native init`.
  const srcTauriDir = path.join(cwd, 'src-tauri');
  if (fs.existsSync(srcTauriDir)) {
    try {
      const version = parseRustcVersion(run('rustc', ['--version']));
      if (!version) {
        push(checks, 'native-rust', 'fail', 'rustc version unreadable', 'install via rustup.rs');
      } else if (compareVersions(version, '1.88.0') < 0) {
        push(checks, 'native-rust', 'fail', `rustc ${version}`, 'rustup update (or brew upgrade rust)');
      } else {
        push(checks, 'native-rust', 'ok', `rustc ${version}`);
      }
    } catch {
      push(checks, 'native-rust', 'fail', 'rustc not found', 'install via rustup.rs');
    }

    const tauriCliVersion = resolveTauriCliVersion(cwd);
    if (!tauriCliVersion) {
      push(checks, 'native-tauri-cli', 'fail', '@tauri-apps/cli not found', 'caper native init (or add @tauri-apps/cli@^2)');
    } else {
      const major = parseInt(tauriCliVersion.split('.')[0], 10);
      push(
        checks,
        'native-tauri-cli',
        major === 2 ? 'ok' : 'warn',
        `@tauri-apps/cli ${tauriCliVersion}`,
        major === 2 ? undefined : 'expected @tauri-apps/cli major version 2',
      );
    }

    // Only relevant once the app actually depends on @caperjs/plugin-tauri —
    // `caper native init` alone doesn't need the store crate or its permissions.
    if (appDeps['@caperjs/plugin-tauri']) {
      let cargoToml = null;
      try {
        cargoToml = fs.readFileSync(path.join(cwd, 'src-tauri/Cargo.toml'), 'utf-8');
      } catch {
        // fails below
      }
      if (cargoToml === null) {
        push(checks, 'native-plugin', 'fail', 'src-tauri/Cargo.toml unreadable', 'caper native plugin');
      } else if (!cargoToml.includes('tauri-plugin-store')) {
        push(checks, 'native-plugin', 'fail', 'src-tauri/Cargo.toml is missing tauri-plugin-store', 'caper native plugin');
      } else {
        const capabilities = readJson(path.join(cwd, 'src-tauri/capabilities/default.json'));
        if (!capabilities) {
          push(checks, 'native-plugin', 'fail', 'src-tauri/capabilities/default.json unreadable', 'caper native plugin');
        } else {
          const permissions = Array.isArray(capabilities.permissions) ? capabilities.permissions : [];
          const missing = TAURI_PLUGIN_PERMISSIONS.filter((p) => !permissions.includes(p));
          if (missing.length) {
            push(checks, 'native-plugin', 'warn', `missing capability permissions: ${missing.join(', ')}`, 'caper native plugin');
          } else {
            push(checks, 'native-plugin', 'ok', 'native plugin wiring');
          }
        }
      }
    }

    const tauriConf = readJson(path.join(cwd, 'src-tauri/tauri.conf.json'));
    if (!tauriConf || typeof tauriConf.identifier !== 'string') {
      push(checks, 'native-identifier', 'fail', 'tauri.conf.json identifier unreadable', 'src-tauri/tauri.conf.json is missing or not parseable');
    } else if (tauriConf.identifier === 'com.tauri.dev') {
      push(checks, 'native-identifier', 'fail', 'identifier is the tauri placeholder com.tauri.dev', 'set a real reverse-DNS identifier before shipping');
    } else if (tauriConf.identifier.startsWith('dev.caper.')) {
      push(checks, 'native-identifier', 'warn', `identifier ${tauriConf.identifier}`, 'placeholder, change before shipping');
    } else {
      push(checks, 'native-identifier', 'ok', `identifier ${tauriConf.identifier}`);
    }

    if (tauriConf?.build) {
      const { devUrl, beforeDevCommand } = tauriConf.build;
      const devUrlPort = typeof devUrl === 'string' ? Number(devUrl.match(/:(\d+)(?:\/|$)/)?.[1]) : NaN;
      const beforeDevPort = typeof beforeDevCommand === 'string' ? Number(beforeDevCommand.match(/--port[= ](\d+)/)?.[1]) : NaN;

      if (Number.isNaN(devUrlPort)) {
        push(checks, 'native-dev-port', 'warn', 'devUrl port unknown', 'check src-tauri/tauri.conf.json build.devUrl');
      } else if (!Number.isNaN(beforeDevPort) && beforeDevPort !== devUrlPort) {
        push(checks, 'native-dev-port', 'warn', `devUrl port ${devUrlPort} differs from beforeDevCommand port ${beforeDevPort}`, 'keep both in sync');
      } else if (devUrlPort === 3000) {
        push(checks, 'native-dev-port', 'warn', `devUrl port ${devUrlPort}`, "collides with other Caper apps' default dev port");
      } else {
        push(checks, 'native-dev-port', 'ok', `devUrl port ${devUrlPort}`);
      }
    }

    if (platform === 'darwin') {
      try {
        run('xcode-select', ['-p']);
        push(checks, 'native-xcode-clt', 'ok', 'Xcode command line tools');
      } catch {
        push(checks, 'native-xcode-clt', 'fail', 'Xcode command line tools missing', 'xcode-select --install');
      }
    }

    // Android: only once `tauri android init` (or `caper native android`) has run.
    const genAndroidDir = path.join(srcTauriDir, 'gen/android');
    if (fs.existsSync(genAndroidDir)) {
      const listDir = (dir) => {
        try {
          return fs.readdirSync(dir);
        } catch {
          return [];
        }
      };
      const android = resolveAndroidEnv({ env, platform, homedir, exists, listDir });

      if (android.missing.includes('rustup')) {
        push(checks, 'native-android-rust', 'fail', 'rustup not found', 'install Rust through rustup, then caper native android');
      } else {
        try {
          const missingTargets = missingRustTargets(run('rustup', ['target', 'list', '--installed'], { env: android.env }));
          if (missingTargets.length) {
            push(checks, 'native-android-rust', 'fail', `missing rust targets: ${missingTargets.join(', ')}`, 'caper native android');
          } else {
            const realDirs = (env.PATH ?? '').split(platform === 'win32' ? ';' : ':').filter(Boolean);
            if (rustToolchainOnPath(realDirs, exists).shadowed) {
              push(
                checks,
                'native-android-rust',
                'warn',
                "Homebrew's rustc comes first on PATH; pnpm native:android:* handle it, plain `tauri android` will fail",
                `export PATH="${android.env.PATH.split(platform === 'win32' ? ';' : ':')[0]}:$PATH"`,
              );
            } else {
              push(checks, 'native-android-rust', 'ok', `rust targets: ${ANDROID_RUST_TARGETS.length} Android targets`);
            }
          }
        } catch {
          push(checks, 'native-android-rust', 'fail', 'rustup target list failed', 'caper native android');
        }
      }

      const isDir = (p) => {
        try {
          return fs.statSync(p).isDirectory();
        } catch {
          return false;
        }
      };
      for (const [id, name, install] of [
        ['native-android-ndk', 'NDK_HOME', 'install an NDK with Android Studio (SDK Manager > SDK Tools > NDK)'],
        ['native-android-java', 'JAVA_HOME', 'install Android Studio (it bundles a JDK)'],
      ]) {
        if (env[name]) {
          if (isDir(env[name])) push(checks, id, 'ok', `${name} ${env[name]}`);
          else push(checks, id, 'fail', `${name} is not a directory: ${env[name]}`, install);
        } else if (android.env[name]) {
          // Not exported, but found: the native:android:* scripts set it themselves.
          push(checks, id, 'ok', `${name} ${android.env[name]} (found; the native:android scripts set it)`);
        } else {
          push(checks, id, 'fail', `${name} not set`, install);
        }
      }

      let buildRs = '';
      try {
        buildRs = fs.readFileSync(path.join(srcTauriDir, 'build.rs'), 'utf-8');
      } catch {
        // fails below
      }
      if (buildRs.includes('max-page-size=16384')) {
        push(checks, 'native-android-16kb', 'ok', 'build.rs 16 KB page alignment');
      } else {
        push(checks, 'native-android-16kb', 'fail', 'build.rs lacks 16 KB page alignment', 'caper native android');
      }

      const mainActivityPath = findMainActivity(genAndroidDir);
      const mainActivity = mainActivityPath ? fs.readFileSync(mainActivityPath, 'utf-8') : '';
      if (mainActivity.includes('WindowInsetsCompat.Type.systemBars()')) {
        push(checks, 'native-android-bars', 'ok', 'MainActivity hides the system bars');
      } else {
        push(checks, 'native-android-bars', 'warn', 'MainActivity does not hide the system bars', 'caper native android');
      }

      const { orientation, warning: orientationWarning } = await readOrientation(cwd, loadConfig);
      let manifest = '';
      try {
        manifest = fs.readFileSync(path.join(srcTauriDir, ANDROID_MANIFEST), 'utf-8');
      } catch {
        // no lock found; compared below
      }
      const locked = readManifestOrientation(manifest);
      const expected = ANDROID_SCREEN_ORIENTATION[orientation];
      if (orientationWarning) {
        push(checks, 'native-android-orientation', 'warn', 'could not read caper.config.ts orientation', "write it as orientation: 'portrait' or 'landscape'");
      } else if (!expected && !locked) {
        push(checks, 'native-android-orientation', 'ok', 'no orientation lock');
      } else if (expected === locked) {
        push(checks, 'native-android-orientation', 'ok', `orientation ${orientation} (AndroidManifest ${locked})`);
      } else if (!expected) {
        // `caper native android` leaves the manifest alone when orientation is unset, so it is not the fix here.
        push(
          checks,
          'native-android-orientation',
          'warn',
          `AndroidManifest locks orientation to ${locked}, caper.config.ts sets none`,
          'set orientation in caper.config.ts, or remove android:screenOrientation from AndroidManifest.xml',
        );
      } else {
        push(
          checks,
          'native-android-orientation',
          'warn',
          `caper.config.ts orientation ${orientation}, AndroidManifest ${locked ? `locks ${locked}` : 'has no lock'}`,
          'caper native android',
        );
      }
    }

    // iOS: only on macOS, once `tauri ios init` (or `caper native ios`) has run.
    if (platform === 'darwin' && fs.existsSync(path.join(srcTauriDir, 'gen/apple'))) {
      let xcodeDir = '';
      try {
        xcodeDir = String(run('xcode-select', ['-p'])).trim();
      } catch {
        // fails below
      }
      if (isFullXcode(xcodeDir)) {
        push(checks, 'native-ios-xcode', 'ok', `Xcode ${xcodeDir}`);
      } else {
        push(checks, 'native-ios-xcode', 'fail', 'full Xcode is not selected', 'install Xcode, then sudo xcode-select -s /Applications/Xcode.app');
      }

      const ios = resolveIosEnv({ env, platform, homedir, exists });
      if (ios.missing.includes('rustup')) {
        push(checks, 'native-ios-rust', 'fail', 'rustup not found', 'install Rust through rustup, then caper native ios');
      } else {
        try {
          const missingTargets = missingRustTargets(run('rustup', ['target', 'list', '--installed'], { env: ios.env }), IOS_RUST_TARGETS);
          if (missingTargets.length) {
            push(checks, 'native-ios-rust', 'fail', `missing rust targets: ${missingTargets.join(', ')}`, 'caper native ios');
          } else if (rustToolchainOnPath((env.PATH ?? '').split(':').filter(Boolean), exists).shadowed) {
            push(
              checks,
              'native-ios-rust',
              'warn',
              "Homebrew's rustc comes first on PATH; pnpm native:ios:* handle it, plain `tauri ios` will fail",
              `export PATH="${ios.env.PATH.split(':')[0]}:$PATH"`,
            );
          } else {
            push(checks, 'native-ios-rust', 'ok', `rust targets: ${IOS_RUST_TARGETS.length} iOS targets`);
          }
        } catch {
          push(checks, 'native-ios-rust', 'fail', 'rustup target list failed', 'caper native ios');
        }
      }

      const missingTools = ios.missing.filter((name) => name !== 'rustup');
      if (missingTools.length) {
        push(checks, 'native-ios-tools', 'fail', `missing: ${missingTools.join(', ')}`, 'brew install cocoapods xcodegen');
      } else {
        push(checks, 'native-ios-tools', 'ok', 'CocoaPods and XcodeGen');
      }

      const team = env.APPLE_DEVELOPMENT_TEAM || tauriConf?.bundle?.iOS?.developmentTeam;
      if (team) {
        push(checks, 'native-ios-team', 'ok', `Apple Development Team ${team}`);
      } else {
        push(checks, 'native-ios-team', 'warn', 'no Apple Development Team: fine for the Simulator; needed for a device', 'caper native ios --team <ID>');
      }

      let plist = '';
      try {
        plist = fs.readFileSync(path.join(srcTauriDir, INFO_IOS_PLIST), 'utf-8');
      } catch {
        // checked below
      }
      if (/<key>UIStatusBarHidden<\/key>\s*<true\s*\/>/.test(plist)) {
        push(checks, 'native-ios-plist', 'ok', 'Info.ios.plist hides the status bar');
      } else {
        push(checks, 'native-ios-plist', 'warn', 'Info.ios.plist does not hide the status bar', 'caper native ios');
      }

      const { orientation, warning: orientationWarning } = await readOrientation(cwd, loadConfig);
      const locked = readPlistOrientation(plist);
      if (orientationWarning) {
        push(checks, 'native-ios-orientation', 'warn', 'could not read caper.config.ts orientation', "write it as orientation: 'portrait' or 'landscape'");
      } else if (!orientation && !locked) {
        push(checks, 'native-ios-orientation', 'ok', 'no orientation lock');
      } else if (orientation === locked) {
        push(checks, 'native-ios-orientation', 'ok', `orientation ${orientation} (Info.ios.plist)`);
      } else if (!orientation) {
        // `caper native ios` writes no lock when orientation is unset, but a hand-edited plist keeps its own.
        push(
          checks,
          'native-ios-orientation',
          'warn',
          `Info.ios.plist locks orientation to ${locked}, caper.config.ts sets none`,
          'set orientation in caper.config.ts, or remove UISupportedInterfaceOrientations from Info.ios.plist',
        );
      } else {
        push(
          checks,
          'native-ios-orientation',
          'warn',
          `caper.config.ts orientation ${orientation}, Info.ios.plist ${locked ? `locks ${locked}` : 'has no lock'}`,
          'caper native ios',
        );
      }
    }
  }

  const caches = ['.assetpack', '.cache', 'dist'].filter((name) => fs.existsSync(path.join(cwd, name)));
  const hooks = installedHookAgents(cwd);
  push(checks, 'hooks', 'ok', `agent hooks: ${hooks.length ? hooks.join(', ') : 'none'}`);
  push(checks, 'caches', 'ok', `caches${caches.length ? `: ${caches.join(', ')}` : ' clean'}`, caches.length ? 'rm -rf them on weird asset/name mismatches' : undefined);

  return checks;
}

export function summaryLine(checks) {
  const n = checks.length;
  const ok = checks.filter((c) => c.status === 'ok').length;
  const rest = n - ok;

  if (rest === 0) {
    return `✓ ${n} checks. Nothing has gone off.`;
  }
  return `${ok} passed, ${rest} to look at.`;
}

export async function doctor(args) {
  const offline = args.includes('--offline');
  const json = args.includes('--json');
  const checks = await runChecks(process.cwd(), { online: !offline });

  if (json) {
    console.log(JSON.stringify(checks, null, 2));
  } else {
    for (const check of checks) {
      const symbol = check.status === 'ok' ? green('✓') : check.status === 'warn' ? yellow('⚠') : red('✗');
      console.log(`${symbol} ${check.label}${check.hint ? ` ${dim(check.hint)}` : ''}`);
    }
    console.log('');
    console.log(summaryLine(checks));
  }

  if (checks.some((c) => c.status === 'fail')) process.exit(1);
}
