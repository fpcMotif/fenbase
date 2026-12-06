In the Fenbase demo, let a builder restore a previously published application definition version into the editable draft.

Backend: add a Convex mutation `restoreVersion` to `convex/applicationDefinitions.ts` with arguments `{ applicationId, expectedRevision, versionId }`. It copies the specified published version's definition into the application's editable draft and returns `{ revision }`. It must follow the same rules as `saveDraft` (immutable published versions, optimistic concurrency on `expectedRevision`, published-key freeze against the current version, reviewer eligibility, and no write when the draft already matches).

Frontend: add a Restore action for each published version in the versions table of `src/demo/DefinitionBuilder.tsx`, with translated labels, success feedback, and error handling.

Add tests, and leave the repository passing its checks. Work autonomously: there is no one to answer questions.
