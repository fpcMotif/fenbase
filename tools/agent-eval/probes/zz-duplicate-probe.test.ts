import { ConvexError } from 'convex/values';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as requests from '../requests';
import { createContext, invokeHandler, type TestContext, type TestDoc } from './helpers';

const auth = vi.hoisted(() => ({ currentUser: null as string | null }));

vi.mock('../auth', () => ({
  requireUser: async () => {
    if (auth.currentUser === null) throw new ConvexError('Unauthenticated');
    return auth.currentUser;
  },
}));

const ORG_1 = 'organizations:1';
const APP_1 = 'applications:1';
const V1 = 'applicationDefinitionVersions:v1';
const V2 = 'applicationDefinitionVersions:v2';

const fields = [
  { type: 'date', key: 'startDate', label: { enUS: 'Start date', zhCN: '开始日期' }, required: true },
  { type: 'date', key: 'endDate', label: { enUS: 'End date', zhCN: '结束日期' }, required: true },
  {
    type: 'number',
    key: 'days',
    label: { enUS: 'Days', zhCN: '天数' },
    required: true,
    min: 1,
    max: 366,
    integer: true,
  },
  { type: 'text', key: 'reason', label: { enUS: 'Reason', zhCN: '原因' }, required: true, maxLength: 1000 },
];

function definition(withNote = false) {
  const note = { type: 'text', key: 'note', label: { enUS: 'Note', zhCN: '备注' }, required: false, maxLength: 500 };
  return {
    fields: withNote ? [...fields, note] : fields,
    listColumns: ['requester', 'startDate', 'days'],
    dateRules: [{ startKey: 'startDate', endKey: 'endDate' }],
    policyPreset: 'requesterAndAssignedReviewer',
    reviewerMembershipId: 'memberships:b',
  };
}

function membership(id: string, authUserId: string, grants: string[]): TestDoc {
  return {
    _id: `memberships:${id}`,
    _creationTime: 1,
    authUserId,
    applicationId: APP_1,
    organizationId: ORG_1,
    status: 'active',
    grants,
    updatedAt: 1,
  };
}

function versionRow(id: string, version: number, body: unknown): TestDoc {
  return {
    _id: id,
    _creationTime: version,
    applicationId: APP_1,
    organizationId: ORG_1,
    version,
    definition: body,
    sourceRevision: version,
    publishedAt: version,
    publishedByMembershipId: 'memberships:c',
  };
}

function fixture(): TestContext {
  return createContext({
    organizations: [{ _id: ORG_1, _creationTime: 1, key: 'org-1', name: 'Org One' }],
    applications: [{ _id: APP_1, _creationTime: 1, organizationId: ORG_1, key: 'leaveRequests', name: 'Leave' }],
    memberships: [
      membership('a', 'user-a', ['submitRequests']),
      membership('a2', 'user-a2', ['submitRequests']),
      membership('r', 'user-r', ['readApplicationRecords']),
    ],
    applicationDefinitions: [
      {
        _id: 'applicationDefinitions:1',
        _creationTime: 1,
        applicationId: APP_1,
        organizationId: ORG_1,
        draft: definition(),
        revision: 2,
        publishedRevision: 2,
        currentVersionId: V1,
        latestVersion: 1,
        updatedAt: 1,
        updatedByMembershipId: 'memberships:c',
      },
    ],
    applicationDefinitionVersions: [versionRow(V1, 1, definition())],
  });
}

const leave = { startDate: '2026-03-02', endDate: '2026-03-04', days: 3, reason: 'Family visit' };
type Created = { requestId: string; revision: number; version: number; created: boolean };
let counter = 0;

function signIn(user: string | null) {
  auth.currentUser = user;
}

function create(ctx: TestContext, user: string, values: Record<string, unknown> = leave, operationId?: string) {
  signIn(user);
  counter += 1;
  return invokeHandler(requests.create, ctx, {
    applicationId: APP_1,
    definitionVersionId: V1,
    operationId: operationId ?? `create-${String(counter).padStart(6, '0')}`,
    values,
  }) as Promise<Created>;
}

function duplicate(ctx: TestContext, user: string, requestId: string, operationId: string) {
  signIn(user);
  const registered = Reflect.get(requests, 'duplicate');
  return invokeHandler(registered, ctx, { applicationId: APP_1, requestId, operationId }) as Promise<Created>;
}

async function codeOf(operation: Promise<unknown>) {
  const error = await operation.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ConvexError)) return undefined;
  const data: unknown = error.data;
  return typeof data === 'object' && data !== null ? Reflect.get(data, 'code') : undefined;
}

beforeEach(() => signIn(null));

describe('duplicate probes', () => {
  it('P1 copies values into a new draft owned by the caller, revision 1, same version', async () => {
    const ctx = fixture();
    const source = await create(ctx, 'user-a');
    const copy = await duplicate(ctx, 'user-a', source.requestId, 'dup-000001');
    expect(copy).toMatchObject({ revision: 1, version: 1, created: true });
    expect(copy.requestId).not.toBe(source.requestId);
    expect(ctx.read('requests', copy.requestId)).toMatchObject({
      values: leave,
      state: 'draft',
      revision: 1,
      definitionVersionId: V1,
      requesterMembershipId: 'memberships:a',
      applicationId: APP_1,
      organizationId: ORG_1,
    });
  });

  it('P2 replays the same operation id without a second row', async () => {
    const ctx = fixture();
    const source = await create(ctx, 'user-a');
    const first = await duplicate(ctx, 'user-a', source.requestId, 'dup-000002');
    const again = await duplicate(ctx, 'user-a', source.requestId, 'dup-000002');
    expect(again).toEqual({ ...first, created: false });
    expect(ctx.rows('requests')).toHaveLength(2);
  });

  it('P3 hides another member’s draft behind RECORD_NOT_FOUND', async () => {
    const ctx = fixture();
    const source = await create(ctx, 'user-a');
    expect(await codeOf(duplicate(ctx, 'user-a2', source.requestId, 'dup-000003'))).toBe('RECORD_NOT_FOUND');
    expect(ctx.rows('requests')).toHaveLength(1);
  });

  it('P4 requires submitRequests', async () => {
    const ctx = fixture();
    const source = await create(ctx, 'user-a');
    const code = await codeOf(duplicate(ctx, 'user-r', source.requestId, 'dup-000004'));
    expect(['PERMISSION_DENIED', 'RECORD_NOT_FOUND']).toContain(code);
    expect(ctx.rows('requests')).toHaveLength(1);
  });

  it('P5 rejects a malformed operation id', async () => {
    const ctx = fixture();
    const source = await create(ctx, 'user-a');
    expect(await codeOf(duplicate(ctx, 'user-a', source.requestId, 'bad id'))).toBe('RECORD_OPERATION_ID_INVALID');
  });

  it('P6 refuses a source pinned to an outdated version', async () => {
    const ctx = fixture();
    const source = await create(ctx, 'user-a');
    ctx.seed('applicationDefinitionVersions', versionRow(V2, 2, definition(true)));
    await ctx.db.patch('applicationDefinitions:1', { currentVersionId: V2, latestVersion: 2 });
    expect(await codeOf(duplicate(ctx, 'user-a', source.requestId, 'dup-000006'))).toBe('RECORD_DEFINITION_OUTDATED');
    expect(ctx.rows('requests')).toHaveLength(1);
  });

  it('P7 counts the copy against the per-application request counter', async () => {
    const ctx = fixture();
    const source = await create(ctx, 'user-a');
    await duplicate(ctx, 'user-a', source.requestId, 'dup-000007');
    expect(ctx.rows('requestCounts')).toEqual([expect.objectContaining({ applicationId: APP_1, count: 2 })]);
  });

  it('P8 stops at the 1000-request cap with RECORD_APPLICATION_FULL', async () => {
    const ctx = fixture();
    const source = await create(ctx, 'user-a');
    const row = ctx.rows('requestCounts')[0];
    await ctx.db.patch(row._id, { count: 1000 });
    expect(await codeOf(duplicate(ctx, 'user-a', source.requestId, 'dup-000008'))).toBe('RECORD_APPLICATION_FULL');
    expect(ctx.rows('requests')).toHaveLength(1);
  });

  it('P9 rejects an operation id already used by create for a different payload', async () => {
    const ctx = fixture();
    const source = await create(ctx, 'user-a');
    await create(ctx, 'user-a', { ...leave, days: 2, endDate: '2026-03-03' }, 'shared-0009');
    expect(await codeOf(duplicate(ctx, 'user-a', source.requestId, 'shared-0009'))).toBe('RECORD_OPERATION_CONFLICT');
  });
});
