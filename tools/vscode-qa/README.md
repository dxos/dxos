# DXOS QA — VS Code extension

Shows above each test, and above each `test` block of a `.mdl` spec, what the [QA service](../../packages/common/qa/README.md)
knows about it: how many times it ran in the last 30 days, how often it passed, whether it is flaky, its last result and how
long it takes.

```
✓ 212 runs · 98% passed · not flaky · last passed 3 h ago · 45 ms
⚠ 212 runs · 100% passed · flaky 4% · last passed 3 h ago · 1.4 s
✗ failing 212 runs · 87% passed · not flaky · last failed 20 min ago · 7.1 s
⊘ not run in the last 30 days
```

A test that fails or is flaky also has a mark in the margin and on the scrollbar. Hover over the title for the numbers of
each browser and the last error.

## Install

```bash
moon run vscode-qa:package                                 # -> tools/vscode-qa/dist/vscode-qa.vsix
code --install-extension tools/vscode-qa/dist/vscode-qa.vsix
```

`cursor --install-extension` does the same for Cursor. The `.vsix` holds the native parser of the platform it was built on.

## Token

The extension needs a token of the QA service with the scope `read`. It takes the first of:

1. the one set with **DXOS QA: Set Token**, which VS Code keeps in its secret storage;
2. `DX_QA_TOKEN`, with `DX_QA_URL`, from the environment VS Code was started with;
3. the same two from `.secrets/qa.env` in the checkout, or in the primary checkout of a worktree;
4. what `pnpm qa login` stored in `~/.config/dxos/qa.env`.

The status bar says when there is no token, or when the service could not be read. Nothing else does.

| Setting                | Default                              |                                                                   |
| ---------------------- | ------------------------------------ | ----------------------------------------------------------------- |
| `dxosQa.url`           | `https://qa-service.dxos.workers.dev` | Set by the user only; a workspace cannot send the token elsewhere |
| `dxosQa.days`          | 30                                   | How many days of runs are counted                                 |
| `dxosQa.branch`        |                                      | Count only one branch, such as `main`                             |
| `dxosQa.refreshMinutes` | 30                                  | How old the results may get                                       |
| `dxosQa.codeLens`      | true                                 | The lines; the marks and hovers stay without them                 |

## What the numbers mean

- **Runs** are of every branch, CI and local, and leave out those that skipped the test. A test that runs in two browsers
  adds up both. When a CI job was run again, all its attempts are one run.
- **Passed** counts a run in which the test failed and then passed. **Flaky** says how many of the runs were like that.
- **Failing** means that the last run failed, in at least one browser or, for a flow, in at least one of its tests.
- A **flow** adds up the tests its `automated:` lists and those that name the flow themselves. A recorded demo checks
  nothing, so it is mentioned and does not count.

Titles are read from the source. A title that is only known when the test runs, as with `test.each` or a template with values,
gets no line.

All results come in one request, are kept on disk for every window, and are read again when they are old and the window
is in use.
