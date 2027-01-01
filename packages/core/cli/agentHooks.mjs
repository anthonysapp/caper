import fs from 'node:fs';
import path from 'node:path';

const names = ['claude', 'codex', 'cursor', 'antigravity'];
const files = {
  claude: '.claude/settings.json', codex: '.codex/hooks.json',
  cursor: '.cursor/hooks.json', antigravity: '.agents/hooks.json',
};

function owned(hook) {
  return typeof hook?.command === 'string' && /(?:\bcaper|\bcli\.mjs) hook /.test(hook.command);
}

function mergeGroups(groups = [], entry) {
  const result = [];
  let inserted = false;
  for (const group of groups) {
    const hooks = group.hooks || [];
    const first = hooks.findIndex(owned);
    if (first < 0) {
      result.push(group);
    } else if (!inserted) {
      const before = hooks.slice(0, first).filter((hook) => !owned(hook));
      const after = hooks.slice(first + 1).filter((hook) => !owned(hook));
      if (before.length) result.push({ ...group, hooks: before });
      result.push(entry);
      if (after.length) result.push({ ...group, hooks: after });
      inserted = true;
    } else {
      const remaining = hooks.filter((hook) => !owned(hook));
      if (remaining.length) result.push({ ...group, hooks: remaining });
    }
  }
  if (!inserted) result.push(entry);
  return result;
}

function mergeDirect(hooks = [], entry) {
  const first = hooks.findIndex(owned);
  const result = hooks.filter((hook) => !owned(hook));
  result.splice(first < 0 ? result.length : first, 0, entry);
  return result;
}

function updateSettings(data, agent) {
  // The stop hook may have to pack every asset, so it gets longer. Seconds.
  // npx finds the game's own caper from any folder inside it. Agents do not all start hooks in the same one.
  const edit = `npx --no-install caper hook edit --as ${agent}`;
  const stop = `npx --no-install caper hook stop --as ${agent}`;
  if (agent === 'cursor') {
    data.version ??= 1;
    data.hooks ??= {};
    data.hooks.postToolUse = mergeDirect(data.hooks.postToolUse,
      { matcher: 'Edit|Write', command: edit, timeout: 60 });
    data.hooks.stop = mergeDirect(data.hooks.stop, { command: stop, timeout: 300 });
  } else if (agent === 'antigravity') {
    data.caper ??= {};
    data.caper.PostToolUse = mergeGroups(data.caper.PostToolUse,
      { matcher: 'write_file|edit_file', hooks: [{ type: 'command', command: edit, timeout: 60 }] });
    data.caper.Stop = mergeDirect(data.caper.Stop, { type: 'command', command: stop, timeout: 300 });
  } else {
    data.hooks ??= {};
    data.hooks.PostToolUse = mergeGroups(data.hooks.PostToolUse,
      { matcher: agent === 'codex' ? 'apply_patch' : 'Edit|Write',
        hooks: [{ type: 'command', command: edit, timeout: 60 }] });
    data.hooks.Stop = mergeGroups(data.hooks.Stop,
      { hooks: [{ type: 'command', command: stop, timeout: 300 }] });
  }
  return data;
}

export function installedHookAgents(root) {
  return names.filter((agent) => {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(root, files[agent]), 'utf8'));
      const commands = JSON.stringify(data);
      return commands.includes(`hook edit --as ${agent}`)
        && commands.includes(`hook stop --as ${agent}`);
    } catch { return false; }
  });
}

export function installHooks(root, selected = names) {
  for (const agent of selected) {
    if (!names.includes(agent)) throw new Error(`Unknown hook agent: ${agent}`);
    const file = path.join(root, files[agent]);
    let original = '';
    let data = {};
    if (fs.existsSync(file)) {
      original = fs.readFileSync(file, 'utf8');
      try { data = JSON.parse(original); }
      catch {
        console.error(`caper agent init: ${files[agent]} is not valid JSON; left unchanged`);
        continue;
      }
    }
    const before = JSON.stringify(data);
    const updated = updateSettings(data, agent);
    const indent = original.match(/\n([ \t]+)"/)?.[1] || '  ';
    const content = JSON.stringify(updated, null, indent) + '\n';
    if (JSON.stringify(updated) === before) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    console.log(`Installed ${agent} hooks in ${files[agent]}`);
  }
  if (selected.includes('codex') && installedHookAgents(root).includes('codex')) {
    console.log('Codex needs each hook approved once through /hooks.');
  }
  if (selected.includes('cursor') && !installedHookAgents(root).includes('claude')) {
    console.log("Cursor's terminal app runs the hooks of Claude, not its own. To cover it, add claude to the list.");
  }
}

export const hookAgents = names;
