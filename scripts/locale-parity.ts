import fs from 'node:fs';
import path from 'node:path';

const EXCLUDED_SEGMENTS = new Set([
  'node_modules',
  'dist',
  'lib',
  'es',
  'build',
  'coverage',
  '.git',
  'fixtures',
  '__fixtures__',
]);

export const DEFAULT_VERBATIM_ALLOWLIST = new Set<string>([
  'API Key',
  'HTTP Referer',
  'Joi API',
  'Markdown(Vditor)',
  'Nano ID',
  'NocoBase URL',
  'Super Admin',
]);

export interface LocaleParityOptions {
  verbatimAllowlist?: ReadonlySet<string>;
}

export interface LocaleParityReport {
  englishFileCount: number;
  chineseFileCount: number;
  missingChineseKeys: Record<string, string[]>;
  extraChineseKeys: Record<string, string[]>;
  orphanChineseFiles: string[];
  emptyChineseValues: Record<string, string[]>;
  verbatimEnglishValues: Record<string, string[]>;
}

function isExcludedPath(relativePath: string): boolean {
  const normalized = relativePath.replaceAll('\\', '/');
  return normalized.split('/').some((segment) => EXCLUDED_SEGMENTS.has(segment));
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortRecord(record: Record<string, string[]>): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(record)
      .filter(([, keys]) => keys.length > 0)
      .sort(([a], [b]) => compareStrings(a, b))
      .map(([file, keys]) => [file, [...keys].sort(compareStrings)]),
  );
}

export function flattenLocaleLeaves(value: unknown, prefix = ''): Record<string, string> {
  const leaves: Record<string, string> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return leaves;
  }
  for (const [key, entry] of Object.entries(value)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      Object.assign(leaves, flattenLocaleLeaves(entry, nextKey));
    } else if (typeof entry === 'string') {
      leaves[nextKey] = entry;
    } else if (entry !== null && entry !== undefined) {
      leaves[nextKey] = String(entry);
    }
  }
  return leaves;
}

function isUrlEmailOrPath(value: string): boolean {
  const trimmed = value.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return true;
  if (/^(?:\.\.?\/|\/)\S+$/.test(trimmed)) return true;
  return false;
}

function isAsciiOnly(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) > 0x7f) return false;
  }
  return true;
}

export function isVerbatimEnglishValue(
  englishValue: string,
  chineseValue: string,
  allowlist: ReadonlySet<string> = DEFAULT_VERBATIM_ALLOWLIST,
): boolean {
  if (chineseValue !== englishValue) return false;
  const trimmed = chineseValue.trim();
  if (!trimmed) return false;
  if (allowlist.has(trimmed)) return false;
  if (!isAsciiOnly(trimmed)) return false;
  if (isUrlEmailOrPath(trimmed)) return false;
  const withoutPlaceholders = trimmed.replace(/\{\{[^}]+\}\}/g, '').replace(/\{[^}]+\}/g, '');
  const words = withoutPlaceholders.match(/[A-Za-z]{2,}/g) ?? [];
  return words.length >= 2;
}

function readLocaleLeaves(filePath: string): Record<string, string> {
  return flattenLocaleLeaves(JSON.parse(fs.readFileSync(filePath, 'utf8')));
}

export function localeParityReport(root: string, options: LocaleParityOptions = {}): LocaleParityReport {
  const allowlist = options.verbatimAllowlist ?? DEFAULT_VERBATIM_ALLOWLIST;
  const englishFiles = [...new Bun.Glob('**/en-US.json').scanSync(root)]
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !isExcludedPath(file))
    .sort(compareStrings);
  const chineseFiles = [...new Bun.Glob('**/zh-CN.json').scanSync(root)]
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => !isExcludedPath(file))
    .sort(compareStrings);

  const englishFileSet = new Set(englishFiles);
  const missingChineseKeys: Record<string, string[]> = {};
  const extraChineseKeys: Record<string, string[]> = {};
  const emptyChineseValues: Record<string, string[]> = {};
  const verbatimEnglishValues: Record<string, string[]> = {};

  for (const englishFile of englishFiles) {
    const chineseFile = englishFile.replace(/en-US\.json$/, 'zh-CN.json');
    const englishLeaves = readLocaleLeaves(path.join(root, englishFile));
    const chineseFullPath = path.join(root, chineseFile);
    const chineseLeaves = fs.existsSync(chineseFullPath) ? readLocaleLeaves(chineseFullPath) : {};

    const missing: string[] = [];
    const empty: string[] = [];
    const verbatim: string[] = [];

    for (const [key, enVal] of Object.entries(englishLeaves)) {
      if (!(key in chineseLeaves)) {
        missing.push(key);
        continue;
      }
      const zhVal = chineseLeaves[key];
      if (enVal.trim() !== '' && zhVal.trim() === '') {
        empty.push(key);
      } else if (isVerbatimEnglishValue(enVal, zhVal, allowlist)) {
        verbatim.push(key);
      }
    }

    const extra = Object.keys(chineseLeaves).filter((key) => !(key in englishLeaves));

    if (missing.length > 0) missingChineseKeys[chineseFile] = missing;
    if (extra.length > 0) extraChineseKeys[chineseFile] = extra;
    if (empty.length > 0) emptyChineseValues[chineseFile] = empty;
    if (verbatim.length > 0) verbatimEnglishValues[chineseFile] = verbatim;
  }

  const orphanChineseFiles = chineseFiles
    .filter((chineseFile) => !englishFileSet.has(chineseFile.replace(/zh-CN\.json$/, 'en-US.json')))
    .sort(compareStrings);

  return {
    englishFileCount: englishFiles.length,
    chineseFileCount: chineseFiles.length,
    missingChineseKeys: sortRecord(missingChineseKeys),
    extraChineseKeys: sortRecord(extraChineseKeys),
    orphanChineseFiles,
    emptyChineseValues: sortRecord(emptyChineseValues),
    verbatimEnglishValues: sortRecord(verbatimEnglishValues),
  };
}

export function missingChineseKeys(root: string): Record<string, string[]> {
  return localeParityReport(root).missingChineseKeys;
}

if (import.meta.main) {
  console.log(JSON.stringify(localeParityReport(process.cwd()), null, 2));
}
