import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { installedHookAgents } from './agentHooks.mjs';

const execFileAsync = promisify(execFile);
const cli = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../cli.mjs');
const agents = new Set(['claude', 'codex', 'cursor', 'antigravity']);

/** The game of the edited file, or else the one the agent works in: the nearest folder up with a `caper.config.ts`. */
function rootFor(input, agent, edited = []) {
  // Claude's folder can move during a session. An agent that Claude starts inherits the variable too.
  const project = agent === 'claude' ? process.env.CLAUDE_PROJECT_DIR : undefined;
  const starts = [...edited.map((file) => path.dirname(file)), project, input.cwd, input.workspace_roots?.[0], input.workspacePaths?.[0], process.cwd()];
  for (const start of starts.filter(Boolean)) {
    for (let dir = path.resolve(start); ; dir = path.dirname(dir)) {
      if (fs.existsSync(path.join(dir, 'caper.config.ts'))) return dir;
      if (dir === path.dirname(dir)) break;
    }
  }
  throw new Error('caper.config.ts not found');
}

/** The edited files that still exist. */
function editedFiles(input, agent) {
  let paths;
  if (agent === 'codex') {
    const patch = input.tool_input?.command || '';
    paths = [...patch.matchAll(/^\*\*\* (?:(?:Add|Update) File|Move to): (.+)$/gm)].map((match) => match[1].trim());
  } else if (agent === 'antigravity') {
    paths = [input.toolCall?.args?.Path || input.toolCall?.args?.path];
  } else {
    paths = [input.file_path || input.tool_input?.file_path];
  }
  const from = input.cwd || input.workspace_roots?.[0] || input.workspacePaths?.[0] || process.cwd();
  return [...new Set(paths.filter(Boolean).map((file) => path.resolve(from, file)))].filter((file) => fs.existsSync(file));
}

function alreadyContinued(input, agent) {
  if (agent === 'cursor') return Number(input.loop_count || 0) > 0;
  if (agent === 'antigravity') return input.continuationActive === true;
  return input.stop_hook_active === true;
}

/** Changes when anything that `caper verify` looks at changes: the source, the assets, or a file beside the config. */
function fingerprint(root) {
  const files = [];
  const scan = (dir, deep = true) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (deep) scan(file); }
      else if (entry.isFile()) files.push(path.relative(root, file));
    }
  };
  scan(root, false);
  scan(path.join(root, 'src'));
  scan(path.join(root, 'assets'));
  return files.sort().map((file) => {
    try {
      const stat = fs.statSync(path.join(root, file));
      return `${file}:${stat.size}:${stat.mtimeMs}`;
    } catch { return `${file}:missing`; }
  }).join('\n');
}

async function command(root, args, timeout) {
  const { stdout } = await execFileAsync(process.execPath, [cli, ...args, '--json'],
    { cwd: root, timeout, maxBuffer: 10 * 1024 * 1024 }).catch((error) => {
      if (error.code === 1) return { stdout: error.stdout };
      throw error;
    });
  const result = JSON.parse(stdout);
  if (result.error) throw new Error(result.error);
  return result;
}

function message(event, problems) {
  const count = `${problems.length} problem${problems.length === 1 ? '' : 's'}`;
  const lines = problems.slice(0, 20).map((item) => `${item.file}:${item.line}:${item.column}  ${item.message}`);
  if (problems.length > 20) lines.push(`and ${problems.length - 20} more. Run \`npx caper check\``);
  return [event === 'edit'
    ? `The edit was saved, but \`caper check\` found ${count} in it:`
    : `\`caper verify\` found ${count}. Fix what your changes caused. Say which ones were there before:`, ...lines].join('\n');
}

function reply(agent, event, reason) {
  if (agent === 'cursor') return event === 'stop' ? { followup_message: reason } : { additional_context: reason };
  // Antigravity has no field to add a message after an edit, only one that replaces the tool's own answer.
  if (agent === 'antigravity') return event === 'stop' ? { decision: 'continue', reason } : { overwriteResult: reason };
  return { decision: 'block', reason };
}

export async function hook(args) {
  const [event, option, agent] = args;
  try {
    if (!['edit', 'stop'].includes(event) || option !== '--as' || !agents.has(agent)) throw new Error('invalid hook arguments');
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;
    const input = JSON.parse(raw);
    const edited = event === 'edit' ? editedFiles(input, agent) : [];
    const root = rootFor(input, agent, edited);
    // The Cursor editor also runs Claude's hooks. When it has its own, the agent would hear everything twice.
    if (agent === 'claude' && input.cursor_version && installedHookAgents(root).includes('cursor')) return;
    if (event === 'stop' && alreadyContinued(input, agent)) return;
    let result;
    if (event === 'edit') {
      // `caper check` has something to say about these.
      const files = edited.map((file) => path.relative(root, file).replace(/\\/g, '/'))
        .filter((file) => file === 'caper.config.ts' || /^src\/.*\.tsx?$/.test(file));
      if (!files.length) return;
      result = await command(root, ['check', ...files], 55_000);
    } else {
      // Say each thing once: an agent that only talked, or left old problems alone, may stop.
      const stamp = path.join(root, 'node_modules/.cache/caper/last-stop');
      if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === fingerprint(root)) return;
      result = await command(root, ['verify'], 290_000);
      fs.mkdirSync(path.dirname(stamp), { recursive: true });
      fs.writeFileSync(stamp, fingerprint(root));
    }
    if (result.problems.length) console.log(JSON.stringify(reply(agent, event, message(event, result.problems))));
  } catch (error) {
    console.error(`caper hook: ${error.message}`.replace(/\s+/g, ' '));
  }
}
