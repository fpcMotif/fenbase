import React from 'react';
import { Card, Form, Radio, Select, Space, Typography } from 'antd';
import type { FormInstance, FormRule } from 'antd';
import { useTranslation } from 'react-i18next';
import { MAX_LIST_COLUMNS, POLICY_PRESETS, SYSTEM_LIST_COLUMNS } from '../../../convex/definitionModel';
import {
  incompleteDateRuleControl,
  isDuplicateDateRule,
  isListColumnsTooLong,
  type BuilderFormValues,
  type FieldRow,
} from '../definitionForm';
import { membershipReference, type BuilderState } from './useDefinitionEditor';

type LayoutAndAccessSectionProps = {
  form: FormInstance<BuilderFormValues>;
  watchedFields: FieldRow[];
  reviewerCandidates: BuilderState['reviewerCandidates'];
  reviewerCandidatesTruncated: boolean;
};

export function LayoutAndAccessSection({
  form,
  watchedFields,
  reviewerCandidates,
  reviewerCandidatesTruncated,
}: LayoutAndAccessSectionProps) {
  const { t, i18n } = useTranslation();
  const selectedReviewerId = Form.useWatch('reviewerMembershipId', form);

  const fieldKeys = watchedFields.map((row) => row?.key?.trim()).filter((key): key is string => Boolean(key));
  const dateKeys = watchedFields.filter((row) => row?.type === 'date' && row.key?.trim()).map((row) => row.key.trim());

  const fieldLabel = (key: string) => {
    const row = watchedFields.find((candidate) => candidate?.key?.trim() === key);
    const label = (i18n.language === 'zh-CN' ? row?.labelZhCN : row?.labelEnUS)?.trim();
    return label ? t('builder.fieldOption', { label, key }) : key;
  };

  const listColumnOptions = [
    ...SYSTEM_LIST_COLUMNS.map((column) => ({ value: column, label: t(`builder.systemColumns.${column}`) })),
    ...fieldKeys.map((key) => ({ value: key, label: fieldLabel(key) })),
  ];

  const listColumnsRules: FormRule[] = [
    { required: true, message: t('auth.required') },
    {
      validator: async (_rule, value?: string[]) => {
        if (isListColumnsTooLong(value)) {
          throw new Error(t('builder.listColumnsMax', { max: MAX_LIST_COLUMNS }));
        }
      },
    },
  ];

  const dateRuleValidator = (control: 'dateRuleStart' | 'dateRuleEnd'): FormRule => ({
    validator: async () => {
      const pair = form.getFieldsValue(['dateRuleStart', 'dateRuleEnd']);
      if (incompleteDateRuleControl(pair) === control) {
        throw new Error(t('builder.dateRulePair'));
      }
      if (control === 'dateRuleEnd' && isDuplicateDateRule(pair)) {
        throw new Error(t('builder.dateRuleSame'));
      }
    },
  });

  const reviewerOptions = reviewerCandidates.map((candidate) => {
    const reference = t('builder.reviewerOption', { ref: membershipReference(candidate.membershipId) });
    return {
      value: candidate.membershipId,
      label: candidate.isSelf ? `${reference} ${t('builder.you')}` : reference,
    };
  });

  if (selectedReviewerId && !reviewerCandidates.some((candidate) => candidate.membershipId === selectedReviewerId)) {
    reviewerOptions.unshift({
      value: selectedReviewerId,
      label: t('builder.reviewerFallbackOption', { ref: membershipReference(selectedReviewerId) }),
    });
  }

  return (
    <>
      <Card title={<h3 className="demo-card-heading">{t('builder.layoutHeading')}</h3>} style={{ marginTop: 16 }}>
        <Form.Item
          name="listColumns"
          label={t('builder.listColumns')}
          extra={t('builder.listColumnsHelp')}
          rules={listColumnsRules}
        >
          <Select mode="multiple" optionFilterProp="label" options={listColumnOptions} />
        </Form.Item>
        <div className="demo-builder-grid">
          <Form.Item
            name="dateRuleStart"
            label={t('builder.dateRuleStart')}
            extra={t('builder.dateRuleHelp')}
            dependencies={['dateRuleEnd']}
            rules={[dateRuleValidator('dateRuleStart')]}
          >
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              options={dateKeys.map((key) => ({ value: key, label: fieldLabel(key) }))}
            />
          </Form.Item>
          <Form.Item
            name="dateRuleEnd"
            label={t('builder.dateRuleEnd')}
            dependencies={['dateRuleStart']}
            rules={[dateRuleValidator('dateRuleEnd')]}
          >
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              options={dateKeys.map((key) => ({ value: key, label: fieldLabel(key) }))}
            />
          </Form.Item>
        </div>
      </Card>

      <Card title={<h3 className="demo-card-heading">{t('builder.accessHeading')}</h3>} style={{ marginTop: 16 }}>
        <Form.Item name="policyPreset" label={t('builder.policy')}>
          <Radio.Group>
            <Space direction="vertical">
              {POLICY_PRESETS.map((preset) => (
                <Radio key={preset} value={preset}>
                  <Typography.Text strong>{t(`builder.policies.${preset}.title`)}</Typography.Text>
                  <br />
                  <Typography.Text className="demo-muted">
                    {t(`builder.policies.${preset}.description`)}
                  </Typography.Text>
                </Radio>
              ))}
            </Space>
          </Radio.Group>
        </Form.Item>
        <Form.Item
          name="reviewerMembershipId"
          label={t('builder.reviewer')}
          extra={
            reviewerCandidatesTruncated
              ? `${t('builder.reviewerHelp')} ${t('builder.reviewersTruncated')}`
              : t('builder.reviewerHelp')
          }
          rules={[{ required: true, message: t('auth.required') }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            options={reviewerOptions}
            notFoundContent={t('builder.noReviewers')}
          />
        </Form.Item>
      </Card>
    </>
  );
}
