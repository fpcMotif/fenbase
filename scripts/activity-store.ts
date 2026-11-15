import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Source-free session activity store, optional session analytics, runtime-neutral feedback formatter, and opt-in local
// inspection journal (modeled after Hapsland's docs/status.md readiness and session activity contract).

export const MAX_EVENTS_PER_SESSION = 256;
export const MAX_MARKERS_PER_EVENT = 72;
export const SESSION_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_ACTIVITY_STORE_BYTES = 20 * 1024 * 1024;
export const MAX_ANALYTICS_DETAILS = 256;
export const MAX_RULE_IDS = 64;
export const MAX_RULE_ID_LENGTH = 128;
export const INSPECTION_FORMAT_VERSION = 2;
export const MAX_INSPECTION_ENTRY_BYTES = 16 * 1024;

export const RESIDENT_ACTIVITY_STAGES = [
  'no-observation',
  'skipped',
  'pending',
  'clear',
  'findings',
  'submitted',
  'unavailable',
  'incomplete',
  'restarted/lost',
] as const;

export type ResidentActivityStage = (typeof RESIDENT_ACTIVITY_STAGES)[number];

export const SKIPPED_CANDIDATE_REASONS = [
  'function-overload',
  'unsupported-callable',
  'function-analysis-unavailable',
  'no-supported-function-root',
  'known-exclusion',
] as const;

export type SkippedCandidateReason = (typeof SKIPPED_CANDIDATE_REASONS)[number];

export type IdentityNamespace = 'session' | 'child' | 'repository' | 'event' | 'unit';

const FORBIDDEN_MARKER_KEYS = new Set([
  'source',
  'code',
  'path',
  'filePath',
  'credential',
  'credentials',
  'secret',
  'token',
  'advice',
  'message',
  'probability',
  'probabilities',
  'providerResponse',
  'prompt',
]);

export function resolveActivityStoreRoot(customPath?: string): string {
  const fromEnv = customPath ?? process.env.REVIEW_ACTIVITY_PATH?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  const xdgState = process.env.XDG_STATE_HOME?.trim() || path.join(os.homedir(), '.local', 'state');
  return path.join(xdgState, 'fenbase', 'activity');
}

export function hashIdentity(namespace: IdentityNamespace, rawIdentity: string): string {
  if (/^sha256:[0-9a-f]{64}$/.test(rawIdentity)) return rawIdentity;
  const digest = createHash('sha256').update(`${namespace}:${rawIdentity}`).digest('hex');
  return `sha256:${digest}`;
}

export type SemanticUnitMarker = {
  unitHash: string;
  stage: Exclude<ResidentActivityStage, 'no-observation'>;
  at: number;
  residentLifetime: string;
  counts: {
    findings: number;
    skipped: number;
    incomplete: number;
  };
};

export type SessionEventRecord = {
  eventHash: string;
  sessionHash: string;
  childHash: string | null;
  repositoryHash: string;
  stage: Exclude<ResidentActivityStage, 'no-observation'>;
  at: number;
  residentLifetime: string;
  markers: SemanticUnitMarker[];
  submission: {
    submitted: boolean;
    findings: number;
    at: number | null;
    residentLifetime: string | null;
  };
};

export type SessionAnalyticsCounters = {
  requestsStarted: number;
  requestsSucceeded: number;
  requestsFailed: number;
  requestsTimedOut: number;
  requestsInterrupted: number;
  requestsNeverSent: number;
  clearReviews: number;
  reviewsWithFindings: number;
  findings: number;
  cacheHits: number;
  joinedReviews: number;
  skippedCandidates: number;
  incompleteCandidates: number;
  capacityRejections: number;
  preparationFailures: number;
  unavailableReviews: number;
  discardedWork: number;
  submissions: number;
  submittedFindings: number;
  unsettledRequests: number;
};

export type AnalyticsDetailEntry = {
  eventHash: string;
  unitHash: string;
  at: number;
  outcome:
    | 'succeeded'
    | 'failed'
    | 'timed-out'
    | 'interrupted'
    | 'never-sent'
    | 'cache-hit'
    | 'joined'
    | 'skipped'
    | 'incomplete'
    | 'capacity-rejected'
    | 'preparation-failed'
    | 'unavailable'
    | 'discarded';
  findings: number;
  ruleIds: string[];
  ruleIdsTruncated: boolean;
  skippedReason?: SkippedCandidateReason;
  controlled: boolean;
};

export type SessionAnalyticsState = {
  controlledTotals: boolean;
  counters: SessionAnalyticsCounters;
  detailsDropped: number;
  details: AnalyticsDetailEntry[];
};

export type PersistedSessionFile = {
  version: 1;
  sessionHash: string;
  repositoryHash: string;
  createdAt: number;
  updatedAt: number;
  events: SessionEventRecord[];
  analytics?: SessionAnalyticsState;
};

export type SessionInspectionEntry = {
  version: typeof INSPECTION_FORMAT_VERSION;
  at: number;
  eventHash: string;
  unitHash: string;
  stage: 'prepared' | 'skipped' | 'evaluated' | 'submitted';
  skippedReason?: SkippedCandidateReason;
  summary: string;
  oversizedTruncated: boolean;
};

export function assertSourceFreeMarker(candidate: Record<string, unknown>): void {
  for (const key of Object.keys(candidate)) {
    if (FORBIDDEN_MARKER_KEYS.has(key)) {
      throw new Error(`Activity marker contains forbidden source/sensitive field: ${key}`);
    }
    const value = candidate[key];
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      assertSourceFreeMarker(value as Record<string, unknown>);
    }
  }
}

export function emptyAnalyticsCounters(): SessionAnalyticsCounters {
  return {
    requestsStarted: 0,
    requestsSucceeded: 0,
    requestsFailed: 0,
    requestsTimedOut: 0,
    requestsInterrupted: 0,
    requestsNeverSent: 0,
    clearReviews: 0,
    reviewsWithFindings: 0,
    findings: 0,
    cacheHits: 0,
    joinedReviews: 0,
    skippedCandidates: 0,
    incompleteCandidates: 0,
    capacityRejections: 0,
    preparationFailures: 0,
    unavailableReviews: 0,
    discardedWork: 0,
    submissions: 0,
    submittedFindings: 0,
    unsettledRequests: 0,
  };
}

export function computeUnsettledRequests(counters: Omit<SessionAnalyticsCounters, 'unsettledRequests'>): number {
  const settled =
    counters.requestsSucceeded + counters.requestsFailed + counters.requestsTimedOut + counters.requestsInterrupted;
  return Math.max(0, counters.requestsStarted - settled);
}

export function sanitizeRuleIds(
  ruleIds: readonly string[] | undefined,
  explicitlyTruncated = false,
): { ruleIds: string[]; ruleIdsTruncated: boolean } {
  if (!ruleIds) {
    return { ruleIds: [], ruleIdsTruncated: explicitlyTruncated };
  }
  let truncated = explicitlyTruncated || ruleIds.length > MAX_RULE_IDS;
  const bounded = ruleIds.slice(0, MAX_RULE_IDS).map((id) => {
    if (id.length > MAX_RULE_ID_LENGTH) {
      truncated = true;
      return id.slice(0, MAX_RULE_ID_LENGTH);
    }
    return id;
  });
  return { ruleIds: bounded, ruleIdsTruncated: truncated };
}

function sessionsDir(storeRoot: string): string {
  return path.join(storeRoot, 'sessions');
}

function sessionDirName(sessionHash: string): string {
  return sessionHash.replace(/^sha256:/, '');
}

function directoryAllocatedBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  const stat = fs.lstatSync(dirPath);
  if (stat.isSymbolicLink()) return 0;
  if (stat.isFile()) return stat.size;
  if (!stat.isDirectory()) return 0;
  let total = stat.size;
  for (const entry of fs.readdirSync(dirPath)) {
    total += directoryAllocatedBytes(path.join(dirPath, entry));
  }
  return total;
}

// Cleanup runs on activity writes and status reads; it never uses a background timer.
// Expires sessions after 30 days without a write and evicts oldest sessions to stay within 20 MiB.
// Unrelated directories and symlink targets are never followed or deleted.
export function cleanupActivityStore(
  storeRoot: string,
  now: number = Date.now(),
  maxBytes: number = MAX_ACTIVITY_STORE_BYTES,
  expiryMs: number = SESSION_EXPIRY_MS,
): { expiredRemoved: number; quotaEvicted: number; totalBytes: number } {
  const rootSessions = sessionsDir(storeRoot);
  if (!fs.existsSync(rootSessions)) {
    return { expiredRemoved: 0, quotaEvicted: 0, totalBytes: 0 };
  }

  type SessionMeta = { dirPath: string; updatedAt: number; bytes: number };
  const activeSessions: SessionMeta[] = [];
  let expiredRemoved = 0;

  for (const name of fs.readdirSync(rootSessions)) {
    if (!/^[0-9a-f]{64}$/.test(name)) continue;
    const dirPath = path.join(rootSessions, name);
    let lstat: fs.Stats;
    try {
      lstat = fs.lstatSync(dirPath);
    } catch {
      continue;
    }
    // Never follow or delete symlinks or non-directories.
    if (lstat.isSymbolicLink() || !lstat.isDirectory()) continue;

    const stateFile = path.join(dirPath, 'session.json');
    let updatedAt = lstat.mtimeMs;
    if (fs.existsSync(stateFile) && !fs.lstatSync(stateFile).isSymbolicLink()) {
      try {
        const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8')) as Partial<PersistedSessionFile>;
        if (typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)) {
          updatedAt = parsed.updatedAt;
        }
      } catch {
        // Best-effort during concurrent writes or corrupted state
      }
    }

    if (now - updatedAt > expiryMs) {
      fs.rmSync(dirPath, { recursive: true, force: true });
      expiredRemoved++;
      continue;
    }

    activeSessions.push({
      dirPath,
      updatedAt,
      bytes: directoryAllocatedBytes(dirPath),
    });
  }

  activeSessions.sort((a, b) => a.updatedAt - b.updatedAt);
  let totalBytes = activeSessions.reduce((sum, item) => sum + item.bytes, 0);
  let quotaEvicted = 0;

  while (totalBytes > maxBytes && activeSessions.length > 0) {
    const oldest = activeSessions.shift();
    if (!oldest) break;
    fs.rmSync(oldest.dirPath, { recursive: true, force: true });
    totalBytes -= oldest.bytes;
    quotaEvicted++;
  }

  return { expiredRemoved, quotaEvicted, totalBytes };
}

function loadOrCreateSession(
  storeRoot: string,
  sessionId: string,
  repositoryId: string,
  now: number,
): { file: PersistedSessionFile; sessionDirPath: string; sessionFilePath: string } {
  const sessionHash = hashIdentity('session', sessionId);
  const repositoryHash = hashIdentity('repository', repositoryId);
  const dirPath = path.join(sessionsDir(storeRoot), sessionDirName(sessionHash));
  fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  const filePath = path.join(dirPath, 'session.json');

  if (fs.existsSync(filePath) && !fs.lstatSync(filePath).isSymbolicLink()) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PersistedSessionFile;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.events)) {
        return { file: parsed, sessionDirPath: dirPath, sessionFilePath: filePath };
      }
    } catch {
      // Overwrite corrupted file below
    }
  }

  return {
    file: {
      version: 1,
      sessionHash,
      repositoryHash,
      createdAt: now,
      updatedAt: now,
      events: [],
    },
    sessionDirPath: dirPath,
    sessionFilePath: filePath,
  };
}

export type RecordMarkerInput = {
  storeRoot?: string;
  sessionId: string;
  childId?: string;
  repositoryId: string;
  eventId: string;
  unitId: string;
  stage: Exclude<ResidentActivityStage, 'no-observation'>;
  residentLifetime: string;
  findings?: number;
  skipped?: number;
  incomplete?: number;
  submittedFindings?: number;
  at?: number;
  extraCheckPayload?: Record<string, unknown>;
};

// Records an immutable, source-free semantic unit marker or submission marker for a session event.
// Per-unit terminal markers aggregate findings across distinct units while repeated markers for the same hashed unit
// remain idempotent.
export function recordActivityMarker(input: RecordMarkerInput): PersistedSessionFile {
  if (input.extraCheckPayload) {
    assertSourceFreeMarker(input.extraCheckPayload);
  }
  const now = input.at ?? Date.now();
  const root = resolveActivityStoreRoot(input.storeRoot);
  const { file, sessionFilePath } = loadOrCreateSession(root, input.sessionId, input.repositoryId, now);

  const eventHash = hashIdentity('event', input.eventId);
  const unitHash = hashIdentity('unit', input.unitId);
  const childHash = input.childId ? hashIdentity('child', input.childId) : null;

  const marker: SemanticUnitMarker = {
    unitHash,
    stage: input.stage,
    at: now,
    residentLifetime: input.residentLifetime,
    counts: {
      findings: Math.max(0, Math.trunc(input.findings ?? 0)),
      skipped: Math.max(0, Math.trunc(input.skipped ?? (input.stage === 'skipped' ? 1 : 0))),
      incomplete: Math.max(0, Math.trunc(input.incomplete ?? (input.stage === 'incomplete' ? 1 : 0))),
    },
  };
  assertSourceFreeMarker(marker as unknown as Record<string, unknown>);

  let event = file.events.find((item) => item.eventHash === eventHash);
  if (!event) {
    event = {
      eventHash,
      sessionHash: file.sessionHash,
      childHash,
      repositoryHash: file.repositoryHash,
      stage: input.stage,
      at: now,
      residentLifetime: input.residentLifetime,
      markers: [],
      submission: {
        submitted: false,
        findings: 0,
        at: null,
        residentLifetime: null,
      },
    };
    file.events.push(event);
    if (file.events.length > MAX_EVENTS_PER_SESSION) {
      file.events.splice(0, file.events.length - MAX_EVENTS_PER_SESSION);
    }
  }

  event.at = now;
  event.residentLifetime = input.residentLifetime;

  if (input.stage === 'submitted') {
    event.submission = {
      submitted: true,
      findings: Math.max(0, Math.trunc(input.submittedFindings ?? input.findings ?? 0)),
      at: now,
      residentLifetime: input.residentLifetime,
    };
  } else {
    const existingIndex = event.markers.findIndex((item) => item.unitHash === unitHash);
    if (existingIndex >= 0) {
      const existing = event.markers[existingIndex];
      const isTerminal =
        existing.stage === 'clear' ||
        existing.stage === 'findings' ||
        existing.stage === 'skipped' ||
        existing.stage === 'unavailable' ||
        existing.stage === 'incomplete';
      // Terminal markers for the same hashed unit remain idempotent!
      if (!isTerminal || existing.stage !== input.stage) {
        event.markers[existingIndex] = marker;
      }
    } else {
      event.markers.push(marker);
      if (event.markers.length > MAX_MARKERS_PER_EVENT) {
        event.markers.splice(0, event.markers.length - MAX_MARKERS_PER_EVENT);
      }
    }
  }

  event.stage = summarizeEventStage(event.markers, event.submission, input.residentLifetime);
  file.updatedAt = now;

  fs.writeFileSync(sessionFilePath, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600 });
  cleanupActivityStore(root, now);
  return file;
}

export function summarizeEventStage(
  markers: readonly SemanticUnitMarker[],
  submission: SessionEventRecord['submission'],
  activeResidentLifetime: string | null,
): Exclude<ResidentActivityStage, 'no-observation'> {
  const effectiveStages = markers.map((marker) => {
    if (marker.stage === 'pending') {
      if (!activeResidentLifetime || marker.residentLifetime !== activeResidentLifetime) {
        return 'restarted/lost' as const;
      }
    }
    return marker.stage;
  });

  if (effectiveStages.includes('pending')) return 'pending';
  if (effectiveStages.includes('restarted/lost')) return 'restarted/lost';
  if (effectiveStages.includes('unavailable')) return 'unavailable';
  if (effectiveStages.includes('incomplete')) return 'incomplete';
  if (submission.submitted) return 'submitted';
  if (effectiveStages.includes('findings')) return 'findings';
  if (effectiveStages.includes('skipped')) return 'skipped';
  if (effectiveStages.includes('clear') && effectiveStages.length > 0) return 'clear';
  return 'incomplete';
}

export type RecordAnalyticsEventInput = {
  storeRoot?: string;
  sessionId: string;
  repositoryId: string;
  eventId: string;
  unitId: string;
  at?: number;
  controlled?: boolean;
  requestsStartedDelta?: number;
  outcome?: AnalyticsDetailEntry['outcome'];
  findings?: number;
  submittedFindings?: number;
  ruleIds?: readonly string[];
  ruleIdsTruncated?: boolean;
  skippedReason?: SkippedCandidateReason;
};

export function recordSessionAnalyticsEvent(input: RecordAnalyticsEventInput): SessionAnalyticsState {
  const now = input.at ?? Date.now();
  const root = resolveActivityStoreRoot(input.storeRoot);
  const { file, sessionFilePath } = loadOrCreateSession(root, input.sessionId, input.repositoryId, now);

  if (!file.analytics) {
    file.analytics = {
      controlledTotals: true,
      counters: emptyAnalyticsCounters(),
      detailsDropped: 0,
      details: [],
    };
  }

  const analytics = file.analytics;
  const controlled = input.controlled ?? true;
  if (!controlled) {
    analytics.controlledTotals = false;
  }

  const counters = analytics.counters;
  if (input.requestsStartedDelta) {
    counters.requestsStarted += Math.max(0, Math.trunc(input.requestsStartedDelta));
  }

  const findingsCount = Math.max(0, Math.trunc(input.findings ?? 0));
  if (input.outcome) {
    switch (input.outcome) {
      case 'succeeded':
        counters.requestsSucceeded += 1;
        if (findingsCount > 0) {
          counters.reviewsWithFindings += 1;
          counters.findings += findingsCount;
        } else {
          counters.clearReviews += 1;
        }
        break;
      case 'failed':
        counters.requestsFailed += 1;
        break;
      case 'timed-out':
        counters.requestsTimedOut += 1;
        break;
      case 'interrupted':
        counters.requestsInterrupted += 1;
        break;
      case 'never-sent':
        counters.requestsNeverSent += 1;
        break;
      case 'cache-hit':
        counters.cacheHits += 1;
        break;
      case 'joined':
        counters.joinedReviews += 1;
        break;
      case 'skipped':
        counters.skippedCandidates += 1;
        break;
      case 'incomplete':
        counters.incompleteCandidates += 1;
        break;
      case 'capacity-rejected':
        counters.capacityRejections += 1;
        break;
      case 'preparation-failed':
        counters.preparationFailures += 1;
        break;
      case 'unavailable':
        counters.unavailableReviews += 1;
        break;
      case 'discarded':
        counters.discardedWork += 1;
        break;
      default:
        break;
    }

    const sanitizedRules = sanitizeRuleIds(input.ruleIds, input.ruleIdsTruncated ?? false);
    analytics.details.push({
      eventHash: hashIdentity('event', input.eventId),
      unitHash: hashIdentity('unit', input.unitId),
      at: now,
      outcome: input.outcome,
      findings: findingsCount,
      ruleIds: sanitizedRules.ruleIds,
      ruleIdsTruncated: sanitizedRules.ruleIdsTruncated,
      skippedReason: input.skippedReason,
      controlled,
    });

    if (analytics.details.length > MAX_ANALYTICS_DETAILS) {
      const overflow = analytics.details.length - MAX_ANALYTICS_DETAILS;
      analytics.details.splice(0, overflow);
      analytics.detailsDropped += overflow;
    }
  }

  if (input.submittedFindings !== undefined) {
    counters.submissions += 1;
    counters.submittedFindings += Math.max(0, Math.trunc(input.submittedFindings));
  }

  counters.unsettledRequests = computeUnsettledRequests(counters);
  file.updatedAt = now;

  fs.writeFileSync(sessionFilePath, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600 });
  cleanupActivityStore(root, now);
  return analytics;
}

export type RecordInspectionInput = {
  storeRoot?: string;
  sessionId: string;
  repositoryId: string;
  eventId: string;
  unitId: string;
  stage: SessionInspectionEntry['stage'];
  skippedReason?: SkippedCandidateReason;
  summary: string;
  sessionInspectionEnabled: boolean;
  at?: number;
};

// Writes an opt-in local inspection observation (format version 2, 16 KiB entry cap).
export function recordSessionInspection(input: RecordInspectionInput): SessionInspectionEntry | null {
  if (!input.sessionInspectionEnabled) return null;
  const now = input.at ?? Date.now();
  const root = resolveActivityStoreRoot(input.storeRoot);
  const { sessionDirPath, file, sessionFilePath } = loadOrCreateSession(root, input.sessionId, input.repositoryId, now);

  let entry: SessionInspectionEntry = {
    version: INSPECTION_FORMAT_VERSION,
    at: now,
    eventHash: hashIdentity('event', input.eventId),
    unitHash: hashIdentity('unit', input.unitId),
    stage: input.stage,
    skippedReason: input.skippedReason,
    summary: input.summary,
    oversizedTruncated: false,
  };

  if (Buffer.byteLength(JSON.stringify(entry), 'utf8') > MAX_INSPECTION_ENTRY_BYTES) {
    entry = {
      ...entry,
      summary: '[oversized: truncated to fit 16 KiB inspection limit]',
      oversizedTruncated: true,
    };
  }

  const inspectionPath = path.join(sessionDirPath, 'inspection.json');
  let entries: SessionInspectionEntry[] = [];
  if (fs.existsSync(inspectionPath) && !fs.lstatSync(inspectionPath).isSymbolicLink()) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(inspectionPath, 'utf8'));
      if (Array.isArray(parsed)) {
        entries = parsed.filter(
          (item): item is SessionInspectionEntry =>
            typeof item === 'object' &&
            item !== null &&
            'version' in item &&
            item.version === INSPECTION_FORMAT_VERSION,
        );
      }
    } catch {
      entries = [];
    }
  }
  entries.push(entry);
  if (entries.length > MAX_EVENTS_PER_SESSION) {
    entries.splice(0, entries.length - MAX_EVENTS_PER_SESSION);
  }

  fs.writeFileSync(inspectionPath, `${JSON.stringify(entries, null, 2)}\n`, { mode: 0o600 });
  file.updatedAt = now;
  fs.writeFileSync(sessionFilePath, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600 });
  cleanupActivityStore(root, now);
  return entry;
}

export type SessionStatusReport = {
  version: 1;
  operation: 'status';
  sessionHash: string;
  repositoryHash: string;
  stage: ResidentActivityStage;
  activeResidentLifetime: string | null;
  eventsRetained: number;
  pendingUnits: number;
  restartedOrLostUnits: number;
  aggregatedFindings: number;
  submission: {
    submitted: boolean;
    findings: number;
    at: number | null;
  };
  modelReaction: 'unavailable';
  sessionAnalyticsEnabled: boolean;
  analytics?: SessionAnalyticsState;
};

export function readSessionStatus(options: {
  storeRoot?: string;
  sessionId: string;
  repositoryId: string;
  activeResidentLifetime?: string | null;
  sessionAnalyticsEnabled?: boolean;
  now?: number;
}): SessionStatusReport {
  const now = options.now ?? Date.now();
  const root = resolveActivityStoreRoot(options.storeRoot);
  cleanupActivityStore(root, now);

  const sessionHash = hashIdentity('session', options.sessionId);
  const repositoryHash = hashIdentity('repository', options.repositoryId);
  const activeLifetime = options.activeResidentLifetime ?? null;
  const analyticsEnabled = options.sessionAnalyticsEnabled ?? false;

  const filePath = path.join(sessionsDir(root), sessionDirName(sessionHash), 'session.json');
  if (!fs.existsSync(filePath) || fs.lstatSync(filePath).isSymbolicLink()) {
    return {
      version: 1,
      operation: 'status',
      sessionHash,
      repositoryHash,
      // Missing instrumentation and silence are never reported as clear.
      stage: 'no-observation',
      activeResidentLifetime: activeLifetime,
      eventsRetained: 0,
      pendingUnits: 0,
      restartedOrLostUnits: 0,
      aggregatedFindings: 0,
      submission: { submitted: false, findings: 0, at: null },
      modelReaction: 'unavailable',
      sessionAnalyticsEnabled: analyticsEnabled,
    };
  }

  const file = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PersistedSessionFile;
  if (file.events.length === 0) {
    return {
      version: 1,
      operation: 'status',
      sessionHash,
      repositoryHash: file.repositoryHash,
      stage: 'no-observation',
      activeResidentLifetime: activeLifetime,
      eventsRetained: 0,
      pendingUnits: 0,
      restartedOrLostUnits: 0,
      aggregatedFindings: 0,
      submission: { submitted: false, findings: 0, at: null },
      modelReaction: 'unavailable',
      sessionAnalyticsEnabled: analyticsEnabled,
      ...(analyticsEnabled && file.analytics ? { analytics: file.analytics } : {}),
    };
  }

  let pendingUnits = 0;
  let restartedOrLostUnits = 0;
  const findingsByUnit = new Map<string, number>();
  let latestSubmission: SessionStatusReport['submission'] = { submitted: false, findings: 0, at: null };
  const eventStages: Exclude<ResidentActivityStage, 'no-observation'>[] = [];

  for (const event of file.events) {
    const effectiveStage = summarizeEventStage(event.markers, event.submission, activeLifetime);
    eventStages.push(effectiveStage);
    if (event.submission.submitted) {
      latestSubmission = {
        submitted: true,
        findings: event.submission.findings,
        at: event.submission.at,
      };
    }
    for (const marker of event.markers) {
      if (marker.stage === 'pending') {
        if (!activeLifetime || marker.residentLifetime !== activeLifetime) {
          restartedOrLostUnits += 1;
        } else {
          pendingUnits += 1;
        }
      }
      if (marker.stage === 'findings') {
        findingsByUnit.set(marker.unitHash, marker.counts.findings);
      }
    }
  }

  const aggregatedFindings = [...findingsByUnit.values()].reduce((sum, count) => sum + count, 0);

  let overallStage: ResidentActivityStage = 'no-observation';
  if (pendingUnits > 0) {
    overallStage = 'pending';
  } else if (restartedOrLostUnits > 0) {
    overallStage = 'restarted/lost';
  } else if (eventStages.includes('unavailable')) {
    overallStage = 'unavailable';
  } else if (eventStages.includes('incomplete')) {
    overallStage = 'incomplete';
  } else if (latestSubmission.submitted) {
    overallStage = 'submitted';
  } else if (aggregatedFindings > 0 || eventStages.includes('findings')) {
    overallStage = 'findings';
  } else if (eventStages.includes('skipped') && !eventStages.includes('clear')) {
    overallStage = 'skipped';
  } else if (eventStages.includes('clear')) {
    overallStage = 'clear';
  }

  return {
    version: 1,
    operation: 'status',
    sessionHash,
    repositoryHash: file.repositoryHash,
    stage: overallStage,
    activeResidentLifetime: activeLifetime,
    eventsRetained: file.events.length,
    pendingUnits,
    restartedOrLostUnits,
    aggregatedFindings,
    submission: latestSubmission,
    modelReaction: 'unavailable',
    sessionAnalyticsEnabled: analyticsEnabled,
    ...(analyticsEnabled
      ? {
          analytics: file.analytics ?? {
            controlledTotals: true,
            counters: emptyAnalyticsCounters(),
            detailsDropped: 0,
            details: [],
          },
        }
      : {}),
  };
}

export function formatHumanStatus(report: SessionStatusReport): string {
  const lines = [
    `Hapsland / Fenbase Session Activity`,
    `Session: ${report.sessionHash.slice(0, 23)}...`,
    `Repository: ${report.repositoryHash.slice(0, 23)}...`,
    `Stage: ${report.stage}`,
    `Events retained: ${report.eventsRetained} (max ${MAX_EVENTS_PER_SESSION})`,
    `Pending units: ${report.pendingUnits} | Restarted/lost units: ${report.restartedOrLostUnits}`,
    `Aggregated findings: ${report.aggregatedFindings}`,
    `Submission: ${report.submission.submitted ? `submitted (${report.submission.findings} findings)` : 'none'}`,
    `Model reaction: ${report.modelReaction}`,
  ];

  if (!report.sessionAnalyticsEnabled || !report.analytics) {
    lines.push('Session analytics: disabled');
  } else {
    const c = report.analytics.counters;
    lines.push(
      `Session analytics: enabled (controlledTotals=${report.analytics.controlledTotals}, detailsDropped=${report.analytics.detailsDropped})`,
    );
    lines.push(
      `  Requests: started=${c.requestsStarted} succeeded=${c.requestsSucceeded} failed=${c.requestsFailed} timedOut=${c.requestsTimedOut} interrupted=${c.requestsInterrupted} neverSent=${c.requestsNeverSent} unsettled=${c.unsettledRequests}`,
    );
    lines.push(
      `  Reviews: clear=${c.clearReviews} withFindings=${c.reviewsWithFindings} findings=${c.findings} submitted=${c.submissions} (${c.submittedFindings} findings)`,
    );
    lines.push(
      `  Candidates: cacheHits=${c.cacheHits} joined=${c.joinedReviews} skipped=${c.skippedCandidates} incomplete=${c.incompleteCandidates} capacityRejected=${c.capacityRejections} prepFailures=${c.preparationFailures} unavailable=${c.unavailableReviews} discarded=${c.discardedWork}`,
    );
  }

  return `${lines.join('\n')}\n`;
}

export type AgentFeedbackFinding = {
  file: string;
  declaration: string;
  message: string;
  // Internal metadata intentionally omitted from agent-facing text:
  ruleId?: string;
  probability?: number;
};

// Runtime-neutral formatter for agent feedback messages.
// Names Hapsland, lists file, declaration, and configured message for each finding, and asks the agent to check the
// findings, fix valid issues and verify, or explain disagreement. Rule IDs and classification probabilities remain
// internal review metadata and are never included in the agent-facing text. Notice-only messages do not request repair.
export function formatAgentFeedbackMessage(options: {
  findings: readonly AgentFeedbackFinding[];
  notice?: string;
}): string {
  if (options.findings.length === 0) {
    const noticeText = options.notice?.trim() || 'No actionable review findings.';
    return `Hapsland operational notice:\n${noticeText}\n`;
  }

  const lines = [
    'Hapsland found questionable decisions in your recent code edits:',
    '',
    ...options.findings.map(
      (item, index) => `${index + 1}. ${item.file} — \`${item.declaration}\`\n   ${item.message}`,
    ),
    '',
    'Response instructions:',
    '- Check each finding against the edited declaration and surrounding domain contract.',
    '- Fix valid issues and verify with the repository checks, or explain your disagreement if the current design is intentional.',
  ];

  if (options.notice?.trim()) {
    lines.push('', `Operational notice: ${options.notice.trim()}`);
  }

  return `${lines.join('\n')}\n`;
}

export function renderFeedbackPreview(): string {
  return formatAgentFeedbackMessage({
    findings: [
      {
        file: 'convex/requests.ts',
        declaration: 'update',
        message:
          'Preserve published-version pinning and reject non-draft mutations with REQUEST_STATE_CONFLICT before checking revision numbers (ADR-0007, ADR-0008).',
        ruleId: 'fenbase/request-version-pinning',
        probability: 0.96,
      },
    ],
  });
}
