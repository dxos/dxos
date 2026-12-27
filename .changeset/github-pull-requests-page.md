---
'@dxos/plugin-github': minor
'@dxos/ui-editor': minor
---

A space's Development section has a Pull requests page that lists its pull requests. Opening Composer at `/?githubPullRequest=<github.com link>` opens that pull request, importing it if needed, at the file and line the link points to. `@dxos/ui-editor` exports `findDiffLine`, which finds the element showing a given line of a rendered diff.
