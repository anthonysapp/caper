import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installHooks } from './agentHooks.mjs';

const core = path.resolve('.');
const fixture = path.join(core, 'test/fixtures/app');
const bad = "export const count: number = 'three';\n";
let root;

beforeAll(() => {
  root = fs.mkdtempSync(path.join(path.dirname(fixture), 'caper-hook-'));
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
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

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

it('says at once when no app runs at the address for caper verify', async () => {
  const { code, answer } = await caper(['verify', '--url', 'http://127.0.0.1:1', '--json']);
  expect(code).toBe(2);
  expect(answer.error).toBe('caper verify: nothing answers at http://127.0.0.1:1. Start the app first');
});
