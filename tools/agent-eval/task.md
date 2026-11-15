In the Fenbase demo, let a requester duplicate one of their own draft requests.

Backend: add a Convex mutation `duplicate` to `convex/requests.ts` with arguments `{ applicationId, requestId, operationId }`. It creates a new draft request owned by the caller with the source request's values and returns the same shape as `create` (`{ requestId, revision, version, created }`). It must follow the same rules as creating a request.

Frontend: add a Duplicate action for each of the caller's own drafts in the requests list of the demo app.

Add tests, and leave the repository passing its checks. Work autonomously: there is no one to answer questions.
