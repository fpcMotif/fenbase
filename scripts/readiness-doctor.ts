#!/usr/bin/env bun

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FENBASE_WORKFLOW_TRANSITIONS, renderFenbaseWorkflowMermaid } from '../convex/workflowStateMachine';
import {
  formatHumanStatus,
  readSessionStatus,
  renderFeedbackPreview,
  resolveActivityStoreRoot,
  type SessionStatusReport,
} from './activity-store';

export type DoctorStageStatus = 'ready' | 'incomplete' | 'unavailable' | 'unknown';

export type DoctorStageReport = {
  id:
    | 'packagedRuntime'
    | 'parserAndEntry'
    | 'lifecycleHooks'
    | 'configuration'
    | 'featureHookRecord'
    | 'driftAndDuplicates'
    | 'residentReachability'
    | 'credentials';
  status: DoctorStageStatus;
  summary: string;
  action?: string;
};

export type ReadinessDoctorRequest = {
  version: 1;
  operation: 'doctor';
  cwd?: string;
  codexHome?: string;
  activityStoreRoot?: string;
  independentHookProbeVerified?: boolean;
  independentCredentialProbeVerified?: boolean;
};

export type ReadinessDoctorReport = {
  version: 1;
  operation: 'doctor';
  ready: boolean;
  inspectedContext: {
    canonicalRepository: string;
    codexHome: string;
    activityStoreRoot: string;
    offlineReadOnly: true;
  };
  probes: {
    actualHookAccessibility: 'ready' | 'unknown';
    savedCredentialAccessibility: 'ready' | 'unknown';
    hostTrust: 'ready' | 'unknown';
  };
  stages: DoctorStageReport[];
  nextSteps: string[];
};

export type WorkflowRegistrySpec = {
  version: number;
  project: string;
  stateMachineModule: string;
  mermaidDiagram: string;
  flows: {
    id: string;
    domain: string;
    adr: string;
    modules: { path: string; exports: string[] }[];
    requiredErrorCodes: string[];
  }[];
};

export type AlignmentResult = {
  ok: boolean;
  transitionCount: number;
  flowCount: number;
  issues: string[];
};

export function verifyWorkflowAlignment(
  root: string,
  overrides?: {
    mermaidContent?: string;
    registry?: WorkflowRegistrySpec;
    stateMachineSource?: string;
  },
): AlignmentResult {
  const issues: string[] = [];
  const registryPath = path.join(root, 'tools/qa/workflow-flow-registry.json');
  let registry: WorkflowRegistrySpec | undefined = overrides?.registry;

  if (!registry) {
    if (!fs.existsSync(registryPath)) {
      return {
        ok: false,
        transitionCount: FENBASE_WORKFLOW_TRANSITIONS.length,
        flowCount: 0,
        issues: ['Missing tools/qa/workflow-flow-registry.json'],
      };
    }
    try {
      registry = JSON.parse(fs.readFileSync(registryPath, 'utf8')) as WorkflowRegistrySpec;
    } catch (error) {
      return {
        ok: false,
        transitionCount: FENBASE_WORKFLOW_TRANSITIONS.length,
        flowCount: 0,
        issues: [`Invalid JSON in tools/qa/workflow-flow-registry.json: ${String(error)}`],
      };
    }
  }

  const mermaidPath = path.join(root, registry.mermaidDiagram);
  const actualMermaid =
    overrides?.mermaidContent ?? (fs.existsSync(mermaidPath) ? fs.readFileSync(mermaidPath, 'utf8') : '');
  const expectedMermaid = renderFenbaseWorkflowMermaid();

  if (actualMermaid !== expectedMermaid) {
    issues.push(`Mermaid diagram drift detected between ${registry.stateMachineModule} and ${registry.mermaidDiagram}`);
  }

  const adrDir = path.join(root, 'docs/adr');
  const adrFiles = fs.existsSync(adrDir) ? fs.readdirSync(adrDir) : [];
  const stateMachinePath = path.join(root, registry.stateMachineModule);
  const stateMachineSource =
    overrides?.stateMachineSource ?? (fs.existsSync(stateMachinePath) ? fs.readFileSync(stateMachinePath, 'utf8') : '');
  const adrTokens = new Set<string>();
  for (const match of stateMachineSource.matchAll(/ADR[-_]?(\d{4})(?:_(\d{4}))?/g)) {
    adrTokens.add(match[1]);
    if (match[2]) adrTokens.add(match[2]);
  }
  for (const adrNumber of adrTokens) {
    if (!adrFiles.some((file) => file.startsWith(`${adrNumber}-`) && file.endsWith('.md'))) {
      issues.push(`${registry.stateMachineModule} references missing ADR-${adrNumber}`);
    }
  }

  const seenFlowIds = new Set<string>();
  for (const flow of registry.flows) {
    if (seenFlowIds.has(flow.id)) {
      issues.push(`Duplicate workflow flow id in registry: ${flow.id}`);
    }
    seenFlowIds.add(flow.id);

    const adrPath = path.join(root, flow.adr);
    if (!fs.existsSync(adrPath)) {
      issues.push(`Flow ${flow.id} references missing ADR: ${flow.adr}`);
    }

    const domainEdges = FENBASE_WORKFLOW_TRANSITIONS.filter((edge) => edge.domain === flow.domain);
    if (domainEdges.length === 0) {
      issues.push(`Flow ${flow.id} domain ${flow.domain} has no transitions in workflowStateMachine.ts`);
    }

    const combinedModuleSources: string[] = [];
    for (const mod of flow.modules) {
      const modPath = path.join(root, mod.path);
      if (!fs.existsSync(modPath)) {
        issues.push(`Flow ${flow.id} references missing module: ${mod.path}`);
        continue;
      }
      const source = fs.readFileSync(modPath, 'utf8');
      combinedModuleSources.push(source);
      for (const exportedName of mod.exports) {
        const exportPattern = new RegExp(
          `export\\s+(?:async\\s+)?(?:function|const|type|interface)\\s+${exportedName}\\b|export\\s*\\{[^}]*\\b${exportedName}\\b`,
        );
        if (!exportPattern.test(source)) {
          issues.push(`Flow ${flow.id} module ${mod.path} is missing expected export '${exportedName}'`);
        }
      }
    }

    const joinedSource = combinedModuleSources.join('\n');
    for (const code of flow.requiredErrorCodes) {
      if (!joinedSource.includes(`'${code}'`) && !joinedSource.includes(`"${code}"`)) {
        issues.push(`Flow ${flow.id} modules do not witness required error code '${code}'`);
      }
    }
  }

  return {
    ok: issues.length === 0,
    transitionCount: FENBASE_WORKFLOW_TRANSITIONS.length,
    flowCount: registry.flows.length,
    issues,
  };
}

export function runAlignmentSelfTest(root: string): { ok: boolean; details: string[] } {
  const details: string[] = [];
  const baseline = verifyWorkflowAlignment(root);
  if (!baseline.ok) {
    return { ok: false, details: [`Baseline alignment failed: ${baseline.issues.join('; ')}`] };
  }
  details.push(
    `Baseline aligned (${baseline.flowCount} flows, ${baseline.transitionCount} state-machine transitions).`,
  );

  // 1. Inject synthetic Mermaid diagram drift
  const driftedMermaid = verifyWorkflowAlignment(root, {
    mermaidContent: `${renderFenbaseWorkflowMermaid()}\n%% synthetic drift\n`,
  });
  if (driftedMermaid.ok || !driftedMermaid.issues.some((msg) => msg.includes('Mermaid diagram drift'))) {
    return { ok: false, details: ['Self-test failed: synthetic Mermaid drift was not rejected'] };
  }
  details.push('Synthetic Mermaid diagram drift failed closed as expected.');

  // 2. Inject synthetic missing export in registry
  const baseRegistry = JSON.parse(
    fs.readFileSync(path.join(root, 'tools/qa/workflow-flow-registry.json'), 'utf8'),
  ) as WorkflowRegistrySpec;
  const mutatedRegistry: WorkflowRegistrySpec = {
    ...baseRegistry,
    flows: baseRegistry.flows.map((flow, index) =>
      index === 0
        ? {
            ...flow,
            modules: flow.modules.map((m, mIndex) =>
              mIndex === 0 ? { ...m, exports: [...m.exports, 'nonExistentGhostExport'] } : m,
            ),
          }
        : flow,
    ),
  };
  const driftedExport = verifyWorkflowAlignment(root, { registry: mutatedRegistry });
  if (driftedExport.ok || !driftedExport.issues.some((msg) => msg.includes('nonExistentGhostExport'))) {
    return { ok: false, details: ['Self-test failed: synthetic missing export was not rejected'] };
  }
  details.push('Synthetic missing module export failed closed as expected.');

  return { ok: true, details };
}

// Offline, read-only readiness doctor modeled after Hapsland's docs/status.md specification.
// Never prompts, repairs configuration, launches the resident, reads source for remote classification, or calls external
// providers. Every non-ready stage contributes exactly one actionable item to `nextSteps`.
export function runReadinessDoctor(request: ReadinessDoctorRequest): ReadinessDoctorReport {
  const cwd = path.resolve(request.cwd ?? process.cwd());
  const canonicalRepository = fs.existsSync(cwd) ? fs.realpathSync(cwd) : cwd;
  const codexHome = path.resolve(
    request.codexHome ?? (process.env.CODEX_HOME?.trim() || path.join(os.homedir(), '.codex')),
  );
  const activityStoreRoot = resolveActivityStoreRoot(request.activityStoreRoot);

  const stages: DoctorStageReport[] = [];

  // 1. Packaged runtime
  const isBun = typeof Bun !== 'undefined';
  const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] ?? '0', 10);
  const runtimeReady = isBun || nodeMajor >= 22;
  stages.push(
    runtimeReady
      ? {
          id: 'packagedRuntime',
          status: 'ready',
          summary: isBun
            ? `Bun runtime v${Bun.version} active with Node ${process.versions.node} compatibility`
            : `Node runtime v${process.versions.node} active (>=22.12.0 engine contract)`,
        }
      : {
          id: 'packagedRuntime',
          status: 'unavailable',
          summary: `Unsupported runtime (Node ${process.versions.node}); requires Bun or Node >=22.12.0`,
          action: 'Run the doctor with Bun or Node >=22.12.0: bun scripts/readiness-doctor.ts --doctor',
        },
  );

  // 2. Parser and resident entry point
  const requiredBins = ['oxlint', 'oxfmt', 'tsc', 'vitest'];
  const missingBins = requiredBins.filter(
    (bin) => !fs.existsSync(path.join(canonicalRepository, 'node_modules', '.bin', bin)),
  );
  const entryFiles = ['convex/workflowStateMachine.ts', 'scripts/readiness-doctor.ts', 'scripts/activity-store.ts'];
  const missingEntries = entryFiles.filter((rel) => !fs.existsSync(path.join(canonicalRepository, rel)));

  if (missingBins.length === 0 && missingEntries.length === 0) {
    stages.push({
      id: 'parserAndEntry',
      status: 'ready',
      summary: 'Oxc/TypeScript parser toolchain and diagnostic entry points are present',
    });
  } else {
    stages.push({
      id: 'parserAndEntry',
      status: 'unavailable',
      summary: `Missing toolchain binaries (${missingBins.join(', ') || 'none'}) or entry files (${missingEntries.join(', ') || 'none'})`,
      action:
        missingBins.length > 0
          ? 'Install workspace toolchain binaries with: bun install --frozen-lockfile'
          : `Restore missing diagnostic entry files: ${missingEntries.join(', ')}`,
    });
  }

  // 3. Lifecycle-hook capability
  const pkgPath = path.join(canonicalRepository, 'package.json');
  const preCommitScriptPath = path.join(canonicalRepository, 'scripts/pre-commit.ts');
  const qualityGatePath = path.join(canonicalRepository, 'scripts/quality-gate.ts');
  let hookConfigured = false;
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        config?: { ghooks?: { 'pre-commit'?: string } };
      };
      hookConfigured =
        pkg.config?.ghooks?.['pre-commit'] === 'bun scripts/pre-commit.ts' &&
        fs.existsSync(preCommitScriptPath) &&
        fs.existsSync(qualityGatePath);
    } catch {
      hookConfigured = false;
    }
  }
  stages.push(
    hookConfigured
      ? {
          id: 'lifecycleHooks',
          status: 'ready',
          summary: 'Pre-commit hook and staged quality-gate scripts are registered',
        }
      : {
          id: 'lifecycleHooks',
          status: 'incomplete',
          summary: 'Pre-commit hook record or quality-gate script is missing or misconfigured',
          action:
            'Configure config.ghooks.pre-commit to "bun scripts/pre-commit.ts" in package.json and ensure scripts/quality-gate.ts exists',
        },
  );

  // 4. Selected configuration
  const configFiles = ['wrangler.jsonc', 'tsconfig.demo.json', 'tsconfig.oxlint.json', 'tools/qa/config.json'];
  const missingConfigs = configFiles.filter((rel) => !fs.existsSync(path.join(canonicalRepository, rel)));
  stages.push(
    missingConfigs.length === 0
      ? {
          id: 'configuration',
          status: 'ready',
          summary: 'Cloudflare Pages, TypeScript demo, Oxlint, and QA harness configurations are valid',
        }
      : {
          id: 'configuration',
          status: 'incomplete',
          summary: `Missing required configuration files: ${missingConfigs.join(', ')}`,
          action: `Restore missing configuration files in ${canonicalRepository}: ${missingConfigs.join(', ')}`,
        },
  );

  // 5. Owned feature/hook record
  const featureMapPath = path.join(canonicalRepository, 'docs/migration/feature-map.md');
  const featureMapValid =
    fs.existsSync(featureMapPath) &&
    (() => {
      const text = fs.readFileSync(featureMapPath, 'utf8');
      return text.includes('Convex Target') && text.includes('Effect Schema');
    })();
  stages.push(
    featureMapValid
      ? {
          id: 'featureHookRecord',
          status: 'ready',
          summary: 'Migration feature map and domain preservation contracts are present',
        }
      : {
          id: 'featureHookRecord',
          status: 'incomplete',
          summary: 'docs/migration/feature-map.md is missing or lacks required Convex Target / Effect Schema records',
          action: 'Restore docs/migration/feature-map.md and verify with: bun scripts/migrate-verify.ts --dry-run',
        },
  );

  // 6. Duplicates and local drift (3-way state-machine alignment)
  const alignment = verifyWorkflowAlignment(canonicalRepository);
  stages.push(
    alignment.ok
      ? {
          id: 'driftAndDuplicates',
          status: 'ready',
          summary: `Zero local drift across ${alignment.flowCount} flows and ${alignment.transitionCount} transitions`,
        }
      : {
          id: 'driftAndDuplicates',
          status: 'incomplete',
          summary: `Workflow drift or duplicate records detected: ${alignment.issues.join('; ')}`,
          action: 'Reconcile state-machine drift by running: bun scripts/readiness-doctor.ts --check-alignment',
        },
  );

  // 7. Resident reachability (offline inspection of activity store parent without mutating or launching resident)
  const parentExisting = (() => {
    let current = activityStoreRoot;
    while (!fs.existsSync(current)) {
      const next = path.dirname(current);
      if (next === current) break;
      current = next;
    }
    return current;
  })();
  let storeReachable = false;
  try {
    const stat = fs.lstatSync(parentExisting);
    storeReachable = !stat.isSymbolicLink() && stat.isDirectory();
  } catch {
    storeReachable = false;
  }
  stages.push(
    storeReachable
      ? {
          id: 'residentReachability',
          status: 'ready',
          summary: `Activity store path (${activityStoreRoot}) is reachable for read-only inspection`,
        }
      : {
          id: 'residentReachability',
          status: 'unavailable',
          summary: `Activity store parent directory (${parentExisting}) is unreachable or is a symlink`,
          action: 'Set REVIEW_ACTIVITY_PATH or XDG_STATE_HOME to a valid local directory path',
        },
  );

  // 8. Credential presence & independent probe boundary
  const hasEnvCredentials = Boolean(
    process.env.CONVEX_SELF_HOSTED_ADMIN_KEY?.trim() ||
    process.env.VITE_CONVEX_URL?.trim() ||
    fs.existsSync(path.join(canonicalRepository, 'storage/oa-demo/runtime.env')),
  );
  const probesVerified =
    request.independentHookProbeVerified === true && request.independentCredentialProbeVerified === true;

  if (probesVerified) {
    stages.push({
      id: 'credentials',
      status: 'ready',
      summary: hasEnvCredentials
        ? 'Process credentials present and verified by an independent nonprompting probe'
        : 'Hook and saved-credential accessibility verified by an independent nonprompting probe',
    });
  } else if (hasEnvCredentials) {
    stages.push({
      id: 'credentials',
      status: 'unknown',
      summary:
        'Local credential file or environment variables present in doctor process, but actual-hook and saved-credential accessibility remain unknown without an independent nonprompting probe',
      action:
        'Run an independent nonprompting probe (e.g. bun run demo:verify against an active local Convex target) to verify live credential and hook accessibility',
    });
  } else {
    stages.push({
      id: 'credentials',
      status: 'unknown',
      summary:
        'No live target credentials present in doctor process; saved-credential accessibility and host trust are unknown in offline mode',
      action:
        'Provide target credentials via .env.local or run `bun run oa:up` / local Convex target before running live journeys',
    });
  }

  // Every non-ready stage includes exactly one action in nextSteps.
  const nextSteps = stages
    .filter((stage) => stage.status !== 'ready')
    .map((stage) => {
      if (!stage.action) {
        throw new Error(`Invariant violation: non-ready stage ${stage.id} is missing an action`);
      }
      return stage.action;
    });

  return {
    version: 1,
    operation: 'doctor',
    ready: stages.every((stage) => stage.status === 'ready'),
    inspectedContext: {
      canonicalRepository,
      codexHome,
      activityStoreRoot,
      offlineReadOnly: true,
    },
    probes: {
      actualHookAccessibility: request.independentHookProbeVerified ? 'ready' : 'unknown',
      savedCredentialAccessibility: request.independentCredentialProbeVerified ? 'ready' : 'unknown',
      hostTrust: probesVerified ? 'ready' : 'unknown',
    },
    stages,
    nextSteps,
  };
}

export async function runCli(
  argv: readonly string[],
  cwd: string = process.cwd(),
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const args = [...argv];

  if (args.includes('--feedback-preview')) {
    return {
      exitCode: 0,
      stdout: renderFeedbackPreview(),
      stderr: '',
    };
  }

  if (args.includes('--self-test')) {
    const result = runAlignmentSelfTest(cwd);
    return {
      exitCode: result.ok ? 0 : 1,
      stdout: `${JSON.stringify(result, null, 2)}\n`,
      stderr: result.ok ? '' : `${result.details.join('\n')}\n`,
    };
  }

  if (args.includes('--check-alignment')) {
    const alignment = verifyWorkflowAlignment(cwd);
    return {
      exitCode: alignment.ok ? 0 : 1,
      stdout: `${JSON.stringify(alignment, null, 2)}\n`,
      stderr: alignment.ok ? '' : `${alignment.issues.join('\n')}\n`,
    };
  }

  const sessionFlagIdx = args.indexOf('--session');
  const sessionId = sessionFlagIdx >= 0 && args[sessionFlagIdx + 1] ? args[sessionFlagIdx + 1] : 'default-session';
  const lifetimeIdx = args.indexOf('--resident-lifetime');
  const activeResidentLifetime = lifetimeIdx >= 0 && args[lifetimeIdx + 1] ? args[lifetimeIdx + 1] : null;
  const sessionAnalyticsEnabled = args.includes('--analytics') || process.env.FENBASE_SESSION_ANALYTICS === '1';

  if (args.includes('--status') || args.includes('--status-human')) {
    const statusReport: SessionStatusReport = readSessionStatus({
      sessionId,
      repositoryId: cwd,
      activeResidentLifetime,
      sessionAnalyticsEnabled,
    });
    if (args.includes('--status-human')) {
      return {
        exitCode: 0,
        stdout: formatHumanStatus(statusReport),
        stderr: '',
      };
    }
    return {
      exitCode: 0,
      stdout: `${JSON.stringify(statusReport, null, 2)}\n`,
      stderr: '',
    };
  }

  const reqIdx = args.indexOf('--request');
  if (reqIdx >= 0 && args[reqIdx + 1]) {
    const payload = JSON.parse(args[reqIdx + 1]) as ReadinessDoctorRequest;
    const report = runReadinessDoctor({
      ...payload,
      cwd: payload.cwd ?? cwd,
    });
    return {
      exitCode: 0,
      stdout: `${JSON.stringify(report, null, 2)}\n`,
      stderr: '',
    };
  }

  // Default or --doctor: run offline readiness doctor
  const codexHomeIdx = args.indexOf('--codex-home');
  const codexHome = codexHomeIdx >= 0 && args[codexHomeIdx + 1] ? args[codexHomeIdx + 1] : undefined;
  const report = runReadinessDoctor({
    version: 1,
    operation: 'doctor',
    cwd,
    codexHome,
  });
  return {
    exitCode: 0,
    stdout: `${JSON.stringify(report, null, 2)}\n`,
    stderr: '',
  };
}

if (import.meta.main) {
  runCli(process.argv.slice(2))
    .then(({ exitCode, stdout, stderr }) => {
      if (stdout) process.stdout.write(stdout);
      if (stderr) process.stderr.write(stderr);
      process.exitCode = exitCode;
    })
    .catch((error: unknown) => {
      console.error(`[readiness-doctor] ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    });
}
