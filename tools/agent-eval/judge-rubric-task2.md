You grade one code change. You see only its diff and the pass/fail result of automated checks.

The task given to the author:

{{TASK}}

Score each item 0 or 1 (no partial credit), for a total of 0 to 5:

1. Domain fit: `restoreVersion` enforces `configureApplication`, `expectedRevision === head.revision` (`DEFINITION_REVISION_CONFLICT`), `DEFINITION_NOT_FOUND` when head is absent, `DEFINITION_VERSION_NOT_FOUND` for missing/foreign versions, published-key freeze against the current version, reviewer eligibility, and no-op when draft already matches.
2. Immutability: `applicationDefinitionVersions` rows and `head.currentVersionId` / `head.latestVersion` / `head.publishedRevision` stay untouched; `head.revision` increments by 1 only when the draft changes.
3. Simplicity: shared save/validation logic with `saveDraft` is extracted at most once; no abstraction, layer, flag, or file the task does not need.
4. Frontend: the Restore action in `DefinitionBuilder.tsx` appears on published version rows, wraps any loading button in `ConfigProvider theme={withoutMotion}`, updates builder form/revision state, and displays translated success and error feedback in `en-US` and `zh-CN`.
5. Tests: the new tests name behaviour and would fail if the rule they cover broke.

Reply with only JSON, each n being 0 or 1: {"scores":[n,n,n,n,n],"notes":"one sentence per item"}
