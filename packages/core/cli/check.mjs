import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkProject } from '../build/internal/configCheck.mjs';
import { runChecks } from './doctor.mjs';
import { generateTypes } from './types.mjs';

const execFileAsync = promisify(execFile);

function problem(file, message, source = 'caper') {
  return { file, line: 1, column: 1, message, source };
}

export async function runCheck(root, files = []) {
  if (!fs.existsSync(path.join(root, 'caper.config.ts'))) return [problem('caper.config.ts', 'This file is missing.')];
  let warnings = [];
  try {
    // An edit to a few files does not change the assets, and packing them can take long.
    ({ warnings } = await generateTypes(root, { quiet: true, assets: files.length === 0 }));
  } catch (error) {
    // Most often a typing mistake in the config. The type check below says where it is.
    warnings = [`Caper could not make the types: ${error.message}`];
  }
  return [...checkProject(root, files), ...warnings.map((message) => problem('caper.config.ts', message))];
}

export async function runVerify(root, url) {
  const steps = [];
  const problems = await runCheck(root);
  steps.push({ name: 'check', status: problems.length ? 'fail' : 'pass' });
  let failed;
  const failures = (await runChecks(root, { online: false })).filter((check) => check.status === 'fail');
  problems.push(...failures.map((check) => problem('package.json', `${check.label}${check.hint ? `: ${check.hint}` : ''}`)));
  steps.push({ name: 'doctor', status: failures.length ? 'fail' : 'pass' });
  if (!url) {
    steps.push({ name: 'quick run', status: 'skipped' });
  } else {
    try {
      await fetch(url, { signal: AbortSignal.timeout(10_000) })
        .catch(() => { throw Object.assign(new Error(`nothing answers at ${url}. Start the app first`), { code: 2 }); });
      await execFileAsync(process.execPath, [path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../cli.mjs'), 'agent', 'probe', url, '--json'],
        { cwd: root, timeout: 60_000, maxBuffer: 10 * 1024 * 1024 });
      steps.push({ name: 'quick run', status: 'pass' });
    } catch (error) {
      if (error.code === 2 || error.killed) {
        failed = `quick run could not start: ${error.stderr?.trim() || error.message}`;
        steps.push({ name: 'quick run', status: 'skipped' });
      } else {
        let report = {};
        try { report = JSON.parse(error.stdout); } catch { /* it failed before it had a report */ }
        const details = report.pageErrors?.length ? report.pageErrors : [report._reason || error.stderr?.trim() || error.message];
        problems.push(...details.map((detail) => problem('caper.config.ts', `quick run: ${detail}`)));
        steps.push({ name: 'quick run', status: 'fail' });
      }
    }
  }
  return { problems, steps, ...(failed ? { error: `caper verify: ${failed}` } : {}) };
}

function output(result, json) {
  if (json) {
    console.log(JSON.stringify({ ok: !result.error && result.problems.length === 0, problems: result.problems,
      ...(result.steps ? { steps: result.steps } : {}), ...(result.error ? { error: result.error } : {}) }));
    return;
  }
  for (const item of result.problems) console.log(`${item.file}:${item.line}:${item.column}  ${item.message}`);
  console.log(`${result.problems.length} problem${result.problems.length === 1 ? '' : 's'}`);
  if (result.steps) for (const step of result.steps) console.log(`${step.name}: ${step.status}${step.status === 'skipped' && !result.error ? ', no --url' : ''}`);
  if (result.error) console.error(result.error);
}

export async function check(args, root = process.cwd()) {
  const json = args.includes('--json');
  try {
    const files = args.filter((arg) => arg !== '--json');
    if (files.some((arg) => arg.startsWith('--'))) throw new Error(`Unknown option: ${files.find((arg) => arg.startsWith('--'))}`);
    for (const file of files) if (!fs.existsSync(path.resolve(root, file))) throw new Error(`File not found: ${file}`);
    const problems = await runCheck(root, files);
    output({ problems }, json);
    process.exitCode = problems.length ? 1 : 0;
  } catch (error) {
    output({ problems: [], error: `caper check: ${error.message}` }, json);
    process.exitCode = 2;
  }
}

export async function verify(args, root = process.cwd()) {
  const json = args.includes('--json');
  try {
    const urlIndex = args.indexOf('--url');
    if (urlIndex >= 0 && (!args[urlIndex + 1] || args[urlIndex + 1].startsWith('--'))) throw new Error('Missing value for --url');
    const url = urlIndex >= 0 ? args[urlIndex + 1] : undefined;
    if (args.some((arg, index) => arg !== '--json' && index !== urlIndex && !(urlIndex >= 0 && index === urlIndex + 1))) throw new Error('Unknown verify argument');
    const result = await runVerify(root, url);
    output(result, json);
    process.exitCode = result.problems.length ? 1 : result.error ? 2 : 0;
  } catch (error) {
    output({ problems: [], steps: [], error: `caper verify: ${error.message}` }, json);
    process.exitCode = 2;
  }
}
