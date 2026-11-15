# Migration feature map

Preservation inventory for M1 (`leaveRequests` configurable application). Existing package source, setup instructions, or credentials files do not prove a running instance. No runtime, dependency, example, seed, schema, or route is retired by this inventory.

## Actual runtime and consumers

| Layer | Current implementation and consumers | Target / limitation |
| --- | --- | --- |
| Selected frontend | `index.html` -> `src/demo/main.tsx` -> `src/demo/App.tsx`; React/Vite, Ant Design, i18next; `demo:dev` and `demo:build` | Standalone demo, not the Legacy client or Modern client shell. Antd stays pinned to 5.24.2 via `resolutions`. |
| Authentication | `src/lib/auth/client.ts`, `ConvexBetterAuthProvider`; `convex/auth.ts`, `auth.config.ts`, `http.ts`, `users.getViewer` | Better Auth owns identities/sessions; `requireUser` enforces backend access. |
| Data and subscriptions | `src/demo/App.tsx`, `DefinitionBuilder.tsx`, `RequestsPanel.tsx`; `convex/{collections,records,recordQuery,memberships,applicationDefinitions,requests,requestValues,requestReviews}.ts` | Owner-scoped demo tables remain separate from membership-gated definitions, pinned requests, and versioned reviews. |
| Persistence | `convex/schema.ts` | Legacy `users` and `sessions` tables remain unused by the demo; Better Auth owns sessions. |
| Hosting | `vite.config.ts` builds `dist/demo`; `wrangler.worker.json` / `wrangler.jsonc`; `demo:deploy` | Configuration only; no live deployment assumed. |
| Effect & Query helpers | `src/lib/effect/client.ts`, `src/lib/effect/schemas/user.ts`, `src/lib/query/useConvexEffectQuery.ts` | Consumed by `scripts/migrate-verify.ts`; not full Effect Schema or TanStack Query integration. |

## Convex Target and Effect Schema status

**Convex Target** denotes the authenticated Convex APIs above (`users.getViewer`, collections, records, workflows, memberships, definitions, requests, reviews). **Effect Schema** remains a proposed integration: handwritten user validators exist without an Effect Schema runtime dependency. These labels are checked by `scripts/migrate-verify.ts` (`CHK-DOC-01`) and `scripts/readiness-doctor.ts`.

## Preservation and capability matrix

| Artifact / capability | Purpose, runtime, data owner | Actual consumers / dependencies | Disposition |
| --- | --- | --- | --- |
| `src/demo/`, `convex/`, `scripts/demo-*.ts` | Convex reference UI, Better Auth identity, definitions, requests, reviews | Vite entry, `demo:*` scripts, Convex/React/Better Auth/antd/i18next | **Migrate for M1** |
| `convex/applicationDefinitions.ts`, `convex/definitionModel.ts`, `src/demo/DefinitionBuilder.tsx`, `scripts/demo-definition-{seed,journey}.ts` | Versioned leave application definition with draft revisions and immutable published versions | `configureApplication` builders, request form (`getPublishedVersion`), `requests.ts` | **Migrate for M1** (#15) |
| `convex/requests.ts`, `convex/requestValues.ts`, `src/demo/RequestsPanel.tsx`, `scripts/demo-request-journey.ts` | Pinned leave requests with revisions, operation IDs, and date filters (draft-only edits/deletes) | `submitRequests` requesters and `readApplicationRecords` readers | **Migrate for M1** (#16) |
| `convex/requestReviews.ts`, `reviewTasks` and `requestEvents` tables, `scripts/demo-review-journey.ts` | One versioned review per request: submit, approve, reject, withdraw, inbox, and event history | Requesters (`submitRequests`) and pinned reviewer (`reviewRequests`); [ADR-0009](../adr/0009-one-versioned-review-per-request.md) | **Migrate for M1** (#17) |
| `convex/demo.ts` | Synthetic `sample_leads` fixture and demo workflow | Demo seed button; collections/records/workflows APIs | **Retain** fixture; **defer** workflow |
| `scripts/oa-demo-*.ts`, `docker/oa-demo/compose.yaml` | NocoBase `leaveRequests` and `expenseClaims` reference | `oa:up/stop/status/seed/verify` | Leave semantics **migrate for M1**; source artifacts **retain** |
| `docs/docs/en/solution/{crm,all-in-one}/` | Upstream CRM/ERP reference docs | Backup Manager docs | **Retain** documentation; **defer** |
| `examples/`, `packages/plugins/@nocobase-example/` | Reference examples | `run:example` | **Retain** |
| `packages/core/{auth,acl,database,client,client-v2,flow-engine}`, `packages/plugins/@nocobase/plugin-*` | Upstream runtime and plugin contracts | NocoBase app/preset/plugins | **Retain**; preserve `v1 -> v2` import rule and ADR-0001 |
| `.convex/local/default/`, `.env`, `.env.local`, `storage/oa-demo/`, `storage/db` | Local runtime state | Existing scripts and installations | **Retain unchanged** |

## Company-demo direction

[ADR-0008](../adr/0008-fenbase-owns-approvals-feishu-is-an-integration.md) designates Fenbase as the custom OA workflow authority, with Feishu as an integration boundary pending process selection and live provider verification. Next M1 ticket: #18 (protected attachments).
