import { describe, expect, it } from 'vitest';
import type { Id } from '../../../convex/_generated/dataModel';
import {
  emptyForm,
  incompleteDateRuleControl,
  invalidLabelControl,
  invalidNumberBoundsControl,
  isDuplicateDateRule,
  isListColumnsTooLong,
  isReservedFieldKey,
  numberBoundsIssue,
  pruneStaleFieldReferences,
  resolveDefinitionErrorTarget,
  toDefinition,
  type FieldRow,
} from '../definitionForm';
import { runPendingAction } from '../pendingAction';

const REVIEWER = 'memberships:b' as Id<'memberships'>;

const noteRow: FieldRow = {
  key: 'note',
  type: 'text',
  labelEnUS: 'Note',
  labelZhCN: '备注',
  required: false,
  maxLength: 500,
};

describe('builder form to definition', () => {
  it('sends labels without surrounding whitespace', () => {
    const definition = toDefinition(
      { ...emptyForm, fields: [{ ...noteRow, labelEnUS: '  Note ', labelZhCN: '\t备注 ' }], listColumns: ['note'] },
      REVIEWER,
    );
    expect(definition.fields[0].label).toEqual({ enUS: 'Note', zhCN: '备注' });
  });

  it('keeps the system requester column in the list layout', () => {
    const definition = toDefinition({ ...emptyForm, fields: [noteRow], listColumns: ['requester', 'note'] }, REVIEWER);
    expect(definition.listColumns).toEqual(['requester', 'note']);
  });
});

describe('label error placement', () => {
  it('marks the Chinese label when only the Chinese label is invalid', () => {
    expect(invalidLabelControl({ ...noteRow, labelZhCN: '  ' })).toBe('labelZhCN');
    expect(invalidLabelControl({ ...noteRow, labelZhCN: '备'.repeat(121) })).toBe('labelZhCN');
  });

  it('marks the English label when it is invalid or when neither label explains the error', () => {
    expect(invalidLabelControl({ ...noteRow, labelEnUS: '' })).toBe('labelEnUS');
    expect(invalidLabelControl({ ...noteRow, labelEnUS: '', labelZhCN: '' })).toBe('labelEnUS');
    expect(invalidLabelControl(noteRow)).toBe('labelEnUS');
  });
});

describe('date rule pair', () => {
  it('asks for an end date when only the start date is chosen, and the reverse', () => {
    expect(incompleteDateRuleControl({ dateRuleStart: 'startDate', dateRuleEnd: null })).toBe('dateRuleEnd');
    expect(incompleteDateRuleControl({ dateRuleStart: undefined, dateRuleEnd: 'endDate' })).toBe('dateRuleStart');
  });

  it('accepts both or neither', () => {
    expect(incompleteDateRuleControl({ dateRuleStart: 'startDate', dateRuleEnd: 'endDate' })).toBeNull();
    expect(incompleteDateRuleControl({ dateRuleStart: null, dateRuleEnd: null })).toBeNull();
  });

  it('rejects identical start and end date keys', () => {
    expect(isDuplicateDateRule({ dateRuleStart: 'startDate', dateRuleEnd: 'startDate' })).toBe(true);
    expect(isDuplicateDateRule({ dateRuleStart: 'startDate', dateRuleEnd: 'endDate' })).toBe(false);
    expect(isDuplicateDateRule({ dateRuleStart: null, dateRuleEnd: null })).toBe(false);
  });
});

describe('field reference pruning', () => {
  const startDateRow: FieldRow = {
    key: 'startDate',
    type: 'date',
    labelEnUS: 'Start',
    labelZhCN: '开始',
    required: true,
  };
  const endDateRow: FieldRow = {
    key: 'endDate',
    type: 'date',
    labelEnUS: 'End',
    labelZhCN: '结束',
    required: true,
  };

  it('prunes removed and renamed keys from listColumns while preserving system columns', () => {
    const result = pruneStaleFieldReferences({
      fields: [{ ...noteRow, key: 'summary' }, startDateRow],
      listColumns: ['requester', 'note', 'startDate', 'removedField'],
      dateRuleStart: 'startDate',
      dateRuleEnd: 'endDate',
    });
    expect(result).toEqual({
      listColumns: ['requester', 'startDate'],
      dateRuleStart: 'startDate',
      dateRuleEnd: null,
    });
  });

  it('clears date rule references when a field is retyped away from date', () => {
    const result = pruneStaleFieldReferences({
      fields: [{ ...startDateRow, type: 'text' }, endDateRow],
      listColumns: ['startDate', 'endDate'],
      dateRuleStart: 'startDate',
      dateRuleEnd: 'endDate',
    });
    expect(result).toEqual({
      listColumns: ['startDate', 'endDate'],
      dateRuleStart: null,
      dateRuleEnd: 'endDate',
    });
  });
});

describe('client validation parity helpers', () => {
  it('enforces MAX_LIST_COLUMNS limit', () => {
    const tenColumns = Array.from({ length: 10 }, (_, index) => `field${index}`);
    expect(isListColumnsTooLong(tenColumns)).toBe(false);
    expect(isListColumnsTooLong([...tenColumns, 'field10'])).toBe(true);
  });

  it('detects reserved field keys', () => {
    expect(isReservedFieldKey('requester')).toBe(true);
    expect(isReservedFieldKey(' status ')).toBe(true);
    expect(isReservedFieldKey('startDate')).toBe(false);
  });

  it('validates number bounds and integer constraints', () => {
    expect(numberBoundsIssue({ min: 10, max: 5, integer: false }, 'min')).toBe('minGreaterThanMax');
    expect(numberBoundsIssue({ min: 10, max: 5, integer: false }, 'max')).toBe('minGreaterThanMax');
    expect(numberBoundsIssue({ min: 1.5, max: 10, integer: true }, 'min')).toBe('minNotInteger');
    expect(numberBoundsIssue({ min: 1, max: 10.5, integer: true }, 'max')).toBe('maxNotInteger');
    expect(numberBoundsIssue({ min: 1.5, max: 10.5, integer: false }, 'min')).toBeNull();
    expect(numberBoundsIssue({ min: 1.5, max: 10.5, integer: false }, 'max')).toBeNull();
    expect(numberBoundsIssue({ min: 1, max: 10, integer: true }, 'min')).toBeNull();
    expect(numberBoundsIssue({ min: 1, max: 10, integer: true }, 'max')).toBeNull();
  });
});

describe('server error target resolution', () => {
  const numberRow: FieldRow = {
    key: 'days',
    type: 'number',
    labelEnUS: 'Days',
    labelZhCN: '天数',
    required: true,
    min: 1,
    max: 10.5,
    integer: true,
  };

  it('targets dateRuleStart when data.field matches dateRuleStart', () => {
    expect(
      resolveDefinitionErrorTarget('DEFINITION_DATE_RULE_INVALID', 'startDate', {
        fields: [noteRow],
        dateRuleStart: 'startDate',
        dateRuleEnd: 'endDate',
      }),
    ).toBe('dateRuleStart');
    expect(
      resolveDefinitionErrorTarget('DEFINITION_DATE_RULE_INVALID', 'endDate', {
        fields: [noteRow],
        dateRuleStart: 'startDate',
        dateRuleEnd: 'endDate',
      }),
    ).toBe('dateRuleEnd');
  });

  it('targets max when only max violates integer or bound rules', () => {
    expect(invalidNumberBoundsControl({ min: 1, max: 10.5, integer: true })).toBe('max');
    expect(invalidNumberBoundsControl({ min: 1, max: null, integer: false })).toBe('max');
    expect(invalidNumberBoundsControl({ min: 1.5, max: 10, integer: true })).toBe('min');
    expect(invalidNumberBoundsControl({ min: 10, max: 5, integer: false })).toBe('min');

    expect(
      resolveDefinitionErrorTarget('DEFINITION_FIELD_BOUNDS_INVALID', 'days', {
        fields: [noteRow, numberRow],
        dateRuleStart: null,
        dateRuleEnd: null,
      }),
    ).toEqual(['fields', 1, 'max']);
  });

  it('targets the last matching row for duplicate field keys', () => {
    expect(
      resolveDefinitionErrorTarget('DEFINITION_FIELD_KEY_DUPLICATE', 'note', {
        fields: [noteRow, { ...noteRow }],
        dateRuleStart: null,
        dateRuleEnd: null,
      }),
    ).toEqual(['fields', 1, 'key']);
  });
});

describe('pending builder actions', () => {
  it('clears the pending state before the success toast is shown', async () => {
    const pending: boolean[] = [];
    const outcome = await runPendingAction(
      (value) => pending.push(value),
      async () => 'saved',
    ).then((result) => ({ result, pendingWhenShown: pending.at(-1) }));
    expect(outcome).toEqual({ result: 'saved', pendingWhenShown: false });
    expect(pending).toEqual([true, false]);
  });

  it('clears the pending state and passes the error to the single error handler', async () => {
    const pending: boolean[] = [];
    const failure = new Error('rejected');
    const outcome = await runPendingAction(
      (value) => pending.push(value),
      async () => {
        throw failure;
      },
    ).then(
      () => 'resolved',
      (error: unknown) => ({ error, pendingWhenHandled: pending.at(-1) }),
    );
    expect(outcome).toEqual({ error: failure, pendingWhenHandled: false });
    expect(pending).toEqual([true, false]);
  });
});
