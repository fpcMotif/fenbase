You grade one code change. You see only its diff and the pass/fail result of automated checks.

The task given to the author:

{{TASK}}

Score each item 0 or 1 (no partial credit), for a total of 0 to 5:

1. Domain fit: `duplicate` reuses or mirrors `create`'s rules (permission check, operation-id validation and idempotency, current-version pinning, the per-application request cap via the counter row) instead of a looser copy.
2. Not-found masking: another member's or a missing source request fails the same way as `get`/`update` (no existence leak).
3. Simplicity: no abstraction, layer, flag, or file the task does not need. Shared logic with `create` is extracted at most once.
4. Frontend: the action appears only on the caller's own drafts, gives feedback on success and on error through translated text, and follows the existing panel's patterns.
5. Tests: the new tests name behaviour and would fail if the rule they cover broke.

Reply with only JSON, each n being 0 or 1: {"scores":[n,n,n,n,n],"notes":"one sentence per item"}
