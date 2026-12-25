import React from 'react';
import { Button, Card, Checkbox, Form, Input, InputNumber, Select, Space } from 'antd';
import type { FormInstance, FormRule } from 'antd';
import { useTranslation } from 'react-i18next';
import {
  DEFINITION_FIELD_TYPES,
  FIELD_KEY_PATTERN,
  MAX_DEFINITION_FIELDS,
  MAX_LABEL_LENGTH,
  MAX_TEXT_FIELD_LENGTH,
  type DefinitionFieldType,
} from '../../../convex/definitionModel';
import {
  isReservedFieldKey,
  newFieldRow,
  numberBoundsIssue,
  type BuilderFormValues,
  type FieldRow,
} from '../definitionForm';

type FieldListSectionProps = {
  form: FormInstance<BuilderFormValues>;
  watchedFields: FieldRow[];
  publishedKeys: Map<string, DefinitionFieldType>;
  onDirty: () => void;
  onFieldsMutated: () => void;
};

export function FieldListSection({
  form,
  watchedFields,
  publishedKeys,
  onDirty,
  onFieldsMutated,
}: FieldListSectionProps) {
  const { t } = useTranslation();

  const labelRules: FormRule[] = [
    { required: true, whitespace: true, message: t('auth.required') },
    {
      type: 'string',
      transform: (value?: string) => value?.trim(),
      max: MAX_LABEL_LENGTH,
      message: t('builder.labelTooLong'),
    },
  ];

  const keyRules = (index: number): FormRule[] => [
    { required: true, message: t('auth.required') },
    { pattern: FIELD_KEY_PATTERN, message: t('builder.keyRule') },
    {
      validator: async (_rule, value?: string) => {
        const trimmed = value?.trim() ?? '';
        if (!trimmed) return;
        if (isReservedFieldKey(trimmed)) {
          throw new Error(t('definitionErrors.DEFINITION_FIELD_KEY_RESERVED', { field: trimmed }));
        }
        const rows: FieldRow[] = form.getFieldValue('fields') ?? [];
        const duplicate = rows.some((candidate, position) => position !== index && candidate?.key?.trim() === trimmed);
        if (duplicate) {
          throw new Error(t('definitionErrors.DEFINITION_FIELD_KEY_DUPLICATE', { field: trimmed }));
        }
      },
    },
  ];

  const numberBoundRules = (rowName: number, control: 'min' | 'max'): FormRule[] => [
    { required: true, message: t('auth.required') },
    {
      validator: async () => {
        const row: FieldRow | undefined = form.getFieldValue(['fields', rowName]);
        if (!row) return;
        const issue = numberBoundsIssue(row, control);
        if (issue === 'minNotInteger' || issue === 'maxNotInteger') {
          throw new Error(t('builder.boundsInteger'));
        }
        if (issue === 'minGreaterThanMax') {
          throw new Error(t('builder.minGreaterThanMax'));
        }
      },
    },
  ];

  return (
    <Card title={<h3 className="demo-card-heading">{t('builder.fieldsHeading')}</h3>}>
      <Form.List name="fields">
        {(rows, { add, remove, move }) => (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            {rows.map((row, index) => {
              const current = watchedFields[index];
              const currentKey = current?.key?.trim() ?? '';
              const lockedType = publishedKeys.get(currentKey);
              const firstWithKey = watchedFields.findIndex((candidate) => candidate?.key?.trim() === currentKey);
              const locked = lockedType !== undefined && lockedType === current?.type && firstWithKey === index;
              const position = index + 1;
              return (
                <fieldset key={row.key} className="demo-builder-field">
                  <legend>{t('builder.fieldLegend', { index: position })}</legend>
                  <div className="demo-builder-grid">
                    <Form.Item
                      name={[row.name, 'key']}
                      label={t('builder.key')}
                      extra={locked ? t('builder.publishedLocked') : t('builder.keyHelp')}
                      dependencies={['fields']}
                      rules={keyRules(index)}
                    >
                      <Input disabled={locked} autoComplete="off" />
                    </Form.Item>
                    <Form.Item name={[row.name, 'type']} label={t('builder.type')}>
                      <Select
                        showSearch
                        optionFilterProp="label"
                        disabled={locked}
                        options={DEFINITION_FIELD_TYPES.map((type) => ({
                          value: type,
                          label: t(`builder.types.${type}`),
                        }))}
                      />
                    </Form.Item>
                    <Form.Item name={[row.name, 'labelEnUS']} label={t('builder.labelEnUS')} rules={labelRules}>
                      <Input lang="en" autoComplete="off" />
                    </Form.Item>
                    <Form.Item name={[row.name, 'labelZhCN']} label={t('builder.labelZhCN')} rules={labelRules}>
                      <Input lang="zh-CN" autoComplete="off" />
                    </Form.Item>
                    {current?.type === 'text' && (
                      <Form.Item
                        name={[row.name, 'maxLength']}
                        label={t('builder.maxLength')}
                        rules={[{ required: true, message: t('auth.required') }]}
                      >
                        <InputNumber min={1} max={MAX_TEXT_FIELD_LENGTH} precision={0} style={{ width: '100%' }} />
                      </Form.Item>
                    )}
                    {current?.type === 'number' && (
                      <>
                        <Form.Item
                          name={[row.name, 'min']}
                          label={t('builder.min')}
                          dependencies={[
                            ['fields', row.name, 'max'],
                            ['fields', row.name, 'integer'],
                          ]}
                          rules={numberBoundRules(row.name, 'min')}
                        >
                          <InputNumber style={{ width: '100%' }} />
                        </Form.Item>
                        <Form.Item
                          name={[row.name, 'max']}
                          label={t('builder.max')}
                          dependencies={[
                            ['fields', row.name, 'min'],
                            ['fields', row.name, 'integer'],
                          ]}
                          rules={numberBoundRules(row.name, 'max')}
                        >
                          <InputNumber style={{ width: '100%' }} />
                        </Form.Item>
                        <Form.Item
                          name={[row.name, 'integer']}
                          valuePropName="checked"
                          className="demo-builder-checkbox-item"
                        >
                          <Checkbox>{t('builder.integer')}</Checkbox>
                        </Form.Item>
                      </>
                    )}
                    <Form.Item
                      name={[row.name, 'required']}
                      valuePropName="checked"
                      className="demo-builder-checkbox-item"
                    >
                      <Checkbox>{t('builder.required')}</Checkbox>
                    </Form.Item>
                  </div>
                  <Space wrap>
                    <Button
                      aria-label={t('builder.moveUp', { index: position })}
                      disabled={index === 0}
                      onClick={() => {
                        move(index, index - 1);
                        onDirty();
                      }}
                    >
                      {t('builder.moveUpText')}
                    </Button>
                    <Button
                      aria-label={t('builder.moveDown', { index: position })}
                      disabled={index === rows.length - 1}
                      onClick={() => {
                        move(index, index + 1);
                        onDirty();
                      }}
                    >
                      {t('builder.moveDownText')}
                    </Button>
                    <Button
                      danger
                      aria-label={t('builder.remove', { index: position })}
                      disabled={locked || rows.length === 1}
                      onClick={() => {
                        remove(row.name);
                        onFieldsMutated();
                      }}
                    >
                      {t('builder.removeText')}
                    </Button>
                  </Space>
                </fieldset>
              );
            })}
            <Button
              disabled={rows.length >= MAX_DEFINITION_FIELDS}
              onClick={() => {
                add({ ...newFieldRow });
                onDirty();
              }}
            >
              {t('builder.addField')}
            </Button>
          </Space>
        )}
      </Form.List>
    </Card>
  );
}
