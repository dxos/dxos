# GitHub pull requests in Composer

A Chrome extension that opens GitHub pull request links in [Composer](https://composer.space). A link to a changed file
(`/pull/123/files#diff-…R42`) opens that file, at that line.

It redirects `https://github.com/<owner>/<repo>/pull/<number>` to `<composer>/?githubPullRequest=<link>`, which
Composer's GitHub plugin opens, so that plugin must be enabled. It needs access to `github.com` and nothing else.

A pull request stays on GitHub when it is opened from Composer ("Open on GitHub"). Its other pages then do too.

## Install

```sh
moon run github-redirect-crx:bundle
```

In `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and select
`packages/apps/github-redirect-crx/out/github-redirect-crx`.

The toolbar button turns the redirect off, and sets the address of the Composer to open, such as
`http://localhost:5173`.
