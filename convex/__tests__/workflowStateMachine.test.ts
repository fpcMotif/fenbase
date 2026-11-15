import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FENBASE_WORKFLOW_TRANSITIONS,
  projectDefinitionPhase,
  projectMembershipPhase,
  renderFenbaseWorkflowMermaid,
  transitionFeishuSyncProjection,
  transitionRequestLifecycle,
  type FeishuProjectionSnapshot,
  type RequestLifecycleSnapshot,
} from '../workflowStateMachine';

describe('Fenbase workflow state machine', () => {
  it('projects membership phases from status and grants', () => {
    expect(projectMembershipPhase({ status: 'revoked', grantsCount: 3 })).toBe('revoked');
    expect(projectMembershipPhase({ status: 'active', grantsCount: 0 })).toBe('active_ungranted');
    expect(projectMembershipPhase({ status: 'active', grantsCount: 2 })).toBe('active_granted');
  });

  it('projects versioned definition phases across draft and publish revisions', () => {
    expect(projectDefinitionPhase(null)).toBe('uninitialized');
    expect(projectDefinitionPhase({ revision: 1, publishedRevision: null })).toBe('draft_only');
    expect(projectDefinitionPhase({ revision: 2, publishedRevision: 2 })).toBe('published_clean');
    expect(projectDefinitionPhase({ revision: 3, publishedRevision: 2 })).toBe('published_with_draft_changes');
    expect(projectDefinitionPhase({ revision: 2, publishedRevision: 2, draftChangedFromPublished: true })).toBe(
      'published_with_draft_changes',
    );
  });

  it('executes witnessed request transitions and enforces authorization, state, and revision guards', () => {
    const initial: RequestLifecycleSnapshot = {
      state: 'draft',
      revision: 1,
      requesterMembershipId: 'memberships:alice',
      reviewerMembershipId: null,
      reviewTaskStatus: 'none',
    };

    // Unchanged draft update preserves revision
    const unchanged = transitionRequestLifecycle({
      snapshot: initial,
      action: 'update_draft',
      actorMembershipId: 'memberships:alice',
      actorCanSubmit: true,
      actorCanReview: false,
      expectedRevision: 1,
      valuesChanged: false,
    });
    expect(unchanged).toEqual({
      ok: true,
      transitionId: 'REQ-01',
      from: 'draft',
      to: 'draft',
      snapshot: initial,
    });

    // Changed draft update increments revision
    const updated = transitionRequestLifecycle({
      snapshot: initial,
      action: 'update_draft',
      actorMembershipId: 'memberships:alice',
      actorCanSubmit: true,
      actorCanReview: false,
      expectedRevision: 1,
      valuesChanged: true,
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) throw new Error('expected ok');
    expect(updated.snapshot.revision).toBe(2);

    // Stale revision fails with RECORD_REVISION_CONFLICT
    expect(
      transitionRequestLifecycle({
        snapshot: updated.snapshot,
        action: 'update_draft',
        actorMembershipId: 'memberships:alice',
        actorCanSubmit: true,
        actorCanReview: false,
        expectedRevision: 1,
      }),
    ).toEqual({
      ok: false,
      code: 'RECORD_REVISION_CONFLICT',
      message: 'The request changed since you loaded it',
    });

    // Self-review on submit fails with REQUEST_SELF_REVIEW
    expect(
      transitionRequestLifecycle({
        snapshot: updated.snapshot,
        action: 'submit_request',
        actorMembershipId: 'memberships:alice',
        actorCanSubmit: true,
        actorCanReview: true,
        expectedRevision: 2,
        pinnedReviewerMembershipId: 'memberships:alice',
        pinnedReviewerEligible: true,
      }),
    ).toEqual({
      ok: false,
      code: 'REQUEST_SELF_REVIEW',
      message: 'A requester cannot review their own request',
    });

    // Ineligible reviewer on submit fails with REQUEST_REVIEWER_UNAVAILABLE
    expect(
      transitionRequestLifecycle({
        snapshot: updated.snapshot,
        action: 'submit_request',
        actorMembershipId: 'memberships:alice',
        actorCanSubmit: true,
        actorCanReview: false,
        expectedRevision: 2,
        pinnedReviewerMembershipId: 'memberships:bob',
        pinnedReviewerEligible: false,
      }),
    ).toEqual({
      ok: false,
      code: 'REQUEST_REVIEWER_UNAVAILABLE',
      message: 'The reviewer of this form version cannot review requests',
    });

    // Submit opens pending review task pinned to version reviewer
    const submitted = transitionRequestLifecycle({
      snapshot: updated.snapshot,
      action: 'submit_request',
      actorMembershipId: 'memberships:alice',
      actorCanSubmit: true,
      actorCanReview: false,
      expectedRevision: 2,
      pinnedReviewerMembershipId: 'memberships:bob',
      pinnedReviewerEligible: true,
    });
    expect(submitted).toEqual({
      ok: true,
      transitionId: 'REQ-03',
      from: 'draft',
      to: 'pending',
      snapshot: {
        state: 'pending',
        revision: 3,
        requesterMembershipId: 'memberships:alice',
        reviewerMembershipId: 'memberships:bob',
        reviewTaskStatus: 'pending',
      },
    });
    if (!submitted.ok) throw new Error('expected submitted');

    // Generic draft update or delete on pending request fails with REQUEST_STATE_CONFLICT
    expect(
      transitionRequestLifecycle({
        snapshot: submitted.snapshot,
        action: 'update_draft',
        actorMembershipId: 'memberships:alice',
        actorCanSubmit: true,
        actorCanReview: false,
        expectedRevision: 3,
      }).ok,
    ).toBe(false);

    // Requester attempting to approve their own request fails with REQUEST_SELF_REVIEW
    expect(
      transitionRequestLifecycle({
        snapshot: submitted.snapshot,
        action: 'approve_request',
        actorMembershipId: 'memberships:alice',
        actorCanSubmit: true,
        actorCanReview: true,
        expectedRevision: 3,
      }),
    ).toEqual({
      ok: false,
      code: 'REQUEST_SELF_REVIEW',
      message: 'A requester cannot review their own request',
    });

    // Assigned reviewer approves -> approved + completed task
    const approved = transitionRequestLifecycle({
      snapshot: submitted.snapshot,
      action: 'approve_request',
      actorMembershipId: 'memberships:bob',
      actorCanSubmit: false,
      actorCanReview: true,
      expectedRevision: 3,
    });
    expect(approved).toEqual({
      ok: true,
      transitionId: 'REQ-04',
      from: 'pending',
      to: 'approved',
      snapshot: {
        state: 'approved',
        revision: 4,
        requesterMembershipId: 'memberships:alice',
        reviewerMembershipId: 'memberships:bob',
        reviewTaskStatus: 'completed',
      },
    });
    if (!approved.ok) throw new Error('expected approved');

    // Competing withdraw or reject after terminal decision fails with REQUEST_STATE_CONFLICT
    expect(
      transitionRequestLifecycle({
        snapshot: approved.snapshot,
        action: 'withdraw_request',
        actorMembershipId: 'memberships:alice',
        actorCanSubmit: true,
        actorCanReview: false,
        expectedRevision: 4,
      }),
    ).toEqual({
      ok: false,
      code: 'REQUEST_STATE_CONFLICT',
      message: 'Command withdraw_request requires state pending, found approved',
    });
  });

  it('supports reject, withdraw, and draft deletion transitions', () => {
    const pending: RequestLifecycleSnapshot = {
      state: 'pending',
      revision: 2,
      requesterMembershipId: 'memberships:alice',
      reviewerMembershipId: 'memberships:bob',
      reviewTaskStatus: 'pending',
    };

    const rejected = transitionRequestLifecycle({
      snapshot: pending,
      action: 'reject_request',
      actorMembershipId: 'memberships:bob',
      actorCanSubmit: false,
      actorCanReview: true,
      expectedRevision: 2,
    });
    expect(rejected.ok && rejected.to).toBe('rejected');

    const withdrawn = transitionRequestLifecycle({
      snapshot: pending,
      action: 'withdraw_request',
      actorMembershipId: 'memberships:alice',
      actorCanSubmit: true,
      actorCanReview: false,
      expectedRevision: 2,
    });
    expect(withdrawn).toEqual({
      ok: true,
      transitionId: 'REQ-06',
      from: 'pending',
      to: 'withdrawn',
      snapshot: {
        ...pending,
        state: 'withdrawn',
        revision: 3,
        reviewTaskStatus: 'cancelled',
      },
    });

    const deleted = transitionRequestLifecycle({
      snapshot: { ...pending, state: 'draft', reviewerMembershipId: null, reviewTaskStatus: 'none' },
      action: 'remove_draft',
      actorMembershipId: 'memberships:alice',
      actorCanSubmit: true,
      actorCanReview: false,
      expectedRevision: 2,
    });
    expect(deleted.ok && deleted.to).toBe('deleted');

    // Non-draft state rejects before checking revision for update_draft and remove_draft
    for (const action of ['update_draft', 'remove_draft'] as const) {
      expect(
        transitionRequestLifecycle({
          snapshot: pending,
          action,
          actorMembershipId: 'memberships:alice',
          actorCanSubmit: true,
          actorCanReview: false,
          expectedRevision: 999,
        }),
      ).toMatchObject({ ok: false, code: 'REQUEST_STATE_CONFLICT' });
    }

    // Reject path enforces self-review and assigned-reviewer guards
    expect(
      transitionRequestLifecycle({
        snapshot: pending,
        action: 'reject_request',
        actorMembershipId: 'memberships:alice',
        actorCanSubmit: true,
        actorCanReview: true,
        expectedRevision: 2,
      }),
    ).toMatchObject({ ok: false, code: 'REQUEST_SELF_REVIEW' });
    expect(
      transitionRequestLifecycle({
        snapshot: pending,
        action: 'reject_request',
        actorMembershipId: 'memberships:carol',
        actorCanSubmit: false,
        actorCanReview: true,
        expectedRevision: 2,
      }),
    ).toMatchObject({ ok: false, code: 'PERMISSION_DENIED' });
  });

  it('preserves Fenbase business state across Feishu sync failures and rejects stale external deliveries (ADR-0008)', () => {
    const initial: FeishuProjectionSnapshot = {
      businessState: 'pending',
      businessRevision: 2,
      syncState: 'unsynchronized',
      syncedBusinessRevision: 0,
    };

    const queued = transitionFeishuSyncProjection(initial, 'enqueue_submission_sync');
    expect(queued.ok && queued.to).toBe('sync_pending');
    if (!queued.ok) throw new Error('expected queued');

    const active = transitionFeishuSyncProjection(queued.snapshot, 'confirm_projection_active', 2);
    expect(active.ok && active.to).toBe('projection_active');
    if (!active.ok) throw new Error('expected active');

    // Business decision commits in Convex (revision 3, approved), then sync fails externally
    const afterDecision: FeishuProjectionSnapshot = {
      ...active.snapshot,
      businessState: 'approved',
      businessRevision: 3,
    };
    const decisionQueued = transitionFeishuSyncProjection(afterDecision, 'enqueue_decision_sync', 3);
    expect(decisionQueued.ok && decisionQueued.to).toBe('sync_pending');
    if (!decisionQueued.ok) throw new Error('expected decisionQueued');

    const failed = transitionFeishuSyncProjection(decisionQueued.snapshot, 'mark_sync_failed', 3);
    expect(failed.ok).toBe(true);
    // Authoritative businessState remains 'approved' despite external sync failure
    expect(failed.snapshot.businessState).toBe('approved');
    expect(failed.snapshot.syncState).toBe('sync_failed');

    // Stale callback from revision 1 is rejected and cannot overwrite revision 2/3
    const stale = transitionFeishuSyncProjection(failed.snapshot, 'reconcile_projection', 1);
    expect(stale).toEqual({
      ok: false,
      code: 'FEISHU_STALE_DELIVERY_IGNORED',
      message: 'Stale external delivery cannot overwrite a newer Fenbase state',
      snapshot: failed.snapshot,
    });

    // Reconciliation converges Feishu projection to terminal business state without a new decision
    const reconciled = transitionFeishuSyncProjection(failed.snapshot, 'reconcile_projection', 3);
    expect(reconciled).toEqual({
      ok: true,
      transitionId: 'FSH-07',
      from: 'sync_failed',
      to: 'reconciled_terminal',
      snapshot: {
        businessState: 'approved',
        businessRevision: 3,
        syncState: 'reconciled_terminal',
        syncedBusinessRevision: 3,
      },
    });

    // FSH-04 active->sync_failed, FSH-06 sync_failed->projection_active, FSH-08 sync_pending->reconciled_terminal, and invalid businessState
    const activeFailed = transitionFeishuSyncProjection(active.snapshot, 'mark_sync_failed', 2);
    expect(activeFailed).toMatchObject({ ok: true, transitionId: 'FSH-04', to: 'sync_failed' });
    const recovered = transitionFeishuSyncProjection(activeFailed.snapshot, 'reconcile_projection', 2);
    expect(recovered).toMatchObject({ ok: true, transitionId: 'FSH-06', to: 'projection_active' });
    const fastTerminal = transitionFeishuSyncProjection(
      { ...queued.snapshot, businessState: 'rejected', businessRevision: 3 },
      'reconcile_projection',
      3,
    );
    expect(fastTerminal).toMatchObject({ ok: true, transitionId: 'FSH-08', to: 'reconciled_terminal' });
    expect(transitionFeishuSyncProjection(initial, 'enqueue_decision_sync')).toMatchObject({
      ok: false,
      code: 'FEISHU_BUSINESS_STATE_REQUIRED',
    });
  });

  it('keeps docs/migration/fenbase-workflow.mmd aligned byte-for-byte with renderFenbaseWorkflowMermaid()', () => {
    const diagramPath = resolve(__dirname, '../../docs/migration/fenbase-workflow.mmd');
    const diskContent = readFileSync(diagramPath, 'utf8');
    expect(diskContent).toBe(renderFenbaseWorkflowMermaid());
    expect(FENBASE_WORKFLOW_TRANSITIONS.length).toBe(27);
  });
});
