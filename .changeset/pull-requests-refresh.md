---
'@dxos/types': minor
'@dxos/plugin-github': minor
---

Every pull request pill, card and list row carries a review mark: "Approved" for any approval of the head commit, stored or just read, "Review pending" for an open pull request nobody answered, "Not reviewed" for a draft, merged or closed one, and "Review unknown" while its reviews were never read. "Approval unconfirmed" is gone: `PullRequest.Approval` has no `unconfirmed` state, `PullRequest.getReviewMark` replaces `approvalLabel` and `describeApproval`, and `PullRequestApproval` takes the pull request's `state` and whether it was `reviewed`. Link chips use digits of one width.

The Pull requests page has a Refresh button, which reads the listed pull requests that are not merged from GitHub at once and says when some were not read. `RefreshPullRequests` takes `all` to include the pull requests a repository sync covers, and reports the ones its limits left out as `skipped`.
