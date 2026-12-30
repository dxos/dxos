---
'@dxos/plugin-github': minor
'@dxos/react-ui-task': minor
'@dxos/types': minor
'@dxos/ui-editor': patch
---

Every pull request pill, card and list row carries a review mark: "Approved" for any approval of the head commit, stored or just read, "Review pending" for an open pull request nobody answered, and "Not reviewed" for a draft, merged or closed one. "Approval unconfirmed" is gone: `PullRequest.Approval` has no `unconfirmed` state, `PullRequest.getReviewMark` replaces `approvalLabel` and `describeApproval`, and `PullRequestApproval` takes the pull request's `state`. Link chips use digits of one width.

The Pull requests page has a Refresh button, which reads the listed pull requests from GitHub at once. `RefreshPullRequests` takes `all` to include the pull requests a repository sync covers.
