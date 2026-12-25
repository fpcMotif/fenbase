import React from 'react';
import { Card, Empty, Table, Tag, Typography } from 'antd';
import type { TableColumnsType } from 'antd';
import { useTranslation } from 'react-i18next';
import { membershipReference, type VersionSummary } from './useDefinitionEditor';

type VersionsHistoryCardProps = {
  versions: VersionSummary[];
  versionsTruncated: boolean;
  currentVersionId?: string;
};

export function VersionsHistoryCard({ versions, versionsTruncated, currentVersionId }: VersionsHistoryCardProps) {
  const { t, i18n } = useTranslation();

  const versionColumns: TableColumnsType<VersionSummary> = [
    {
      title: t('builder.versionColumn'),
      dataIndex: 'version',
      render: (version: number) => t('builder.versionLabel', { version }),
    },
    { title: t('builder.revisionColumn'), dataIndex: 'sourceRevision' },
    {
      title: t('builder.publishedAtColumn'),
      dataIndex: 'publishedAt',
      render: (publishedAt: number) => new Date(publishedAt).toLocaleString(i18n.language),
    },
    {
      title: t('builder.publishedByColumn'),
      dataIndex: 'publishedByMembershipId',
      render: (membershipId: string) => t('builder.reviewerOption', { ref: membershipReference(membershipId) }),
    },
    {
      title: t('builder.currentColumn'),
      key: 'current',
      render: (_value, row) =>
        currentVersionId === row.versionId ? <Tag color="green">{t('builder.current')}</Tag> : null,
    },
  ];

  return (
    <Card title={<h3 className="demo-card-heading">{t('builder.versionsHeading')}</h3>}>
      {versions.length === 0 ? (
        <Empty description={t('builder.noVersions')} />
      ) : (
        <Table<VersionSummary>
          rowKey="versionId"
          columns={versionColumns}
          dataSource={versions}
          pagination={false}
          size="small"
          scroll={{ x: 'max-content' }}
        />
      )}
      {versionsTruncated && (
        <Typography.Paragraph className="demo-muted" style={{ marginTop: 12, marginBottom: 0 }}>
          {t('builder.versionsTruncated')}
        </Typography.Paragraph>
      )}
    </Card>
  );
}
