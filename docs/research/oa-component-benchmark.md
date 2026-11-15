# OA approval components that established products treat as standard

Research for [#29](https://github.com/fpcMotif/fenbase/issues/29), part of the company OA demo map ([#27](https://github.com/fpcMotif/fenbase/issues/27)).
It is the yardstick for the "components Fenbase lacks" list.

## Answer

Four established products present the same core set of approval components.
The products are Feishu Approval (飞书审批), DingTalk OA approval (钉钉 OA 审批), WeCom approval (企业微信审批) and Weaver e-cology (泛微).
Every product has an approval inbox, a list of own requests, sequential and conditional routing, countersign and or-sign, cc, withdraw, reject or return, comments, a serial number, print or export and mobile access.
Delegation, add-signer, urge, reporting and linked requests are present in most products but are configured per template or per tenant.
For supplier prepayment, attachments, amount-based routing, a serial number and a link to the later clearance request carry more weight than in a generic OA.

## Method and limits

- Sources are first-party only: each vendor's help center, developer documentation or product pages.
- Feishu help-center pages render their body with JavaScript. A direct fetch returned only the page titles.
- Every Feishu cell rests on search-indexed text of the cited Feishu pages only. None of those pages was read in full. This covers the Feishu cells of rows 1–13 and 15–22, with sources F1–F12. Row 14 is marked "Not confirmed", and row 23 is "Not checked".
- Only two pages were fetched and read in full: W1 (WeCom approval management help) and E3 (Weaver e-workflow functions). A direct fetch of D5 returned an empty body. The other DingTalk, WeCom and Weaver claims also rest on search-indexed text of the cited first-party pages.
- WeCom's user help pages were not found for transfer, add-signer, return and delegation. Those claims come from WeCom developer documentation, which defines the states and events. A defined API state shows that the product has the action. It does not show the exact user interface.
- Weaver claims come from product and solution pages, not from an administrator manual. Weaver pages state capabilities without configuration detail.
- DingTalk marketing pages (`/qidian/page-*`) were not used as evidence. Only `/qidian/help-*` pages and the open platform were cited.
- "Not found" in the table means that no first-party page was found in this research. It does not mean that the product lacks the component.
- No tenant was opened. Nothing here was checked against a live product.

## Verdict scale

The verdict is for a trading company's payment-type approvals, such as supplier prepayment.

- **Table stakes**: all or nearly all four products have it, and a finance or management viewer will look for it.
- **Common**: most products have it, but a payment demo can show it later or describe it.
- **Optional**: some products have it, and it does not change whether a payment approval looks credible.

## Checklist

| # | Component | What it does | Feishu | DingTalk | WeCom | Weaver | Verdict | Sources |
|---|---|---|---|---|---|---|---|---|
| 1 | Approval inbox (待办 / 待处理) | Lists tasks waiting for the current user's decision | Yes | Yes | Yes (records, API) | Yes | Table stakes | F1, D1, W2, E1 |
| 2 | My requests (已发起) and status tracking | Shows the requester's own requests, the current step and the history | Yes | Yes | Yes (record shows flow) | Yes | Table stakes | F1, D1, W1, E1, E2 |
| 3 | Multi-step sequential routing | Passes a request through ordered review steps | Yes | Yes | Yes (依次审批) | Yes (串流) | Table stakes | F2, D3, W3, E3 |
| 4 | Conditional routing by amount or department | Chooses the route from form fields or the requester | Yes | Yes | Yes | Yes (条件流) | Table stakes | F3, D4, W1, E3 |
| 5 | Countersign (会签) and or-sign (或签) | One step needs all reviewers, or any one reviewer, to agree | Yes | Yes | Yes | Yes | Table stakes | F2, D5, W1, W3, E4 |
| 6 | Reviewer by role or department head | Resolves reviewers from org data: manager chain, department head, role or tag | Yes | Yes | Yes (上级, 标签) | Not found | Table stakes | F2, F4, D3, D4, W1 |
| 7 | Delegation (委托 / 代理) | Hands a reviewer's tasks to a proxy for a time window | Yes | Yes (marked beta) | Not found | Yes (代理) | Common | F5, D6, E3 |
| 8 | Transfer (转交 / 转审 / 转办) | Moves one pending task to another person | Yes | Yes | Yes (API state) | Yes | Common | F6, D7, W4, E3 |
| 9 | Add-signer (加签) | Inserts an extra reviewer before, after or beside the current one | Yes | Yes | Yes (API state) | Yes | Common | F6, D8, W4, E4 |
| 10 | Cc (抄送) | Notifies non-deciding people, who can read and comment | Yes | Yes | Yes | Yes | Table stakes | F1, D9, W3, E1 |
| 11 | Withdraw (撤回 / 撤销) | Lets the requester cancel a pending request, subject to admin rules | Yes | Yes | Yes | Yes | Table stakes | F7, D10, W2, E3 |
| 12 | Reject, return to a step and resubmit | Rejects outright, or sends back to an earlier step for re-review | Yes (to one or more steps) | Yes (to an earlier reviewer, not to the requester) | Yes (驳回, 回退) | Yes (退回) | Table stakes | F6, D11, W4, E3 |
| 13 | Comments (评论 / 备注) | Records remarks separate from the decision | Yes | Yes | Yes (添加备注) | Not found | Table stakes | F1, D12, W4 |
| 14 | Attachments | Carries supporting documents on the request | Not confirmed | Yes | Yes (file control, API) | Yes (表单附件管理) | Table stakes | D13, W5, E3 |
| 15 | Reminders and urge (催办) | Requester or system prompts the current reviewer | Yes (once per 24 h) | Not found in help | Yes | Yes (催办, 督办) | Common | F8, W2, E3 |
| 16 | Print and export | Prints one request; exports records to PDF or Excel | Yes (single print; admin export) | Yes (cloud print with result watermark; report export) | Yes (print, PDF, Excel) | Yes (print templates) | Table stakes | F8, F9, D13, D14, W1, E3 |
| 17 | Search and filters | Finds requests by time, status, requester, type or number | Yes | Yes | Yes | Yes | Table stakes | F10, D13, W1, E1 |
| 18 | Reporting | Counts and timing across requests | Yes (data management, Base sync) | Yes (data report) | Export only on the cited page | Yes (流程报表) | Common | F9, D13, W1, E2 |
| 19 | Mobile | Submit and decide from the phone app | Yes | Yes | Yes | Yes | Table stakes | F1, D11, W1, E1 |
| 20 | Linked requests (关联审批) | Links one request to another, such as prepayment to later clearance | Yes (control; can limit to approved) | Yes (control; pending requests not selectable) | Yes (control; links by number) | Sub-flow and triggered follow-up flow | Common in general, table stakes for prepayment | F10, D15, W6, W7, E2, E3 |
| 21 | Approval number or serial (编号 / 流水号) | Gives each request a unique, ordered identifier | Yes (tenant-unique; custom serial control) | Yes (query field) | Yes (`SpNoStr`) | Yes (编号 in document flow) | Table stakes | F11, D13, W5, E4 |
| 22 | Batch approval | Decides several tasks at once | Yes | Not checked | Not checked | Not checked | Optional | F12 |
| 23 | Empty-reviewer and duplicate-reviewer rules | Auto-passes or reassigns when no reviewer resolves; removes repeated reviewers | Not checked | Yes | Yes (异常处理) | Not checked | Common | D3, D16, W1 |

## Notes behind the verdicts

- **Withdraw rules differ.** Feishu separates 撤回 for an open request from 撤销 for a finished one, and an administrator must enable either (F7). DingTalk limits requester revocation to 90 or 180 days and does not let reviewers revoke (D10). A demo must state which rule it implements.
- **Return differs from reject.** Feishu returns to one or more chosen earlier steps, and only those steps re-review (F6). DingTalk returns only between reviewers, never to the requester, and the requester resubmits by revoking and starting again (D11). Both keep the return in one request history.
- **Print carries the outcome.** DingTalk prints a finished request with an "approved" or "rejected" watermark (D14). WeCom prints and exports a single record to PDF (W1). Finance users in a trading company will expect a printable record of a payment approval.
- **Linked requests fit the prepayment SOP.** FCN-FI-003 treats supplier prepayment and later invoice clearance as separate linked processes (see `docs/migration/company-oa-demo.md`). Feishu can restrict links to approved requests (F10), and DingTalk refuses links to pending ones (D15). That rule matches clearance, which must follow an approved prepayment.
- **Delegation is not uniform.** DingTalk's own help pages disagree: one says there is no proxy function, and a later one offers a proxy in beta, capped at 180 days (D6). DingTalk recommends transfer for absences. Delegation is therefore common, not table stakes.

## Components a demo cannot credibly omit

A management audience at a trading company will compare the demo with Feishu or DingTalk.
These ten components appear in all four products or carry the prepayment SOP directly.

1. **Approval inbox**: the reviewer's list of pending tasks, with the count.
2. **My requests with status tracking**: the requester's list, the current step and the decision history.
3. **Multi-step sequential routing with org-resolved reviewers**: manager chain, department head and a finance role.
4. **Conditional routing by amount**: for example, a higher prepayment amount adds a finance-director step.
5. **Countersign and or-sign on one step**: at least one step that shows the difference.
6. **Reject and return with a required comment, then resubmit**: one request history that keeps every round.
7. **Withdraw by the requester while pending**: under a rule the demo states.
8. **Attachments on the request**: the supporting documents FCN-FI-002 requires, with access checks.
9. **Approval serial number**: a unique, readable number on the list, the detail and the printout.
10. **Linked request**: a later clearance request that links to an approved prepayment.

The next tier is cc, print or PDF of one finished request, search and filters, and urge.
A demo can describe these if time is short, but a viewer may ask for each.

## Sources

### Feishu (飞书)

- F1. Approver quickstart (待办, 已办, 已发起, 抄送我, comment): https://www.feishu.cn/hc/zh-CN/articles/621084006399
- F2. Admin designs the approval flow (sequential nodes, 会签, 或签, 连续多级上级, 部门负责人; parallel branch on the enterprise plan): https://www.feishu.cn/hc/zh-CN/articles/360036163653
- F3. Admin sets condition branches (a field must be required to be a condition): https://www.feishu.cn/hc/zh-CN/articles/360045139814
- F4. Admin sets a role as reviewer: https://www.feishu.cn/hc/zh-CN/articles/360045074174
- F5. Approval FAQ (委托授权: proxy, time window, selected tasks): https://www.feishu.cn/hc/zh-CN/articles/360045410394
- F6. Admin enables transfer, add or remove signer, and return: https://www.feishu.cn/hc/zh-CN/articles/360049067381
- F7. Admin sets withdraw rules (撤回, 撤销): https://www.feishu.cn/hc/zh-CN/articles/360046808754
- F8. Member manual (urge once per 24 h; single print, no batch print): https://www.feishu.cn/hc/zh-CN/articles/102254611657
- F9. Add approval data to Base (statistics and charts): https://www.feishu.cn/hc/zh-CN/articles/759519701555
- F10. Admin uses the linked-approval control (search by number, limit to approved): https://www.feishu.cn/hc/zh-CN/articles/896720801778
- F11. Open platform approval FAQ (tenant-unique number in submission order; 流水号 control): https://open.feishu.cn/document/server-docs/approval-v4/approval-related-faqs?lang=zh-CN
- F12. Admin enables batch approval: https://www.feishu.cn/hc/zh-CN/articles/946880179932

### DingTalk (钉钉)

- D1. Leave request (待处理, 已处理, 已发起, 抄送我的): https://www.dingtalk.com/qidian/help-keyword-13.html
- D3. Empty reviewer under 连续多级主管 (auto-pass or transfer to admin): https://www.dingtalk.com/qidian/help-detail-1060968442.html
- D4. Department head and different reviewers per department: https://www.dingtalk.com/qidian/help-detail-1060571206.html ; condition rules (requester, duration, department, amount; up to 150 branches): https://m.dingtalk.com/qidian/help-keyword-79939
- D5. What 会签 and 或签 mean: https://www.dingtalk.com/qidian/help-detail-20519002.html ; open platform, create instance (`AND` and `OR` modes): https://open.dingtalk.com/document/orgapp-server/create-an-approval-instance
- D6. Set an approval proxy (beta, up to 180 days): https://www.dingtalk.com/qidian/help-detail-1061050753.html ; earlier page saying there is no proxy function: https://m.dingtalk.com/qidian/help-detail-1060771171
- D7. Approve on another's behalf (transfer; pending tasks only): https://www.dingtalk.com/qidian/help-detail-13411889.html
- D8. Set add-signer: https://www.dingtalk.com/qidian/help-detail-1061759049.html
- D9. Set cc recipients: https://www.dingtalk.com/qidian/help-detail-13411891.html
- D10. Who can see a revoked request (revoke rules): https://www.dingtalk.com/qidian/help-detail-1060748603.html
- D11. Return function (to the previous or a chosen node; not to the requester; mobile and PC paths): https://m.dingtalk.com/qidian/help-detail-1060055885
- D12. Retract a comment (within 2 minutes): https://www.dingtalk.com/qidian/help-detail-1060783844.html
- D13. Export the approval data report (filters include 审批编号; attachments are not bulk-exported): https://www.dingtalk.com/qidian/help-detail-1060573029.html
- D14. Download or print a request (result watermark): https://m.dingtalk.com/qidian/help-keyword-95375
- D15. Pre-approval (a linked request cannot select a pending request): https://www.dingtalk.com/qidian/help-keyword-1055.html
- D16. Duplicate reviewers (three dedup options): https://www.dingtalk.com/qidian/help-detail-13414562.html

### WeCom (企业微信)

- W1. Approval management help (上级, 标签 and member reviewers; 或签, 会签; conditions by amount; 异常处理; record filter, print, PDF, Excel; mobile workbench): https://open.work.weixin.qq.com/wwopen/helpguide/detail?t=approval
- W2. Submit and approve requests (催办, 撤销, 同意, 驳回, 转审): https://work.weixin.qq.com/nl/act/p/05a760a66a5b437e
- W3. Developer, approval flow engine (会签, 或签, 依次审批; cc node): https://developer.work.weixin.qq.com/document/path/90269
- W4. Developer, approval state-change callback (urge, revoke, transfer, return to a reviewer, add reviewer, note): https://developer.work.weixin.qq.com/document/path/91815
- W5. Developer, get approval detail (`SpNoStr` number; file control): https://developer.work.weixin.qq.com/document/path/92634
- W6. Developer, get approval detail (linked-request control with template, number, status): https://developer.work.weixin.qq.com/document/path/96510
- W7. Developer, create approval template (limit linkable templates): https://developer.work.weixin.qq.com/document/path/97437

### Weaver e-cology (泛微)

- E1. Mobile e-cology functions (待办, 已办, 办结, 抄送; flow log and chart): https://www.weaver.com.cn/mobile/ecology/introduce.html
- E2. e-cology 10 functions (track by node and state; flow reports; a travel request starts a loan flow): https://www.weaver.com.cn/e10/function/
- E3. e-workflow functions (串流, 条件流, 子流; 撤销, 转发, 转办, 代理; 催办, 督办; overdue return; form attachments; print and mobile templates; count reports): https://www.weaver.com.cn/new/product/BPM/function.html
- E4. Document-management solution (会签, 编号, 加签, 转办, 意见征询): https://www.weaver.com.cn/subpage/aboutus/news/news-detail-21639.html

## Open questions

- Does the company's Feishu plan include delegation and batch approval? Parallel branches need the enterprise plan (F2).
- Which withdraw rule matches the prepayment SOP: pending only, or also after approval?
- Must a return go back to the requester for edits, as in Feishu, or only between reviewers, as in DingTalk?
- Weaver's 我的请求 menu and serial-number configuration were not confirmed from a first-party page. A Weaver administrator manual would settle them.
- Feishu help-center bodies did not render for direct fetch. A reader with a browser should spot-check F1, F6 and F8 before quoting them in the demo script.
