# Fenbase owns approvals; Feishu is an integration

The company needs custom OA processes beyond its built-in Feishu approval configuration.
Fenbase will own those workflows and their decisions; Feishu will provide connected access and approval-task visibility.
One authoritative workflow prevents conflicting decisions across the two systems.

## Status

Accepted by the product owner on 2026-10-07. Implementation and tenant API verification are pending.
This decision sets the architecture, not approval to deploy or migrate company data.

## Decision

- Fenbase owns configured forms, workflow rules, assignments, permissions, supporting documents, request state and decision history.
- Feishu's third-party approval APIs are the intended integration, subject to verified tenant capabilities and permissions.
- A **Feishu approval projection** is Feishu's representation of a Fenbase request and its review tasks, not another workflow authority.
- Any decision initiated through Feishu must pass Fenbase's current authorization and transition checks.
- Map the verified Feishu identity to an active application membership. A link or provider identity alone grants no business permission.
- Keep **business state** separate from **approval synchronization state**. Failed synchronization never reverses an accepted business decision.
- Commit a business transition and its history atomically in Convex, together with durable intent to synchronize externally.
- External delivery happens separately, with duplicate protection, retry and reconciliation. No distributed transaction is assumed.
- Preserve published-version pinning and application permissions from ADR-0005 through ADR-0007.
- Keep Salesforce and SAP responsibilities unchanged until a separate process-specific migration decision is accepted.
- Preserve existing Feishu sales-service intake. This decision does not authorize replacing it with another intake application.

## Interaction boundary

Native approve/reject actions inside Feishu are not assumed to be available.
Verify supported task operations, callback security, identity mapping and web/mobile navigation before choosing the interaction.
If supported and accepted, a Feishu task may instead open an authenticated Fenbase decision page.
Generic notifications are not proof of third-party approval integration.

Feishu callbacks, if used, are untrusted inputs until authenticated under the documented provider protocol.
Fenbase must reject unauthorized, stale or conflicting commands, including actions from a previously assigned reviewer.
Repeated delivery must not create another task, decision or history entry.
Older external updates must not overwrite a newer terminal result.

## Rejected options

- **Feishu owns the custom workflow.** This retains the product limitation the company wants Fenbase to address.
- **Both systems run independent approvals.** Their states and reviewer assignments can disagree after failures or concurrent actions.
- **Fenbase replaces CRM and ERP immediately.** This expands the demo into data migration and financial operations without acceptance evidence.
- **Feishu integration is optional for the company demo.** A standalone app cannot establish the connected experience the owner requested.

## Consequences

The standalone M1 leave reference remains a technical foundation, not company-demo acceptance.
Its current tickets do not establish Feishu integration or full company-process coverage.
The company demo additionally requires one accepted business process and a verified Feishu approval journey.
Its process selection and acceptance proposal live in [the demo plan](../migration/company-oa-demo.md).

No multi-stage workflow engine, provider SDK, database schema or exact API endpoint is selected by this ADR.
Only the chosen process should determine the next workflow capabilities.
