import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyCondition, presentInstructionFiles, type Condition } from './conditions';

const repo = path.resolve(import.meta.dirname, '../..');
const flags = new Map<string, string>();
for (let index = 2; index < process.argv.length; index += 2) flags.set(process.argv[index], process.argv[index + 1]);
const out = path.resolve(flags.get('--out') ?? '');
if (!flags.get('--out')) throw new Error('Usage: bun tools/agent-eval/run.ts --out DIR [--reps 3] [--concurrency 3]');
const reps = Number(flags.get('--reps') ?? 3);
const concurrency = Number(flags.get('--concurrency') ?? 3);
const model = flags.get('--model') ?? 'claude-opus-5-5';
const budget = flags.get('--budget') ?? '12';
const only = flags.get('--only');
const taskName = flags.get('--task') ?? 'task1';
const taskFile = taskName === 'task2' ? 'task2.md' : 'task.md';
const task = fs.readFileSync(path.join(import.meta.dirname, taskFile), 'utf8');

function sh(cwd: string, bin: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  const result = spawnSync(bin, args, { cwd, env, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${bin} ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}

function seededShuffle<T>(items: T[], seed: number) {
  const shuffled = [...items];
  let state = seed;
  for (let index = shuffled.length - 1; index > 0; index--) {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    const swap = state % (index + 1);
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

const NEUTRAL_GIT = {
  ...process.env,
  GIT_AUTHOR_NAME: 'workspace',
  GIT_AUTHOR_EMAIL: 'workspace@example.invalid',
  GIT_COMMITTER_NAME: 'workspace',
  GIT_COMMITTER_EMAIL: 'workspace@example.invalid',
  GIT_AUTHOR_DATE: '2026-12-01T00:00:00Z',
  GIT_COMMITTER_DATE: '2026-12-01T00:00:00Z',
};

const work = path.resolve(flags.get('--work') ?? path.join(out, 'work'));

function prepare(id: string, condition: Condition, archive: string) {
  const root = path.join(work, id);
  fs.mkdirSync(root, { recursive: true });
  sh(root, 'tar', ['-xf', archive]);
  applyCondition(root, condition);
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'));
  sh(root, 'git', ['init', '-q', '-b', 'main'], NEUTRAL_GIT);
  fs.appendFileSync(path.join(root, '.git/info/exclude'), '/node_modules\n');
  sh(root, 'git', ['add', '-A'], NEUTRAL_GIT);
  sh(root, 'git', ['commit', '-qm', 'workspace snapshot', '--no-verify'], NEUTRAL_GIT);
  return { root, snapshot: sh(root, 'git', ['rev-parse', 'HEAD']).trim(), files: presentInstructionFiles(root) };
}

function launch(id: string, root: string) {
  const transcript = fs.openSync(path.join(out, 'transcripts', `${id}.jsonl`), 'w');
  const settings = JSON.stringify({ claudeMdExcludes: [path.join(os.homedir(), '.claude/CLAUDE.md')] });
  const args = [
    '-p',
    task,
    '--model',
    model,
    '--setting-sources',
    'project,local',
    '--settings',
    settings,
    '--strict-mcp-config',
    '--output-format',
    'stream-json',
    '--verbose',
    '--dangerously-skip-permissions',
    '--max-budget-usd',
    budget,
  ];
  const started = Date.now();
  return new Promise<{ id: string; exit: number | null; seconds: number }>((resolve) => {
    const child = spawn('claude', args, { cwd: root, stdio: ['ignore', transcript, transcript] });
    child.on('close', (exit) => resolve({ id, exit, seconds: Math.round((Date.now() - started) / 1000) }));
  });
}

fs.mkdirSync(path.join(out, 'transcripts'), { recursive: true });
fs.mkdirSync(path.join(out, 'sealed'), { recursive: true });
sh(repo, 'jj', ['status']);
const commit = sh(repo, 'jj', ['log', '--no-graph', '-r', '@', '-T', 'commit_id']).trim();
const archive = path.join(out, 'sealed', 'source.tar');
sh(repo, 'git', ['archive', '-o', archive, commit]);

const conditions: Condition[] = ['A', 'B', 'C'];
const slots = seededShuffle(
  conditions.flatMap((condition) => Array.from({ length: reps }, () => condition)),
  Number(flags.get('--seed') ?? 20261205),
);
const replicates = slots.map((condition, index) => {
  const id = `r${String(index + 1).padStart(2, '0')}`;
  return { id, condition, ...prepare(id, condition, archive) };
});
fs.writeFileSync(
  path.join(out, 'sealed', 'assignment.json'),
  JSON.stringify({ source: commit, model, budget, replicates }, null, 2),
);

const queue = replicates.filter(({ id }) => !only || only.split(',').includes(id));
const results: Awaited<ReturnType<typeof launch>>[] = [];
async function worker() {
  for (let next = queue.shift(); next; next = queue.shift()) {
    console.log(`[agent-eval] start ${next.id}`);
    const result = await launch(next.id, next.root);
    console.log(`[agent-eval] done ${next.id} exit=${result.exit} ${result.seconds}s`);
    results.push(result);
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
fs.writeFileSync(path.join(out, 'sealed', 'runs.json'), JSON.stringify(results, null, 2));
