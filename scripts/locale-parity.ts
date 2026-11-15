import fs from 'node:fs';
import path from 'node:path';

export function missingChineseKeys(root: string) {
  const missing: Record<string, string[]> = {};
  for (const english of new Bun.Glob('packages/**/src/locale/en-US.json').scanSync(root)) {
    if (english.includes('node_modules')) continue;
    const chinese = english.replace(/en-US\.json$/, 'zh-CN.json');
    const englishKeys = Object.keys(JSON.parse(fs.readFileSync(path.join(root, english), 'utf8')));
    const chineseKeys = fs.existsSync(path.join(root, chinese))
      ? new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(root, chinese), 'utf8'))))
      : new Set<string>();
    const absent = englishKeys.filter((key) => !chineseKeys.has(key)).sort();
    if (absent.length > 0) missing[chinese] = absent;
  }
  return Object.fromEntries(Object.entries(missing).sort(([a], [b]) => a.localeCompare(b)));
}

if (import.meta.main) {
  console.log(JSON.stringify(missingChineseKeys(process.cwd()), null, 2));
}
