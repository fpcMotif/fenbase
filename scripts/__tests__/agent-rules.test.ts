import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pullRequestTextProblems } from '../check-pr-text';
import {
  DEFAULT_VERBATIM_ALLOWLIST,
  localeParityReport,
  missingChineseKeys,
  type LocaleParityReport,
} from '../locale-parity';

const root = path.resolve(import.meta.dirname, '../..');

function lintSource(source: string, options: { file?: string; rule?: string } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-rules-'));
  try {
    const file = options.file ?? 'handler.tsx';
    const rule = options.rule ?? 'fenbase/no-async-iife';
    const plugin = path.join(root, 'scripts/oxlint-plugin-fenbase.mjs');
    fs.writeFileSync(
      path.join(directory, '.oxlintrc.json'),
      JSON.stringify({ plugins: ['react', 'typescript'], jsPlugins: [plugin], rules: { [rule]: 'error' } }),
    );
    const fullPath = path.join(directory, file);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, source);
    const result = spawnSync(
      path.join(root, 'node_modules/.bin/oxlint'),
      ['--format=json', '-c', '.oxlintrc.json', file],
      { cwd: directory, encoding: 'utf8' },
    );
    const parsed: { diagnostics: { code: string; message: string }[] } = JSON.parse(result.stdout);
    const shortRule = rule.split('/')[1] ?? rule;
    return parsed.diagnostics.filter((diagnostic) => diagnostic.code.includes(shortRule));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

test('flags async IIFEs and names the fix', () => {
  const arrow = lintSource('export const onClick = () => { run((async () => { await save(); })()); };\n');
  const fn = lintSource('export function onClick() { (async function () { await save(); })(); }\n');
  expect(arrow).toHaveLength(1);
  expect(fn).toHaveLength(1);
  expect(arrow[0].message).toContain('named async function');
});

test('allows named async functions called directly', () => {
  expect(
    lintSource('async function save() { await fetch("/"); }\nexport const onClick = () => { save(); };\n'),
  ).toHaveLength(0);
  expect(lintSource('export const onClick = () => { (() => 1)(); };\n')).toHaveLength(0);
});

type LocaleParityBaseline = Pick<
  LocaleParityReport,
  'missingChineseKeys' | 'extraChineseKeys' | 'orphanChineseFiles' | 'emptyChineseValues' | 'verbatimEnglishValues'
>;

function assertRecordRatchet(
  actual: Record<string, string[]>,
  baseline: Record<string, string[]>,
  addedMessage: string,
  fixedMessage: string,
) {
  for (const [file, keys] of Object.entries(actual)) {
    const allowed = new Set(baseline[file] ?? []);
    expect(
      keys.filter((key) => !allowed.has(key)),
      `${file}: ${addedMessage}`,
    ).toEqual([]);
  }
  for (const [file, keys] of Object.entries(baseline)) {
    const still = new Set(actual[file] ?? []);
    expect(
      keys.filter((key) => !still.has(key)),
      `${file}: ${fixedMessage}`,
    ).toEqual([]);
  }
}

test('locale parity reports nested leaves, server locales, reverse drift, orphans, and value gaps', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'locale-parity-'));
  try {
    const clientLocale = path.join(directory, 'packages/plugins/@nocobase/plugin-demo/src/locale');
    const serverLocale = path.join(directory, 'packages/plugins/@nocobase/plugin-demo/src/server/locale');
    const cliLocale = path.join(directory, 'packages/core/cli/src/locale');
    const rootLocale = path.join(directory, 'locales');
    const orphanLocale = path.join(directory, 'packages/plugins/@nocobase/plugin-orphan/src/server/locale');
    const ignoredFixture = path.join(directory, 'packages/plugins/@nocobase/plugin-demo/fixtures/locale');
    const ignoredDist = path.join(directory, 'packages/plugins/@nocobase/plugin-demo/dist/locale');

    for (const dir of [clientLocale, serverLocale, cliLocale, rootLocale, orphanLocale, ignoredFixture, ignoredDist]) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(
      path.join(clientLocale, 'en-US.json'),
      JSON.stringify({
        Save: 'Save',
        Delete: 'Delete',
        EmptyKey: 'Empty value',
        Untranslated: 'Cannot delete active item',
        Technical: 'API Key',
        UrlSample: 'https://www.example.com',
        Translated: 'Hello {{name}}',
      }),
    );
    fs.writeFileSync(
      path.join(clientLocale, 'zh-CN.json'),
      JSON.stringify({
        Save: '保存',
        EmptyKey: '   ',
        Untranslated: 'Cannot delete active item',
        Technical: 'API Key',
        UrlSample: 'https://www.example.com',
        Translated: '你好 {{name}}',
        ExtraOnlyInZh: '仅中文键',
      }),
    );

    fs.writeFileSync(path.join(serverLocale, 'en-US.json'), JSON.stringify({ 'Server error': 'Server error' }));
    fs.writeFileSync(path.join(serverLocale, 'zh-CN.json'), JSON.stringify({}));

    fs.writeFileSync(
      path.join(cliLocale, 'en-US.json'),
      JSON.stringify({ commands: { init: { title: 'Init app', nestedMissing: 'Missing leaf' } } }),
    );
    fs.writeFileSync(
      path.join(cliLocale, 'zh-CN.json'),
      JSON.stringify({ commands: { init: { title: '初始化应用', nestedExtra: '多余叶子' } } }),
    );

    fs.writeFileSync(
      path.join(rootLocale, 'en-US.json'),
      JSON.stringify({ '@nocobase/client': { 'Root nested': 'Root nested' } }),
    );
    fs.writeFileSync(path.join(rootLocale, 'zh-CN.json'), JSON.stringify({ '@nocobase/client': {} }));

    fs.writeFileSync(path.join(orphanLocale, 'zh-CN.json'), JSON.stringify({ OnlyZh: '仅中文' }));
    fs.writeFileSync(path.join(ignoredFixture, 'en-US.json'), JSON.stringify({ Ignored: 'Ignored' }));
    fs.writeFileSync(path.join(ignoredDist, 'en-US.json'), JSON.stringify({ Built: 'Built' }));

    expect(missingChineseKeys(directory)).toEqual({
      'locales/zh-CN.json': ['@nocobase/client.Root nested'],
      'packages/core/cli/src/locale/zh-CN.json': ['commands.init.nestedMissing'],
      'packages/plugins/@nocobase/plugin-demo/src/locale/zh-CN.json': ['Delete'],
      'packages/plugins/@nocobase/plugin-demo/src/server/locale/zh-CN.json': ['Server error'],
    });

    const report = localeParityReport(directory);
    expect(report.englishFileCount).toBe(4);
    expect(report.chineseFileCount).toBe(5);
    expect(report.extraChineseKeys).toEqual({
      'packages/core/cli/src/locale/zh-CN.json': ['commands.init.nestedExtra'],
      'packages/plugins/@nocobase/plugin-demo/src/locale/zh-CN.json': ['ExtraOnlyInZh'],
    });
    expect(report.orphanChineseFiles).toEqual([
      'packages/plugins/@nocobase/plugin-orphan/src/server/locale/zh-CN.json',
    ]);
    expect(report.emptyChineseValues).toEqual({
      'packages/plugins/@nocobase/plugin-demo/src/locale/zh-CN.json': ['EmptyKey'],
    });
    expect(report.verbatimEnglishValues).toEqual({
      'packages/plugins/@nocobase/plugin-demo/src/locale/zh-CN.json': ['Untranslated'],
    });

    // Custom allowlist excludes configured terms from verbatim English checks
    const customAllowlist = new Set([...DEFAULT_VERBATIM_ALLOWLIST, 'Cannot delete active item']);
    expect(localeParityReport(directory, { verbatimAllowlist: customAllowlist }).verbatimEnglishValues).toEqual({});
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('workspace locale parity stays within the recorded ratchet baseline', () => {
  const baseline: LocaleParityBaseline = JSON.parse(
    fs.readFileSync(path.join(root, 'scripts/locale-parity-baseline.json'), 'utf8'),
  );
  const report = localeParityReport(root);

  expect(report.englishFileCount).toBeGreaterThanOrEqual(133);
  expect(report.chineseFileCount).toBeGreaterThanOrEqual(136);

  assertRecordRatchet(
    report.missingChineseKeys,
    baseline.missingChineseKeys,
    'add these keys to zh-CN.json',
    'now translated, remove from scripts/locale-parity-baseline.json (missingChineseKeys)',
  );
  assertRecordRatchet(
    report.extraChineseKeys,
    baseline.extraChineseKeys,
    'add these keys to en-US.json or remove stale keys from zh-CN.json',
    'reverse drift resolved, remove from scripts/locale-parity-baseline.json (extraChineseKeys)',
  );
  assertRecordRatchet(
    report.emptyChineseValues,
    baseline.emptyChineseValues,
    'translate empty zh-CN.json values',
    'empty value fixed, remove from scripts/locale-parity-baseline.json (emptyChineseValues)',
  );
  assertRecordRatchet(
    report.verbatimEnglishValues,
    baseline.verbatimEnglishValues,
    'translate verbatim English zh-CN.json values (or allowlist intentional technical terms)',
    'verbatim English translated, remove from scripts/locale-parity-baseline.json (verbatimEnglishValues)',
  );

  const allowedOrphans = new Set(baseline.orphanChineseFiles);
  expect(
    report.orphanChineseFiles.filter((file) => !allowedOrphans.has(file)),
    'add matching en-US.json for new orphan zh-CN.json files',
  ).toEqual([]);
  const currentOrphans = new Set(report.orphanChineseFiles);
  expect(
    baseline.orphanChineseFiles.filter((file) => !currentOrphans.has(file)),
    'orphan zh-CN.json resolved, remove from scripts/locale-parity-baseline.json (orphanChineseFiles)',
  ).toEqual([]);
});

test('tests live in __tests__ (or e2e folders) so the runners collect them', () => {
  const files = spawnSync('git', ['ls-files', '-z', '--', 'packages', 'convex', 'src', 'scripts'], {
    cwd: root,
    encoding: 'utf8',
  })
    .stdout.split('\0')
    .filter((file) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file))
    .filter((file) => !/\/(__tests__|__e2e__|e2e)\//.test(file));
  expect(files, 'move new tests into a sibling __tests__ directory; drop moved ones from this list').toEqual([
    'packages/core/client-v2/src/flow/admin-shell/admin-layout/AdminLayoutEntryGuard.test.tsx',
    'packages/core/client-v2/src/flow/admin-shell/admin-layout/resolveAdminRouteRuntimeTarget.test.ts',
    'packages/example/tests/example.test.ts',
    'packages/plugins/@nocobase/plugin-action-bulk-update/src/validateAssignedValues.test.ts',
    'packages/plugins/@nocobase/plugin-flow-engine/src/server/flow-surfaces/reaction/field-value.test.ts',
  ]);
});

test('PR text must be English and keep the template headings', () => {
  const body = '### Motivation\nFix it.\n\n### Description\nUses `中文` in code only.\n';
  expect(pullRequestTextProblems('fix(client): stop crash', body)).toEqual([]);
  expect(pullRequestTextProblems('fix: 修复', body)).toContain('PR title must be English only.');
  expect(pullRequestTextProblems('fix: x', `${body}\n修复了问题`)).toHaveLength(1);
  expect(pullRequestTextProblems('fix: x', 'no template')).toHaveLength(2);
});

test('flags loading buttons outside ConfigProvider theme={withoutMotion} and passes all demo TSX files', () => {
  const bad = lintSource(
    'import { Button } from "antd";\nexport function Save({ busy }: { busy: boolean }) { return <Button loading={busy}>Save</Button>; }\n',
    { rule: 'fenbase/loading-button-without-motion' },
  );
  expect(bad).toHaveLength(1);
  expect(bad[0].message).toContain('withoutMotion');

  const good = lintSource(
    'import { Button, ConfigProvider } from "antd";\nexport function Save({ busy }: { busy: boolean }) { return <ConfigProvider theme={withoutMotion}><Button loading={busy}>Save</Button></ConfigProvider>; }\n',
    { rule: 'fenbase/loading-button-without-motion' },
  );
  expect(good).toHaveLength(0);

  const demoFiles = [...new Bun.Glob('src/demo/**/*.tsx').scanSync(root)].sort();
  const result = spawnSync(
    path.join(root, 'node_modules/.bin/oxlint'),
    ['--format=json', '-c', '.oxlintrc.policy.json', '--disable-nested-config', ...demoFiles],
    { cwd: root, encoding: 'utf8' },
  );
  const parsed: { diagnostics: { code: string; filename: string }[] } = JSON.parse(result.stdout);
  expect(parsed.diagnostics.filter((d) => d.code.includes('loading-button-without-motion'))).toEqual([]);
});

test('flags raw or Sequelize column types in migrations and passes tracked migrations', () => {
  const badString = lintSource(
    'export async function up(qi: any) { await qi.addColumn("users", "bio", { type: "TEXT" }); }\n',
    { file: 'm.ts', rule: 'fenbase/migration-datatypes' },
  );
  const badSequelize = lintSource(
    'export async function up(qi: any) { await qi.changeColumn("users", "bio", Sequelize.TEXT); }\n',
    { file: 'm.ts', rule: 'fenbase/migration-datatypes' },
  );
  expect(badString).toHaveLength(1);
  expect(badSequelize).toHaveLength(1);

  const good = lintSource(
    'import { DataTypes } from "@nocobase/database";\nexport async function up(qi: any) { await qi.addColumn("users", "bio", { type: DataTypes.TEXT }); }\n',
    { file: 'm.ts', rule: 'fenbase/migration-datatypes' },
  );
  expect(good).toHaveLength(0);

  const migrationFiles = [...new Bun.Glob('packages/**/src/server/migrations/*.{ts,js}').scanSync(root)].sort();
  expect(migrationFiles.length).toBeGreaterThan(0);
  const result = spawnSync(
    path.join(root, 'node_modules/.bin/oxlint'),
    ['--format=json', '-c', '.oxlintrc.policy.json', '--disable-nested-config', ...migrationFiles],
    { cwd: root, encoding: 'utf8' },
  );
  const parsed: { diagnostics: { code: string; filename: string }[] } = JSON.parse(result.stdout);
  expect(parsed.diagnostics.filter((d) => d.code.includes('migration-datatypes'))).toEqual([]);
});

test('flags runtime @formily/* imports in workflow client-v2 while allowing type-only imports', () => {
  const bad = lintSource('import { Schema } from "@formily/react";\nexport const x = Schema;\n', {
    file: 'example.ts',
    rule: 'fenbase/no-value-formily-import',
  });
  expect(bad).toHaveLength(1);

  const good = lintSource('import type { ISchema } from "@formily/react";\nexport type S = ISchema;\n', {
    file: 'example.ts',
    rule: 'fenbase/no-value-formily-import',
  });
  expect(good).toHaveLength(0);

  const wfFiles = [
    ...new Bun.Glob('packages/plugins/@nocobase/plugin-workflow/src/client-v2/**/*.{ts,tsx,mts,cts}').scanSync(root),
  ].sort();
  expect(wfFiles.length).toBeGreaterThan(0);
  const result = spawnSync(
    path.join(root, 'node_modules/.bin/oxlint'),
    ['--format=json', '-c', '.oxlintrc.policy.json', '--disable-nested-config', ...wfFiles],
    { cwd: root, encoding: 'utf8' },
  );
  const parsed: { diagnostics: { code: string; filename: string }[] } = JSON.parse(result.stdout);
  expect(parsed.diagnostics.filter((d) => d.code.includes('no-value-formily-import'))).toEqual([]);
});

test('ADR-0001 default modern client prefix and dist dir stay synchronized', () => {
  const gatewayUtils = fs.readFileSync(path.join(root, 'packages/core/server/src/gateway/utils.ts'), 'utf8');
  const cliUtil = fs.readFileSync(path.join(root, 'packages/core/cli-v1/src/util.js'), 'utf8');
  const rsbuild = fs.readFileSync(path.join(root, 'packages/core/app/client-v2/rsbuild.config.ts'), 'utf8');
  const envProxy = fs.readFileSync(path.join(root, 'packages/core/cli/src/lib/env-proxy.ts'), 'utf8');
  const nginxTpl = fs.readFileSync(path.join(root, 'packages/core/cli-v1/nocobase.conf.tpl'), 'utf8');

  const gatewayVal = gatewayUtils.match(/export const MODERN_CLIENT_DIST_DIR = '([^']+)'/)?.[1];
  const cliVal = cliUtil.match(/const DEFAULT_MODERN_CLIENT_PREFIX = '([^']+)'/)?.[1];
  const rsbuildVal = rsbuild.match(/const MODERN_CLIENT_DIST_DIR = '([^']+)'/)?.[1];
  const proxyVal = envProxy.match(/const DEFAULT_MODERN_CLIENT_PREFIX = '([^']+)'/)?.[1];

  expect(gatewayVal).toBe('v');
  expect(cliVal).toBe(gatewayVal);
  expect(rsbuildVal).toBe(gatewayVal);
  expect(proxyVal).toBe(gatewayVal);
  expect(nginxTpl).toContain(`dist/client/${gatewayVal}/assets/`);
});

test('plugins follow packages/plugins/@nocobase/plugin-<name> layout without git submodules', () => {
  const pluginsDir = path.join(root, 'packages/plugins/@nocobase');
  for (const entry of fs.readdirSync(pluginsDir)) {
    const dir = path.join(pluginsDir, entry);
    if (!fs.statSync(dir).isDirectory()) continue;
    expect(entry.startsWith('plugin-'), entry).toBe(true);
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    expect(pkg.name).toBe(`@nocobase/${entry}`);
    expect(fs.existsSync(path.join(dir, 'src')), `${entry}/src`).toBe(true);
  }

  for (const pkgJson of new Bun.Glob('packages/**/package.json').scanSync(root)) {
    if (pkgJson.includes('node_modules') || pkgJson.includes('templates/')) continue;
    const pkg = JSON.parse(fs.readFileSync(path.join(root, pkgJson), 'utf8'));
    if (typeof pkg.name === 'string' && pkg.name.startsWith('@nocobase/plugin-')) {
      expect(pkgJson.startsWith('packages/plugins/@nocobase/plugin-'), pkgJson).toBe(true);
    }
  }

  expect(fs.existsSync(path.join(root, '.gitmodules'))).toBe(false);
  const gitlinks = spawnSync('git', ['ls-files', '-s', '--', 'packages'], { cwd: root, encoding: 'utf8' })
    .stdout.split('\n')
    .filter((line) => line.startsWith('160000 '));
  expect(gitlinks).toEqual([]);
});

test('Ant Design stays pinned to v5, CLAUDE.md stays a bridge, and Oxc versions stay aligned', () => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const docsPkg = JSON.parse(fs.readFileSync(path.join(root, 'docs/package.json'), 'utf8'));
  const tplPkg = JSON.parse(
    fs.readFileSync(path.join(root, 'packages/core/create-nocobase-app/templates/app/package.json'), 'utf8'),
  );

  expect(rootPkg.resolutions.antd).toMatch(/^5\./);
  expect(docsPkg.devDependencies.oxlint).toBe(rootPkg.devDependencies.oxlint);
  expect(docsPkg.devDependencies.oxfmt).toBe(rootPkg.devDependencies.oxfmt);
  expect(tplPkg.devDependencies.oxlint).toBe(rootPkg.devDependencies.oxlint);
  expect(tplPkg.devDependencies.oxfmt).toBe(rootPkg.devDependencies.oxfmt);

  const claudeMd = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');
  expect(claudeMd.startsWith('@AGENTS.md')).toBe(true);
  expect(claudeMd).not.toMatch(/^##\s/m);
  expect(claudeMd).not.toMatch(/^-\s/m);

  const printConfig = spawnSync(
    path.join(root, 'node_modules/.bin/oxlint'),
    ['--print-config', '-c', '.oxlintrc.policy.json'],
    { cwd: root, encoding: 'utf8' },
  );
  expect(printConfig.status).toBe(0);
});

test('new client-v2 tests do not import @nocobase/client outside the recorded baseline', () => {
  const baseline = [
    'packages/core/client-v2/src/flow/admin-shell/admin-layout/__tests__/AdminLayoutMenuModels.test.ts',
    'packages/core/client-v2/src/flow/models/blocks/filter-form/__tests__/FilterFormBlockModel.cleanup.test.ts',
    'packages/core/client-v2/src/flow/models/blocks/table/__tests__/TableBlockModel.dragSort.test.ts',
    'packages/core/client-v2/src/flow/models/blocks/table/__tests__/TableBlockModel.mobileSettingsButtons.test.tsx',
    'packages/core/client-v2/src/flow/models/blocks/table/__tests__/TableBlockModel.rowClick.test.ts',
    'packages/core/client-v2/src/flow/models/blocks/table/__tests__/TableBlockModel.rowSelection.test.tsx',
    'packages/core/client-v2/src/flow/models/blocks/table/__tests__/TableSelectModel.test.ts',
  ];
  const matches = new Set<string>();
  for (const file of new Bun.Glob('packages/**/client-v2/**/__tests__/**/*.{ts,tsx,js,jsx,mts,cts}').scanSync(root)) {
    const content = fs.readFileSync(path.join(root, file), 'utf8');
    if (/@nocobase\/client(?:\/|['"])/.test(content)) matches.add(file);
  }
  expect([...matches].sort()).toEqual(baseline);
});
