import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');

const IGNORED_DIRS = new Set(['.git', '.turbo', 'coverage', 'dist', 'es', 'lib', 'node_modules', 'storage']);

const BUILD_CONFIG_BASENAMES = new Set([
  '.dumirc.js',
  '.dumirc.ts',
  '.umirc.js',
  '.umirc.ts',
  'rsbuild.config.js',
  'rsbuild.config.ts',
  'vite.config.js',
  'vite.config.ts',
]);

const SOURCE_EXTENSIONS = new Set(['.cjs', '.js', '.jsx', '.mjs', '.ts', '.tsx']);
const TEST_FILE_PATTERN = /\.(test|spec)\.[cm]?[jt]sx?$/;
const TEST_DIR_SEGMENT_PATTERN = /(^|\/)(__tests__|__e2e__|e2e|fixtures|test|tests)(\/|$)/;

const ZOOM_LOCK_PATTERNS = [
  { name: 'user-scalable=no|0', regex: /\buser-scalable\s*=\s*(?:no|0)\b/i },
  { name: 'maximum-scale=1', regex: /\bmaximum-scale\s*=\s*(?:0(?:\.\d+)?|1(?:\.0+)?)(?![0-9.])/i },
  { name: 'minimum-scale=1', regex: /\bminimum-scale\s*=\s*1(?:\.0+)?(?![0-9.])/i },
];

const HTML_OPEN_TAG_PATTERN = /<html\b([^>]*)>/gi;
const HTML_LANG_ATTR_PATTERN = /\blang\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/i;

export interface GuardViolation {
  file: string;
  rule: string;
  detail: string;
}

function collectFiles(baseDir: string, currentDir = baseDir, results: string[] = []): string[] {
  if (!fs.existsSync(currentDir)) {
    return results;
  }

  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      collectFiles(baseDir, path.join(currentDir, entry.name), results);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const fullPath = path.join(currentDir, entry.name);
    const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');
    results.push(relPath);
  }

  return results;
}

function isScannedHtmlFile(relPath: string): boolean {
  if (!relPath.endsWith('.html')) {
    return false;
  }
  if (TEST_DIR_SEGMENT_PATTERN.test(relPath)) {
    return false;
  }
  return relPath === 'index.html' || relPath.startsWith('packages/');
}

function isScannedBuildConfig(relPath: string): boolean {
  const baseName = path.basename(relPath);
  if (!BUILD_CONFIG_BASENAMES.has(baseName)) {
    return false;
  }
  return !TEST_DIR_SEGMENT_PATTERN.test(relPath);
}

function isScannedClientSource(relPath: string): boolean {
  if (!SOURCE_EXTENSIONS.has(path.extname(relPath))) {
    return false;
  }
  if (TEST_FILE_PATTERN.test(relPath) || TEST_DIR_SEGMENT_PATTERN.test(relPath)) {
    return false;
  }
  return relPath.startsWith('packages/') || relPath.startsWith('src/');
}

export function scanViewportAndHtmlLang(targetRoot: string): GuardViolation[] {
  const violations: GuardViolation[] = [];
  const candidateFiles = collectFiles(targetRoot).sort();

  for (const relPath of candidateFiles) {
    const checkHtml = isScannedHtmlFile(relPath);
    const checkBuildConfig = isScannedBuildConfig(relPath);
    const checkSource = isScannedClientSource(relPath);

    if (!checkHtml && !checkBuildConfig && !checkSource) {
      continue;
    }

    const content = fs.readFileSync(path.join(targetRoot, relPath), 'utf8');

    for (const { name, regex } of ZOOM_LOCK_PATTERNS) {
      const match = content.match(regex);
      if (match) {
        violations.push({
          file: relPath,
          rule: 'no-viewport-zoom-lock',
          detail: `found ${name} (${match[0]})`,
        });
      }
    }

    if (checkHtml) {
      HTML_OPEN_TAG_PATTERN.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = HTML_OPEN_TAG_PATTERN.exec(content)) !== null) {
        const attrs = match[1] ?? '';
        const langMatch = attrs.match(HTML_LANG_ATTR_PATTERN);
        const langValue = (langMatch?.[1] ?? langMatch?.[2] ?? langMatch?.[3] ?? '').trim();
        if (!langValue) {
          violations.push({
            file: relPath,
            rule: 'html-has-lang',
            detail: `root <html> tag is missing a non-empty lang attribute (${match[0]})`,
          });
        }
      }
    }
  }

  return violations;
}

function withTempWorkspace(files: Record<string, string>, fn: (dir: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viewport-html-lang-guard-'));
  try {
    for (const [relPath, content] of Object.entries(files)) {
      const fullPath = path.join(dir, relPath);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, content, 'utf8');
    }
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('flags zoom-locking viewport directives and bare <html> tags in fixtures', () => {
  withTempWorkspace(
    {
      'packages/core/app/client/index.html':
        '<!DOCTYPE html>\n<html>\n<head><meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=no" /></head>\n</html>\n',
      'packages/core/app/client/.umirc.ts':
        "export default { metas: [{ name: 'viewport', content: 'width=device-width, maximum-scale=1' }] };\n",
      'packages/core/client/src/hooks/useViewport.ts':
        "export const content = 'width=device-width, initial-scale=1, user-scalable=0';\n",
    },
    (dir) => {
      const violations = scanViewportAndHtmlLang(dir);
      expect(violations).toEqual([
        {
          file: 'packages/core/app/client/.umirc.ts',
          rule: 'no-viewport-zoom-lock',
          detail: 'found maximum-scale=1 (maximum-scale=1)',
        },
        {
          file: 'packages/core/app/client/index.html',
          rule: 'no-viewport-zoom-lock',
          detail: 'found user-scalable=no|0 (user-scalable=no)',
        },
        {
          file: 'packages/core/app/client/index.html',
          rule: 'html-has-lang',
          detail: 'root <html> tag is missing a non-empty lang attribute (<html>)',
        },
        {
          file: 'packages/core/client/src/hooks/useViewport.ts',
          rule: 'no-viewport-zoom-lock',
          detail: 'found user-scalable=no|0 (user-scalable=0)',
        },
      ]);
    },
  );
});

test('allows zoom-safe viewport configs and root HTML shells with valid lang attributes', () => {
  withTempWorkspace(
    {
      'packages/core/app/client/index.html':
        '<!DOCTYPE html>\n<html lang="en">\n<head><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>\n</html>\n',
      'packages/plugins/@nocobase/plugin-mobile/.dumirc.ts':
        "export default { metas: [{ name: 'viewport', content: 'width=device-width, initial-scale=1.0, viewport-fit=cover' }] };\n",
      'packages/core/client/src/hooks/useViewport.ts':
        "export const DEFAULT_VIEWPORT_CONTENT = 'width=device-width, initial-scale=1.0';\n",
    },
    (dir) => {
      expect(scanViewportAndHtmlLang(dir)).toEqual([]);
    },
  );
});

test('workspace HTML shells, build configs, and client source files pass viewport and HTML lang guards', () => {
  expect(scanViewportAndHtmlLang(root)).toEqual([]);
});
