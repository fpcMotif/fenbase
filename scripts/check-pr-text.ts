const CJK = /[　-〿぀-ヿ㐀-䶿一-鿿가-힯＀-￯]/;
const REQUIRED_HEADINGS = ['### Motivation', '### Description'];

export function pullRequestTextProblems(title: string, body: string) {
  const problems: string[] = [];
  if (CJK.test(title)) problems.push('PR title must be English only.');
  const prose = body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  if (CJK.test(prose)) problems.push('PR body must be English only (code spans and fences are exempt).');
  for (const heading of REQUIRED_HEADINGS) {
    if (!body.includes(heading))
      problems.push(`PR body must keep the template heading "${heading}" from .github/pull_request_template.md.`);
  }
  return problems;
}

if (import.meta.main) {
  const problems = pullRequestTextProblems(process.env.PR_TITLE ?? '', process.env.PR_BODY ?? '');
  for (const problem of problems) console.error(`[pr-text] ${problem}`);
  process.exitCode = problems.length > 0 ? 1 : 0;
}
