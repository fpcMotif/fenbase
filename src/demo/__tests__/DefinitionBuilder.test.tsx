// @vitest-environment jsdom
import React from 'react';
import { App as AntdApp } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getFunctionName, type FunctionReference } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { DefinitionBuilder } from '../DefinitionBuilder';
import type { BuilderApplication, BuilderState } from '../definitionBuilder/useDefinitionEditor';
import i18n from '../i18n';

const useQueryMock = vi.fn();
const useMutationMock = vi.fn();

vi.mock('convex/react', () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args),
  useMutation: (...args: unknown[]) => useMutationMock(...args),
}));

const APP_ONE: BuilderApplication = {
  membershipId: 'memberships:member01' as Id<'memberships'>,
  organizationName: 'Acme Corp',
  applicationId: 'applications:app01' as Id<'applications'>,
  applicationName: 'Leave Requests',
  grants: ['configureApplication', 'reviewRequests'],
};

const APP_TWO: BuilderApplication = {
  membershipId: 'memberships:member02' as Id<'memberships'>,
  organizationName: 'Acme Corp',
  applicationId: 'applications:app02' as Id<'applications'>,
  applicationName: 'Expense Claims',
  grants: ['configureApplication'],
};

const REVIEWER_ACTIVE = 'memberships:active01' as Id<'memberships'>;
const REVIEWER_TRUNCATED = 'memberships:trunc99' as Id<'memberships'>;

function makeBuilderState(overrides: Partial<BuilderState> = {}): BuilderState {
  return {
    head: {
      revision: 1,
      publishedRevision: null,
      currentVersion: null,
      latestVersion: 0,
      draft: {
        fields: [
          {
            type: 'text',
            key: 'reason',
            label: { enUS: 'Reason', zhCN: '原因' },
            required: true,
            maxLength: 500,
          },
          {
            type: 'number',
            key: 'days',
            label: { enUS: 'Days', zhCN: '天数' },
            required: true,
            min: 1,
            max: 30,
            integer: true,
          },
          {
            type: 'date',
            key: 'startDate',
            label: { enUS: 'Start date', zhCN: '开始日期' },
            required: true,
          },
          {
            type: 'date',
            key: 'endDate',
            label: { enUS: 'End date', zhCN: '结束日期' },
            required: true,
          },
        ],
        listColumns: ['requester', 'reason', 'startDate'],
        dateRules: [{ startKey: 'startDate', endKey: 'endDate' }],
        policyPreset: 'requesterAndAssignedReviewer',
        reviewerMembershipId: REVIEWER_ACTIVE,
      },
    },
    versions: [
      {
        versionId: 'applicationDefinitionVersions:ver01' as Id<'applicationDefinitionVersions'>,
        version: 1,
        sourceRevision: 1,
        publishedAt: 1_700_000_000_000,
        publishedByMembershipId: REVIEWER_ACTIVE,
      },
    ],
    versionsTruncated: false,
    reviewerCandidates: [{ membershipId: REVIEWER_ACTIVE, isSelf: true }],
    reviewerCandidatesTruncated: false,
    publishedKeys: [],
    ...overrides,
  };
}

function deferred<T>() {
  let resolveFn!: (value: T) => void;
  let rejectFn!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

beforeAll(async () => {
  await i18n.changeLanguage('en-US');
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
  const originalGetComputedStyle = window.getComputedStyle.bind(window);
  window.getComputedStyle = ((elt: Element) => originalGetComputedStyle(elt)) as typeof window.getComputedStyle;
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('DefinitionBuilder', () => {
  let saveDraftMock: ReturnType<typeof vi.fn>;
  let publishMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    saveDraftMock = vi.fn();
    publishMock = vi.fn();
    useMutationMock.mockImplementation((fnRef: FunctionReference<'mutation'>) => {
      const name = getFunctionName(fnRef);
      if (name === getFunctionName(api.applicationDefinitions.saveDraft)) return saveDraftMock;
      if (name === getFunctionName(api.applicationDefinitions.publish)) return publishMock;
      throw new Error(`Unexpected mutation reference: ${name}`);
    });
  });

  it('prompts before switching applications with unsaved changes and preserves edits on cancel', async () => {
    const stateByApp = new Map<string, BuilderState>([
      [APP_ONE.applicationId, makeBuilderState()],
      [APP_TWO.applicationId, makeBuilderState({ head: null, versions: [] })],
    ]);
    useQueryMock.mockImplementation((_ref: unknown, args: { applicationId: string }) =>
      stateByApp.get(args.applicationId),
    );

    render(
      <AntdApp>
        <DefinitionBuilder applications={[APP_ONE, APP_TWO]} />
      </AntdApp>,
    );

    const englishLabelInputs = await screen.findAllByLabelText('Label (English)');
    fireEvent.change(englishLabelInputs[0], { target: { value: 'Updated Reason' } });
    expect((englishLabelInputs[0] as HTMLInputElement).value).toBe('Updated Reason');

    const appSelect = screen.getByLabelText('Application');
    fireEvent.mouseDown(appSelect);
    const appTwoOption = await screen.findByText('Acme Corp · Expense Claims');
    fireEvent.click(appTwoOption);

    expect(await screen.findByText('Discard unsaved changes?')).toBeTruthy();
    const cancelButton = within(document.querySelector('.ant-modal-confirm') as HTMLElement).getByRole('button', {
      name: 'Cancel',
    });
    fireEvent.click(cancelButton);

    await waitFor(() => {
      expect(screen.queryByText('Discard unsaved changes?')).toBeNull();
    });
    expect(screen.getByText('Leave Requests definition')).toBeTruthy();
    expect((screen.getAllByLabelText('Label (English)')[0] as HTMLInputElement).value).toBe('Updated Reason');

    fireEvent.mouseDown(appSelect);
    const appTwoOptions = await screen.findAllByText('Acme Corp · Expense Claims');
    fireEvent.click(appTwoOptions[appTwoOptions.length - 1]);

    expect(await screen.findByText('Discard unsaved changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard and switch' }));

    expect(await screen.findByText('Expense Claims definition')).toBeTruthy();
  });

  it('syncs baseRevision from publish result so the next save uses the new revision', async () => {
    const initialState = makeBuilderState();
    useQueryMock.mockReturnValue(initialState);
    publishMock.mockResolvedValue({
      versionId: 'applicationDefinitionVersions:ver02',
      version: 1,
      revision: 2,
    });
    saveDraftMock.mockResolvedValue({ revision: 3 });

    render(
      <AntdApp>
        <DefinitionBuilder applications={[APP_ONE]} />
      </AntdApp>,
    );

    const publishButton = await screen.findByRole('button', { name: 'Publish' });
    fireEvent.click(publishButton);
    const confirmButton = await within(document.querySelector('.ant-popconfirm') as HTMLElement).findByRole('button', {
      name: 'Publish',
    });
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(publishMock).toHaveBeenCalledWith({
        applicationId: APP_ONE.applicationId,
        expectedRevision: 1,
      });
    });

    const englishLabelInputs = screen.getAllByLabelText('Label (English)');
    fireEvent.change(englishLabelInputs[0], { target: { value: 'Reason After Publish' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => {
      expect(saveDraftMock).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: APP_ONE.applicationId,
          expectedRevision: 2,
        }),
      );
    });
  });

  it('mutually disables Save and Publish while either mutation is in flight', async () => {
    useQueryMock.mockReturnValue(makeBuilderState());
    const pendingSave = deferred<{ revision: number }>();
    const pendingPublish = deferred<{ versionId: string; version: number; revision: number }>();
    saveDraftMock.mockReturnValue(pendingSave.promise);
    publishMock.mockReturnValue(pendingPublish.promise);

    render(
      <AntdApp>
        <DefinitionBuilder applications={[APP_ONE]} />
      </AntdApp>,
    );

    const saveButton = (await screen.findByRole('button', { name: 'Save draft' })) as HTMLButtonElement;
    const publishButton = screen.getByRole('button', { name: 'Publish' }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(false);
    expect(publishButton.disabled).toBe(false);

    fireEvent.click(saveButton);
    await waitFor(() => {
      expect(saveButton.disabled).toBe(true);
      expect(publishButton.disabled).toBe(true);
    });

    pendingSave.resolve({ revision: 2 });
    await waitFor(() => {
      expect(saveButton.disabled).toBe(false);
      expect(publishButton.disabled).toBe(false);
    });

    fireEvent.click(publishButton);
    const confirmButton = await within(document.querySelector('.ant-popconfirm') as HTMLElement).findByRole('button', {
      name: 'Publish',
    });
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(saveButton.disabled).toBe(true);
      expect(publishButton.disabled).toBe(true);
    });

    pendingPublish.resolve({
      versionId: 'applicationDefinitionVersions:ver02',
      version: 1,
      revision: 3,
    });
    await waitFor(() => {
      expect(saveButton.disabled).toBe(false);
    });
  });

  it('renders a localized fallback label instead of a raw Convex ID for an unlisted reviewer', async () => {
    const state = makeBuilderState();
    state.head!.draft.reviewerMembershipId = REVIEWER_TRUNCATED;
    state.reviewerCandidatesTruncated = true;
    useQueryMock.mockReturnValue(state);

    render(
      <AntdApp>
        <DefinitionBuilder applications={[APP_ONE]} />
      </AntdApp>,
    );

    expect(await screen.findByText('Member runc99 (not in listed reviewers)')).toBeTruthy();
    expect(screen.queryByText(REVIEWER_TRUNCATED)).toBeNull();
  });

  it('renders no empty label elements for checkboxes and enables horizontal scroll on the versions table', async () => {
    useQueryMock.mockReturnValue(makeBuilderState());

    const { container } = render(
      <AntdApp>
        <DefinitionBuilder applications={[APP_ONE]} />
      </AntdApp>,
    );

    await screen.findByLabelText('Whole numbers only');
    const labels = Array.from(container.querySelectorAll('label'));
    expect(labels.length).toBeGreaterThan(0);
    const emptyLabels = labels.filter((label) => (label.textContent ?? '').trim() === '');
    expect(emptyLabels).toEqual([]);

    const table = container.querySelector('.ant-table-content table') as HTMLTableElement | null;
    expect(table).not.toBeNull();
    expect(table?.style.width).toBe('max-content');
  });

  it('prunes stale list columns and date rules when referenced fields are removed', async () => {
    useQueryMock.mockReturnValue(makeBuilderState());
    saveDraftMock.mockResolvedValue({ revision: 2 });

    render(
      <AntdApp>
        <DefinitionBuilder applications={[APP_ONE]} />
      </AntdApp>,
    );

    const removeStartDate = await screen.findByRole('button', { name: 'Remove field 3' });
    fireEvent.click(removeStartDate);

    // Removing startDate prunes it from listColumns and clears dateRuleStart; removing endDate clears dateRuleEnd too.
    const removeEndDate = await screen.findByRole('button', { name: 'Remove field 3' });
    fireEvent.click(removeEndDate);

    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));

    await waitFor(() => {
      expect(saveDraftMock).toHaveBeenCalledWith(
        expect.objectContaining({
          definition: expect.objectContaining({
            listColumns: ['requester', 'reason'],
            dateRules: [],
          }),
        }),
      );
    });
  });
});
