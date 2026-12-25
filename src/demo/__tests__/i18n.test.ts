import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { i18n as I18n } from 'i18next';
import { ConvexError } from 'convex/values';
import { DEFINITION_ERROR_CODES } from '../../../convex/definitionModel';
import { MEMBERSHIP_ERROR_CODES } from '../../../convex/membershipValidators';
import { REQUEST_ERROR_CODES } from '../../../convex/requestValues';
import { actionErrorData, actionErrorKeys, requestIssueMessage } from '../actionErrors';

let i18n: I18n;

beforeAll(async () => {
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  i18n = (await import('../i18n')).default;
});

describe('membership error messages', () => {
  it.each(['en-US', 'zh-CN'])('translates every public membership error code in %s', (language) => {
    const t = i18n.getFixedT(language);
    for (const code of MEMBERSHIP_ERROR_CODES) {
      const key = `membershipErrors.${code}`;
      expect(i18n.exists(key, { lng: language, fallbackLng: false }), key).toBe(true);
      expect(t(key)).not.toBe(key);
    }
  });

  it('uses different text for each language', () => {
    for (const code of MEMBERSHIP_ERROR_CODES) {
      const key = `membershipErrors.${code}`;
      expect(i18n.getFixedT('zh-CN')(key)).not.toBe(i18n.getFixedT('en-US')(key));
    }
  });
});

function leafKeys(value: unknown, prefix: string): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, entry]) => leafKeys(entry, prefix ? `${prefix}.${key}` : key));
}

function collectDemoSourceFiles(dir: string, rootDir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      files.push(...collectDemoSourceFiles(fullPath, rootDir));
    } else if (/\.tsx?$/.test(entry.name) && resolve(fullPath) !== resolve(rootDir, 'i18n.ts')) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function readDemoSources(demoDir: string): string {
  return collectDemoSourceFiles(demoDir, demoDir)
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findUnusedTranslationKeys(bundle: Record<string, unknown>, source: string): string[] {
  const templatePatterns = [...source.matchAll(/`([A-Za-z0-9_.-]+)\$\{[^}]+\}([A-Za-z0-9_.-]*)`/g)].map(
    ([, prefix, suffix]) => ({
      prefix,
      regex: new RegExp(`^${escapeRegExp(prefix)}[^.]+${escapeRegExp(suffix)}$`),
    }),
  );

  const isUsed = (key: string) => {
    if (source.includes(key)) return true;
    const leaf = key.slice(key.lastIndexOf('.') + 1);
    return templatePatterns.some(({ prefix, regex }) => {
      if (!regex.test(key)) return false;
      return prefix !== 'reviews.' || source.includes(`'${leaf}'`);
    });
  };

  return Object.entries(bundle)
    .flatMap(([namespace, section]) => leafKeys(section, namespace))
    .filter((key) => !isUsed(key));
}

describe('definition builder text', () => {
  it('maps every definition error code to its own message in both languages', () => {
    for (const code of DEFINITION_ERROR_CODES) {
      const key = actionErrorKeys.get(code);
      expect(key, code).toBe(`definitionErrors.${code}`);
      for (const language of ['en-US', 'zh-CN']) {
        expect(
          i18n.exists(`definitionErrors.${code}`, { lng: language, fallbackLng: false }),
          `${language} ${code}`,
        ).toBe(true);
      }
      expect(i18n.getFixedT('zh-CN')(`definitionErrors.${code}`)).not.toBe(
        i18n.getFixedT('en-US')(`definitionErrors.${code}`),
      );
    }
  });

  it('defines the same keys in both languages', () => {
    const english = leafKeys(i18n.getResourceBundle('en-US', 'translation'), '').sort();
    const chinese = leafKeys(i18n.getResourceBundle('zh-CN', 'translation'), '').sort();
    expect(english.length).toBeGreaterThan(0);
    expect(chinese).toEqual(english);
  });

  it('formats version numbers, field options and the system requester column through translations', () => {
    for (const language of ['en-US', 'zh-CN']) {
      const t = i18n.getFixedT(language);
      expect(t('builder.versionLabel', { version: 3 }), language).toContain('3');
      expect(t('builder.fieldOption', { label: 'Days', key: 'days' }), language).toMatch(/Days.*days/);
      for (const key of [
        'builder.systemColumns.requester',
        'builder.versionsTruncated',
        'builder.reviewersTruncated',
        'builder.dateRulePair',
        'builder.labelTooLong',
      ]) {
        expect(i18n.exists(key, { lng: language, fallbackLng: false }), `${language} ${key}`).toBe(true);
      }
    }
    expect(i18n.getFixedT('en-US')('builder.versionLabel', { version: 3 })).toBe('v3');
  });

  it('translates every code registered in actionErrorKeys in both languages', () => {
    for (const [code, key] of actionErrorKeys.entries()) {
      for (const language of ['en-US', 'zh-CN']) {
        expect(i18n.exists(key, { lng: language, fallbackLng: false }), `${language} ${code} -> ${key}`).toBe(true);
      }
      expect(i18n.getFixedT('zh-CN')(key), code).not.toBe(i18n.getFixedT('en-US')(key));
    }
  });
});

describe('request text', () => {
  it('gives every request error code its own message in both languages', () => {
    for (const code of REQUEST_ERROR_CODES) {
      const key = `requestErrors.${code}`;
      for (const language of ['en-US', 'zh-CN']) {
        expect(i18n.exists(key, { lng: language, fallbackLng: false }), `${language} ${code}`).toBe(true);
      }
      expect(i18n.getFixedT('zh-CN')(key)).not.toBe(i18n.getFixedT('en-US')(key));
    }
  });

  it('puts the field label and the configured bounds into the message', () => {
    const t = i18n.getFixedT('en-US');
    const labelOf = (key: string) => (key === 'days' ? 'Days' : key);
    expect(
      requestIssueMessage({ code: 'RECORD_NUMBER_OUT_OF_RANGE', field: 'days', min: 1, max: 366 }, t, labelOf),
    ).toBe('Enter a number from 1 to 366 for Days.');
    expect(requestIssueMessage({ code: 'RECORD_TEXT_TOO_LONG', field: 'days', maxLength: 20 }, t, labelOf)).toContain(
      '20',
    );
    const zh = i18n.getFixedT('zh-CN');
    expect(requestIssueMessage({ code: 'RECORD_DATE_RANGE_INVALID', field: 'days' }, zh, labelOf)).toContain('Days');
  });

  it('names the date filter after the configured fields in both languages', () => {
    for (const key of ['filterTitle', 'filterFrom', 'filterTo', 'clearFilter', 'noMatches']) {
      for (const language of ['en-US', 'zh-CN']) {
        expect(i18n.exists(`requests.${key}`, { lng: language, fallbackLng: false }), `${language} ${key}`).toBe(true);
      }
    }
    expect(i18n.getFixedT('en-US')('requests.filterFrom', { field: 'Start date' })).toBe('Start date on or after');
    expect(i18n.getFixedT('zh-CN')('requests.filterTo', { field: '结束日期' })).toBe('结束日期不晚于');
  });

  it('defines only translation text used across all demo namespaces', () => {
    const demoDir = join(dirname(fileURLToPath(import.meta.url)), '..');
    const source = readDemoSources(demoDir);
    const bundle = i18n.getResourceBundle('en-US', 'translation') as Record<string, unknown>;
    expect(Object.keys(bundle)).toHaveLength(14);
    const unused = findUnusedTranslationKeys(bundle, source);
    expect(unused).toEqual([]);
  });

  it('detects translation keys referenced from nested demo subdirectories', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'demo-i18n-'));
    try {
      mkdirSync(join(tempDir, 'components', 'nested'), { recursive: true });
      mkdirSync(join(tempDir, '__tests__'), { recursive: true });
      writeFileSync(join(tempDir, 'i18n.ts'), "export const ignored = 'app.unused';\n");
      writeFileSync(join(tempDir, '__tests__', 'ignored.test.ts'), "const testOnly = 'app.unused';\n");
      writeFileSync(
        join(tempDir, 'components', 'nested', 'Card.tsx'),
        "export const label = t('app.title') + t(`builder.policies.${preset}.title`);\n",
      );
      const source = readDemoSources(tempDir);
      const bundle = {
        app: { title: 'Title', unused: 'Unused' },
        builder: { policies: { default: { title: 'Default' } } },
      };
      expect(findUnusedTranslationKeys(bundle, source)).toEqual(['app.unused']);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('reads bounds and revisions from a server error', () => {
    expect(
      actionErrorData(new ConvexError({ code: 'RECORD_REVISION_CONFLICT', message: 'x', currentRevision: 4 })),
    ).toMatchObject({ code: 'RECORD_REVISION_CONFLICT', currentRevision: 4 });
    expect(
      actionErrorData(
        new ConvexError({
          code: 'REQUEST_STATE_CONFLICT',
          message: 'x',
          currentState: 'withdrawn',
          currentRevision: 3,
        }),
      ),
    ).toMatchObject({ code: 'REQUEST_STATE_CONFLICT', currentState: 'withdrawn', currentRevision: 3 });
    expect(
      actionErrorData(
        new ConvexError({ code: 'RECORD_NUMBER_OUT_OF_RANGE', message: 'x', field: 'days', min: 1, max: 3 }),
      ),
    ).toMatchObject({ field: 'days', min: 1, max: 3 });
  });
});
