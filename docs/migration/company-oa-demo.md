# Company OA demo with Fenbase and Feishu

## At a glance

The standalone leave reference cannot demonstrate company fit because real processes cross teams and existing systems.
Fenbase will own custom OA workflows and connect their approval tasks to Feishu.
Existing Feishu services, Salesforce, SAP and the M1 technical reference remain unchanged until a scoped replacement is accepted.

## Decision and delivery status

[ADR-0008](../adr/0008-fenbase-owns-approvals-feishu-is-an-integration.md) records the accepted ownership boundary.
This document proposes a demonstration, not a delivered feature or an approved production migration.
The business process and exact Feishu interaction still need agreement.

At inspected revision `a747b322`, membership, versioned definitions and draft requests are implemented.
Submission and review are the next ticket, [#17](https://github.com/fpcMotif/fenbase/issues/17).
The current request schema permits only `draft`; there is no completed approval journey at that revision.
The local review passed 322 demo unit tests and the demo typecheck.
Those checks do not verify Feishu, deployment, live company data or complete OA behavior.

The [existing roadmap](https://github.com/fpcMotif/fenbase/issues/1) defers Feishu beyond M1.
Keep that standalone milestone intact; the company demo adds a separate integration acceptance gate.
Before implementation, reconcile the GitHub roadmap with this accepted direction and create bounded follow-up work.
This documentation change does not modify remote issues or interrupt #17.

## Proposed system responsibilities

| System | Responsibility for the first company demo |
| --- | --- |
| Fenbase | Selected process, forms, assignments, authorization, documents, business state and decision history |
| Feishu | Connected entry and approval-task visibility through verified third-party approval capabilities |
| Salesforce | Existing customer, sales and purchasing records; reference them without claiming migration |
| SAP | Existing accounting and inventory records; no payment or financial posting from this demo |

Fenbase is the custom OA system, not merely a notification bridge.
Feishu must not run a competing authoritative approval for the same request.
Existing Feishu sales-service functions must remain available.

## Local evidence behind the proposal

The review sampled company documents and checked the following passages against original PDF text.
These are documented procedures, not proof of current operational behavior or policy validity.
Confirm current versions with process owners before encoding rules.

| Document | Pages | Relevant evidence |
| --- | --- | --- |
| FCN-PR-005, purchasing SOP | 2, 9–11 | Salesforce purchase requests and approvals precede signed purchase-order documents and SAP synchronization |
| FCN-FI-002, prepayment rules | 1 | Multiple approvals, supporting documents, SAP records, reconciliation and overdue follow-up |
| FCN-FI-003, reimbursement policy | 5–8 | Supplier prepayment and later invoice clearance are separate linked processes |
| FCN-PQ-019, sample-shipping SOP | 1 | Email intake, sample register, COA documents, labels, shipment and tracking |
| FCN-SD-011, co-worker SOP | 1–4 | Overseas requests require cross-team ownership, deadlines, follow-up and archived evidence |
| FM-LG-002, inventory and returns rules | 3–4 | Return reviews and quality evidence connect to Salesforce records and SAP loss accounting |
| Feishu platform introduction | 1–3 | Sales-service requests already enter through forms, an Outlook add-in and single-service batch submission |

Original SOPs are under `~/Desktop/others/管理文件汇总/`.
The Feishu guide is `~/Desktop/Feishu platform introduce.pdf`.
Converted reading copies are under `~/devv/feishudoc/管理文件汇总_md/` and `~/devv/feishudoc/aily_ready/`.
These local references are not repository artifacts and may be unavailable on another machine.
No credentials, employee records, private tenant URLs or source PDFs are copied into this document.

The co-worker SOP describes email, WeCom, Salesforce and OA; the Feishu guide describes additional intake paths.
Determine the current handoff before replacing either documented flow.

## Choose one process before extending the product

| Candidate | What the demo could establish | Main boundary to resolve |
| --- | --- | --- |
| Sample-service handoff | Ownership, required documents, progress and completion across co-worker, laboratory and logistics | Reuse existing Feishu intake rather than duplicate it; this is not simply an approval |
| Supplier prepayment request | Multiple reviews, evidence and follow-up linked to existing orders | Payment and invoice settlement stay outside demo execution; one-manager approval is insufficient |
| Return or quality exception | Evidence, cross-team review, disposition and closure | Confirm required reviewers and distinguish approval from completed physical or financial action |

These are candidates, not a priority ranking.
Choose using the actual failure today, frequency, responsible team and an observable completion condition.
Keep leave approval as the technical reference unless the owner explicitly changes M1.
Do not represent a renamed leave form as implementation of a company SOP.

## Proposed demonstration journey

Use synthetic records and test identities in an approved Feishu tenant.
Do not send test tasks to uninvolved staff or write to production CRM/ERP records.

1. A builder configures the selected process and publishes V1 through supported Fenbase configuration.
2. An employee creates a request and supplies the agreed fields and supporting evidence.
3. Fenbase validates submission, persists the review task and history, and records durable synchronization intent.
4. The integration creates or updates the corresponding Feishu approval projection.
5. The assigned reviewer reaches the request through the verified Feishu interaction.
6. Fenbase authenticates the actor, checks current membership and assignment, and accepts or rejects the command.
7. Fenbase records the decision and history atomically, then synchronizes the resulting state to Feishu.
8. Both participants reopen the request and inspect the same persisted outcome.
9. Publish V2 with a changed reviewer; confirm V1 requests retain their pinned definition and assignment rules.
10. Interrupt external delivery, restore it, and demonstrate reconciliation without another business decision.

Run separate requests for approval, rejection and pending withdrawal where the selected process permits these actions.
If a process requires work after approval, demonstrate that work separately before claiming process completion.

## Feishu discovery gate

Record official documentation and a real tenant check for each item before implementation commitments.

| Question | Required evidence |
| --- | --- |
| Which third-party approval capabilities are available? | Tenant/app access, required scopes, provisioning steps and documented API contracts |
| Can reviewers act natively, or must they open Fenbase? | A supported web/mobile interaction tested with separate requester and reviewer identities |
| How does an actor map to a membership? | Verified provider identity mapping, organization boundary and revoked-member denial |
| How are callbacks authenticated, if used? | Documented verification protocol, replay handling and negative tests |
| How are tasks and final states synchronized? | Stable external identifiers, provider limits, duplicate handling and reconciliation behavior |
| What information can Feishu display? | Minimum approved fields, visibility rules and protected-document access behavior |

Do not infer native decision support from the phrase "third-party approval API".
If the required provider capability is unavailable, report the blocker and seek acceptance of an alternative interaction.
Do not label a mocked API or an ordinary notification as live approval integration.

## Acceptance evidence

| Scenario | Pass condition |
| --- | --- |
| Normal journey | Actual Feishu task interaction agrees with persisted Fenbase request, task and decision history |
| Duplicate command or delivery | No duplicate business effect, history entry or external task |
| Competing decisions | Exactly one permitted terminal transition; both interfaces converge to it |
| Revoked or unrelated actor | No protected read or decision, even through an old Feishu link or task |
| Synchronization failure | Fenbase preserves its accepted business state and exposes pending/failed synchronization separately |
| Reconciliation | Feishu converges to the current Fenbase state; stale delivery cannot restore an earlier state |
| Published-version change | Existing requests retain their pinned configuration; new requests use the new version |
| Supporting document | Authorized access succeeds; foreign identities and copied links do not bypass access checks |
| Restart and reopen | Pending work and accepted decisions survive process restarts |
| Usability | Inspect Chinese/English and keyboard behavior, plus the agreed Feishu web/mobile entry |

Capture the exact revision, environment, sanitized results and an inspected recording of independent user sessions.
Verify provider state as well as Fenbase state; unit tests alone are insufficient.
Record cleanup or explicit retention of test requests, external tasks, identities and documents.

## Discussion order and non-goals

1. Confirm the first business process and the current operational problem.
2. Confirm participants, decision steps, completion rules and which records stay in other systems.
3. Verify Feishu capabilities and choose the supported reviewer interaction.
4. Agree the smallest configuration and integration changes needed for that journey.
5. Implement and verify bounded tickets without disrupting the M1 foundation.

No full CRM/ERP replacement, real payment, historical import or retirement is authorized here.
No generic workflow engine, duplicate employee directory or full upstream plugin migration is required by this proposal.
Later multi-step requirements must come from the selected process, not speculative platform scope.
