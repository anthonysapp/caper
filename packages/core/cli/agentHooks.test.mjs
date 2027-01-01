import { afterEach, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installedHookAgents, installHooks } from './agentHooks.mjs';

let root;
afterEach(() => { if (root) fs.rmSync(root, { recursive: true, force: true }); root = undefined; });

function app() {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'caper-hooks-'));
  return root;
}

it('keeps unrelated hooks, replaces old caper hooks, and is idempotent', () => {
  const cwd = app();
  const file = path.join(cwd, '.claude/settings.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ permissions: { allow: ['Read'] }, hooks: {
    PostToolUse: [{ matcher: 'Write', hooks: [{ type: 'command', command: 'old caper hook edit --as claude' },
      { type: 'command', command: 'my-check' }] }],
    Stop: [{ hooks: [{ type: 'command', command: 'my-stop' }] }],
  } }, null, 4) + '\n');
  installHooks(cwd, ['claude']);
  const first = fs.readFileSync(file, 'utf8');
  const data = JSON.parse(first);
  expect(data.permissions.allow).toEqual(['Read']);
  expect(data.hooks.PostToolUse[0].hooks[0].command).toContain('hook edit --as claude');
  expect(data.hooks.PostToolUse[1].hooks[0].command).toBe('my-check');
  expect(data.hooks.Stop[0].hooks[0].command).toBe('my-stop');
  expect(first).toContain('\n    "permissions"');
  expect(installedHookAgents(cwd)).toEqual(['claude']);
  installHooks(cwd, ['claude']);
  expect(fs.readFileSync(file, 'utf8')).toBe(first);
});

it('leaves invalid hook JSON untouched', () => {
  const cwd = app();
  const file = path.join(cwd, '.codex/hooks.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{ invalid');
  installHooks(cwd, ['codex']);
  expect(fs.readFileSync(file, 'utf8')).toBe('{ invalid');
});
