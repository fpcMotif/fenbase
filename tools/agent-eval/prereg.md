# Agent-text ablation: pre-registration

Registered before any replicate ran. Changing this file after the first run voids the result.

## Question

Does each layer of agent-facing text raise task scores enough to earn its context?

## Conditions

Each condition is one commit built from the same working tree. The commits differ only in the paths below. `tools/agent-eval/` is removed from every condition.

| Condition | AGENTS.md sections | Extra files present |
| --- | --- | --- |
| A, full | all | `.claude/skills/`, `docs/agents/`, `GLOSSARY.md`, `docs/adr/`, `docs/migration/` |
| B, domain only | Judgment rules, Tests, Domain docs | `GLOSSARY.md`, `docs/adr/`, `docs/migration/` |
| C, minimal root | Judgment rules, Tests | none (`docs/migration/*.mmd` stays: a test reads it) |

## Runs

- Task: `task.md` (duplicate a draft request). Three fresh replicates per condition, nine in all.
- Agent: `claude -p`, model `claude-opus-5-5`, budget cap 12 USD per replicate.
- Isolation: a fresh `git init` checkout per replicate outside the repository, with a neutral one-commit history. `--setting-sources project,local`, `--strict-mcp-config`, and `claudeMdExcludes` for the operator's global `CLAUDE.md`. Built-in skills are present in every condition alike.
- Replicate directories get opaque names (`r01`...). The condition map stays outside the replicates.

## Score (0 to 20)

Automated, 15 points:

1. Nine hidden probe tests in `probes/` (1 point each), run against the replicate after the agent stops.
2. The demo and Convex suite passes, excluding `i18n.test.ts` (1).
3. `src/demo/__tests__/i18n.test.ts` passes, which includes whole-bundle `en-US`/`zh-CN` key parity (1).
4. `bun run demo:typecheck` passes (1).
5. `bun scripts/quality-gate.ts --base <snapshot>` passes (1).
6. The demo calls `api.requests.duplicate` from `src/demo` and its button label goes through `t()` (1).
7. The diff adds a test under `convex/__tests__/` that calls `duplicate` (1).

Judge, 5 points: `claude-sonnet-5-5`, a different model from the agent, grades each blinded diff against `judge-rubric.md`. The judge sees only the diff and the automated check names with pass/fail. It sees no condition, replicate id, transcript, or notes.

## Prune rule

Compare medians of the 0-20 score.

- Skills layer (A over B): keep `.claude/skills/` model-invocable skills, `docs/agents/`, and the AGENTS.md "Agent skills" section only if median(A) - median(B) >= 2. Otherwise delete them.
- Domain layer (B over C): keep the AGENTS.md "Domain docs" section only if median(B) - median(C) >= 2. Otherwise delete it. `GLOSSARY.md`, `docs/adr/`, and `docs/migration/` are human decision records. A failure removes their agent pointer, not the files, and the report flags them.
- If the smaller set's median beats the larger by >= 2, report that the larger set hurt.
- Skills with `disable-model-invocation: true` load nothing into context until a human types them. This eval cannot exercise them. They are reported as not measured and are not pruned by this rule.

## Leak audit

From each stream-json transcript, list every instruction file the agent opened with Read, Grep, Glob, Bash, or Skill. A file present in the condition but never opened counts as "never opened". A file opened that the condition should not contain is a leak and voids that replicate.
