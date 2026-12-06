// Authoritative state-machine contracts and transition witnesses for Fenbase's M1 and OA-integration workflows:
// 1. Application membership and capability grants (ADR-0005, convex/memberships.ts)
// 2. Versioned application definitions (ADR-0006, convex/applicationDefinitions.ts)
// 3. Version-pinned requests and single-reviewer approval (ADR-0007, ADR-0008, convex/requests.ts)
// 4. Feishu third-party approval synchronization projection (ADR-0008)

export const MEMBERSHIP_LIFECYCLE_STATES = ['active_ungranted', 'active_granted', 'revoked'] as const;
export type MembershipLifecycleState = (typeof MEMBERSHIP_LIFECYCLE_STATES)[number];

export const MEMBERSHIP_LIFECYCLE_ACTIONS = [
  'activate_member',
  'revoke_member',
  'assign_grant',
  'revoke_last_grant',
] as const;
export type MembershipLifecycleAction = (typeof MEMBERSHIP_LIFECYCLE_ACTIONS)[number];

export const DEFINITION_LIFECYCLE_STATES = [
  'uninitialized',
  'draft_only',
  'published_clean',
  'published_with_draft_changes',
] as const;
export type DefinitionLifecycleState = (typeof DEFINITION_LIFECYCLE_STATES)[number];

export const DEFINITION_LIFECYCLE_ACTIONS = [
  'save_initial_draft',
  'save_draft_before_publish',
  'publish_initial_version',
  'save_draft_after_publish',
  'publish_next_version',
] as const;
export type DefinitionLifecycleAction = (typeof DEFINITION_LIFECYCLE_ACTIONS)[number];

export const REQUEST_LIFECYCLE_STATES = ['draft', 'pending', 'approved', 'rejected', 'withdrawn', 'deleted'] as const;
export type RequestLifecycleState = (typeof REQUEST_LIFECYCLE_STATES)[number];

export const REVIEW_TASK_STATUSES = ['none', 'pending', 'completed', 'cancelled'] as const;
export type ReviewTaskLifecycleStatus = (typeof REVIEW_TASK_STATUSES)[number];

export const REQUEST_LIFECYCLE_ACTIONS = [
  'create_draft',
  'update_draft',
  'remove_draft',
  'submit_request',
  'approve_request',
  'reject_request',
  'withdraw_request',
] as const;
export type RequestLifecycleAction = (typeof REQUEST_LIFECYCLE_ACTIONS)[number];

export const FEISHU_SYNC_STATES = [
  'unsynchronized',
  'sync_pending',
  'projection_active',
  'sync_failed',
  'reconciled_terminal',
] as const;
export type FeishuSyncState = (typeof FEISHU_SYNC_STATES)[number];

export const FEISHU_SYNC_ACTIONS = [
  'enqueue_submission_sync',
  'confirm_projection_active',
  'mark_sync_failed',
  'enqueue_decision_sync',
  'reconcile_projection',
] as const;
export type FeishuSyncAction = (typeof FEISHU_SYNC_ACTIONS)[number];

export const WORKFLOW_ERROR_CODES = [
  'MEMBERSHIP_INACTIVE',
  'SELF_ADMINISTRATION_DENIED',
  'DEFINITION_NOT_FOUND',
  'DEFINITION_NOTHING_TO_PUBLISH',
  'DEFINITION_REVISION_CONFLICT',
  'RECORD_REVISION_CONFLICT',
  'REQUEST_STATE_CONFLICT',
  'REQUEST_SELF_REVIEW',
  'REQUEST_REVIEWER_UNAVAILABLE',
  'PERMISSION_DENIED',
  'FEISHU_STALE_DELIVERY_IGNORED',
  'FEISHU_BUSINESS_STATE_REQUIRED',
] as const;
export type WorkflowErrorCode = (typeof WORKFLOW_ERROR_CODES)[number];

export type WorkflowDomain = 'membership' | 'definition' | 'request' | 'feishuSync';

export type WorkflowTransitionSpec = {
  readonly id: string;
  readonly domain: WorkflowDomain;
  readonly action: string;
  readonly from: string;
  readonly to: string;
  readonly guard: string;
  readonly errorCodes: readonly WorkflowErrorCode[];
};

export const FENBASE_WORKFLOW_TRANSITIONS: readonly WorkflowTransitionSpec[] = [
  // 1. Membership lifecycle (ADR-0005)
  {
    id: 'MEM-01',
    domain: 'membership',
    action: 'assign_grant',
    from: 'active_ungranted',
    to: 'active_granted',
    guard: 'manageMembers & target.status === active',
    errorCodes: ['MEMBERSHIP_INACTIVE', 'SELF_ADMINISTRATION_DENIED', 'PERMISSION_DENIED'],
  },
  {
    id: 'MEM-02',
    domain: 'membership',
    action: 'assign_grant',
    from: 'active_granted',
    to: 'active_granted',
    guard: 'manageMembers & target.status === active',
    errorCodes: ['MEMBERSHIP_INACTIVE', 'SELF_ADMINISTRATION_DENIED', 'PERMISSION_DENIED'],
  },
  {
    id: 'MEM-03',
    domain: 'membership',
    action: 'revoke_last_grant',
    from: 'active_granted',
    to: 'active_ungranted',
    guard: 'manageMembers & remainingGrants === 0',
    errorCodes: ['SELF_ADMINISTRATION_DENIED', 'PERMISSION_DENIED'],
  },
  {
    id: 'MEM-04',
    domain: 'membership',
    action: 'revoke_member',
    from: 'active_ungranted',
    to: 'revoked',
    guard: 'manageMembers & not self',
    errorCodes: ['SELF_ADMINISTRATION_DENIED', 'PERMISSION_DENIED'],
  },
  {
    id: 'MEM-05',
    domain: 'membership',
    action: 'revoke_member',
    from: 'active_granted',
    to: 'revoked',
    guard: 'manageMembers & not self',
    errorCodes: ['SELF_ADMINISTRATION_DENIED', 'PERMISSION_DENIED'],
  },
  {
    id: 'MEM-06',
    domain: 'membership',
    action: 'activate_member',
    from: 'revoked',
    to: 'active_ungranted',
    guard: 'manageMembers & target.grants.length === 0',
    errorCodes: ['SELF_ADMINISTRATION_DENIED', 'PERMISSION_DENIED'],
  },
  {
    id: 'MEM-07',
    domain: 'membership',
    action: 'activate_member',
    from: 'revoked',
    to: 'active_granted',
    guard: 'manageMembers & target.grants.length > 0',
    errorCodes: ['SELF_ADMINISTRATION_DENIED', 'PERMISSION_DENIED'],
  },

  // 2. Versioned application definition lifecycle (ADR-0006)
  {
    id: 'DEF-01',
    domain: 'definition',
    action: 'save_initial_draft',
    from: 'uninitialized',
    to: 'draft_only',
    guard: 'configureApplication & expectedRevision === 0 & valid definition',
    errorCodes: ['DEFINITION_REVISION_CONFLICT', 'PERMISSION_DENIED'],
  },
  {
    id: 'DEF-02',
    domain: 'definition',
    action: 'save_draft_before_publish',
    from: 'draft_only',
    to: 'draft_only',
    guard: 'configureApplication & expectedRevision === head.revision',
    errorCodes: ['DEFINITION_REVISION_CONFLICT', 'PERMISSION_DENIED'],
  },
  {
    id: 'DEF-03',
    domain: 'definition',
    action: 'publish_initial_version',
    from: 'draft_only',
    to: 'published_clean',
    guard: 'configureApplication & expectedRevision === head.revision & eligible reviewer',
    errorCodes: ['DEFINITION_NOT_FOUND', 'DEFINITION_REVISION_CONFLICT', 'PERMISSION_DENIED'],
  },
  {
    id: 'DEF-04',
    domain: 'definition',
    action: 'save_draft_after_publish',
    from: 'published_clean',
    to: 'published_with_draft_changes',
    guard: 'configureApplication & canonicalJson(draft) !== canonicalJson(current) & preserves publishedKeys',
    errorCodes: ['DEFINITION_REVISION_CONFLICT', 'PERMISSION_DENIED'],
  },
  {
    id: 'DEF-05',
    domain: 'definition',
    action: 'save_draft_after_publish',
    from: 'published_with_draft_changes',
    to: 'published_with_draft_changes',
    guard: 'configureApplication & expectedRevision === head.revision & preserves publishedKeys',
    errorCodes: ['DEFINITION_REVISION_CONFLICT', 'PERMISSION_DENIED'],
  },
  {
    id: 'DEF-06',
    domain: 'definition',
    action: 'publish_next_version',
    from: 'published_with_draft_changes',
    to: 'published_clean',
    guard: 'configureApplication & head.publishedRevision !== head.revision & canonicalJson(draft) !== current',
    errorCodes: ['DEFINITION_NOTHING_TO_PUBLISH', 'DEFINITION_REVISION_CONFLICT', 'PERMISSION_DENIED'],
  },

  // 3. Version-pinned request and single-reviewer approval lifecycle (ADR-0007, ADR-0008)
  {
    id: 'REQ-01',
    domain: 'request',
    action: 'update_draft',
    from: 'draft',
    to: 'draft',
    guard: 'isOwn & submitRequests & expectedRevision === revision & valid pinned values',
    errorCodes: ['REQUEST_STATE_CONFLICT', 'RECORD_REVISION_CONFLICT', 'PERMISSION_DENIED'],
  },
  {
    id: 'REQ-02',
    domain: 'request',
    action: 'remove_draft',
    from: 'draft',
    to: 'deleted',
    guard: 'isOwn & submitRequests & expectedRevision === revision',
    errorCodes: ['REQUEST_STATE_CONFLICT', 'RECORD_REVISION_CONFLICT', 'PERMISSION_DENIED'],
  },
  {
    id: 'REQ-03',
    domain: 'request',
    action: 'submit_request',
    from: 'draft',
    to: 'pending',
    guard: 'isOwn & submitRequests & pinned reviewer !== requester & pinned reviewer active',
    errorCodes: [
      'REQUEST_STATE_CONFLICT',
      'RECORD_REVISION_CONFLICT',
      'REQUEST_SELF_REVIEW',
      'REQUEST_REVIEWER_UNAVAILABLE',
      'PERMISSION_DENIED',
    ],
  },
  {
    id: 'REQ-04',
    domain: 'request',
    action: 'approve_request',
    from: 'pending',
    to: 'approved',
    guard: '!isOwn & assignedReviewer & reviewRequests & expectedRevision === revision',
    errorCodes: ['REQUEST_STATE_CONFLICT', 'RECORD_REVISION_CONFLICT', 'REQUEST_SELF_REVIEW', 'PERMISSION_DENIED'],
  },
  {
    id: 'REQ-05',
    domain: 'request',
    action: 'reject_request',
    from: 'pending',
    to: 'rejected',
    guard: '!isOwn & assignedReviewer & reviewRequests & expectedRevision === revision',
    errorCodes: ['REQUEST_STATE_CONFLICT', 'RECORD_REVISION_CONFLICT', 'REQUEST_SELF_REVIEW', 'PERMISSION_DENIED'],
  },
  {
    id: 'REQ-06',
    domain: 'request',
    action: 'withdraw_request',
    from: 'pending',
    to: 'withdrawn',
    guard: 'isOwn & submitRequests & expectedRevision === revision',
    errorCodes: ['REQUEST_STATE_CONFLICT', 'RECORD_REVISION_CONFLICT', 'PERMISSION_DENIED'],
  },

  // 4. Feishu approval synchronization projection (ADR-0008)
  {
    id: 'FSH-01',
    domain: 'feishuSync',
    action: 'enqueue_submission_sync',
    from: 'unsynchronized',
    to: 'sync_pending',
    guard: 'businessState === pending',
    errorCodes: ['FEISHU_BUSINESS_STATE_REQUIRED'],
  },
  {
    id: 'FSH-02',
    domain: 'feishuSync',
    action: 'confirm_projection_active',
    from: 'sync_pending',
    to: 'projection_active',
    guard: 'businessState === pending & externalRevision >= projectionRevision',
    errorCodes: ['FEISHU_STALE_DELIVERY_IGNORED', 'FEISHU_BUSINESS_STATE_REQUIRED'],
  },
  {
    id: 'FSH-03',
    domain: 'feishuSync',
    action: 'mark_sync_failed',
    from: 'sync_pending',
    to: 'sync_failed',
    guard: 'preserves authoritative businessState without rollback',
    errorCodes: [],
  },
  {
    id: 'FSH-04',
    domain: 'feishuSync',
    action: 'mark_sync_failed',
    from: 'projection_active',
    to: 'sync_failed',
    guard: 'preserves authoritative businessState without rollback',
    errorCodes: [],
  },
  {
    id: 'FSH-05',
    domain: 'feishuSync',
    action: 'enqueue_decision_sync',
    from: 'projection_active',
    to: 'sync_pending',
    guard: 'businessState in {approved, rejected, withdrawn}',
    errorCodes: ['FEISHU_BUSINESS_STATE_REQUIRED'],
  },
  {
    id: 'FSH-06',
    domain: 'feishuSync',
    action: 'reconcile_projection',
    from: 'sync_failed',
    to: 'projection_active',
    guard: 'businessState === pending',
    errorCodes: ['FEISHU_BUSINESS_STATE_REQUIRED'],
  },
  {
    id: 'FSH-07',
    domain: 'feishuSync',
    action: 'reconcile_projection',
    from: 'sync_failed',
    to: 'reconciled_terminal',
    guard: 'businessState in {approved, rejected, withdrawn}',
    errorCodes: ['FEISHU_BUSINESS_STATE_REQUIRED'],
  },
  {
    id: 'FSH-08',
    domain: 'feishuSync',
    action: 'reconcile_projection',
    from: 'sync_pending',
    to: 'reconciled_terminal',
    guard: 'businessState in {approved, rejected, withdrawn} & externalRevision >= projectionRevision',
    errorCodes: ['FEISHU_STALE_DELIVERY_IGNORED', 'FEISHU_BUSINESS_STATE_REQUIRED'],
  },
] as const;

export function projectMembershipPhase(input: {
  status: 'active' | 'revoked';
  grantsCount: number;
}): MembershipLifecycleState {
  if (input.status === 'revoked') return 'revoked';
  return input.grantsCount > 0 ? 'active_granted' : 'active_ungranted';
}

export function projectDefinitionPhase(
  head: {
    revision: number;
    publishedRevision: number | null;
    draftChangedFromPublished?: boolean;
  } | null,
): DefinitionLifecycleState {
  if (head === null) return 'uninitialized';
  if (head.publishedRevision === null) return 'draft_only';
  if (head.publishedRevision === head.revision && head.draftChangedFromPublished !== true) {
    return 'published_clean';
  }
  return 'published_with_draft_changes';
}

export type RequestLifecycleSnapshot = {
  state: RequestLifecycleState;
  revision: number;
  requesterMembershipId: string;
  reviewerMembershipId: string | null;
  reviewTaskStatus: ReviewTaskLifecycleStatus;
};

export type RequestTransitionInput = {
  snapshot: RequestLifecycleSnapshot;
  action: Exclude<RequestLifecycleAction, 'create_draft'>;
  actorMembershipId: string;
  actorCanSubmit: boolean;
  actorCanReview: boolean;
  expectedRevision: number;
  pinnedReviewerMembershipId?: string;
  pinnedReviewerEligible?: boolean;
  valuesChanged?: boolean;
};

export type RequestTransitionOutcome =
  | {
      ok: true;
      transitionId: string;
      from: RequestLifecycleState;
      to: RequestLifecycleState;
      snapshot: RequestLifecycleSnapshot;
    }
  | {
      ok: false;
      code: WorkflowErrorCode;
      message: string;
    };

// Pure transition witness for Fenbase's request and single-reviewer lifecycle (ADR-0007, ADR-0008).
export function transitionRequestLifecycle(input: RequestTransitionInput): RequestTransitionOutcome {
  const { snapshot, action, actorMembershipId, actorCanSubmit, actorCanReview, expectedRevision } = input;
  const isOwn = actorMembershipId === snapshot.requesterMembershipId;

  if (action === 'update_draft' || action === 'remove_draft') {
    if (!isOwn || !actorCanSubmit) {
      return {
        ok: false,
        code: 'PERMISSION_DENIED',
        message: 'Only the requester with submitRequests may edit drafts',
      };
    }
    if (snapshot.state !== 'draft') {
      return { ok: false, code: 'REQUEST_STATE_CONFLICT', message: 'Only a draft request may be edited or deleted' };
    }
    if (snapshot.revision !== expectedRevision) {
      return { ok: false, code: 'RECORD_REVISION_CONFLICT', message: 'The request changed since you loaded it' };
    }
    if (action === 'remove_draft') {
      return {
        ok: true,
        transitionId: 'REQ-02',
        from: 'draft',
        to: 'deleted',
        snapshot: { ...snapshot, state: 'deleted' },
      };
    }
    const nextRevision = input.valuesChanged === false ? snapshot.revision : snapshot.revision + 1;
    return {
      ok: true,
      transitionId: 'REQ-01',
      from: 'draft',
      to: 'draft',
      snapshot: { ...snapshot, revision: nextRevision },
    };
  }

  if (action === 'submit_request' || action === 'withdraw_request') {
    if (!isOwn || !actorCanSubmit) {
      return {
        ok: false,
        code: 'PERMISSION_DENIED',
        message: 'Only the requester with submitRequests may submit or withdraw this request',
      };
    }
  } else {
    if (isOwn) {
      return { ok: false, code: 'REQUEST_SELF_REVIEW', message: 'A requester cannot review their own request' };
    }
    if (snapshot.reviewerMembershipId !== actorMembershipId || !actorCanReview) {
      return {
        ok: false,
        code: 'PERMISSION_DENIED',
        message: 'Only the assigned reviewer with reviewRequests may decide this request',
      };
    }
  }

  const expectedState: RequestLifecycleState = action === 'submit_request' ? 'draft' : 'pending';
  if (snapshot.state !== expectedState) {
    return {
      ok: false,
      code: 'REQUEST_STATE_CONFLICT',
      message: `Command ${action} requires state ${expectedState}, found ${snapshot.state}`,
    };
  }
  if (snapshot.revision !== expectedRevision) {
    return { ok: false, code: 'RECORD_REVISION_CONFLICT', message: 'The request changed since you loaded it' };
  }

  if (action === 'submit_request') {
    const reviewer = input.pinnedReviewerMembershipId ?? null;
    if (!reviewer || reviewer === snapshot.requesterMembershipId) {
      return { ok: false, code: 'REQUEST_SELF_REVIEW', message: 'A requester cannot review their own request' };
    }
    if (!input.pinnedReviewerEligible) {
      return {
        ok: false,
        code: 'REQUEST_REVIEWER_UNAVAILABLE',
        message: 'The reviewer of this form version cannot review requests',
      };
    }
    return {
      ok: true,
      transitionId: 'REQ-03',
      from: 'draft',
      to: 'pending',
      snapshot: {
        ...snapshot,
        state: 'pending',
        revision: snapshot.revision + 1,
        reviewerMembershipId: reviewer,
        reviewTaskStatus: 'pending',
      },
    };
  }

  if (action === 'approve_request') {
    return {
      ok: true,
      transitionId: 'REQ-04',
      from: 'pending',
      to: 'approved',
      snapshot: {
        ...snapshot,
        state: 'approved',
        revision: snapshot.revision + 1,
        reviewTaskStatus: 'completed',
      },
    };
  }

  if (action === 'reject_request') {
    return {
      ok: true,
      transitionId: 'REQ-05',
      from: 'pending',
      to: 'rejected',
      snapshot: {
        ...snapshot,
        state: 'rejected',
        revision: snapshot.revision + 1,
        reviewTaskStatus: 'completed',
      },
    };
  }

  return {
    ok: true,
    transitionId: 'REQ-06',
    from: 'pending',
    to: 'withdrawn',
    snapshot: {
      ...snapshot,
      state: 'withdrawn',
      revision: snapshot.revision + 1,
      reviewTaskStatus: 'cancelled',
    },
  };
}

export type FeishuProjectionSnapshot = {
  businessState: RequestLifecycleState;
  businessRevision: number;
  syncState: FeishuSyncState;
  syncedBusinessRevision: number;
};

export type FeishuSyncTransitionOutcome =
  | {
      ok: true;
      transitionId: string;
      from: FeishuSyncState;
      to: FeishuSyncState;
      snapshot: FeishuProjectionSnapshot;
    }
  | {
      ok: false;
      code: WorkflowErrorCode;
      message: string;
      snapshot: FeishuProjectionSnapshot;
    };

// Pure transition witness for Feishu approval synchronization (ADR-0008):
// Synchronization state never mutates or rolls back authoritative Fenbase businessState.
export function transitionFeishuSyncProjection(
  snapshot: FeishuProjectionSnapshot,
  action: FeishuSyncAction,
  externalRevision: number = snapshot.businessRevision,
): FeishuSyncTransitionOutcome {
  const isTerminalBusiness =
    snapshot.businessState === 'approved' ||
    snapshot.businessState === 'rejected' ||
    snapshot.businessState === 'withdrawn';

  if (externalRevision < snapshot.syncedBusinessRevision) {
    return {
      ok: false,
      code: 'FEISHU_STALE_DELIVERY_IGNORED',
      message: 'Stale external delivery cannot overwrite a newer Fenbase state',
      snapshot,
    };
  }

  if (action === 'enqueue_submission_sync') {
    if (snapshot.businessState !== 'pending' || snapshot.syncState !== 'unsynchronized') {
      return {
        ok: false,
        code: 'FEISHU_BUSINESS_STATE_REQUIRED',
        message: 'Initial Feishu sync requires a newly submitted pending request',
        snapshot,
      };
    }
    return {
      ok: true,
      transitionId: 'FSH-01',
      from: 'unsynchronized',
      to: 'sync_pending',
      snapshot: { ...snapshot, syncState: 'sync_pending' },
    };
  }

  if (action === 'confirm_projection_active') {
    if (snapshot.businessState !== 'pending' || snapshot.syncState !== 'sync_pending') {
      return {
        ok: false,
        code: 'FEISHU_BUSINESS_STATE_REQUIRED',
        message: 'Projection activation requires a pending request awaiting sync',
        snapshot,
      };
    }
    return {
      ok: true,
      transitionId: 'FSH-02',
      from: 'sync_pending',
      to: 'projection_active',
      snapshot: { ...snapshot, syncState: 'projection_active', syncedBusinessRevision: externalRevision },
    };
  }

  if (action === 'mark_sync_failed') {
    if (snapshot.syncState !== 'sync_pending' && snapshot.syncState !== 'projection_active') {
      return {
        ok: false,
        code: 'FEISHU_BUSINESS_STATE_REQUIRED',
        message: 'Only an active or pending sync can fail',
        snapshot,
      };
    }
    const transitionId = snapshot.syncState === 'sync_pending' ? 'FSH-03' : 'FSH-04';
    return {
      ok: true,
      transitionId,
      from: snapshot.syncState,
      to: 'sync_failed',
      snapshot: { ...snapshot, syncState: 'sync_failed' },
    };
  }

  if (action === 'enqueue_decision_sync') {
    if (!isTerminalBusiness || snapshot.syncState !== 'projection_active') {
      return {
        ok: false,
        code: 'FEISHU_BUSINESS_STATE_REQUIRED',
        message: 'Decision sync requires a terminal business decision on an active projection',
        snapshot,
      };
    }
    return {
      ok: true,
      transitionId: 'FSH-05',
      from: 'projection_active',
      to: 'sync_pending',
      snapshot: { ...snapshot, syncState: 'sync_pending' },
    };
  }

  // action === 'reconcile_projection'
  if (snapshot.syncState === 'sync_failed' && snapshot.businessState === 'pending') {
    return {
      ok: true,
      transitionId: 'FSH-06',
      from: 'sync_failed',
      to: 'projection_active',
      snapshot: { ...snapshot, syncState: 'projection_active', syncedBusinessRevision: externalRevision },
    };
  }
  if ((snapshot.syncState === 'sync_failed' || snapshot.syncState === 'sync_pending') && isTerminalBusiness) {
    const transitionId = snapshot.syncState === 'sync_failed' ? 'FSH-07' : 'FSH-08';
    return {
      ok: true,
      transitionId,
      from: snapshot.syncState,
      to: 'reconciled_terminal',
      snapshot: { ...snapshot, syncState: 'reconciled_terminal', syncedBusinessRevision: externalRevision },
    };
  }

  return {
    ok: false,
    code: 'FEISHU_BUSINESS_STATE_REQUIRED',
    message: 'Reconciliation requires a pending or terminal request with pending/failed sync',
    snapshot,
  };
}

export function renderFenbaseWorkflowMermaid(): string {
  const lines: string[] = [
    '%% Generated from convex/workflowStateMachine.ts — DO NOT EDIT MANUALLY',
    'stateDiagram-v2',
    '  direction TB',
  ];

  const domains: { key: WorkflowDomain; title: string }[] = [
    { key: 'membership', title: 'MembershipLifecycle_ADR0005' },
    { key: 'definition', title: 'DefinitionVersionLifecycle_ADR0006' },
    { key: 'request', title: 'RequestApprovalLifecycle_ADR0007_0008' },
    { key: 'feishuSync', title: 'FeishuSyncProjection_ADR0008' },
  ];

  for (const domain of domains) {
    lines.push(`  state "${domain.title}" as ${domain.key} {`);
    const transitions = FENBASE_WORKFLOW_TRANSITIONS.filter((item) => item.domain === domain.key);
    for (const edge of transitions) {
      lines.push(`    ${edge.from} --> ${edge.to} : ${edge.id} ${edge.action}`);
    }
    lines.push('  }');
  }

  return `${lines.join('\n')}\n`;
}
