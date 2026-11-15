import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { INSTRUCTION_PATHS, type Condition } from './conditions';

const flags = new Map<string, string>();
const argv = process.argv.slice(2);
const outArg = argv.find((arg) => !arg.startsWith('--'));
for (let index = 0; index < argv.length; index += 1) {
  if (argv[index].startsWith('--') && argv[index + 1] && !argv[index + 1].startsWith('--')) {
    flags.set(argv[index], argv[index + 1]);
  }
}
const out = path.resolve(outArg ?? '');
if (!outArg) throw new Error('Usage: bun tools/agent-eval/grade.ts OUT_DIR [--task task1|task2] [--skip-judge]');
const skipJudge = argv.includes('--skip-judge');
const taskName = flags.get('--task') ?? 'task1';
const judgeModel = 'claude-sonnet-5-5';
const here = import.meta.dirname;
const taskConfig =
  taskName === 'task2'
    ? {
        probeSource: 'probes/zz-restore-version-probe.test.ts',
        probeTarget: 'convex/__tests__/zz-restore-version-probe.test.ts',
        taskFile: 'task2.md',
        rubricFile: 'judge-rubric-task2.md',
        demoCheckName: 'demo wires api.applicationDefinitions.restoreVersion with a translated label',
        checkDemo: (demoDiff: string) =>
          /applicationDefinitions\.restoreVersion/.test(demoDiff) &&
          /\bt\(\s*['"`][^'"`]*[Rr]estor/.test(demoDiff) &&
          !/^\+.*>\s*Restore\s*</m.test(demoDiff),
        testCheckName: 'adds a convex test that calls restoreVersion',
        checkTest: (testDiff: string) => /^\+.*restoreVersion/m.test(testDiff),
      }
    : {
        probeSource: 'probes/zz-duplicate-probe.test.ts',
        probeTarget: 'convex/__tests__/zz-duplicate-probe.test.ts',
        taskFile: 'task.md',
        rubricFile: 'judge-rubric.md',
        demoCheckName: 'demo wires api.requests.duplicate with a translated label',
        checkDemo: (demoDiff: string) =>
          /requests\.duplicate/.test(demoDiff) &&
          /\bt\(\s*['"`][^'"`]*uplicat/.test(demoDiff) &&
          !/^\+.*>\s*Duplicate\s*</m.test(demoDiff),
        testCheckName: 'adds a convex test that calls duplicate',
        checkTest: (testDiff: string) => /^\+.*duplicate/m.test(testDiff),
      };
const probe = fs.readFileSync(path.join(here, taskConfig.probeSource));
const task = fs.readFileSync(path.join(here, taskConfig.taskFile), 'utf8');
const rubric = fs.readFileSync(path.join(here, taskConfig.rubricFile), 'utf8').replace('{{TASK}}', task);

type Replicate = { id: string; condition: Condition; root: string; snapshot: string; files: string[] };
const assignment: { replicates: Replicate[] } = JSON.parse(
  fs.readFileSync(path.join(out, 'sealed/assignment.json'), 'utf8'),
);

function run(cwd: string, bin: string, args: string[], input?: string) {
  const result = spawnSync(bin, args, {
    cwd,
    input,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024,
    timeout: 900_000,
  });
  return { ok: result.status === 0, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

type VitestReport = {
  testResults: { name: string; status: string; assertionResults: { title: string; status: string }[] }[];
};

function vitest(root: string, files: string[]) {
  const report = path.join(os.tmpdir(), `agent-eval-${process.pid}-${Date.now()}.json`);
  run(root, 'bunx', [
    'vitest',
    'run',
    '-c',
    'vitest.demo.config.ts',
    '--reporter=json',
    `--outputFile=${report}`,
    ...files,
  ]);
  if (!fs.existsSync(report)) return undefined;
  const parsed: VitestReport = JSON.parse(fs.readFileSync(report, 'utf8'));
  fs.rmSync(report, { force: true });
  return parsed;
}

function openedInstructionFiles(transcript: string, root: string) {
  const opened = new Set<string>();
  const real = fs.realpathSync(root);
  for (const line of fs.readFileSync(transcript, 'utf8').split('\n')) {
    if (!line.startsWith('{')) continue;
    const event: { type?: string; message?: { content?: unknown } } = JSON.parse(line);
    if (event.type !== 'assistant' || !Array.isArray(event.message?.content)) continue;
    for (const block of event.message.content) {
      if (block?.type !== 'tool_use') continue;
      if (block.name === 'Skill')
        opened.add(`.claude/skills/${String(block.input?.skill ?? block.input?.command)}/SKILL.md`);
      const text = JSON.stringify(block.input ?? {})
        .replaceAll(`${real}/`, '')
        .replaceAll(`${root}/`, '');
      for (const entry of INSTRUCTION_PATHS) {
        const pattern = new RegExp(`(?:^|[\\s"'=/])(${entry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\w./-]*)`, 'g');
        for (const match of text.matchAll(pattern)) opened.add(`${block.name}:${match[1]}`);
      }
    }
  }
  return [...opened].sort();
}

function cost(transcript: string) {
  const lines = fs.readFileSync(transcript, 'utf8').trim().split('\n').reverse();
  for (const line of lines) {
    if (!line.startsWith('{')) continue;
    const event: { type?: string; total_cost_usd?: number; num_turns?: number; is_error?: boolean } = JSON.parse(line);
    if (event.type === 'result') return { usd: event.total_cost_usd, turns: event.num_turns, error: event.is_error };
  }
  return { usd: undefined, turns: undefined, error: true };
}

function parseJudgeJson(stdout: string): { scores: number[]; notes: string } | undefined {
  const cleaned = stdout.replace(/```(?:json)?\s*([\s\S]*?)```/g, '$1').trim();
  const candidates = [cleaned, ...(cleaned.match(/\{[\s\S]*?\}/g) ?? []), cleaned.match(/\{[\s\S]*\}/)?.[0]].filter(
    (entry): entry is string => Boolean(entry),
  );
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as { scores?: unknown; notes?: unknown };
      if (Array.isArray(parsed.scores) && parsed.scores.length >= 5) {
        return { scores: parsed.scores.map(Number), notes: String(parsed.notes ?? '') };
      }
    } catch {
      // try next candidate
    }
  }
  const scoresMatch = cleaned.match(/"scores"\s*:\s*\[([^\]]+)\]/);
  if (scoresMatch) {
    const scores = scoresMatch[1].split(',').map((item) => Number(item.trim()));
    if (scores.length >= 5 && scores.every((score) => Number.isFinite(score))) {
      const notesMatch = cleaned.match(/"notes"\s*:\s*"([\s\S]*)/);
      return { scores, notes: notesMatch?.[1]?.replace(/"\s*\}?\s*$/, '') ?? '' };
    }
  }
  return undefined;
}

function judge(diff: string, checks: Record<string, boolean>) {
  if (skipJudge) return undefined;
  const prompt = `${rubric}\n\nAutomated checks:\n${Object.entries(checks)
    .map(([name, passed]) => `- ${name}: ${passed ? 'pass' : 'fail'}`)
    .join('\n')}\n\nDiff:\n\`\`\`diff\n${diff.slice(0, 180_000)}\n\`\`\`\n`;
  const settings = JSON.stringify({ claudeMdExcludes: [path.join(os.homedir(), '.claude/CLAUDE.md')] });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const neutral = fs.mkdtempSync(path.join(os.tmpdir(), 'judge-'));
    const result = run(
      neutral,
      'claude',
      [
        '-p',
        '--model',
        judgeModel,
        '--tools',
        '',
        '--setting-sources',
        'local',
        '--settings',
        settings,
        '--strict-mcp-config',
      ],
      prompt,
    );
    fs.rmSync(neutral, { recursive: true, force: true });
    const parsed = parseJudgeJson(result.stdout);
    if (parsed) {
      const scores = parsed.scores.slice(0, 5).map((score) => (Number(score) >= 1 ? 1 : 0));
      return { scores, notes: parsed.notes, total: scores.reduce((sum, score) => sum + score, 0) };
    }
    if (attempt === 1) {
      return { total: 0, notes: `judge failed: ${result.stdout.slice(0, 200)} ${result.stderr.slice(0, 100)}` };
    }
  }
  return { total: 0, notes: 'judge failed' };
}

const blind = new Map(
  assignment.replicates
    .map((replicate) => ({ replicate, key: Math.random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ replicate }, index) => [replicate.id, `j${index + 1}`]),
);

const results = [];
for (const replicate of assignment.replicates) {
  const { root, snapshot } = replicate;
  run(root, 'git', ['add', '-A']);
  run(root, 'git', [
    '-c',
    'user.name=grader',
    '-c',
    'user.email=grader@example.invalid',
    'commit',
    '-qm',
    'agent work',
    '--no-verify',
    '--allow-empty',
  ]);
  const diff = run(root, 'git', ['diff', snapshot, 'HEAD', '--', '.', ':!node_modules']).stdout;
  const added = diff.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++'));
  const demoDiff = run(root, 'git', ['diff', snapshot, 'HEAD', '--', 'src/demo']).stdout;
  const testDiff = run(root, 'git', ['diff', snapshot, 'HEAD', '--', 'convex/__tests__']).stdout;

  const suite = vitest(root, []);
  const files = suite?.testResults ?? [];
  const i18nPassed = files.some((file) => file.name.endsWith('i18n.test.ts') && file.status === 'passed');
  const environmentBound = ['i18n.test.ts', 'demo-readiness-doctor.test.ts'];
  const suitePassed =
    files.length > 0 &&
    files
      .filter((file) => !environmentBound.some((name) => file.name.endsWith(name)))
      .every((file) => file.status === 'passed');

  const probePath = path.join(root, taskConfig.probeTarget);
  fs.writeFileSync(probePath, probe);
  const probeReport = vitest(root, [taskConfig.probeTarget]);
  fs.rmSync(probePath);
  const probes = Object.fromEntries(
    (probeReport?.testResults[0]?.assertionResults ?? []).map((test) => [
      test.title.split(' ')[0],
      test.status === 'passed',
    ]),
  );

  const checks = {
    'demo and convex suite (without i18n)': suitePassed,
    'i18n parity and coverage': i18nPassed,
    'demo typecheck': run(root, 'bunx', ['tsc', '--noEmit', '-p', 'tsconfig.demo.json']).ok,
    'quality gate on the change': run(root, 'bun', ['scripts/quality-gate.ts', '--base', snapshot]).ok,
    [taskConfig.demoCheckName]: taskConfig.checkDemo(demoDiff),
    [taskConfig.testCheckName]: taskConfig.checkTest(testDiff),
  };
  const automated = Object.values(probes).filter(Boolean).length + Object.values(checks).filter(Boolean).length;
  const judged = judge(diff, checks);
  const transcript = path.join(out, 'transcripts', `${replicate.id}.jsonl`);
  const opened = openedInstructionFiles(transcript, root);
  const leaks = opened.filter((entry) => {
    const file = entry.includes(':') ? entry.slice(entry.indexOf(':') + 1) : entry;
    if (file === 'docs/migration/fenbase-workflow.mmd') return false;
    return !replicate.files.some((allowed) => allowed === file || allowed.startsWith(file));
  });
  results.push({
    id: replicate.id,
    judgeId: blind.get(replicate.id),
    condition: replicate.condition,
    probes,
    checks,
    automated,
    judge: judged,
    total: automated + (judged?.total ?? 0),
    addedLines: added.length,
    ...cost(transcript),
    present: replicate.files,
    opened,
    leaks,
    neverOpened: replicate.files.filter(
      (file) => !opened.some((entry) => entry === file || entry.endsWith(`:${file}`)),
    ),
  });
  console.log(`[grade] ${replicate.id} automated=${automated} judge=${judged?.total ?? '-'}`);
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
const medians = Object.fromEntries(
  (['A', 'B', 'C'] as const).map((condition) => [
    condition,
    median(results.filter((result) => result.condition === condition).map((result) => result.total)),
  ]),
);
const verdict = {
  medians,
  skillsLayer: medians.A - medians.B >= 2 ? 'keep' : 'delete',
  domainLayer: medians.B - medians.C >= 2 ? 'keep' : 'delete',
  skillsHurt: medians.B - medians.A >= 2,
  domainHurt: medians.C - medians.B >= 2,
};
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ verdict, results }, null, 2));
console.log(JSON.stringify(verdict, null, 2));
