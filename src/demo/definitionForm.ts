import type { Id } from '../../convex/_generated/dataModel';
import {
  MAX_LABEL_LENGTH,
  MAX_LIST_COLUMNS,
  RESERVED_FIELD_KEYS,
  SYSTEM_LIST_COLUMNS,
  type Definition,
  type DefinitionField,
  type DefinitionFieldType,
  type PolicyPreset,
} from '../../convex/definitionModel';

export type FieldRow = {
  key: string;
  type: DefinitionFieldType;
  labelEnUS: string;
  labelZhCN: string;
  required: boolean;
  maxLength?: number | null;
  min?: number | null;
  max?: number | null;
  integer?: boolean;
};

export type BuilderFormValues = {
  fields: FieldRow[];
  listColumns: string[];
  dateRuleStart?: string | null;
  dateRuleEnd?: string | null;
  policyPreset: PolicyPreset;
  reviewerMembershipId?: Id<'memberships'>;
};

export const newFieldRow: FieldRow = {
  key: '',
  type: 'text',
  labelEnUS: '',
  labelZhCN: '',
  required: false,
  maxLength: 500,
  min: 0,
  max: 100,
  integer: true,
};

export const emptyForm: BuilderFormValues = {
  fields: [newFieldRow],
  listColumns: [],
  dateRuleStart: null,
  dateRuleEnd: null,
  policyPreset: 'requesterAndAssignedReviewer',
  reviewerMembershipId: undefined,
};

export function toFormValues(definition: Definition): BuilderFormValues {
  const [rule] = definition.dateRules;
  return {
    fields: definition.fields.map((field) => ({
      ...newFieldRow,
      key: field.key,
      type: field.type,
      labelEnUS: field.label.enUS,
      labelZhCN: field.label.zhCN,
      required: field.required,
      ...(field.type === 'text' ? { maxLength: field.maxLength } : {}),
      ...(field.type === 'number' ? { min: field.min, max: field.max, integer: field.integer } : {}),
    })),
    listColumns: definition.listColumns,
    dateRuleStart: rule?.startKey ?? null,
    dateRuleEnd: rule?.endKey ?? null,
    policyPreset: definition.policyPreset,
    reviewerMembershipId: definition.reviewerMembershipId,
  };
}

function toField(row: FieldRow): DefinitionField {
  const base = {
    key: row.key.trim(),
    label: { enUS: row.labelEnUS.trim(), zhCN: row.labelZhCN.trim() },
    required: Boolean(row.required),
  };
  if (row.type === 'text') return { type: 'text', ...base, maxLength: row.maxLength ?? Number.NaN };
  if (row.type === 'number') {
    return {
      type: 'number',
      ...base,
      min: row.min ?? Number.NaN,
      max: row.max ?? Number.NaN,
      integer: Boolean(row.integer),
    };
  }
  return { type: row.type, ...base };
}

function isValidLabel(text: string | undefined): boolean {
  const trimmed = text?.trim() ?? '';
  return trimmed.length > 0 && trimmed.length <= MAX_LABEL_LENGTH;
}

export function invalidLabelControl(row: FieldRow): 'labelEnUS' | 'labelZhCN' {
  return isValidLabel(row.labelEnUS) && !isValidLabel(row.labelZhCN) ? 'labelZhCN' : 'labelEnUS';
}

export function incompleteDateRuleControl(
  values: Pick<BuilderFormValues, 'dateRuleStart' | 'dateRuleEnd'>,
): 'dateRuleStart' | 'dateRuleEnd' | null {
  if (values.dateRuleStart && !values.dateRuleEnd) return 'dateRuleEnd';
  if (!values.dateRuleStart && values.dateRuleEnd) return 'dateRuleStart';
  return null;
}

export function isDuplicateDateRule(values: Pick<BuilderFormValues, 'dateRuleStart' | 'dateRuleEnd'>): boolean {
  return Boolean(values.dateRuleStart && values.dateRuleEnd && values.dateRuleStart === values.dateRuleEnd);
}

export function isListColumnsTooLong(listColumns: readonly string[] | undefined): boolean {
  return (listColumns?.length ?? 0) > MAX_LIST_COLUMNS;
}

export function isReservedFieldKey(key: string): boolean {
  return RESERVED_FIELD_KEYS.includes(key.trim());
}

export type NumberBoundsIssue = 'minGreaterThanMax' | 'minNotInteger' | 'maxNotInteger';

export function numberBoundsIssue(
  row: Pick<FieldRow, 'min' | 'max' | 'integer'>,
  control: 'min' | 'max',
): NumberBoundsIssue | null {
  const { min, max, integer } = row;
  if (control === 'min') {
    if (integer && typeof min === 'number' && !Number.isInteger(min)) return 'minNotInteger';
    if (typeof min === 'number' && typeof max === 'number' && min > max) return 'minGreaterThanMax';
    return null;
  }
  if (integer && typeof max === 'number' && !Number.isInteger(max)) return 'maxNotInteger';
  if (typeof min === 'number' && typeof max === 'number' && min > max) return 'minGreaterThanMax';
  return null;
}

export function pruneStaleFieldReferences(
  values: Pick<BuilderFormValues, 'fields' | 'listColumns' | 'dateRuleStart' | 'dateRuleEnd'>,
): Pick<BuilderFormValues, 'listColumns' | 'dateRuleStart' | 'dateRuleEnd'> {
  const validKeys = new Set(values.fields.map((row) => row?.key?.trim()).filter((key): key is string => Boolean(key)));
  const validDateKeys = new Set(
    values.fields.filter((row) => row?.type === 'date' && row.key?.trim()).map((row) => row.key.trim()),
  );
  const systemColumns = new Set<string>(SYSTEM_LIST_COLUMNS);
  const listColumns = (values.listColumns ?? []).filter((column) => systemColumns.has(column) || validKeys.has(column));
  const dateRuleStart = values.dateRuleStart && validDateKeys.has(values.dateRuleStart) ? values.dateRuleStart : null;
  const dateRuleEnd = values.dateRuleEnd && validDateKeys.has(values.dateRuleEnd) ? values.dateRuleEnd : null;
  return { listColumns, dateRuleStart, dateRuleEnd };
}

export function dateRuleErrorControl(
  values: Pick<BuilderFormValues, 'dateRuleStart' | 'dateRuleEnd'>,
  field: string,
): 'dateRuleStart' | 'dateRuleEnd' {
  if (field && values.dateRuleStart === field && values.dateRuleEnd !== field) return 'dateRuleStart';
  return 'dateRuleEnd';
}

export function invalidNumberBoundsControl(row: Pick<FieldRow, 'min' | 'max' | 'integer'>): 'min' | 'max' {
  const minFinite = typeof row.min === 'number' && Number.isFinite(row.min);
  const maxFinite = typeof row.max === 'number' && Number.isFinite(row.max);
  if (minFinite && !maxFinite) return 'max';
  if (row.integer && minFinite && maxFinite && Number.isInteger(row.min) && !Number.isInteger(row.max)) return 'max';
  return 'min';
}

export type DefinitionErrorTarget =
  | 'listColumns'
  | 'dateRuleStart'
  | 'dateRuleEnd'
  | 'reviewerMembershipId'
  | ['fields', number, 'key' | 'type' | 'labelEnUS' | 'labelZhCN' | 'maxLength' | 'min' | 'max'];

export function resolveDefinitionErrorTarget(
  code: string,
  field: string,
  values: Pick<BuilderFormValues, 'fields' | 'dateRuleStart' | 'dateRuleEnd'>,
): DefinitionErrorTarget | null {
  if (code === 'DEFINITION_LIST_COLUMNS_INVALID') return 'listColumns';
  if (code === 'DEFINITION_DATE_RULE_INVALID') return dateRuleErrorControl(values, field);
  if (code === 'DEFINITION_REVIEWER_INVALID') return 'reviewerMembershipId';
  if (!field) return null;
  const rows = values.fields ?? [];
  const matches = rows.flatMap((row, position) => (row?.key?.trim() === field ? [position] : []));
  const index = (code === 'DEFINITION_FIELD_KEY_DUPLICATE' ? matches.at(-1) : matches[0]) ?? -1;
  if (index < 0) return null;
  const row = rows[index];
  if (code === 'DEFINITION_FIELD_LABEL_INVALID') return ['fields', index, invalidLabelControl(row)];
  if (code === 'DEFINITION_FIELD_BOUNDS_INVALID') {
    return ['fields', index, row.type === 'number' ? invalidNumberBoundsControl(row) : 'maxLength'];
  }
  if (code === 'DEFINITION_FIELD_TYPE_UNKNOWN' || code === 'DEFINITION_FIELD_TYPE_CHANGED') {
    return ['fields', index, 'type'];
  }
  return ['fields', index, 'key'];
}

export function toDefinition(values: BuilderFormValues, reviewerMembershipId: Id<'memberships'>): Definition {
  return {
    fields: values.fields.map(toField),
    listColumns: values.listColumns ?? [],
    dateRules:
      values.dateRuleStart && values.dateRuleEnd
        ? [{ startKey: values.dateRuleStart, endKey: values.dateRuleEnd }]
        : [],
    policyPreset: values.policyPreset,
    reviewerMembershipId,
  };
}
