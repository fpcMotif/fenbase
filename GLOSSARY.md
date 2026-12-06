# Glossary

Canonical domain terms and flagged ambiguities across NocoBase client routing, workflow migration, and the Fenbase Convex application. Type signatures, schema fields, and error codes live in source code rather than here.

## NocoBase Client Routing

- **Legacy client**: The v1 client runtime (`@nocobase/client`, `SchemaComponent`), served at the app root. _Avoid_: v1, old client.
- **Modern client**: The v2 client runtime (`@nocobase/client-v2`, FlowEngine / FlowModel), served under a dedicated prefix. _Avoid_: v2, new client.
- **App public path**: Base URL path mounting the whole NocoBase app (`APP_PUBLIC_PATH`, default `/`). _Avoid_: base path, root path.
- **Site root**: Domain root `/`, which may redirect into the **App public path** under sub-path mounts. _Avoid_: app root, public path.
- **Modern client build directory**: Fixed internal asset folder (`dist/client/v/`), decoupled from **Modern client prefix** so the runtime URL prefix changes without rebuilding (ADR-0001). _Avoid_: v2 dist.
- **App client entry mode**: Policy choosing how document entry requests route between legacy and modern shells (`legacy-default`, `modern-default`, `modern-only`). _Avoid_: route mode, bootstrap mode.
- **Client document entry request**: An HTTP request loading an HTML entry page, excluding API, websocket, upload, dist, and plugin-static requests. _Avoid_: all frontend request.

Flagged ambiguities:
- `"v2"` is overloaded across the modern client runtime, its runtime URL prefix, and the fixed `v` build directory.
- `modern-default` changes only the app root entry, whereas `modern-only` redirects legacy client document entries into the modern public path without one-to-one deep-link translation.
- `"root"` means **App public path** for entry-mode decisions, not necessarily **Site root** `/`.

## Workflow Node, Trigger, and Canvas

- **Instruction** / **Trigger**: Client-side node/trigger definitions living in `client-v2/` (v1 imports them via allowed `v1 -> v2` direction). Distinct from server node/trigger handlers.
- **Config UI**: Node or trigger configuration form: legacy Formily `fieldset` vs modern `FieldsetLoader` / `PresetFieldsetLoader` / `TriggerFieldsetLoader` (React + antd). `FieldsetLoader` presence (by field name, not letter case; ADR-0003) is the per-node migration switch.
- **FlowContext** (canvas-level) vs **NodeContext** (node-level): Workflow-plugin-local React contexts mirroring v1; distinct from `@nocobase/flow-engine`'s `FlowContext`.
- **Parallel-worlds coexistence**: Legacy and modern canvases operate over the same `workflows` and `flow_nodes` data, selected by URL rather than a feature flag, and each runtime maintains its own instruction registry.
- **Unmigrated-node placeholder**: In the modern canvas, nodes lacking `FieldsetLoader` show a placeholder instead of falling back to Formily.

Flagged ambiguities:
- `"canvas switch"` spans two independent axes: page-level destination (legacy vs modern URL) and per-node config UI (`FieldsetLoader` presence).
- `PresetFieldsetLoader` replaced the draft name `createConfigFormLoader`.

## Application Membership

- **Auth user**: A Better Auth identity (`authUserId`). It proves sign-in and grants no application permissions. _Avoid_: user role, account permissions.
- **Organization** / **Application**: Multi-tenant container and configurable app (`fixture-` prefix reserved for test fixtures). _Avoid_: department, company; avoid "app" when referring to the demo frontend.
- **Application principal**: Server-resolved actor per call (`authUserId`, `membershipId`, `application`, `organization`, `grants`). _Avoid_: current user, actor argument.
- **Server-owned field**: Any field never accepted from public client arguments (`authUserId`, `applicationId`, `organizationId`, `updatedAt`, `manageMembers`, request ownership/version/preset/state/revision).
- **Revocation**: Deactivating a membership or removing a grant without invalidating the Better Auth session; checked on every call. _Avoid_: sign-out, logout.

Flagged ambiguities:
- `"role"` refers to legacy unused `users.role`; authorization uses capability grants on `memberships` only (ADR-0005).
- `"user ID"` is split between Better Auth `authUserId` and principal `membershipId`.
- Nonmembers, inactive members, foreign-org callers, and guessed application IDs all receive `APPLICATION_ACCESS_DENIED`.

## Application Definitions and Requests

- **Calendar date**: A `YYYY-MM-DD` date string validated by Gregorian arithmetic without `Date` or time-zone conversion. _Avoid_: timestamp, datetime.
- **Request**: An entry in `requests` pinned at creation to one published definition version (never migrated on later publishes); separate from owner-scoped `demoRecords`. _Avoid_: record, form entry.
- **Review command**: One of `submit`, `approve`, `reject`, or `withdraw` transitions; only review commands change request `state`. _Avoid_: status update, action.
- **Assigned reviewer**: Reviewer membership copied from the pinned version onto the request at submit; never updated by later versions. _Avoid_: approver, current reviewer.
- **Review task**: Single `reviewTasks` row created on submit that doubles as the execution (`pending`, `completed`, `cancelled`; ADR-0009). _Avoid_: workflow run, job.
- **Request event**: Append-only `requestEvents` row recording actor, command, state transition, revision, and actor-scoped operation ID. _Avoid_: log line, audit record.

Flagged ambiguities:
- `"version"` (immutable published row number) vs `"revision"` (mutable head or request OCC counter).
- `"draft"` means either the editable definition draft on `applicationDefinitions` or a request in state `draft` ("definition draft" vs "draft request").

## Company OA and Feishu Integration

- **Business state**: Authoritative request progress and outcome owned by Fenbase (ADR-0008). _Avoid_: Feishu status.
- **Feishu approval projection**: External representation of a Fenbase request and review tasks; never an independent approval authority. _Avoid_: second approval engine.
- **Approval synchronization state**: Delivery/sync status of the external projection; sync failures never roll back Fenbase business state. _Avoid_: request state.
- **Company demo**: One agreed company process demonstrated through Fenbase and verified Feishu task synchronization, distinct from M1 completion.
