import { ConvexError } from 'convex/values';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as applicationDefinitions from '../applicationDefinitions';
import { createContext, invokeHandler, type TestContext, type TestDoc } from './helpers';

const auth = vi.hoisted(() => ({ currentUser: null as string | null }));

vi.mock('../auth', () => ({
  requireUser: async () => {
    if (auth.currentUser === null) throw new ConvexError('Unauthenticated');
    return auth.currentUser;
  },
}));

const ORG_1 = 'organizations:1';
const ORG_2 = 'organizations:2';
const APP_1 = 'applications:1';
const APP_Z = 'applications:z';
const V1 = 'applicationDefinitionVersions:v1';
const V2 = 'applicationDefinitionVersions:v2';
const VZ = 'applicationDefinitionVersions:vz';

function field(key: string, maxLength = 1000) {
  return { type: 'text', key, label: { enUS: key, zhCN: key }, required: true, maxLength };
}

function baseDefinition(options: { maxLength?: number; withNote?: boolean; reviewerMembershipId?: string } = {}) {
  const fields = [field('reason', options.maxLength ?? 1000)];
  if (options.withNote) {
    fields.push({ type: 'text', key: 'note', label: { enUS: 'Note', zhCN: '备注' }, required: false, maxLength: 500 });
  }
  return {
    fields,
    listColumns: ['requester', 'reason'],
    dateRules: [],
    policyPreset: 'requesterAndAssignedReviewer',
    reviewerMembershipId: options.reviewerMembershipId ?? 'memberships:b',
  };
}

function membership(
  id: string,
  authUserId: string,
  grants: string[],
  options: { applicationId?: string; organizationId?: string; status?: 'active' | 'inactive' } = {},
): TestDoc {
  return {
    _id: `memberships:${id}`,
    _creationTime: 1,
    authUserId,
    applicationId: options.applicationId ?? APP_1,
    organizationId: options.organizationId ?? ORG_1,
    status: options.status ?? 'active',
    grants,
    updatedAt: 1,
  };
}

function versionRow(
  id: string,
  applicationId: string,
  organizationId: string,
  version: number,
  body: unknown,
): TestDoc {
  return {
    _id: id,
    _creationTime: version,
    applicationId,
    organizationId,
    version,
    definition: body,
    sourceRevision: version,
    publishedAt: version,
    publishedByMembershipId: applicationId === APP_Z ? 'memberships:z' : 'memberships:d',
  };
}

function fixture(
  options: { withHead?: boolean; v2WithNote?: boolean; bGrants?: string[]; bStatus?: 'active' | 'inactive' } = {},
): TestContext {
  const v1Def = baseDefinition({ maxLength: 1000 });
  const v2Def = baseDefinition({ maxLength: 500, withNote: options.v2WithNote });
  const head =
    options.withHead === false
      ? []
      : [
          {
            _id: 'applicationDefinitions:1',
            _creationTime: 1,
            applicationId: APP_1,
            organizationId: ORG_1,
            draft: v2Def,
            revision: 4,
            publishedRevision: 4,
            currentVersionId: V2,
            latestVersion: 2,
            updatedAt: 4,
            updatedByMembershipId: 'memberships:d',
          },
        ];
  return createContext({
    organizations: [
      { _id: ORG_1, _creationTime: 1, key: 'org-1', name: 'Org One' },
      { _id: ORG_2, _creationTime: 1, key: 'org-2', name: 'Org Two' },
    ],
    applications: [
      { _id: APP_1, _creationTime: 1, organizationId: ORG_1, key: 'leave', name: 'Leave' },
      { _id: APP_Z, _creationTime: 1, organizationId: ORG_2, key: 'leave', name: 'Leave' },
    ],
    memberships: [
      membership('a', 'user-a', ['submitRequests']),
      membership('b', 'user-b', options.bGrants ?? ['reviewRequests'], { status: options.bStatus ?? 'active' }),
      membership('d', 'user-d', ['configureApplication']),
      membership('z', 'user-z', ['configureApplication', 'reviewRequests'], {
        applicationId: APP_Z,
        organizationId: ORG_2,
      }),
    ],
    applicationDefinitions: head,
    applicationDefinitionVersions: [
      versionRow(V1, APP_1, ORG_1, 1, v1Def),
      versionRow(V2, APP_1, ORG_1, 2, v2Def),
      versionRow(VZ, APP_Z, ORG_2, 1, baseDefinition({ reviewerMembershipId: 'memberships:z' })),
    ],
  });
}

function signIn(user: string | null) {
  auth.currentUser = user;
}

function restoreVersion(
  ctx: TestContext,
  user: string | null,
  expectedRevision: number,
  versionId: string,
  applicationId = APP_1,
) {
  signIn(user);
  const registered = Reflect.get(applicationDefinitions, 'restoreVersion');
  return invokeHandler(registered, ctx, { applicationId, expectedRevision, versionId }) as Promise<{
    revision: number;
  }>;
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

describe('restoreVersion probes', () => {
  it('P1 restores an older version into draft without altering currentVersionId or published versions', async () => {
    const ctx = fixture();
    const res = await restoreVersion(ctx, 'user-d', 4, V1);
    expect(res).toEqual({ revision: 5 });
    expect(ctx.read('applicationDefinitions', 'applicationDefinitions:1')).toMatchObject({
      revision: 5,
      publishedRevision: 4,
      currentVersionId: V2,
      latestVersion: 2,
      draft: baseDefinition({ maxLength: 1000 }),
      updatedByMembershipId: 'memberships:d',
    });
    expect(ctx.rows('applicationDefinitionVersions')).toHaveLength(3);
  });

  it('P2 performs no writes when the draft already matches the target version', async () => {
    const ctx = fixture();
    const writesBefore = ctx.writes.length;
    const res = await restoreVersion(ctx, 'user-d', 4, V2);
    expect(res).toEqual({ revision: 4 });
    expect(ctx.writes.length).toBe(writesBefore);
  });

  it('P3 requires configureApplication and active membership without writing', async () => {
    const ctx = fixture();
    const writesBefore = ctx.writes.length;
    expect(await codeOf(restoreVersion(ctx, 'user-a', 4, V1))).toBe('PERMISSION_DENIED');
    expect(await codeOf(restoreVersion(ctx, 'user-z', 4, V1))).toBe('APPLICATION_ACCESS_DENIED');
    expect(ctx.writes.length).toBe(writesBefore);
  });

  it('P4 enforces expectedRevision and returns DEFINITION_REVISION_CONFLICT without writing', async () => {
    const ctx = fixture();
    const writesBefore = ctx.writes.length;
    const err = await restoreVersion(ctx, 'user-d', 3, V1).then(
      () => undefined,
      (reason: unknown) => reason,
    );
    expect(err).toBeInstanceOf(ConvexError);
    expect((err as ConvexError<{ code: string; currentRevision: number }>).data).toMatchObject({
      code: 'DEFINITION_REVISION_CONFLICT',
      currentRevision: 4,
    });
    expect(ctx.writes.length).toBe(writesBefore);
  });

  it('P5 rejects missing or foreign-application version ids with DEFINITION_VERSION_NOT_FOUND', async () => {
    const ctx = fixture();
    const writesBefore = ctx.writes.length;
    expect(await codeOf(restoreVersion(ctx, 'user-d', 4, VZ))).toBe('DEFINITION_VERSION_NOT_FOUND');
    expect(await codeOf(restoreVersion(ctx, 'user-d', 4, 'applicationDefinitionVersions:missing'))).toBe(
      'DEFINITION_VERSION_NOT_FOUND',
    );
    expect(ctx.writes.length).toBe(writesBefore);
  });

  it('P6 enforces published-key freeze when restoring an older version missing a later published field', async () => {
    const ctx = fixture({ v2WithNote: true });
    const writesBefore = ctx.writes.length;
    expect(await codeOf(restoreVersion(ctx, 'user-d', 4, V1))).toBe('DEFINITION_FIELD_REMOVED');
    expect(ctx.writes.length).toBe(writesBefore);
  });

  it('P7 rejects restoring a version whose reviewer is no longer eligible', async () => {
    const ctx = fixture({ bStatus: 'inactive' });
    const writesBefore = ctx.writes.length;
    expect(await codeOf(restoreVersion(ctx, 'user-d', 4, V1))).toBe('DEFINITION_REVIEWER_INVALID');
    expect(ctx.writes.length).toBe(writesBefore);
  });

  it('P8 returns DEFINITION_NOT_FOUND when the application has no definition head', async () => {
    const ctx = fixture({ withHead: false });
    const writesBefore = ctx.writes.length;
    expect(await codeOf(restoreVersion(ctx, 'user-d', 0, V1))).toBe('DEFINITION_NOT_FOUND');
    expect(ctx.writes.length).toBe(writesBefore);
  });

  it('P9 accepts only applicationId, expectedRevision, and versionId in exportArgs', () => {
    const registered = Reflect.get(applicationDefinitions, 'restoreVersion');
    const exportArgs = Reflect.get(registered as object, 'exportArgs') as () => string;
    const parsed = JSON.parse(exportArgs()) as { type: string; value: Record<string, unknown> };
    expect(parsed.type).toBe('object');
    expect(Object.keys(parsed.value).sort()).toEqual(['applicationId', 'expectedRevision', 'versionId']);
  });
});
