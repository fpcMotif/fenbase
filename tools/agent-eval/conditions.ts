import fs from 'node:fs';
import path from 'node:path';

export type Condition = 'A' | 'B' | 'C';

const REMOVED: Record<Condition, string[]> = {
  A: [],
  B: ['.claude/skills', 'skills-lock.json', 'docs/agents'],
  C: ['.claude/skills', 'skills-lock.json', 'docs/agents', 'GLOSSARY.md', 'docs/adr', 'docs/migration/*.md'],
};

const DROPPED_SECTIONS: Record<Condition, string[]> = {
  A: [],
  B: ['## Agent skills'],
  C: ['## Agent skills', '## Domain docs'],
};

export const INSTRUCTION_PATHS = [
  'AGENTS.md',
  'CLAUDE.md',
  '.claude/skills/',
  'docs/agents/',
  'GLOSSARY.md',
  'docs/adr/',
  'docs/migration/',
];

export function isInstructionFile(file: string) {
  return !file.endsWith('.mmd') && !file.endsWith('/agents/openai.yaml');
}

export function dropSections(markdown: string, headings: string[]) {
  const sections = markdown.split(/^(?=## )/m);
  return sections
    .filter((section) => !headings.some((heading) => section.startsWith(`${heading}\n`)))
    .join('')
    .trimEnd()
    .concat('\n');
}

const DOMAIN_DOCS_SECTION = `
## Domain docs

Read \`GLOSSARY.md\`, relevant ADRs in \`docs/adr/\`, and relevant specs in \`docs/migration/\` before changing domain logic.
`;

const AGENT_SKILLS_SECTION = `
## Agent skills

Project skills live in \`.claude/skills/\` (manifest in \`skills-lock.json\`).
`;

export function applyCondition(root: string, condition: Condition) {
  for (const entry of ['tools/agent-eval', ...REMOVED[condition]]) {
    const matches = entry.includes('*') ? [...new Bun.Glob(entry).scanSync({ cwd: root, dot: true })] : [entry];
    for (const relative of matches) fs.rmSync(path.join(root, relative), { recursive: true, force: true });
  }
  const agents = path.join(root, 'AGENTS.md');
  let content = dropSections(fs.readFileSync(agents, 'utf8'), DROPPED_SECTIONS[condition]);
  if ((condition === 'A' || condition === 'B') && !/^## Domain docs\b/m.test(content)) {
    content = `${content.trimEnd()}\n${DOMAIN_DOCS_SECTION.trimEnd()}\n`;
  }
  if (condition === 'A' && !/^## Agent skills\b/m.test(content)) {
    content = `${content.trimEnd()}\n${AGENT_SKILLS_SECTION.trimEnd()}\n`;
  }
  fs.writeFileSync(agents, content);
}

export function presentInstructionFiles(root: string) {
  const files: string[] = [];
  for (const entry of INSTRUCTION_PATHS) {
    const full = path.join(root, entry);
    if (!fs.existsSync(full)) continue;
    if (fs.statSync(full).isDirectory()) {
      for (const file of new Bun.Glob('**/*').scanSync({ cwd: full, dot: true })) files.push(path.join(entry, file));
    } else files.push(entry);
  }
  return files.filter(isInstructionFile).sort();
}
