import React, { useState } from 'react';
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  ConfigProvider,
  Form,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useTranslation } from 'react-i18next';
import type { Id } from '../../convex/_generated/dataModel';
import { emptyForm, type BuilderFormValues } from './definitionForm';
import { withoutMotion } from './pendingAction';
import { FieldListSection } from './definitionBuilder/FieldListSection';
import { LayoutAndAccessSection } from './definitionBuilder/LayoutAndAccessSection';
import { useDefinitionEditor, type BuilderApplication } from './definitionBuilder/useDefinitionEditor';
import { VersionsHistoryCard } from './definitionBuilder/VersionsHistoryCard';

export function DefinitionBuilder({ applications }: { applications: BuilderApplication[] }) {
  const { t } = useTranslation();
  const { modal } = AntdApp.useApp();
  const [applicationId, setApplicationId] = useState<Id<'applications'>>(applications[0].applicationId);
  const [dirty, setDirty] = useState(false);
  const selectedApplication = applications.find((item) => item.applicationId === applicationId) ?? applications[0];

  const handleApplicationChange = (nextApplicationId: Id<'applications'>) => {
    if (nextApplicationId === selectedApplication.applicationId) return;
    if (!dirty) {
      setApplicationId(nextApplicationId);
      return;
    }
    modal.confirm({
      title: t('builder.switchConfirmTitle'),
      content: t('builder.switchConfirmContent'),
      okText: t('builder.switchConfirmOk'),
      cancelText: t('builder.cancel'),
      onOk: () => {
        setDirty(false);
        setApplicationId(nextApplicationId);
      },
    });
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {applications.length > 1 && (
        <Form layout="vertical">
          <Form.Item label={t('builder.application')} htmlFor="builder-application">
            <Select
              id="builder-application"
              value={selectedApplication.applicationId}
              onChange={handleApplicationChange}
              options={applications.map((item) => ({
                value: item.applicationId,
                label: `${item.organizationName} · ${item.applicationName}`,
              }))}
            />
          </Form.Item>
        </Form>
      )}
      <ApplicationDefinitionEditor
        key={selectedApplication.applicationId}
        application={selectedApplication}
        onDirtyChange={setDirty}
      />
    </Space>
  );
}

function ApplicationDefinitionEditor({
  application,
  onDirtyChange,
}: {
  application: BuilderApplication;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useTranslation();
  const {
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
  } = useDefinitionEditor(application, onDirtyChange);
  const watchedFields = Form.useWatch('fields', form) ?? [];

  if (state === undefined) {
    return (
      <div className="demo-centered" style={{ padding: 48 }}>
        <Spin aria-label={t('common.loading')} />
      </div>
    );
  }

  const head = state.head;
  const publishedKeys = new Map(state.publishedKeys.map((entry) => [entry.key, entry.type]));
  const nextVersion = (head?.latestVersion ?? 0) + 1;
  const busy = saving || publishing;
  const canPublish = Boolean(head) && !dirty && head?.publishedRevision !== head?.revision;

  const statusTag = () => {
    if (!head) return <Tag>{t('builder.status.notSaved')}</Tag>;
    if (head.currentVersion && head.publishedRevision === head.revision) {
      return <Tag color="green">{t('builder.status.published', { version: head.currentVersion.version })}</Tag>;
    }
    return <Tag color="blue">{t('builder.status.draft', { revision: head.revision })}</Tag>;
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card>
        <Space direction="vertical" size={4} style={{ width: '100%' }}>
          <Space wrap align="center">
            <Typography.Title level={2} style={{ margin: 0, fontSize: 20 }}>
              {t('builder.title', { application: application.applicationName })}
            </Typography.Title>
            <output aria-live="polite">{statusTag()}</output>
          </Space>
          <Typography.Text className="demo-muted">{t('builder.description')}</Typography.Text>
        </Space>
      </Card>

      {conflictRevision !== null && (
        <div ref={conflictRef} tabIndex={-1} aria-label={t('builder.conflictTitle')}>
          <Alert
            role="alert"
            type="warning"
            showIcon
            message={t('builder.conflictTitle')}
            description={t('builder.conflictDescription', { revision: conflictRevision })}
            action={
              <Button onClick={() => loadFromServer(state)} disabled={(head?.revision ?? 0) < conflictRevision}>
                {t('builder.reloadLatest')}
              </Button>
            }
          />
        </div>
      )}

      <Form<BuilderFormValues>
        form={form}
        name="definition"
        layout="vertical"
        initialValues={emptyForm}
        onValuesChange={(changedValues, allValues) => {
          setDirty(true);
          if ('fields' in changedValues) pruneReferences(allValues.fields);
        }}
        onFinish={save}
      >
        <FieldListSection
          form={form}
          watchedFields={watchedFields}
          publishedKeys={publishedKeys}
          onDirty={() => setDirty(true)}
          onFieldsMutated={() => {
            setDirty(true);
            pruneReferences();
          }}
        />

        <LayoutAndAccessSection
          form={form}
          watchedFields={watchedFields}
          reviewerCandidates={state.reviewerCandidates}
          reviewerCandidatesTruncated={state.reviewerCandidatesTruncated}
        />

        <ConfigProvider theme={withoutMotion}>
          <Space wrap style={{ marginTop: 16 }}>
            <Button type="primary" htmlType="submit" disabled={busy} loading={saving}>
              {t('builder.save')}
            </Button>
            <Popconfirm
              title={t('builder.publishConfirm', { version: nextVersion })}
              okText={t('builder.publish')}
              cancelText={t('builder.cancel')}
              onConfirm={publishDraft}
              disabled={!canPublish || busy}
            >
              <Button disabled={!canPublish || busy} loading={publishing}>
                {t('builder.publish')}
              </Button>
            </Popconfirm>
            {dirty && <Typography.Text className="demo-muted">{t('builder.publishNeedsSave')}</Typography.Text>}
          </Space>
        </ConfigProvider>
      </Form>

      <VersionsHistoryCard
        versions={state.versions}
        versionsTruncated={state.versionsTruncated}
        currentVersionId={head?.currentVersion?.versionId}
      />
    </Space>
  );
}
