import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installHooks } from './agentHooks.mjs';

const core = path.resolve('.');
const fixture = path.join(core, 'test/fixtures/app');
const bad = "export const count: number = 'three';\n";
const games = [];
let root;

/** A copy of the fixture game with one good file and one bad one. */
function game() {
  const root = fs.mkdtempSync(path.join(path.dirname(fixture), 'caper-hook-'));
  games.push(root);
  fs.cpSync(fixture, root, { recursive: true });
  fs.writeFileSync(path.join(root, 'vite.config.mjs'),
    "import { caper } from '../../../build/index.mjs';\nexport default { plugins: [caper({ assets: false })] };\n");
  fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      baseUrl: '.', paths: { '@/*': ['src/*'], '@caperjs/core': [path.join(core, 'src/index.ts')] },
      module: 'ESNext', moduleResolution: 'Bundler', target: 'ESNext', strict: false, skipLibCheck: true,
    },
    include: ['caper.config.ts', 'src'],
  }));
  fs.writeFileSync(path.join(root, 'src/good.ts'), 'export const fine = 1;\n');
  fs.writeFileSync(path.join(root, 'src/bad.ts'), bad);
  installHooks(root, ['cursor']);
  return root;
}
beforeAll(() => { root = game(); });
afterAll(() => games.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

/** Runs `caper` with the given text on stdin. */
function caper(args, text = '', cwd = root) {
  return new Promise((resolve) => {
    const env = { ...process.env };
    delete env.CLAUDE_PROJECT_DIR;
    const child = spawn(process.execPath, [path.join(core, 'cli.mjs'), ...args], { cwd, env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (code) => resolve({ code, stderr, answer: stdout ? JSON.parse(stdout) : undefined }));
    child.stdin.end(text);
  });
}

/** Runs the hook as an agent does: JSON on stdin, the answer on stdout. */
const hook = (event, agent, input, cwd) =>
  caper(['hook', event, '--as', agent], typeof input === 'string' ? input : JSON.stringify(input), cwd);

/** What each agent sends after it edited `file`. */
const edited = {
  claude: (file) => ({ cwd: root, tool_name: 'Edit', tool_input: { file_path: path.join(root, file) } }),
  codex: (file) => ({ cwd: root, tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Update File: ${file}\n*** End Patch` } }),
  cursor: (file) => ({ workspace_roots: [root], tool_name: 'Write', tool_input: { file_path: path.join(root, file) } }),
  antigravity: (file) => ({ workspacePaths: [root], toolCall: { name: 'edit_file', args: { Path: path.join(root, file) } } }),
};

describe('caper hook edit', () => {
  const found = /caper check` found 1 problem in it:\nsrc\/bad\.ts:1:14 {2}Type 'string' is not assignable/;

  it.concurrent.each([
    ['claude', (answer) => answer.decision === 'block' && answer.reason],
    ['codex', (answer) => answer.decision === 'block' && answer.reason],
    ['cursor', (answer) => answer.additional_context],
    ['antigravity', (answer) => answer.overwriteResult],
  ])('tells %s about a type error, and says nothing about a good file', async (agent, text) => {
    const [wrong, right] = await Promise.all([hook('edit', agent, edited[agent]('src/bad.ts')), hook('edit', agent, edited[agent]('src/good.ts'))]);
    expect(text(wrong.answer)).toMatch(found);
    expect(right).toEqual({ code: 0, stderr: '', answer: undefined });
  }, 60_000);

  it.concurrent('works from a folder inside the game', async () => {
    const input = { ...edited.codex('bad.ts'), cwd: path.join(root, 'src') };
    expect((await hook('edit', 'codex', input, path.join(root, 'src'))).answer.reason).toMatch(found);
  }, 60_000);

  it.concurrent('finds the game of the edited file from a folder above it', async () => {
    const input = { ...edited.claude('src/bad.ts'), cwd: path.dirname(root) };
    expect((await hook('edit', 'claude', input, path.dirname(root))).answer.reason).toMatch(found);
  }, 60_000);

  it.concurrent('ignores a file outside the source, a deleted file, and Cursor running the hook of Claude', async () => {
    const silent = { code: 0, stderr: '', answer: undefined };
    expect(await hook('edit', 'claude', edited.claude('package.json'))).toEqual(silent);
    expect(await hook('edit', 'claude', edited.claude('src/gone.ts'))).toEqual(silent);
    expect(await hook('edit', 'claude', { ...edited.claude('src/bad.ts'), cursor_version: '2' })).toEqual(silent);
  }, 60_000);

  it.concurrent('never breaks the session: bad input is one line on stderr', async () => {
    const result = await hook('edit', 'claude', 'not json');
    expect([result.code, result.answer]).toEqual([0, undefined]);
    expect(result.stderr).toMatch(/^caper hook: .+\n$/);
  });
});

it('asks once at the end, and again only after a change', async () => {
  const input = { cwd: root, stop_hook_active: false };
  expect((await hook('stop', 'claude', { ...input, stop_hook_active: true })).answer).toBeUndefined();
  const first = await hook('stop', 'claude', input);
  expect(first.answer.decision).toBe('block');
  expect(first.answer.reason).toContain('src/bad.ts:1:14');
  expect((await hook('stop', 'claude', input)).answer).toBeUndefined();
  fs.writeFileSync(path.join(root, 'src/bad.ts'), `${bad}// changed\n`);
  expect((await hook('stop', 'cursor', { workspace_roots: [root], loop_count: 0 })).answer.followup_message).toContain('src/bad.ts:1:14');
}, 60_000);

it('looks again at the end when only the Vite config or an asset changed', async () => {
  const dir = game();
  const stop = () => hook('stop', 'claude', { cwd: dir }, dir);
  expect((await stop()).answer.decision).toBe('block');
  expect((await stop()).answer).toBeUndefined();
  fs.appendFileSync(path.join(dir, 'vite.config.mjs'), '// changed\n');
  expect((await stop()).answer.decision).toBe('block');
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets/hero.txt'), 'changed');
  expect((await stop()).answer.decision).toBe('block');
}, 60_000);

it('keeps what it found when no app runs at the address for caper verify', async () => {
  const { code, answer } = await caper(['verify', '--url', 'http://127.0.0.1:1', '--json']);
  expect(code).toBe(1);
  expect(answer.ok).toBe(false);
  expect(answer.error).toBe('caper verify: quick run could not start: nothing answers at http://127.0.0.1:1. Start the app first');
  expect(answer.problems).toContainEqual(expect.objectContaining({ file: 'src/bad.ts' }));
}, 60_000);

describe('caper check', () => {
  const check = (dir, ...files) => caper(['check', ...files, '--json'], '', dir);

  it.concurrent('points at a typing mistake in the config', async () => {
    const dir = game();
    fs.writeFileSync(path.join(dir, 'caper.config.ts'), 'export default defineConfig({ id: "x",\n  plugins: [ });\n');
    const { code, stderr, answer } = await check(dir, 'caper.config.ts');
    expect([code, stderr]).toEqual([1, '']);
    expect(answer.problems).toContainEqual(expect.objectContaining({ file: 'caper.config.ts', line: 2, source: 'types' }));
  }, 60_000);

  it.concurrent('says when the config is gone', async () => {
    const dir = game();
    fs.rmSync(path.join(dir, 'caper.config.ts'));
    const { code, answer } = await check(dir);
    expect(code).toBe(1);
    expect(answer.problems).toEqual([expect.objectContaining({ file: 'caper.config.ts', message: 'This file is missing.' })]);
  }, 60_000);

  it.concurrent('says when caper() is gone from the Vite config', async () => {
    const dir = game();
    fs.writeFileSync(path.join(dir, 'vite.config.mjs'), 'export default {};\n');
    const { code, answer } = await check(dir, 'src/good.ts');
    expect(code).toBe(1);
    expect(answer.problems[0].message).toContain("caper() is not in this project's vite.config");
  }, 60_000);
});
