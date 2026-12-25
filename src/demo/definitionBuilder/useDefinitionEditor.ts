import { useCallback, useEffect, useRef, useState } from 'react';
import { App as AntdApp, Form } from 'antd';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import { actionErrorData, actionErrorMessage } from '../actionErrors';
import {
  emptyForm,
  pruneStaleFieldReferences,
  resolveDefinitionErrorTarget,
  toDefinition,
  toFormValues,
  type BuilderFormValues,
  type FieldRow,
} from '../definitionForm';
import { runPendingAction } from '../pendingAction';

export type BuilderApplication = FunctionReturnType<typeof api.memberships.listMine>[number];
export type BuilderState = FunctionReturnType<typeof api.applicationDefinitions.getBuilderState>;
export type VersionSummary = BuilderState['versions'][number];

export function membershipReference(membershipId: string): string {
  return membershipId.slice(-6);
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

export function useDefinitionEditor(application: BuilderApplication, onDirtyChange?: (dirty: boolean) => void) {
  const { t } = useTranslation();
  const { message } = AntdApp.useApp();
  const state = useQuery(api.applicationDefinitions.getBuilderState, { applicationId: application.applicationId });
  const saveDraft = useMutation(api.applicationDefinitions.saveDraft);
  const publish = useMutation(api.applicationDefinitions.publish);
  const [form] = Form.useForm<BuilderFormValues>();
  const [dirty, setDirtyState] = useState(false);
  const [baseRevision, setBaseRevision] = useState<number | null>(null);
  const [conflictRevision, setConflictRevision] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const conflictRef = useRef<HTMLDivElement>(null);
  const loadedStateRef = useRef<BuilderState | null>(null);

  const setDirty = useCallback(
    (nextDirty: boolean) => {
      setDirtyState(nextDirty);
      onDirtyChange?.(nextDirty);
    },
    [onDirtyChange],
  );

  const loadFromServer = useCallback(
    (builderState: BuilderState) => {
      loadedStateRef.current = builderState;
      form.resetFields();
      form.setFieldsValue(builderState.head ? toFormValues(builderState.head.draft) : emptyForm);
      setBaseRevision(builderState.head?.revision ?? 0);
      setDirty(false);
      setConflictRevision(null);
    },
    [form, setDirty],
  );

  useEffect(() => {
    if (state && !dirty && loadedStateRef.current !== state) loadFromServer(state);
  }, [state, dirty, loadFromServer]);

  useEffect(() => {
    if (conflictRevision !== null) conflictRef.current?.focus();
  }, [conflictRevision]);

  const pruneReferences = useCallback(
    (nextFields?: FieldRow[]) => {
      const fields = nextFields ?? form.getFieldValue('fields') ?? [];
      const currentListColumns: string[] = form.getFieldValue('listColumns') ?? [];
      const currentStart: string | null | undefined = form.getFieldValue('dateRuleStart');
      const currentEnd: string | null | undefined = form.getFieldValue('dateRuleEnd');
      const pruned = pruneStaleFieldReferences({
        fields,
        listColumns: currentListColumns,
        dateRuleStart: currentStart,
        dateRuleEnd: currentEnd,
      });
      if (
        !sameList(currentListColumns, pruned.listColumns) ||
        (currentStart ?? null) !== pruned.dateRuleStart ||
        (currentEnd ?? null) !== pruned.dateRuleEnd
      ) {
        form.setFieldsValue(pruned);
      }
    },
    [form],
  );

  const showFieldError = useCallback(
    (code: string, field: string, text: string) => {
      const target = resolveDefinitionErrorTarget(code, field, {
        fields: form.getFieldValue('fields') ?? [],
        dateRuleStart: form.getFieldValue('dateRuleStart'),
        dateRuleEnd: form.getFieldValue('dateRuleEnd'),
      });
      if (!target) return false;
      form.setFields([{ name: target, errors: [text] }]);
      return true;
    },
    [form],
  );

  const handleError = useCallback(
    (error: unknown) => {
      const data = actionErrorData(error);
      if (data?.code === 'DEFINITION_REVISION_CONFLICT') {
        setConflictRevision(data.currentRevision ?? 0);
        return undefined;
      }
      const text = actionErrorMessage(error, t);
      if (data && showFieldError(data.code, data.field, text)) return undefined;
      return message.error(text);
    },
    [message, showFieldError, t],
  );

  const save = useCallback(
    (values: BuilderFormValues) => {
      const reviewerMembershipId = values.reviewerMembershipId;
      if (!reviewerMembershipId || baseRevision === null || saving || publishing) return;
      runPendingAction(setSaving, () =>
        saveDraft({
          applicationId: application.applicationId,
          expectedRevision: baseRevision,
          definition: toDefinition(values, reviewerMembershipId),
        }),
      )
        .then((result) => {
          setBaseRevision(result.revision);
          setDirty(false);
          return message.success(t('builder.saved', { revision: result.revision }));
        })
        .catch(handleError);
    },
    [application.applicationId, baseRevision, handleError, message, publishing, saveDraft, saving, setDirty, t],
  );

  const head = state?.head ?? null;

  const publishDraft = useCallback(() => {
    if (!head || saving || publishing) return;
    runPendingAction(setPublishing, () =>
      publish({ applicationId: application.applicationId, expectedRevision: head.revision }),
    )
      .then((result) => {
        setBaseRevision(result.revision);
        return message.success(t('builder.published', { version: result.version }));
      })
      .catch(handleError);
  }, [application.applicationId, handleError, head, message, publish, publishing, saving, t]);

  return {
    state,
    form,
    dirty,
    setDirty,
    conflictRevision,
    conflictRef,
    saving,
    publishing,
    loadFromServer,
    pruneReferences,
    save,
    publishDraft,
  };
}
