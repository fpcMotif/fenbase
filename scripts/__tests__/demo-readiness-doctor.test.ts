import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  INSPECTION_FORMAT_VERSION,
  MAX_ANALYTICS_DETAILS,
  MAX_EVENTS_PER_SESSION,
  MAX_MARKERS_PER_EVENT,
  MAX_RULE_ID_LENGTH,
  MAX_RULE_IDS,
  SESSION_EXPIRY_MS,
  assertSourceFreeMarker,
  cleanupActivityStore,
  formatAgentFeedbackMessage,
  formatHumanStatus,
  hashIdentity,
  readSessionStatus,
  recordActivityMarker,
  recordSessionAnalyticsEvent,
  recordSessionInspection,
  renderFeedbackPreview,
} from '../activity-store';
import { runAlignmentSelfTest, runCli, runReadinessDoctor, verifyWorkflowAlignment } from '../readiness-doctor';
import { verifyMigration } from '../migrate-verify';

const repoRoot = path.resolve(__dirname, '../..');
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Hapsland readiness doctor and workflow alignment', () => {
  it('verifies 3-way workflow alignment and passes synthetic drift self-tests', () => {
    const alignment = verifyWorkflowAlignment(repoRoot);
    expect(alignment.ok).toBe(true);
    expect(alignment.flowCount).toBe(4);
    expect(alignment.transitionCount).toBe(27);
    expect(alignment.issues).toEqual([]);

    const selfTest = runAlignmentSelfTest(repoRoot);
    expect(selfTest.ok).toBe(true);
    expect(selfTest.details.length).toBe(3);

    const missingAdr = verifyWorkflowAlignment(repoRoot, {
      stateMachineSource: '// References ADR-9999\n',
    });
    expect(missingAdr.ok).toBe(false);
    expect(missingAdr.issues).toContain('convex/workflowStateMachine.ts references missing ADR-9999');
  });

  it('verifies wrangler.jsonc JSONC syntax in migrate-verify dry-run', async () => {
    const report = await verifyMigration({ isDryRun: true });
    const cfl = report.checks.find((check) => check.id === 'CHK-CFL-01');
    expect(cfl?.status).toBe('SIMULATED');
    expect(cfl?.message).toContain('Cloudflare Pages configuration valid');
    expect(cfl?.message).not.toContain('JSON Parse error');
  });

  it('runs the offline, read-only doctor and reports unknown probes with one nextStep per non-ready stage', () => {
    const storeRoot = createTempDir('fenbase-doctor-store-');
    const report = runReadinessDoctor({
      version: 1,
      operation: 'doctor',
      cwd: repoRoot,
      codexHome: path.join(storeRoot, '.codex'),
      activityStoreRoot: storeRoot,
    });

    expect(report.version).toBe(1);
    expect(report.operation).toBe('doctor');
    expect(report.inspectedContext.offlineReadOnly).toBe(true);
    expect(report.probes).toEqual({
      actualHookAccessibility: 'unknown',
      savedCredentialAccessibility: 'unknown',
      hostTrust: 'unknown',
    });

    const nonReady = report.stages.filter((stage) => stage.status !== 'ready');
    expect(report.nextSteps.length).toBe(nonReady.length);
    expect(nonReady.map((stage) => stage.id)).toEqual(['credentials']);

    // When an independent nonprompting probe verifies hook and credential accessibility, doctor becomes ready
    const verified = runReadinessDoctor({
      version: 1,
      operation: 'doctor',
      cwd: repoRoot,
      codexHome: path.join(storeRoot, '.codex'),
      activityStoreRoot: storeRoot,
      independentHookProbeVerified: true,
      independentCredentialProbeVerified: true,
    });
    expect(verified.ready).toBe(true);
    expect(verified.nextSteps).toEqual([]);
    expect(verified.probes).toEqual({
      actualHookAccessibility: 'ready',
      savedCredentialAccessibility: 'ready',
      hostTrust: 'ready',
    });
  });
});

describe('Source-free session activity store and retention', () => {
  it('hashes identities with SHA-256 and rejects forbidden source, path, credential, or advice fields', () => {
    const hash = hashIdentity('session', 'user-session-123');
    expect(hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(hashIdentity('session', hash)).toBe(hash);

    for (const forbidden of [
      { source: 'const x = 1;' },
      { filePath: '/Users/secret/file.ts' },
      { credential: 'sk-123' },
      { advice: 'use domain types' },
      { probability: 0.91 },
      { providerResponse: { raw: 'ok' } },
      { nested: { prompt: 'do not leak' } },
    ]) {
      expect(() => assertSourceFreeMarker(forbidden)).toThrow(/forbidden source\/sensitive field/);
    }
  });

  it('distinguishes no-observation, pending, restarted/lost, findings, and submitted while keeping units idempotent', () => {
    const storeRoot = createTempDir('fenbase-activity-');
    const sessionId = 'sess-alpha';
    const repositoryId = repoRoot;

    // Missing instrumentation and silence are never reported as clear
    const initial = readSessionStatus({
      storeRoot,
      sessionId,
      repositoryId,
      activeResidentLifetime: 'life-1',
    });
    expect(initial.stage).toBe('no-observation');
    expect(initial.modelReaction).toBe('unavailable');

    // Admit pending work under life-1
    recordActivityMarker({
      storeRoot,
      sessionId,
      repositoryId,
      eventId: 'evt-1',
      unitId: 'unit-a',
      stage: 'pending',
      residentLifetime: 'life-1',
      at: 1000,
    });

    const whilePending = readSessionStatus({
      storeRoot,
      sessionId,
      repositoryId,
      activeResidentLifetime: 'life-1',
      now: 1001,
    });
    expect(whilePending.stage).toBe('pending');
    expect(whilePending.pendingUnits).toBe(1);

    // When responsible resident lifetime changes or disappears, pending work becomes restarted/lost
    const afterRestart = readSessionStatus({
      storeRoot,
      sessionId,
      repositoryId,
      activeResidentLifetime: 'life-2',
      now: 1002,
    });
    expect(afterRestart.stage).toBe('restarted/lost');
    expect(afterRestart.restartedOrLostUnits).toBe(1);

    // Complete unit-a with 2 findings; repeat terminal marker for unit-a to verify idempotence; add unit-b with 1 finding
    recordActivityMarker({
      storeRoot,
      sessionId,
      repositoryId,
      eventId: 'evt-1',
      unitId: 'unit-a',
      stage: 'findings',
      findings: 2,
      residentLifetime: 'life-2',
      at: 1003,
    });
    recordActivityMarker({
      storeRoot,
      sessionId,
      repositoryId,
      eventId: 'evt-1',
      unitId: 'unit-a',
      stage: 'findings',
      findings: 99,
      residentLifetime: 'life-2',
      at: 1004,
    });
    recordActivityMarker({
      storeRoot,
      sessionId,
      repositoryId,
      eventId: 'evt-1',
      unitId: 'unit-b',
      stage: 'findings',
      findings: 1,
      residentLifetime: 'life-2',
      at: 1005,
    });

    const withFindings = readSessionStatus({
      storeRoot,
      sessionId,
      repositoryId,
      activeResidentLifetime: 'life-2',
      now: 1006,
    });
    expect(withFindings.stage).toBe('findings');
    expect(withFindings.aggregatedFindings).toBe(3);

    // Record controlled host submission
    recordActivityMarker({
      storeRoot,
      sessionId,
      repositoryId,
      eventId: 'evt-1',
      unitId: 'submission-marker',
      stage: 'submitted',
      submittedFindings: 3,
      residentLifetime: 'life-2',
      at: 1007,
    });

    const afterSubmit = readSessionStatus({
      storeRoot,
      sessionId,
      repositoryId,
      activeResidentLifetime: 'life-2',
      now: 1008,
    });
    expect(afterSubmit.stage).toBe('submitted');
    expect(afterSubmit.submission).toEqual({
      submitted: true,
      findings: 3,
      at: 1007,
    });
    expect(afterSubmit.modelReaction).toBe('unavailable');
  });

  it('caps events at 256 and semantic markers per event at 72', () => {
    const storeRoot = createTempDir('fenbase-caps-');
    const sessionId = 'sess-caps';

    for (let m = 0; m < MAX_MARKERS_PER_EVENT + 10; m++) {
      recordActivityMarker({
        storeRoot,
        sessionId,
        repositoryId: repoRoot,
        eventId: 'evt-many-markers',
        unitId: `unit-${m}`,
        stage: 'clear',
        residentLifetime: 'life-1',
        at: 1000 + m,
      });
    }

    let persisted = recordActivityMarker({
      storeRoot,
      sessionId,
      repositoryId: repoRoot,
      eventId: 'evt-many-markers',
      unitId: 'unit-extra',
      stage: 'clear',
      residentLifetime: 'life-1',
      at: 2000,
    });
    expect(persisted.events[0]?.markers.length).toBe(MAX_MARKERS_PER_EVENT);

    for (let e = 0; e < MAX_EVENTS_PER_SESSION + 5; e++) {
      persisted = recordActivityMarker({
        storeRoot,
        sessionId,
        repositoryId: repoRoot,
        eventId: `evt-${e}`,
        unitId: 'unit-0',
        stage: 'clear',
        residentLifetime: 'life-1',
        at: 3000 + e,
      });
    }
    expect(persisted.events.length).toBe(MAX_EVENTS_PER_SESSION);
  });

  it('expires sessions after 30 days and evicts oldest sessions to stay within quota without touching symlinks or unrelated dirs', () => {
    const storeRoot = createTempDir('fenbase-cleanup-');
    const externalTarget = createTempDir('fenbase-external-symlink-');
    const externalFile = path.join(externalTarget, 'keep.txt');
    fs.writeFileSync(externalFile, 'do-not-delete\n');

    const baseTime = 1_000_000_000_000;
    // Session written at baseTime, plus two sessions at baseTime + 10 days and baseTime + 11 days
    recordActivityMarker({
      storeRoot,
      sessionId: 'expired-session',
      repositoryId: repoRoot,
      eventId: 'evt-old',
      unitId: 'unit-1',
      stage: 'clear',
      residentLifetime: 'life-1',
      at: baseTime,
    });

    const tActive1 = baseTime + 10 * 24 * 60 * 60 * 1000;
    const tActive2 = baseTime + 11 * 24 * 60 * 60 * 1000;
    recordActivityMarker({
      storeRoot,
      sessionId: 'active-older',
      repositoryId: repoRoot,
      eventId: 'evt-1',
      unitId: 'unit-1',
      stage: 'clear',
      residentLifetime: 'life-1',
      at: tActive1,
    });
    recordActivityMarker({
      storeRoot,
      sessionId: 'active-newer',
      repositoryId: repoRoot,
      eventId: 'evt-2',
      unitId: 'unit-2',
      stage: 'clear',
      residentLifetime: 'life-1',
      at: tActive2,
    });

    // Place an unrelated directory and a symlink inside sessions/
    const sessionsRoot = path.join(storeRoot, 'sessions');
    const unrelatedDir = path.join(sessionsRoot, 'unrelated-notes');
    fs.mkdirSync(unrelatedDir, { recursive: true });
    fs.writeFileSync(path.join(unrelatedDir, 'note.txt'), 'keep');
    const symlinkName = 'f'.repeat(64);
    fs.symlinkSync(externalTarget, path.join(sessionsRoot, symlinkName));

    // 1. Run expiry check at baseTime + 35 days (expired-session is 35 days old > 30 days; active-older/newer are 25/24 days old)
    const tCheck = baseTime + 35 * 24 * 60 * 60 * 1000;
    const expiryResult = cleanupActivityStore(storeRoot, tCheck, 20 * 1024 * 1024, SESSION_EXPIRY_MS);
    expect(expiryResult.expiredRemoved).toBe(1);

    // 2. Run tight byte-quota eviction so only the newest active session fits
    const quotaResult = cleanupActivityStore(storeRoot, tCheck, 1500, SESSION_EXPIRY_MS);
    expect(quotaResult.quotaEvicted).toBe(1);

    const olderStatus = readSessionStatus({
      storeRoot,
      sessionId: 'active-older',
      repositoryId: repoRoot,
      now: tCheck,
    });
    const newerStatus = readSessionStatus({
      storeRoot,
      sessionId: 'active-newer',
      repositoryId: repoRoot,
      activeResidentLifetime: 'life-1',
      now: tCheck,
    });
    expect(olderStatus.stage).toBe('no-observation');
    expect(newerStatus.stage).toBe('clear');

    // Unrelated directory and symlink target must remain untouched
    expect(fs.existsSync(path.join(unrelatedDir, 'note.txt'))).toBe(true);
    expect(fs.readFileSync(externalFile, 'utf8')).toBe('do-not-delete\n');
  });
});

describe('Optional session analytics, feedback preview, and opt-in local inspection', () => {
  it('tracks all 20 analytics counters, unsettledRequests, controlledTotals, ruleId truncation, and 256 detail cap', () => {
    const storeRoot = createTempDir('fenbase-analytics-');
    const sessionId = 'sess-analytics';

    // Record 3 started requests: 1 succeeded with 2 findings, 1 failed, 1 still unsettled
    recordSessionAnalyticsEvent({
      storeRoot,
      sessionId,
      repositoryId: repoRoot,
      eventId: 'evt-1',
      unitId: 'u-1',
      requestsStartedDelta: 3,
      outcome: 'succeeded',
      findings: 2,
      submittedFindings: 2,
      ruleIds: Array.from({ length: MAX_RULE_IDS + 5 }, (_, idx) => `rule-${idx}-${'x'.repeat(MAX_RULE_ID_LENGTH)}`),
      controlled: true,
    });

    recordSessionAnalyticsEvent({
      storeRoot,
      sessionId,
      repositoryId: repoRoot,
      eventId: 'evt-1',
      unitId: 'u-2',
      outcome: 'failed',
      controlled: false,
    });

    // Overflow details beyond 256
    for (let i = 0; i < MAX_ANALYTICS_DETAILS + 4; i++) {
      recordSessionAnalyticsEvent({
        storeRoot,
        sessionId,
        repositoryId: repoRoot,
        eventId: 'evt-loop',
        unitId: `u-cache-${i}`,
        outcome: 'cache-hit',
        controlled: true,
      });
    }

    const disabledReport = readSessionStatus({
      storeRoot,
      sessionId,
      repositoryId: repoRoot,
      sessionAnalyticsEnabled: false,
    });
    expect(disabledReport.analytics).toBeUndefined();
    expect(formatHumanStatus(disabledReport)).toContain('Session analytics: disabled');

    const enabledReport = readSessionStatus({
      storeRoot,
      sessionId,
      repositoryId: repoRoot,
      sessionAnalyticsEnabled: true,
    });
    expect(enabledReport.analytics).toBeDefined();
    if (!enabledReport.analytics) throw new Error('expected analytics');

    expect(enabledReport.analytics.controlledTotals).toBe(false);
    expect(enabledReport.analytics.details.length).toBe(MAX_ANALYTICS_DETAILS);
    expect(enabledReport.analytics.detailsDropped).toBe(6);
    expect(enabledReport.analytics.counters.requestsStarted).toBe(3);
    expect(enabledReport.analytics.counters.requestsSucceeded).toBe(1);
    expect(enabledReport.analytics.counters.requestsFailed).toBe(1);
    expect(enabledReport.analytics.counters.unsettledRequests).toBe(1);
    expect(enabledReport.analytics.counters.reviewsWithFindings).toBe(1);
    expect(enabledReport.analytics.counters.findings).toBe(2);
    expect(enabledReport.analytics.counters.submissions).toBe(1);
    expect(enabledReport.analytics.counters.submittedFindings).toBe(2);
    expect(enabledReport.analytics.counters.cacheHits).toBe(MAX_ANALYTICS_DETAILS + 4);
  });

  it('formats runtime-neutral agent feedback without leaking ruleId or probability, and supports --feedback-preview', async () => {
    const preview = renderFeedbackPreview();
    expect(preview).toContain('Hapsland found questionable decisions in your recent code edits:');
    expect(preview).toContain('convex/requests.ts — `update`');
    expect(preview).not.toContain('fenbase/request-version-pinning');
    expect(preview).not.toContain('0.96');

    const noticeOnly = formatAgentFeedbackMessage({
      findings: [],
      notice: 'Review backend temporarily unavailable; edit was not classified.',
    });
    expect(noticeOnly).toContain('Hapsland operational notice:');
    expect(noticeOnly).not.toContain('Response instructions:');

    const cliRes = await runCli(['--feedback-preview'], repoRoot);
    expect(cliRes.exitCode).toBe(0);
    expect(cliRes.stdout).toBe(preview);
  });

  it('records format v2 local inspection entries only when enabled and truncates entries exceeding 16 KiB', () => {
    const storeRoot = createTempDir('fenbase-inspection-');
    const sessionId = 'sess-inspect';

    const disabled = recordSessionInspection({
      storeRoot,
      sessionId,
      repositoryId: repoRoot,
      eventId: 'evt-1',
      unitId: 'u-1',
      stage: 'skipped',
      skippedReason: 'function-overload',
      summary: 'Skipped overloaded declaration',
      sessionInspectionEnabled: false,
    });
    expect(disabled).toBeNull();

    const normal = recordSessionInspection({
      storeRoot,
      sessionId,
      repositoryId: repoRoot,
      eventId: 'evt-1',
      unitId: 'u-1',
      stage: 'skipped',
      skippedReason: 'function-overload',
      summary: 'Skipped overloaded declaration',
      sessionInspectionEnabled: true,
    });
    expect(normal?.version).toBe(INSPECTION_FORMAT_VERSION);
    expect(normal?.oversizedTruncated).toBe(false);
    expect(normal?.skippedReason).toBe('function-overload');

    const huge = recordSessionInspection({
      storeRoot,
      sessionId,
      repositoryId: repoRoot,
      eventId: 'evt-1',
      unitId: 'u-2',
      stage: 'prepared',
      summary: 'x'.repeat(20_000),
      sessionInspectionEnabled: true,
    });
    expect(huge?.oversizedTruncated).toBe(true);
    expect(huge?.summary).toContain('[oversized: truncated to fit 16 KiB inspection limit]');
  });
});
