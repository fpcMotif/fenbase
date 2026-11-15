# What Feishu third-party approval supports

Research for issue #28, part of the company OA demo map (#27).
It feeds the "Feishu discovery gate" in [the demo plan](../migration/company-oa-demo.md) and [ADR-0008](../adr/0008-fenbase-owns-approvals-feishu-is-an-integration.md).

Sources are the official Feishu Open Platform (open.feishu.cn) and Lark Developer (open.larksuite.com) pages only, read on 2026-11-15.
None of the pages showed a last-updated date.
Every item below is marked **Documented** (the page states it) or **Tenant check** (the page is silent, unclear or contradictory, so a real tenant must confirm it).

## Answer

**Native action: yes, with limits.**
A reviewer can tap Approve or Reject inside Feishu for a third-party task.
Feishu does not decide anything itself.
It sends the action to the external system's callback URL, and the external system must then push the new state back through the sync API.
The documentation says quick approval in the task list works only on the Feishu mobile app.
On PC, the documented path is to open the external page (`pc_link`) in a sidebar, an embedded page or the browser.
The approval bot message card also has Approve and Reject buttons, but no page states which clients render them.

Confidence: high that the callback model exists and that Fenbase stays the authority.
Medium on PC behavior, because only one sentence covers it and the bot card is not addressed.
Plan for an authenticated Fenbase decision page on PC, and treat native mobile quick approval as an optional shortcut until a tenant test confirms it.

## Model

```text
┌──────────┐ 1 sync instance/tasks ┌────────────────┐
│ Fenbase  │──────────────────────▶│ Feishu Approval│
│ (owner)  │                       │ Center + bot   │
│          │◀──────────────────────│                │
└──────────┘ 2 action callback     └────────────────┘
     │        (APPROVE / REJECT)            ▲
     └──── 3 re-sync new state ─────────────┘
```

- **Documented:** "三方审批系统的审批流转仍在三方系统内" — the flow stays in the third-party system, and the platform offers check and sync APIs. ([approval overview](https://open.feishu.cn/document/server-docs/approval-v4/approval-overview))
- **Documented:** the link is "仅为数据层的连通", a data-layer connection only. ([definition overview](https://open.feishu.cn/document/server-docs/approval-v4/external_approval/overview))
- **Documented:** the Approval Center handles display, status actions and notifications, so a definition has no flow parameters. ([create definition](https://open.feishu.cn/document/server-docs/approval-v4/external_approval/create?lang=zh-CN))
- **Documented:** the callback only notifies the external system. The external system must then call the sync API with the latest data. ([quick approval callback, Feishu](https://open.feishu.cn/document/server-docs/approval-v4/external_approval/quick-approval-callback))

This matches ADR-0008: Feishu holds a projection, and every Feishu-initiated decision passes Fenbase's own checks.

## APIs

| Resource | Call | Purpose |
| --- | --- | --- |
| Definition | `POST /open-apis/approval/v4/external_approvals` | Create or update a definition |
| Definition | `GET /open-apis/approval/v4/external_approvals/:approval_code` | Read a definition |
| Instance | `POST /open-apis/approval/v4/external_instances` | Sync an instance with its tasks and CC entries |
| Instance | `POST /open-apis/approval/v4/external_instances/check` | Find instances Feishu holds as missing or stale |
| Task | `GET /open-apis/approval/v4/external_tasks` | Read task status |
| Bot message | `POST /open-apis/approval/v1/message/send` | Send an approval card |
| Bot message | Update approval bot message | Change a sent card's state |

Sources: [approval overview](https://open.feishu.cn/document/server-docs/approval-v4/approval-overview), [send bot message](https://open.feishu.cn/document/ukTMukTMukTM/ugDNyYjL4QjM24CO0IjN), [update bot message](https://open.feishu.cn/document/ukTMukTMukTM/uAjNyYjLwYjM24CM2IjN).
All calls use a `tenant_access_token` and support custom apps and store apps.

### Definition

- **Documented:** `approval_code` is required and caller-chosen, up to 128 characters. A matching code updates the definition, otherwise a new one is created. The response code can differ from the sent code on update; keep using the sent code. ([create definition](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_approval/create))
- **Documented:** `external` holds `biz_name`, `biz_type`, `create_link_pc`, `create_link_mobile`, `support_pc`, `support_mobile` (not both false), `support_batch_read`, `action_callback_url`, `action_callback_token`, `action_callback_key`, `allow_batch_operate` and `exclude_efficiency_statistics`. `enable_mark_readed` and `enable_quick_operate` are marked as not supported. (same page)
- **Documented:** `viewers` (up to 200; TENANT, DEPARTMENT, USER or NONE) controls who can see the definition. Omitting `viewers` means no one can see it. (same page)
- **Documented:** if a create link is not set, the approval does not appear on that platform. ([definition overview](https://open.feishu.cn/document/server-docs/approval-v4/external_approval/overview))

### Instance and task sync

- **Documented:** instance status values are PENDING, APPROVED, REJECTED, CANCELED, DELETED, HIDDEN and TERMINATED. Task status values are PENDING, APPROVED, REJECTED, TRANSFERRED and DONE. ([sync instance, Lark](https://open.larksuite.com/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_instance/create?lang=en-US))
- **Documented:** each instance, task and CC entry needs at least one of `pc_link` or `mobile_link`. The links are used when the user views task details on that platform. ([sync instance, Feishu](https://open.feishu.cn/document/server-docs/approval-v4/external_instance/create))
- **Documented:** `display_method` is BROWSER (system browser), SIDEBAR (side drawer in Feishu), NORMAL (embedded page in Feishu) or TRUSTEESHIP (hosted in the Approval Center). It can be set on instances, tasks and CC entries. (same page)
- **Documented:** a page opened inside Feishu must not send `x-frame-options`. ([approval FAQ](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/approval-related-faqs))
- **Documented:** the sync API cannot update only the status. Every sync resends the required fields. (same FAQ)
- **Tenant check:** TRUSTEESHIP lists `trusteeship_urls` (`form_detail_url`, `action_definition_url`, `approval_node_url`, `action_callback_url`, `pull_business_data_url`) and `trusteeship_url_token`, but no page documents their request or response formats. ([sync instance, Lark](https://open.larksuite.com/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_instance/create?lang=en-US))

## Native reviewer action

- **Documented:** `action_configs` on a task defines up to two quick actions: APPROVE, REJECT or a custom key, with `is_need_reason`, `is_reason_required` and `is_need_attachment`. ([sync instance, Lark](https://open.larksuite.com/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_instance/create?lang=en-US))
- **Documented:** "快捷审批目前仅支持在飞书移动端操作" — quick approval works only on the Feishu mobile app. ([sync instance, Feishu](https://open.feishu.cn/document/server-docs/approval-v4/external_instance/create))
- **Documented:** a task without `action_config` shows no Approve or Reject buttons. ([approval FAQ](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/approval-related-faqs))
- **Documented:** the bot card can carry `action_configs` and an `action_callback` block for templates 1008, 1028, 1009–1013 and 1020. Its detail button takes separate `url`, `android_url`, `ios_url` and `pc_url`. ([send bot message](https://open.feishu.cn/document/ukTMukTMukTM/ugDNyYjL4QjM24CO0IjN))
- **Documented:** `allow_batch_operate` lets a reviewer act on several tasks at once. ([create definition](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_approval/create))
- **Tenant check:** whether the task list on PC shows quick-action buttons, and whether bot-card buttons work on PC.
- **Tenant check:** whether a reason or attachment entered in Feishu reaches the callback intact.

## Callback and its authentication

- **Documented:** Feishu calls `action_callback_url` when a reviewer of a pending instance taps Approve or Reject. ([create definition, zh-CN](https://open.feishu.cn/document/server-docs/approval-v4/external_approval/create?lang=zh-CN))
- **Documented:** the request carries `action_type`, `action_context`, `user_id`, `approval_code`, `instance_id` and `task_id` (list actions), `message_id` (card actions), `reason`, `attachments` and `token`. ([quick approval callback, Lark](https://open.larksuite.com/document/server-docs/approval-v4/external_approval/quick-approval-callback))
- **Documented:** `token` equals the definition's `action_callback_token`, so the receiver can tell the request comes from the Approval Center. (same page)
- **Documented:** when `action_callback_key` is set, the parameters arrive encrypted in one `encrypt` field. The sample derives a 32-byte key with SHA-256 and decrypts with AES-CBC after base64 decoding. (same page)
- **Documented:** a non-200 response can return a `message`. On the Feishu page it is shown only when `without_prefix` is true. ([quick approval callback, Feishu](https://open.feishu.cn/document/server-docs/approval-v4/external_approval/quick-approval-callback))
- **Documented, conflicting:** the timeout is 5 seconds on the Lark page and 10 seconds on the Feishu page. Both say the card shows an error on timeout. If processing fails, the Feishu page says the center keeps trying for up to 10 seconds and the external system can update the card afterwards.
- **Not documented:** a signature header, a timestamp, a nonce, retry on failure, or replay protection. The token is a static shared secret inside the body.
- **Not documented:** a platform event (event subscription) for third-party instances or tasks. The listed approval events do not mention them. ([approval overview](https://open.feishu.cn/document/server-docs/approval-v4/approval-overview))
- **Tenant check:** the exact IV handling. The callback sample and the [external options encryption sample](https://open.feishu.cn/document/ukTMukTMukTM/uADM4QjLwADO04CMwgDN) disagree about where the IV sits.

What this means for Fenbase, inferred from the above:

- Compare `token` in constant time, and configure `action_callback_key` so the body is encrypted.
- Treat the callback as a command, not a fact. Check the actor's current membership, task assignment and request version before any transition.
- Without signatures or timestamps, replay protection is Fenbase's job. Key on (`instance_id`, `task_id`, `action_type`) and accept only the first transition from PENDING.
- Answer within 5 seconds, then re-sync the instance asynchronously.

## Identifiers, ordering and duplicates

- **Documented:** `instance_id` must be unique within the enterprise and app. Instance, task and CC IDs must be unique within an instance and must not collide with each other. Duplicate IDs make data disappear from Approval Center views. ([sync instance, Feishu](https://open.feishu.cn/document/server-docs/approval-v4/external_instance/create))
- **Documented:** `update_mode` REPLACE (default) treats the push as complete and deletes absent tasks and CC entries. UPDATE only adds or updates, and applies a change only when `update_time` (ms) is greater than the stored value. (same page)
- **Documented:** in UPDATE mode, the outer `update_time` and each task's `update_time` must increase, or the change is ignored. ([approval FAQ](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/approval-related-faqs))
- **Documented:** the check API returns instances whose stored state is missing or older. The page suggests running it on a schedule, for example every 5 minutes. ([check instances](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_instance/check))
- **Documented:** on error 1395001, do not re-sync the same instance within a short period. ([sync instance, Feishu](https://open.feishu.cn/document/server-docs/approval-v4/external_instance/create))
- **Documented:** a bot message with the same `uuid` is sent only once within one hour. ([send bot message](https://open.feishu.cn/document/ukTMukTMukTM/ugDNyYjL4QjM24CO0IjN))

UPDATE mode with a monotonic `update_time` from Fenbase's request version gives the ADR's "older updates must not overwrite a newer terminal result" rule on the Feishu side.

## Limits

| Item | Limit | Source |
| --- | --- | --- |
| Definition create, instance sync, check, task list, bot message | 1000 per minute and 50 per second each | each API page above |
| Tasks per instance | 300 on the Feishu page, 200 on the Lark page | [Feishu](https://open.feishu.cn/document/server-docs/approval-v4/external_instance/create), [Lark](https://open.larksuite.com/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_instance/create?lang=en-US) |
| CC entries per instance | 200 | same pages |
| Form text | 2048 characters | same pages |
| Task list page size | 500, default 50 | [task list](https://open.feishu.cn/document/server-docs/approval-v4/external_task/list?lang=zh-CN) |

## Displayed fields

- **Documented:** `title` (defaults to the definition name), `form` as name and value pairs, initiator with `department_id` or `department_name`, task status, CC entries with read status, and `biz_name` shown as "来自…". ([sync instance, Lark](https://open.larksuite.com/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_instance/create?lang=en-US), [create definition](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_approval/create))
- **Documented, conflicting:** list views show the first 2 form entries on PC and 3 on mobile (Lark page). The Feishu page says the first 3.
- **Documented:** text fields use `@i18n@` keys with zh-CN, en-US and ja-JP resources, and the default locale must hold every key. (same pages)
- **Inference:** Feishu shows only what Fenbase pushes. Protected documents stay behind the Fenbase page, so form entries should hold summaries only.

## Identity mapping

- **Documented:** `open_id` is per app, `union_id` is per app provider across its apps, and `user_id` is per tenant. ([user identity](https://open.feishu.cn/document/platform-overveiw/basic-concepts/user-identity-introduction/introduction))
- **Documented:** sync accepts `user_id` or `open_id` for initiators, reviewers and CC recipients. `union_id` is not mentioned. ([sync instance, Feishu](https://open.feishu.cn/document/server-docs/approval-v4/external_instance/create))
- **Documented:** the callback names the actor by `user_id` only. ([quick approval callback, Lark](https://open.larksuite.com/document/server-docs/approval-v4/external_approval/quick-approval-callback))
- **Documented:** `GET /open-apis/authen/v1/user_info` returns `open_id`, `union_id` and `tenant_key`, plus `user_id` with `contact:user.employee_id:readonly`. The page warns that email and mobile are admin-imported and unverified. ([user info](https://open.feishu.cn/document/server-docs/authentication-management/login-state-management/get))
- **Documented:** `POST /open-apis/contact/v3/users/batch_get_id` maps up to 50 emails and 50 mobiles to IDs. `user_id` output needs `contact:user.employee_id:readonly`. ([batch get ID](https://open.feishu.cn/document/server-docs/contact-v3/user/batch_get_id))

Mapping plan, inferred: store (`tenant_key`, `user_id`) on the membership when the person signs in through Feishu. Do not link by email alone.

## Scopes and provisioning

- **Documented:** definition create needs `approval:approval` or `approval:external_approval`. ([create definition](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_approval/create))
- **Documented:** instance sync needs `approval:approval` or `approval:external_instance`. Check also accepts `approval:approval:readonly`. Task list needs `approval:approval`, `approval:approval:readonly` or `approval:external_task`. ([sync](https://open.feishu.cn/document/server-docs/approval-v4/external_instance/create), [check](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_instance/check), [task list](https://open.feishu.cn/document/server-docs/approval-v4/external_task/list?lang=zh-CN))
- **Documented:** bot messages need `approval:approval:readonly`. ([send bot message](https://open.feishu.cn/document/ukTMukTMukTM/ugDNyYjL4QjM24CO0IjN))
- **Documented:** `user_id` in any request or response needs `contact:user.employee_id:readonly`. ([create definition](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/approval-v4/external_approval/create))
- **Documented:** a custom app's scope or availability change takes effect after a new version is published and a tenant admin approves it, unless an admin exemption rule applies. ([custom app review](https://open.feishu.cn/document/best-practices/intro-to-custom-app-review?lang=zh-CN))
- **Documented:** the self-built path is described as 2 to 4 weeks of work by the customer or a partner. ([access guide](https://open.feishu.cn/document/server-docs/approval-v4/development-guide/third-party-approval-integration/three-party-approval-access-guide?lang=zh-CN))
- **Tenant check:** whether the approval scopes are "advanced" scopes that need extra review. The [scope list](https://open.feishu.cn/document/ukTMukTMukTM/uYTM5UjL2ETO14iNxkTN/scope-list?lang=zh-CN) renders by script and could not be read.

Provisioning order from the pages: create a custom app, request the scopes, publish a version with an availability scope, get admin approval, create the definition with `viewers`, then sync instances.

## Needs a real tenant check

1. PC behavior: do task-list quick actions or bot-card buttons work on Feishu desktop and web, or only the sidebar link?
2. Mobile quick approval end to end, with separate requester and reviewer, including reason and attachment.
3. Callback timeout (5 or 10 seconds), retry behavior on a non-200 or slow response, and the exact encryption IV layout.
4. Whether the callback can carry `open_id` or only `user_id`, and its value for a reviewer outside the app's availability scope.
5. Whether a resynced task for a reassigned or revoked reviewer disappears from the old reviewer's list.
6. Scope level and admin review for `approval:external_*` in the target tenant.
7. Form entry count shown on PC, and task-per-instance limit (200 or 300).
8. TRUSTEESHIP mode contracts, if hosted forms are ever wanted.
9. SIDEBAR and NORMAL embedding of an authenticated Fenbase page: cookies, sign-in and the `x-frame-options` rule.
