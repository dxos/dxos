# @dxos/plugin-github

## 0.18.0

### Minor Changes

- 73b5fbd: A space's Development section has a Pull requests page that lists its pull requests. Opening Composer at `/?githubPullRequest=<github.com link>` opens that pull request, importing it if needed, at the file and line the link points to. `@dxos/ui-editor` exports `findDiffLine`, which finds the element showing a given line of a rendered diff.
- 7793d69: A space with a GitHub connection of your own account reads GitHub itself as objects while `@dxos/plugin-orm` is enabled: repositories, issues, pull requests, users and organizations are among the space's `Repo`, `Issue`, `PullRequest`, `Person` and `Organization` objects, read from GitHub as a view queries them and stored nowhere. A query with a filter or text is a GitHub search; a query with neither reads what the connected account has. GitHub gives the first 1,000 results of a search, and an answer cut there is reported truncated. The plugin gives the assistant a "GitHub search" skill for these types. A connection of the GitHub App connector does not mount GitHub.
  
  `@dxos/echo-orm` gains a `GitHub` service profile for its HTTP adapter. A `ServiceProfile` can now report that matching records remain which the service does not give (`HttpRecords.cut`), reads each answer with the request it answers (`response(response, request)`, a breaking change for a profile of your own), and can take inclusive bounds (`inclusiveBounds`). A `SourceAdapter` can say it follows no ref inside one query (`joinless`), which the HTTP adapter does: the federator then joins two types of that source as it joins two sources, so a query that walks a ref backwards (the issues of a repository) is answered, and the mounted types work under `@dxos/echo-graphql`. A `ServiceProfile` can take more values of one filter than of another (`maxValues`); the GitHub profile sends several repositories or owners as one search. The HTTP adapter keeps each record a service gave for 30 seconds and answers a read of the same row by its key from it, so following a ref of a row a list just gave costs no request; `recordTtl` sets the time, and 0 turns it off.
  
  `@dxos/echo-graphql` answers a derived list field (`issueByRepository`, a relation field) for all the parents of one list with one query, where it ran one for each parent. A list with a `limit` reads the limit of each parent or `batchLimit` (a new option of `execute`, 100 by default), whichever is more, and when the answer fills that, the field's path is in `extensions.truncated` of the result.
  
  `Issue` gains optional `repository`, `createdAt` and `updatedAt`, and `Repo` gains optional `language` and `stars`.
  
  `@dxos/react-ui-canvas`: `fitNodes` takes `{ path: 'straight' }` to pan to the nodes at the zooms of its two ends, where the default `arc` zooms out and back in on the way.
- 473b6fa: Every pull request pill, card and list row carries a review mark: "Approved" for any approval of the head commit, stored or just read, "Review pending" for an open pull request nobody answered, "Not reviewed" for a draft, merged or closed one, and "Review unknown" while its reviews were never read. "Approval unconfirmed" is gone: `PullRequest.Approval` has no `unconfirmed` state, `PullRequest.getReviewMark` replaces `approvalLabel` and `describeApproval`, and `PullRequestApproval` takes the pull request's `state` and whether it was `reviewed`. Link chips use digits of one width.
  
  The Pull requests page has a Refresh button, which reads the listed pull requests that are not merged from GitHub at once and says when some were not read. `RefreshPullRequests` takes `all` to include the pull requests a repository sync covers, and reports the ones its limits left out as `skipped`.

### Patch Changes

- c0626bd: Gemini models can write up to 64,000 tokens, thinking included, where a turn that needed much thought used to end without a reply, and a chat goes on after a tool call that carries no signature. A task list that was hidden draws its rows when shown again, and a double-click into a document on a board puts the caret at the pointer. Pull request walkthroughs are written by Gemini 4 Carbon. A parallel thread is titled by what was asked, without the notes the system adds and with a link shown as its label.
- e8c6b1a: Match pull-request card header and markdown link chip icons to the pull request's state (open, draft, merged, closed), heal stale stored pull requests on preview, and poll unbound in-flight pull requests every 5 minutes.
- Updated dependencies [6182ac4]
- Updated dependencies [7f6439e]
- Updated dependencies [e5add47]
- Updated dependencies [05d19a3]
- Updated dependencies [f1eb193]
- Updated dependencies [567b33e]
- Updated dependencies [0064379]
- Updated dependencies [9eabc10]
- Updated dependencies [3250c0d]
- Updated dependencies [3caa642]
- Updated dependencies [95565bc]
- Updated dependencies [70fd4dc]
- Updated dependencies [8352d6b]
- Updated dependencies [38ced3f]
- Updated dependencies [a457f12]
- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [72a12c0]
- Updated dependencies [5b12b57]
- Updated dependencies [3cc0e57]
- Updated dependencies [62415d8]
- Updated dependencies [f3b7b73]
- Updated dependencies [b3a4549]
- Updated dependencies [1ae3f18]
- Updated dependencies [a5df320]
- Updated dependencies [89a0c8f]
- Updated dependencies [ab30077]
- Updated dependencies [29e7b76]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [e7a9b24]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [38f956b]
- Updated dependencies [908e4a3]
- Updated dependencies [ee87f38]
- Updated dependencies [d717aaa]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [3f25f94]
- Updated dependencies [77f7838]
- Updated dependencies [6f5a3c5]
- Updated dependencies [695e9c0]
- Updated dependencies [6bb46d6]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [174b0e2]
- Updated dependencies [a7af8ed]
- Updated dependencies [c0626bd]
- Updated dependencies [73b5fbd]
- Updated dependencies [2464771]
- Updated dependencies [664db09]
- Updated dependencies [0471a3a]
- Updated dependencies [06e681f]
- Updated dependencies [7e2aa6f]
- Updated dependencies [48c6e00]
- Updated dependencies [2c50285]
- Updated dependencies [5dab0a2]
- Updated dependencies [fedb60b]
- Updated dependencies [cc0397f]
- Updated dependencies [94efc6d]
- Updated dependencies [52152cd]
- Updated dependencies [37c0c6c]
- Updated dependencies [cc0397f]
- Updated dependencies [b70d657]
- Updated dependencies [4331354]
- Updated dependencies [b382ee0]
- Updated dependencies [7793d69]
- Updated dependencies [8c5fbc4]
- Updated dependencies [352c3fc]
- Updated dependencies [bd603b7]
- Updated dependencies [5780381]
- Updated dependencies [b04f8c0]
- Updated dependencies [b930857]
- Updated dependencies [7690d3c]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [5080a7d]
- Updated dependencies [02584ce]
- Updated dependencies [8af364f]
- Updated dependencies [a218123]
- Updated dependencies [52312c9]
- Updated dependencies [cc0397f]
- Updated dependencies [6dc833e]
- Updated dependencies [e446686]
- Updated dependencies [d3c40db]
- Updated dependencies [2718cd4]
- Updated dependencies [4e894d8]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [41b45cf]
- Updated dependencies [b11bcdc]
- Updated dependencies [c9e6cdc]
- Updated dependencies [ad06e1e]
- Updated dependencies [32f7615]
- Updated dependencies [676fd45]
- Updated dependencies [49790f7]
- Updated dependencies [ac46f00]
- Updated dependencies [0d57954]
- Updated dependencies [04121a9]
- Updated dependencies [fa9d751]
- Updated dependencies [cc0397f]
- Updated dependencies [5a43453]
- Updated dependencies [2a3c74c]
- Updated dependencies [5898a9c]
- Updated dependencies [0d5f1c0]
- Updated dependencies [545ec28]
- Updated dependencies [acb123f]
- Updated dependencies [65b8f0d]
- Updated dependencies [1b4efd0]
  - @dxos/app-toolkit@0.18.0
  - @dxos/compute@0.18.0
  - @dxos/echo@0.18.0
  - @dxos/ai@0.18.0
  - @dxos/app-framework@0.18.0
  - @dxos/protocols@0.18.0
  - @dxos/echo-client@0.18.0
  - @dxos/react-ui-menu@0.18.0
  - @dxos/types@0.18.0
  - @dxos/ui-editor@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/plugin-document@0.18.0
  - @dxos/react-ui-task@0.18.0
  - @dxos/react-ui-components@0.18.0
  - @dxos/react-ui-form@0.18.0
  - @dxos/plugin-client@0.18.0
  - @dxos/plugin-connector@0.18.0
  - @dxos/echo-graphql@0.18.0
  - @dxos/react-ui-editor@0.18.0
  - @dxos/schema@0.18.0
  - @dxos/link@0.18.0
  - @dxos/plugin-space@0.18.0
  - @dxos/plugin-preview@0.18.0
  - @dxos/echo-orm@0.18.0
  - @dxos/plugin-orm@0.18.0
  - @dxos/app-graph@0.18.0
  - @dxos/halo@0.18.0
  - @dxos/react-ui-list@0.18.0
  - @dxos/plugin-crx@0.18.0
  - @dxos/plugin-search@0.18.0
  - @dxos/echo-doc@0.18.0
  - @dxos/echo-query@0.18.0
  - @dxos/echo-react@0.18.0
  - @dxos/react-client@0.18.0
  - @dxos/react-ui-markdown@0.18.0
  - @dxos/react-ui-query@0.18.0
  - @dxos/react-ui-attention@0.18.0
  - @dxos/react-ui-masonry@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/graph@0.18.0
  - @dxos/sql-sqlite@0.18.0
  - @dxos/lit-ui@0.18.0
  - @dxos/errors@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/util@0.18.0
  - @dxos/ui-types@0.18.0

## 0.17.0

### Minor Changes

- 11efa00: GitHub sync can now sync repository files with objects both ways: `EnableGitHubFileSync` adds a file binding to a synced repository, and a plugin contributes `GitHubCapabilities.FileMapping` to say which files become which objects. plugin-code maps `.mdl` files to `Spec`s, so remote edits merge into a spec as of its last sync and Composer edits are committed to a `composer/<spaceId>` branch with one pull request. `TextMerge` (`@dxos/plugin-github/TextMerge`) is the shared merge helper for Text-backed mappings. A local repository description edit is now merged against a fresh read of GitHub before it is pushed, so it no longer overwrites a GitHub edit made since the last hourly read.
- 2bba392: GitHub sync now binds each repository as a `Repo` and polls it every 3 minutes on EDGE: one conditional request when nothing changed, and one GraphQL batch for changed pull requests, which are stored as `PullRequest` objects (with repository, head commit, checks, review decision and closed issues) instead of Tasks. `PullRequest` gains the optional `repository`, `headSha`, `checks`, `reviewDecision` and `closes` fields. `SyncGitHubRepositories` now reports `{ bindings, notModified, requests, pulled, pushed }`.
- 4510d8c: The Cmd+K search dialog offers actions on the typed text above its results, contributed through the new `SearchCapabilities.QueryAction`; a dialog opened as an object picker offers none. Pasting a GitHub pull request URL or typing `owner/repo#123` offers "Import owner/repo#123 from GitHub"; picking it imports the pull request into the current space and opens it.

### Patch Changes

- 8b721f9: The Composer agent and the MCP server can now turn on GitHub file sync: `EnableGitHubFileSync` is a visible operation and a tool of the GitHub skill.
- 1a7551c: GitHub sync no longer repeats the same backfill chunk forever when more than ten pages of issues were updated within a few seconds, and a locally edited repository description is pushed even when GitHub reports no other changes.
- fbafcab: GitHub pull request operations (`GetPullRequestStatus`, `SyncPullRequest`, review verbs) load the pull request when it arrives as a ref that is not yet loaded, as it does in a nested call from another plugin's bundle on EDGE.
- 80818bc: A project's repositories are one ordered list, the `Repo.RepositoriesAnnotation` on the project, read with `Repo.getRepositories` and written with `Repo.setRepositories`. The first repository is the one bare issue numbers resolve against and the one a cloud coding agent starts in. plugin-code edits the list in the overview's Software group, above plugin-claude's code folder. A cloud session checks out the project's repositories in their order, then the repositories bound to the chat, each once. Agents edit the list with plugin-code's `CodeOperation.UpdateProjectRepositories` (tool `code-update-project-repositories`), the one tool of its new Project Repositories skill (`org.dxos.skill.code.repositories`).

  The project overview puts the most-used parts first. The name and description are edited in place, with the status as a pill in the top right corner, and both line up with the section headings. `Project`'s status carries an option table (title, hue and icon), so the pill reads Active, Paused, Blocked or Ended in its colour. Then come Notes, Artifacts (six at most until Show all), Milestones (each with its tasks' progress, and a button that opens the Tasks tab filtered to that milestone) and Specs, then a Config section of folded groups, each with a summary of what it holds. The project's own Agent group holds the instructions, skills and context. Other plugins declare groups with `ProjectCapabilities.ConfigGroup`: each field is a schema plus a function from the project to a writable atom, and the overview's form renders and writes it with no UI of the plugin's own. plugin-code declares Software with the project's repositories, and plugin-claude adds the project's code folder on this device, which the desktop app can still choose with its folder picker. A config field's `order` sorts the fields of a group several plugins fill.

  plugin-tasks' task list has a milestone filter beside its sort and grouping, kept per device with the rest of the list's view state. It keeps the tasks under the milestone, sub-tasks that inherit it included, with the ancestors of each.

  react-ui-form's `FormPresentation` gains `title` and `plain`, which render a text field alone as a page's title or as body text, and `section`, which renders an array as a section of its own, its add button on the heading's row. A field override takes a `presentation` of its own in place of the form's `layout`. react-ui's Input has `title` and `plain` variants for it, and Textarea a `plain` one: no well and no inset, and a plain Textarea is as tall as its text. A form's sections leave a wider gap between each other than between their rows, and a form's array rows start on the form's edge. An array field whose label is hidden keeps the label as its list's accessible name, and a text field drawn with no label takes it as its control's. A field override also takes an `action` (`FormFieldAction`): a button at the end of a text control that sets the field's value from what its function returns.

  Breaking:

  - `Project` 0.8.0 drops `repo`, `repositories` and `session`. plugin-projects' migration moves `repo` and then `repositories` into the annotation, each repository once, and drops `session`. Migrated projects cannot be read by an older build.
  - Delegating a task no longer seeds the chat's session config from its project, since `Project.session` is gone.
  - `Project`'s schema no longer has a Repositories field. The overview shows the list, in its Software group, only while plugin-code is enabled, which enabling plugin-claude also does.
  - A generic object update no longer reaches a project's repositories. The GitHub skill points an agent at the Project Repositories skill instead.
  - `ProjectSurface.Settings` is gone. Declare a `ProjectCapabilities.ConfigGroup` instead.

- a8e68c5: A spec's features are embedded in its document as `![name](echo:///id)`, drawn as editable sections, and the text decides which features the spec holds and in what order. `/feature` at the end of a paragraph makes it a feature, and moving, deleting or undoing an embed does the same to the feature. Every feature gets a block id (`F-n`) and every requirement an id under it as soon as it exists, and ids are kept when features move. The local and GitHub file syncs read and write `feat` blocks through the new `SpecDocumentCodec` capability, and export rewrites only the blocks that changed. Breaking: `Feature` is now 0.4.0, and its `specs` field moved to meta foreign keys (`Feature.getSources`, `Feature.getBlockId`), with a migration. `deus changelog check` reads a fence holding several decisions as one entry each. `StubWidget` no longer accepts another widget's DOM, which kept a kept-alive widget from rendering twice.
- Updated dependencies [c9a38c1]
- Updated dependencies [b6d1c9c]
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [2ffc301]
- Updated dependencies [c1f845f]
- Updated dependencies [9cb96c7]
- Updated dependencies [caa28b3]
- Updated dependencies [812ae94]
- Updated dependencies [cb058b9]
- Updated dependencies [a458aef]
- Updated dependencies [73ed632]
- Updated dependencies [710da43]
- Updated dependencies [cab57d0]
- Updated dependencies [df16fba]
- Updated dependencies [e8029c3]
- Updated dependencies [f142d06]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [cfc5c42]
- Updated dependencies [7a8b279]
- Updated dependencies [b97d8ea]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [498840b]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [6a37f4b]
- Updated dependencies [d45bf58]
- Updated dependencies [f82b258]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
- Updated dependencies [b3a41d3]
- Updated dependencies [0737c44]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [9d30049]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [f37ae92]
- Updated dependencies [416201f]
- Updated dependencies [3aef671]
- Updated dependencies [13bc40d]
- Updated dependencies [59b9d5a]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [2176f79]
- Updated dependencies [2bba392]
- Updated dependencies [38ebf5e]
- Updated dependencies [9d66bcd]
- Updated dependencies [592fdad]
- Updated dependencies [49df146]
- Updated dependencies [a18cb35]
- Updated dependencies [b15e5c3]
- Updated dependencies [ece15ab]
- Updated dependencies [6ba7a88]
- Updated dependencies [074e3e6]
- Updated dependencies [92ef425]
- Updated dependencies [17a9e75]
- Updated dependencies [2f4eb26]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [09d8716]
- Updated dependencies [a843e27]
- Updated dependencies [27b3290]
- Updated dependencies [45e1c93]
- Updated dependencies [03ee407]
- Updated dependencies [6fd1079]
- Updated dependencies [2d585c2]
- Updated dependencies [0166448]
- Updated dependencies [392bed0]
- Updated dependencies [34643a3]
- Updated dependencies [f86f10e]
- Updated dependencies [c9c3867]
- Updated dependencies [80818bc]
- Updated dependencies [aedf119]
- Updated dependencies [8554a26]
- Updated dependencies [80c25fe]
- Updated dependencies [20a14b9]
- Updated dependencies [5970ed3]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [1a06754]
- Updated dependencies [aa1cde1]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [f071de2]
- Updated dependencies [f175a2d]
- Updated dependencies [9c5af4a]
- Updated dependencies [ed0d367]
- Updated dependencies [2cebedc]
- Updated dependencies [7da5d17]
- Updated dependencies [8d7d5e1]
- Updated dependencies [d159a7d]
- Updated dependencies [4510d8c]
- Updated dependencies [4be51c3]
- Updated dependencies [f299590]
- Updated dependencies [ca2a4a8]
- Updated dependencies [fba77f7]
- Updated dependencies [02254b0]
- Updated dependencies [bf1dc0c]
- Updated dependencies [4514d15]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [7e07e49]
- Updated dependencies [6cd526c]
- Updated dependencies [b159f41]
- Updated dependencies [97de470]
- Updated dependencies [3b37cd1]
- Updated dependencies [bdb73fb]
- Updated dependencies [39f6b21]
- Updated dependencies [a8e68c5]
- Updated dependencies [9f2cacf]
- Updated dependencies [9864a15]
- Updated dependencies [101f620]
- Updated dependencies [8a66e4e]
- Updated dependencies [8e2f718]
- Updated dependencies [d00cc85]
- Updated dependencies [0a14251]
- Updated dependencies [768db81]
- Updated dependencies [841c4f7]
- Updated dependencies [10b3963]
- Updated dependencies [e7ca5d7]
- Updated dependencies [e1d537b]
- Updated dependencies [1a0fff1]
- Updated dependencies [901c1e4]
- Updated dependencies [c1c6cf4]
- Updated dependencies [6f27147]
- Updated dependencies [e67aa80]
- Updated dependencies [df65316]
  - @dxos/types@0.17.0
  - @dxos/plugin-markdown@0.17.0
  - @dxos/app-toolkit@0.17.0
  - @dxos/echo@0.17.0
  - @dxos/ai@0.17.0
  - @dxos/plugin-space@0.17.0
  - @dxos/app-graph@0.17.0
  - @dxos/react-ui-attention@0.17.0
  - @dxos/react-ui@0.17.0
  - @dxos/ui-types@0.17.0
  - @dxos/compute@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/ui-editor@0.17.0
  - @dxos/app-framework@0.17.0
  - @dxos/react-ui-editor@0.17.0
  - @dxos/plugin-search@0.17.0
  - @dxos/react-ui-form@0.17.0
  - @dxos/react-ui-masonry@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/link@0.17.0
  - @dxos/react-ui-list@0.17.0
  - @dxos/util@0.17.0
  - @dxos/react-client@0.17.0
  - @dxos/react-ui-menu@0.17.0
  - @dxos/plugin-connector@0.17.0
  - @dxos/plugin-crx@0.17.0
  - @dxos/plugin-preview@0.17.0
  - @dxos/react-ui-query@0.17.0
  - @dxos/echo-doc@0.17.0
  - @dxos/echo-query@0.17.0
  - @dxos/echo-react@0.17.0
  - @dxos/schema@0.17.0
  - @dxos/react-ui-markdown@0.17.0
  - @dxos/react-ui-components@0.17.0
  - @dxos/lit-ui@0.17.0
  - @dxos/effect@0.17.0
  - @dxos/graph@0.17.0
  - @dxos/log@0.17.0
  - @dxos/errors@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/echo@0.16.0
  - @dxos/plugin-space@0.16.0
  - @dxos/react-client@0.16.0
  - @dxos/plugin-connector@0.16.0
  - @dxos/plugin-crx@0.16.0
  - @dxos/plugin-markdown@0.16.0
  - @dxos/plugin-preview@0.16.0
  - @dxos/app-framework@0.16.0
  - @dxos/app-graph@0.16.0
  - @dxos/app-toolkit@0.16.0
  - @dxos/react-ui-attention@0.16.0
  - @dxos/react-ui-components@0.16.0
  - @dxos/react-ui-editor@0.16.0
  - @dxos/react-ui-form@0.16.0
  - @dxos/react-ui-list@0.16.0
  - @dxos/react-ui-markdown@0.16.0
  - @dxos/react-ui-masonry@0.16.0
  - @dxos/react-ui-menu@0.16.0
  - @dxos/react-ui-query@0.16.0
  - @dxos/compute@0.16.0
  - @dxos/link@0.16.0
  - @dxos/echo-react@0.16.0
  - @dxos/types@0.16.0
  - @dxos/ui-editor@0.16.0
  - @dxos/ai@0.16.0
  - @dxos/echo-query@0.16.0
  - @dxos/effect@0.16.0
  - @dxos/errors@0.16.0
  - @dxos/graph@0.16.0
  - @dxos/keys@0.16.0
  - @dxos/log@0.16.0
  - @dxos/util@0.16.0
  - @dxos/protocols@0.16.0
  - @dxos/lit-ui@0.16.0
  - @dxos/ui-types@0.16.0

## 0.15.0

### Patch Changes

- 1b33a84: `Listbox.Content` and `OrderedList.Content` no longer scroll themselves: wrap them in the new `Listbox.Viewport` / `OrderedList.Viewport` for a list that owns its scrolling, and leave them bare inside a host that scrolls. Breaking: the `scroll` prop is removed (drop `scroll={false}`; wrap lists that relied on the default in a `Viewport`). `Listbox.Root` gains `onHighlightChange`, rows laid out with Root `columns` centre their parts, card icons default one size step larger, and the GitHub pull request's checks list is compact, navigable with the arrow keys, and scrolls with its tab.
- Updated dependencies [3b03db7]
- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [9b2a2c0]
- Updated dependencies [94ec06d]
- Updated dependencies [419bf9a]
- Updated dependencies [3aed53a]
- Updated dependencies [ed8df23]
- Updated dependencies [0f6457d]
- Updated dependencies [94d4f85]
- Updated dependencies [b6ae19d]
- Updated dependencies [b82150a]
- Updated dependencies [0420f87]
- Updated dependencies [cd70a43]
- Updated dependencies [0d81167]
- Updated dependencies [45ab961]
- Updated dependencies [71fc002]
- Updated dependencies [1b33a84]
- Updated dependencies [16bde33]
- Updated dependencies [417247b]
- Updated dependencies [1bc475e]
- Updated dependencies [d250ed2]
- Updated dependencies [ef9aea9]
- Updated dependencies [5162e12]
- Updated dependencies [55bdf55]
- Updated dependencies [9b9a4ca]
- Updated dependencies [b7fe13f]
- Updated dependencies [37edd53]
- Updated dependencies [098a536]
- Updated dependencies [6a02061]
- Updated dependencies [1bddc93]
- Updated dependencies [25af912]
- Updated dependencies [7b47951]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
- Updated dependencies [2b6a93a]
- Updated dependencies [743604d]
  - @dxos/ui-editor@0.15.0
  - @dxos/plugin-space@0.15.0
  - @dxos/react-ui@0.15.0
  - @dxos/echo@0.15.0
  - @dxos/compute@0.15.0
  - @dxos/app-framework@0.15.0
  - @dxos/protocols@0.15.0
  - @dxos/ai@0.15.0
  - @dxos/react-ui-components@0.15.0
  - @dxos/link@0.15.0
  - @dxos/plugin-markdown@0.15.0
  - @dxos/react-ui-editor@0.15.0
  - @dxos/app-toolkit@0.15.0
  - @dxos/echo-query@0.15.0
  - @dxos/echo-react@0.15.0
  - @dxos/react-ui-form@0.15.0
  - @dxos/react-ui-markdown@0.15.0
  - @dxos/react-ui-query@0.15.0
  - @dxos/plugin-connector@0.15.0
  - @dxos/plugin-crx@0.15.0
  - @dxos/plugin-preview@0.15.0
  - @dxos/app-graph@0.15.0
  - @dxos/react-client@0.15.0
  - @dxos/react-ui-attention@0.15.0
  - @dxos/react-ui-list@0.15.0
  - @dxos/react-ui-masonry@0.15.0
  - @dxos/react-ui-menu@0.15.0
  - @dxos/types@0.15.0
  - @dxos/effect@0.15.0
  - @dxos/graph@0.15.0
  - @dxos/util@0.15.0
  - @dxos/lit-ui@0.15.0
  - @dxos/errors@0.15.0
  - @dxos/keys@0.15.0
  - @dxos/log@0.15.0
  - @dxos/ui-types@0.15.0

## 0.14.0

### Minor Changes

- 8c016fc: Spaces holding pull requests now get one hourly EDGE trigger that refreshes their open and draft pull requests from GitHub in bounded batches, so their state no longer goes stale until someone opens them.

### Patch Changes

- 626e774: The pull request checks list shows how long each running check has been going, counting up live.
- Updated dependencies [0715304]
- Updated dependencies [085dcb1]
- Updated dependencies [b0e4b60]
- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [ec6da5a]
- Updated dependencies [a1e64db]
- Updated dependencies [28bb45b]
- Updated dependencies [1eed6b1]
- Updated dependencies [6847fe2]
- Updated dependencies [385f3ce]
- Updated dependencies [1819960]
- Updated dependencies [eb5d14d]
- Updated dependencies [2112757]
- Updated dependencies [27b542c]
- Updated dependencies [4820c02]
- Updated dependencies [5324de6]
  - @dxos/app-framework@0.14.0
  - @dxos/plugin-markdown@0.14.0
  - @dxos/react-ui-form@0.14.0
  - @dxos/react-ui@0.14.0
  - @dxos/react-ui-list@0.14.0
  - @dxos/compute@0.14.0
  - @dxos/echo@0.14.0
  - @dxos/plugin-space@0.14.0
  - @dxos/react-ui-masonry@0.14.0
  - @dxos/effect@0.14.0
  - @dxos/plugin-connector@0.14.0
  - @dxos/plugin-crx@0.14.0
  - @dxos/plugin-preview@0.14.0
  - @dxos/app-toolkit@0.14.0
  - @dxos/app-graph@0.14.0
  - @dxos/react-client@0.14.0
  - @dxos/react-ui-attention@0.14.0
  - @dxos/react-ui-components@0.14.0
  - @dxos/react-ui-editor@0.14.0
  - @dxos/react-ui-markdown@0.14.0
  - @dxos/react-ui-menu@0.14.0
  - @dxos/react-ui-query@0.14.0
  - @dxos/ai@0.14.0
  - @dxos/link@0.14.0
  - @dxos/echo-query@0.14.0
  - @dxos/echo-react@0.14.0
  - @dxos/types@0.14.0
  - @dxos/ui-editor@0.14.0
  - @dxos/graph@0.14.0
  - @dxos/protocols@0.14.0
  - @dxos/errors@0.14.0
  - @dxos/keys@0.14.0
  - @dxos/log@0.14.0
  - @dxos/util@0.14.0
  - @dxos/lit-ui@0.14.0
  - @dxos/ui-types@0.14.0

## 0.13.0

### Minor Changes

- 64f1a7a: The pull request type opens as a triage list of every pull request in the space, showing each one's repository, title, CI checks, tracking tasks and state, ordered by relevance or time; its filter, sort and grouping persist per device. `@dxos/react-ui-menu` gains generic `SortMenu`/`GroupMenu`, `@dxos/react-ui-query` gains `usePersistentQuery`, and `PullRequest` now records GitHub's `createdAt`/`updatedAt`.

### Patch Changes

- Updated dependencies [ecd099a]
- Updated dependencies [bbe9f18]
- Updated dependencies [d2a6aad]
- Updated dependencies [162fd6d]
- Updated dependencies [aad3e41]
- Updated dependencies [44b7b80]
- Updated dependencies [bb2b672]
- Updated dependencies [c6922ce]
- Updated dependencies [cb1e218]
- Updated dependencies [1ef899b]
- Updated dependencies [1b2e9f3]
- Updated dependencies [5a27d5c]
- Updated dependencies [32f32a0]
- Updated dependencies [dc16fdd]
- Updated dependencies [66727e3]
- Updated dependencies [469e7f7]
- Updated dependencies [665261a]
- Updated dependencies [68dc875]
- Updated dependencies [2e96a73]
- Updated dependencies [ab1bddf]
- Updated dependencies [ec9f207]
- Updated dependencies [945092e]
- Updated dependencies [c531b05]
- Updated dependencies [eb14798]
- Updated dependencies [3672aff]
- Updated dependencies [2f95d25]
- Updated dependencies [69a4a85]
- Updated dependencies [c7cc480]
- Updated dependencies [7d222fc]
- Updated dependencies [e99ee70]
- Updated dependencies [161f994]
- Updated dependencies [ff92c50]
- Updated dependencies [3e73e53]
- Updated dependencies [7a177b9]
- Updated dependencies [9ab98cd]
- Updated dependencies [8fc641a]
- Updated dependencies [38e2ddb]
- Updated dependencies [1894fc1]
- Updated dependencies [246ee3c]
- Updated dependencies [8ebe8d6]
- Updated dependencies [596728d]
- Updated dependencies [64f1a7a]
- Updated dependencies [7715216]
- Updated dependencies [1b37aa8]
- Updated dependencies [1737cad]
- Updated dependencies [321c99f]
- Updated dependencies [3d05b7f]
- Updated dependencies [6a7bed4]
- Updated dependencies [3022878]
- Updated dependencies [c2a300a]
- Updated dependencies [17008f0]
- Updated dependencies [6ea9d4d]
- Updated dependencies [dde8f43]
- Updated dependencies [4f8e566]
- Updated dependencies [fcbb5c4]
- Updated dependencies [a449958]
- Updated dependencies [49731e1]
  - @dxos/react-ui-menu@0.13.0
  - @dxos/compute@0.13.0
  - @dxos/react-ui@0.13.0
  - @dxos/echo@0.13.0
  - @dxos/react-ui-form@0.13.0
  - @dxos/ai@0.13.0
  - @dxos/util@0.13.0
  - @dxos/types@0.13.0
  - @dxos/plugin-space@0.13.0
  - @dxos/plugin-markdown@0.13.0
  - @dxos/ui-editor@0.13.0
  - @dxos/app-toolkit@0.13.0
  - @dxos/app-framework@0.13.0
  - @dxos/react-ui-attention@0.13.0
  - @dxos/react-ui-editor@0.13.0
  - @dxos/plugin-connector@0.13.0
  - @dxos/plugin-crx@0.13.0
  - @dxos/plugin-preview@0.13.0
  - @dxos/app-graph@0.13.0
  - @dxos/react-client@0.13.0
  - @dxos/react-ui-components@0.13.0
  - @dxos/react-ui-list@0.13.0
  - @dxos/react-ui-markdown@0.13.0
  - @dxos/react-ui-masonry@0.13.0
  - @dxos/react-ui-query@0.13.0
  - @dxos/link@0.13.0
  - @dxos/echo-query@0.13.0
  - @dxos/echo-react@0.13.0
  - @dxos/effect@0.13.0
  - @dxos/graph@0.13.0
  - @dxos/log@0.13.0
  - @dxos/protocols@0.13.0
  - @dxos/lit-ui@0.13.0
  - @dxos/errors@0.13.0
  - @dxos/keys@0.13.0
  - @dxos/ui-types@0.13.0

## 0.12.0

### Minor Changes

- 004f3f5: The pull request article shows a status strip again: the pull request's reference and title, and
  whether it is open, merged or closed, whether it is approved or has changes requested, and whether CI
  is passing. `GetPullRequestStatus` now also returns the review verdict (`review`) and the number of
  approving reviewers (`approvals`), read from each reviewer's latest review.
- 9281e5b: Re-sync a pull request from GitHub when its article or card is shown (at most once every five minutes per pull request): the new `SyncPullRequest` operation writes back whichever of its title, state, description, branches and size changed, so a stored pull request no longer goes stale between repository syncs.
- ee13bbd: Add an "Import pull request" command that takes a github.com link or `owner/repo#number`, files the pull request in the active space and opens it — no repository sync required. The review article's subject is now the pull request itself rather than its walkthrough, so one that has not been narrated yet still opens, with a "Generate walkthrough" action on its toolbar; where a walkthrough exists it renders as before and the action regenerates it.
- 8f372ce: Add an `AppSurface.CardMenu` role and `CardMenuSlot`, so plugins can contribute items to a card header's menu. A pull request card's menu now offers "Open walkthrough", or "Generate walkthrough" when there is none yet. The walkthrough article shows the pull request's number, state and CI status, and can approve the pull request, post a comment, comment on a single diff line (`diffBlocks({ onLineComment })`) or copy its link. `AnchorWidget` accepts a leading icon, which pull request link chips use.
- f962a7d: Add a `Repo` type (a host-agnostic source repository, with provenance carried by foreign keys) and `Project.repo` naming the repository a project's work lands in. `#123` in markdown now decorates as a link to the issue or pull request, contributed by `@dxos/plugin-github` and resolved against the owning project's repository, then the repository its task set mirrors, then the single repository a space mirrors; a space with none or several leaves the text alone. The outline accepts host-contributed editor extensions so a plugin's decoration can reach it, and `hashtag()` no longer claims a bare number.

  The task list renders a task's description as markdown on its own row, marks the selected row, keeps its create row on screen, and reveals the delete affordance on hover or keyboard focus only. `Popover.Arrow` renders again: the popover content clipped its own overflow, and Radix positions the arrow as a child of that content straddling its edge, so clipping moved to `Popover.Viewport`.

- b2a44d6: Cards and dialogs each sit one level lower on the surface ladder: a card takes the canvas's `base` level and a dialog (with sheets and drawers) the `raised` level, so both read darker in the dark theme and closer to the canvas in the light one. The `elevation` prop's explicit levels are unchanged, and `Select`'s list moves to the popup level with menus rather than following dialogs down.

  The editor's widget machinery is split from what it matches. `widgets` owns the decoration field, the portal lifecycle (`widgetHost({ setWidgets, bookmarks })`), the `widgetContextEffect`/`widgetResetEffect`/`widgetUpdateEffect` effects and bookmark navigation; `xmlTags({ registry })` is the XML element matcher and `linkWidgets({ match, link, image })` the markdown link matcher, with `matchSchemes`, `matchHosts` and `matchPattern` to build a `(url) => boolean`. `objectLinks()` is the `dxn:`/`echo:` case with the anchor chip as its default inline widget and an optional block `image` widget; the `urlSchemes` field on a registry entry and the shared `xmlWidgetRegistry` are gone, and `XmlWidgetProps`/`XmlWidgetState`/`xmlTag*Effect` are `WidgetProps`/`WidgetState`/`widget*Effect`. A host composes `[widgetHost(…), xmlTags(…), objectLinks(…)]` instead of passing `setWidgets` to `xmlTags`. A plugin contributes its own matcher the same way: plugin-github's `githubLinks({ trigger, link })` turns repository, pull-request and issue URLs into anchor chips, contributed through `MarkdownCapabilities.ExtensionProvider`. The popover's lookup is now an extension point too: plugin-preview's `PreviewCapabilities.LinkResolver` is a multi capability each plugin answers for its own kind of link (the ECHO entity resolver is plugin-preview's own contribution), and plugin-github resolves a GitHub URL to an in-memory `Repo`, `PullRequest` or `Issue` — the latter two new host-agnostic types in `@dxos/types` beside `Repo` — fetched from the GitHub API with the space's connection token (anonymously without one) unless a host contributes a `GitHubCapabilities.LinkSource`. `GitHubCard` is the `CardContent` surface for all three, so the deck popover shows the PR or issue with no further wiring. The anchor chain names what it carries: `<dx-anchor eid>` (was `dxn`), `DxAnchorActivate.eid`, `PreviewLinkRef.eid` and `ObjectLinkProps.eid` hold an ECHO entity URI (`echo:///<id>`), and the legacy single-slash `echo:/<id>` spelling is retired from stories, tests and comments in favour of the canonical triple-slash form. A task's description takes the same contributions: `MarkdownEditable` and `TaskList.Edit` accept host extensions, and the task-set article passes what `MarkdownCapabilities.ExtensionProvider` contributes, so a GitHub URL in a description is a chip while editing. plugin-github's provider no longer needs a document for the URL matcher; only the bare `#123` decoration does.

- 98f7886: Walkthroughs of large pull requests are now planned into chapters and written a chapter at a time, so a change too big for one prompt is described rather than left to the appended diff. Lockfiles, build output and binaries are detected and named instead of rendered, and the prompt spends its budget on code instead.
- 78433b0: Walkthroughs: a pull request narrated as ONE markdown document, whose prose, headings and ```diff
  fences read as a single narrative.

  `diffBlocks()` claims a fence whose info line starts with `diff` and renders it as a diff chunk. The
  info line carries the review metadata: ` ```diff file=src/index.ts lines=66-99 lang=typescript `.
  Layout is `split`, `inline`, or `auto` (the default), which measures the block and falls back to a
  unified column in a narrow pane; code is syntax-highlighted by loading the language lazily.
  `walkthroughSidebar()` is a separate extension over the same reading of the document: a rail of
  sections with the files each touches and their change counts, with `walkthroughOutline()` exposing
  the same data to a host that would rather render its own panel.

  This is not `@codemirror/merge`: both of its views take the whole document as one side of one diff,
  which cannot express a document that is mostly prose with diffs embedded in it.

  `GenerateWalkthrough` produces such a document from a pull request. It fetches the pull request and
  its diff, has the model narrate the change in reading order, and stores a `Walkthrough` object
  holding the body as a plain string, the commit it was generated against, and a ref to the
  `PullRequest`. It is idempotent by commit unless `force` is set, and reports progress under a key
  derived from the pull request.

  The model never writes diff content: it emits empty fences naming a path and a line range, and a
  postprocess splices the real hunks in from the patch, then appends every hunk the prose did not
  claim. The artefact therefore always accounts for the whole change even when the model's reading of
  it is partial.

### Patch Changes

- 106d38a: Fix type-safety and synchronization issues found by an automated code review, including a shape-compatibility encoding bug that could silently drop a selected oneof field.
- 2443867: Open a GitHub pull request in Composer from the browser extension: a `plugin-crx` page action on
  `github.com/*/*/pull/*` invokes `ImportPullRequestFromSnapshot`, which reads the page's URL and
  delegates to the existing import (so a public pull request works with no GitHub connection).

  The extension's default Composer hosts are now `preview.composer.space` and `composer.space`.

- b63506b: `SessionConfig` (`@dxos/ai`) describes how an AI session runs — for now its model. **Breaking:** `Chat.model` (a ref whose URI was the model DXN) is replaced by `Chat.session: SessionConfig`, and `AgentService.Conversation.model` by `Conversation.session`; a model stored on an existing chat is not carried over, so that chat starts on the default once. `Project.session` sets the default for the sessions a project starts: a chat it creates, or one it delegates tasks to, is seeded from it (`Chat.seedSession`), and a model later picked in the chat stays the chat's own.

  `Tree` takes `indentGuides`, a vertical line down each open branch's children under the branch's chevron; a windowed tree draws it as per-row segments. The task list always shows them. **Changed geometry:** every tree indents each level by one block (`TREE_BLOCK`, 1.5rem — the icon plus a compact `IconButton`'s padding), which is also the width of the chevron column and the icon cell, so a child's chevron is centred under its parent's icon (previously an 8px step). A windowed tree now animates disclosure: opened rows fade in, and a close conceals the children before the branch collapses. A branch's count badge centres its number.

  The debug console's `report` command sends the title as the issue body when `--body` is omitted. `SystemIconButton.Clipboard` keeps a visible label through a copy, so a chip naming what it copies no longer changes size. A task's mnemonic chip renders in the monospace face, and a file card fits its image inside the card by default. Registry plugin cards carry a shadow, and the neutral surface (neutral tags, callouts, badges) is lighter in light mode.

- 29087d8: Approving a pull request now falls back to a marked conversation comment where GitHub refuses the review — the author's own pull request, or a token without review permission — so the verdict is recorded and an agent can detect that the pull request is good to land.
- 2ea03b8: Importing a pull request no longer fails when a space's GitHub connection holds a token GitHub has
  since rejected: the read is retried anonymously, which reaches any public pull request. A pull
  request that is genuinely out of reach now says so, naming the connection rather than the reference.
- f427665: A pull request action that fails because GitHub rejected the space's connection token now says so
  and points at reconnecting, instead of surfacing the raw HTTP error. A `401` reached the toast as
  `StatusCode: non 2xx status code (401 GET https://api.github.com/...)`, which named neither the
  cause nor anything the user could do about it.
- e4e320f: "Import pull request" now says when there is no space to import into, instead of doing nothing at all: the command is reachable from the root, which has no space of its own, so pressing Import with another workspace focused silently returned. The dialog stays open with the typed reference.
- e7462b0: Publish `@dxos/plugin-github`, `@dxos/plugin-crx` and `@dxos/crx-protocol`, so headless hosts such as the EDGE operation service can load the GitHub operations.
- 40b5f5e: The pull request article opens on an Overview tab: the description as markdown, with demo videos and
  screenshots from the artifacts bucket as pills that preview in place; the Claude Code and Composer
  preview footers as cards beside the media; and every check on the head commit with its outcome,
  duration and a link to its logs. The walkthrough moves to its own tab.
- 26f8347: The walkthrough puts a blank line before each section heading, reading a code fence closed only on a bare marker line and treating CRLF line endings as line endings.

  **Breaking:** `TaskMnemonic` no longer takes `classNames`; it renders its id in tabular numerals rather than monospace. A task row's ordinal carries `data-testid='taskList.item.ordinal'`.

- Updated dependencies [a92ea18]
- Updated dependencies [0280a6a]
- Updated dependencies [0c6c186]
- Updated dependencies [86d1482]
- Updated dependencies [af1c007]
- Updated dependencies [12461e1]
- Updated dependencies [4862c8e]
- Updated dependencies [106d38a]
- Updated dependencies [9049c30]
- Updated dependencies [6186edc]
- Updated dependencies [e3ceced]
- Updated dependencies [8363f12]
- Updated dependencies [a7f4329]
- Updated dependencies [155ca6f]
- Updated dependencies [24cbdff]
- Updated dependencies [c50f666]
- Updated dependencies [a7f4329]
- Updated dependencies [9477170]
- Updated dependencies [0524d38]
- Updated dependencies [e2eecf2]
- Updated dependencies [2800d03]
- Updated dependencies [4ececc6]
- Updated dependencies [96f94c2]
- Updated dependencies [c95def4]
- Updated dependencies [b47fd84]
- Updated dependencies [3c7b013]
- Updated dependencies [fd873d2]
- Updated dependencies [b1dc20c]
- Updated dependencies [ac71815]
- Updated dependencies [7c87626]
- Updated dependencies [c020513]
- Updated dependencies [6388838]
- Updated dependencies [592b00e]
- Updated dependencies [f82c78f]
- Updated dependencies [1a8043c]
- Updated dependencies [6d52561]
- Updated dependencies [520c34f]
- Updated dependencies [28b7621]
- Updated dependencies [9714c75]
- Updated dependencies [e954c0f]
- Updated dependencies [9ef5485]
- Updated dependencies [22bea85]
- Updated dependencies [a069511]
- Updated dependencies [066b35d]
- Updated dependencies [63fc847]
- Updated dependencies [b4ceea2]
- Updated dependencies [bdb02cd]
- Updated dependencies [48eb05d]
- Updated dependencies [4a0b78b]
- Updated dependencies [212361b]
- Updated dependencies [34a8433]
- Updated dependencies [bd6ba8e]
- Updated dependencies [0fe00c5]
- Updated dependencies [28ad891]
- Updated dependencies [b8762ef]
- Updated dependencies [f3f55a8]
- Updated dependencies [b2d5bb2]
- Updated dependencies [3aa3d63]
- Updated dependencies [2d4107f]
- Updated dependencies [73daef4]
- Updated dependencies [75971ad]
- Updated dependencies [3958355]
- Updated dependencies [fd23a8b]
- Updated dependencies [4e417e9]
- Updated dependencies [5262408]
- Updated dependencies [194b1d3]
- Updated dependencies [d194929]
- Updated dependencies [6ef35a6]
- Updated dependencies [d17d75a]
- Updated dependencies [557e243]
- Updated dependencies [864cd0d]
- Updated dependencies [49aee6c]
- Updated dependencies [ea11703]
- Updated dependencies [cff33b7]
- Updated dependencies [5305365]
- Updated dependencies [881f900]
- Updated dependencies [881f900]
- Updated dependencies [881f900]
- Updated dependencies [881f900]
- Updated dependencies [881f900]
- Updated dependencies [b2caee6]
- Updated dependencies [9baf25f]
- Updated dependencies [9a36b1e]
- Updated dependencies [5dc2419]
- Updated dependencies [a09e18e]
- Updated dependencies [5d2ee16]
- Updated dependencies [34f7d92]
- Updated dependencies [f56ef6c]
- Updated dependencies [a3d45c4]
- Updated dependencies [938bd20]
- Updated dependencies [dcf911b]
- Updated dependencies [b63506b]
- Updated dependencies [b83b831]
- Updated dependencies [dd17e57]
- Updated dependencies [6d28380]
- Updated dependencies [329faa0]
- Updated dependencies [d770fe7]
- Updated dependencies [88e3ebd]
- Updated dependencies [a7f4329]
- Updated dependencies [da37a13]
- Updated dependencies [0a01ff7]
- Updated dependencies [1c995c4]
- Updated dependencies [6f4a887]
- Updated dependencies [318d610]
- Updated dependencies [ab56cfe]
- Updated dependencies [1aabb03]
- Updated dependencies [d0beedc]
- Updated dependencies [731b264]
- Updated dependencies [a69d861]
- Updated dependencies [4dccfd3]
- Updated dependencies [ba08e65]
- Updated dependencies [2643a00]
- Updated dependencies [362fd0f]
- Updated dependencies [dbff1e4]
- Updated dependencies [07565c8]
- Updated dependencies [5fcd238]
- Updated dependencies [5e8878c]
- Updated dependencies [6409948]
- Updated dependencies [792c756]
- Updated dependencies [497caab]
- Updated dependencies [35d6e86]
- Updated dependencies [1cf6347]
- Updated dependencies [0cde959]
- Updated dependencies [e094f74]
- Updated dependencies [9ab38fa]
- Updated dependencies [b3673ee]
- Updated dependencies [23d2d8c]
- Updated dependencies [915db6a]
- Updated dependencies [3e02201]
- Updated dependencies [6c25ed3]
- Updated dependencies [2e4c299]
- Updated dependencies [4800a6f]
- Updated dependencies [1b62726]
- Updated dependencies [a3b6ef0]
- Updated dependencies [4c55b5d]
- Updated dependencies [782a442]
- Updated dependencies [b02fe16]
- Updated dependencies [7b49616]
- Updated dependencies [f0d3620]
- Updated dependencies [472ca95]
- Updated dependencies [5b99c47]
- Updated dependencies [181f374]
- Updated dependencies [548e82c]
- Updated dependencies [252ca39]
- Updated dependencies [8fb29b3]
- Updated dependencies [c439ba0]
- Updated dependencies [6af130f]
- Updated dependencies [2c442f9]
- Updated dependencies [0264069]
- Updated dependencies [2922d36]
- Updated dependencies [d62a947]
- Updated dependencies [872f391]
- Updated dependencies [bd792a6]
- Updated dependencies [8608f03]
- Updated dependencies [51820a1]
- Updated dependencies [9ae0e5f]
- Updated dependencies [7d000b9]
- Updated dependencies [e56276b]
- Updated dependencies [66e9264]
- Updated dependencies [cafa240]
- Updated dependencies [813069c]
- Updated dependencies [84362af]
- Updated dependencies [9d0132f]
- Updated dependencies [76d6fca]
- Updated dependencies [4c107a2]
- Updated dependencies [26e31c1]
- Updated dependencies [8c20ee2]
- Updated dependencies [b9d72bb]
- Updated dependencies [eeff74c]
- Updated dependencies [279f87b]
- Updated dependencies [84568a0]
- Updated dependencies [251f586]
- Updated dependencies [3c85350]
- Updated dependencies [967b130]
- Updated dependencies [d90fe83]
- Updated dependencies [3e9a10f]
- Updated dependencies [8ea2bf9]
- Updated dependencies [8ca2ac7]
- Updated dependencies [2c06e2e]
- Updated dependencies [098a0bb]
- Updated dependencies [72f7584]
- Updated dependencies [e94ed89]
- Updated dependencies [882ac2a]
- Updated dependencies [0132aab]
- Updated dependencies [3ea0b0f]
- Updated dependencies [47c8d7e]
- Updated dependencies [10b1239]
- Updated dependencies [851791f]
- Updated dependencies [4e4c25d]
- Updated dependencies [9c86066]
- Updated dependencies [608a172]
- Updated dependencies [5180720]
- Updated dependencies [b600f72]
- Updated dependencies [3294b3d]
- Updated dependencies [99e323d]
- Updated dependencies [ea11703]
- Updated dependencies [bf4f1e6]
- Updated dependencies [5913020]
- Updated dependencies [cc45381]
- Updated dependencies [bcfe4c5]
- Updated dependencies [6328de3]
- Updated dependencies [12b6618]
- Updated dependencies [41e2750]
- Updated dependencies [818a096]
- Updated dependencies [043c792]
- Updated dependencies [4aa6a33]
- Updated dependencies [9636ce1]
- Updated dependencies [0ac2e5f]
- Updated dependencies [9426389]
- Updated dependencies [2e5e188]
- Updated dependencies [ebb8f4a]
- Updated dependencies [4f760ce]
- Updated dependencies [9d2466a]
- Updated dependencies [557e243]
- Updated dependencies [ca34a80]
- Updated dependencies [9f2557b]
- Updated dependencies [29543ca]
- Updated dependencies [e26af7e]
- Updated dependencies [ab79741]
- Updated dependencies [c0e5651]
- Updated dependencies [efdcf61]
- Updated dependencies [3214dcf]
- Updated dependencies [8efc4f1]
- Updated dependencies [a04ab6e]
- Updated dependencies [a283607]
- Updated dependencies [24fcadc]
- Updated dependencies [77a2d34]
- Updated dependencies [b00ee72]
- Updated dependencies [4804da0]
- Updated dependencies [61fe676]
- Updated dependencies [d4b4919]
- Updated dependencies [770c73d]
- Updated dependencies [63e500b]
- Updated dependencies [b72c1a2]
- Updated dependencies [7c426d4]
- Updated dependencies [064a184]
- Updated dependencies [cd4da46]
- Updated dependencies [ec4f4ca]
- Updated dependencies [78e5596]
- Updated dependencies [5662dfc]
- Updated dependencies [d1a69fb]
- Updated dependencies [b1bb838]
- Updated dependencies [19f19a2]
- Updated dependencies [2a41efd]
- Updated dependencies [d308bf8]
- Updated dependencies [07514c2]
- Updated dependencies [1b6e258]
- Updated dependencies [93c7523]
- Updated dependencies [4a71ef2]
- Updated dependencies [987f7e1]
- Updated dependencies [e7fc023]
- Updated dependencies [142ba02]
- Updated dependencies [1ab4bb8]
- Updated dependencies [e1ee9dd]
- Updated dependencies [3061f43]
- Updated dependencies [f3c02b3]
- Updated dependencies [32468c3]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [22c7a70]
- Updated dependencies [256f286]
- Updated dependencies [4689d66]
- Updated dependencies [306f50d]
- Updated dependencies [8f372ce]
- Updated dependencies [61becad]
- Updated dependencies [6c881a2]
- Updated dependencies [690dcaa]
- Updated dependencies [3b09a05]
- Updated dependencies [e207c68]
- Updated dependencies [b7822a7]
- Updated dependencies [cc9b81f]
- Updated dependencies [c8b65f3]
- Updated dependencies [9feee5e]
- Updated dependencies [f2d8a92]
- Updated dependencies [d005fd9]
- Updated dependencies [0e44f24]
- Updated dependencies [cef0a3b]
- Updated dependencies [bd06669]
- Updated dependencies [5b504b4]
- Updated dependencies [d7b0a3b]
- Updated dependencies [20e86ba]
- Updated dependencies [1482a3f]
- Updated dependencies [a574300]
- Updated dependencies [af1ff99]
- Updated dependencies [4663f24]
- Updated dependencies [2513a52]
- Updated dependencies [2896a58]
- Updated dependencies [fa79a0e]
- Updated dependencies [d7bec53]
- Updated dependencies [17ed864]
- Updated dependencies [1d6f730]
- Updated dependencies [b125655]
- Updated dependencies [f962a7d]
- Updated dependencies [0280a6a]
- Updated dependencies [9e91762]
- Updated dependencies [f4c2702]
- Updated dependencies [2df0297]
- Updated dependencies [3e08678]
- Updated dependencies [dea5df9]
- Updated dependencies [7407d65]
- Updated dependencies [318bbad]
- Updated dependencies [9ffccd5]
- Updated dependencies [fc83abd]
- Updated dependencies [9a3f01e]
- Updated dependencies [178bc6d]
- Updated dependencies [58b59d7]
- Updated dependencies [efa7836]
- Updated dependencies [678ba58]
- Updated dependencies [8904184]
- Updated dependencies [a805212]
- Updated dependencies [7263241]
- Updated dependencies [66e5008]
- Updated dependencies [ff45e97]
- Updated dependencies [6fed038]
- Updated dependencies [77d0026]
- Updated dependencies [0a27bde]
- Updated dependencies [f8bfba0]
- Updated dependencies [ea11703]
- Updated dependencies [fa82aef]
- Updated dependencies [178a283]
- Updated dependencies [886453b]
- Updated dependencies [baa40a1]
- Updated dependencies [18597fc]
- Updated dependencies [9205bd3]
- Updated dependencies [fce2060]
- Updated dependencies [582fc22]
- Updated dependencies [892b718]
- Updated dependencies [bda45ac]
- Updated dependencies [63629c5]
- Updated dependencies [5885380]
- Updated dependencies [881f900]
- Updated dependencies [6a1ec57]
- Updated dependencies [82a9c4e]
- Updated dependencies [1957b39]
- Updated dependencies [e3d7a8c]
- Updated dependencies [d8e9de1]
- Updated dependencies [0c92b44]
- Updated dependencies [72b2984]
- Updated dependencies [5dedae9]
- Updated dependencies [693d1b4]
- Updated dependencies [32584c9]
- Updated dependencies [a3c10f1]
- Updated dependencies [32353e6]
- Updated dependencies [3ea8217]
- Updated dependencies [559acfa]
- Updated dependencies [1862edc]
- Updated dependencies [8bf4620]
- Updated dependencies [631df48]
- Updated dependencies [97efbaa]
- Updated dependencies [d205e96]
- Updated dependencies [e8088ea]
- Updated dependencies [bb94124]
- Updated dependencies [928e0b2]
- Updated dependencies [1a3de22]
- Updated dependencies [5d816a6]
- Updated dependencies [85e6347]
- Updated dependencies [4c5b2c7]
- Updated dependencies [f9816c0]
- Updated dependencies [578b543]
- Updated dependencies [78523d2]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [a20d4d9]
- Updated dependencies [06cbe76]
- Updated dependencies [40b50c2]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [4ae2005]
- Updated dependencies [605455c]
- Updated dependencies [ff93962]
- Updated dependencies [9d8fcbd]
- Updated dependencies [85bdad2]
- Updated dependencies [e426625]
- Updated dependencies [3d23fd7]
- Updated dependencies [b2a44d6]
- Updated dependencies [a1d42c4]
- Updated dependencies [4a10672]
- Updated dependencies [ee180f6]
- Updated dependencies [c209b42]
- Updated dependencies [78433b0]
- Updated dependencies [77976e4]
- Updated dependencies [e0a9adb]
- Updated dependencies [f99a6e9]
- Updated dependencies [eda8b55]
- Updated dependencies [11de244]
- Updated dependencies [79d5ecf]
- Updated dependencies [cc11297]
- Updated dependencies [ff37699]
- Updated dependencies [6dadb41]
  - @dxos/echo@0.12.0
  - @dxos/app-framework@0.12.0
  - @dxos/app-toolkit@0.12.0
  - @dxos/plugin-markdown@0.12.0
  - @dxos/plugin-space@0.12.0
  - @dxos/ai@0.12.0
  - @dxos/compute@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/react-ui-components@0.12.0
  - @dxos/effect@0.12.0
  - @dxos/app-graph@0.12.0
  - @dxos/graph@0.12.0
  - @dxos/protocols@0.12.0
  - @dxos/link@0.12.0
  - @dxos/types@0.12.0
  - @dxos/plugin-connector@0.12.0
  - @dxos/react-ui-list@0.12.0
  - @dxos/plugin-preview@0.12.0
  - @dxos/ui-editor@0.12.0
  - @dxos/react-ui-form@0.12.0
  - @dxos/lit-ui@0.12.0
  - @dxos/react-ui-editor@0.12.0
  - @dxos/errors@0.12.0
  - @dxos/util@0.12.0
  - @dxos/log@0.12.0
  - @dxos/react-ui-menu@0.12.0
  - @dxos/ui-types@0.12.0
  - @dxos/react-ui-markdown@0.12.0
  - @dxos/echo-react@0.12.0
  - @dxos/plugin-crx@0.12.0
  - @dxos/react-ui-masonry@0.12.0
  - @dxos/keys@0.12.0

## 0.11.1

### Patch Changes

- @dxos/app-framework@0.11.1
- @dxos/app-toolkit@0.11.1
- @dxos/client@0.11.1
- @dxos/compute@0.11.1
- @dxos/echo@0.11.1
- @dxos/errors@0.11.1
- @dxos/keys@0.11.1
- @dxos/link@0.11.1
- @dxos/log@0.11.1
- @dxos/protocols@0.11.1
- @dxos/types@0.11.1
- @dxos/util@0.11.1
- @dxos/plugin-connector@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [f9ba47a]
- Updated dependencies [4e64123]
- Updated dependencies [c035062]
- Updated dependencies [9da013f]
- Updated dependencies [c3625d3]
- Updated dependencies [48d168e]
- Updated dependencies [e0e1a9f]
- Updated dependencies [46ec569]
- Updated dependencies [5b05d75]
- Updated dependencies [b5ecf54]
- Updated dependencies [3f6ac61]
- Updated dependencies [091ebe4]
- Updated dependencies [eec72c5]
- Updated dependencies [68e61ca]
- Updated dependencies [a19443b]
- Updated dependencies [3f1fc67]
- Updated dependencies [6df314a]
- Updated dependencies [962c8cd]
- Updated dependencies [2048cb3]
- Updated dependencies [856c4f0]
- Updated dependencies [46ec569]
- Updated dependencies [f8637f1]
- Updated dependencies [b8c0825]
- Updated dependencies [4e64123]
- Updated dependencies [6a03a30]
- Updated dependencies [7b270f2]
- Updated dependencies [7b270f2]
- Updated dependencies [af5fbf4]
- Updated dependencies [d547045]
- Updated dependencies [410a019]
- Updated dependencies [30ae5eb]
- Updated dependencies [2543b63]
- Updated dependencies [6d2afe0]
- Updated dependencies [f6a01e3]
- Updated dependencies [0d1f866]
- Updated dependencies [5e7839e]
- Updated dependencies [923d5be]
- Updated dependencies [85893fe]
- Updated dependencies [c727a43]
- Updated dependencies [9f7d5ad]
- Updated dependencies [6067460]
- Updated dependencies [12fd785]
- Updated dependencies [d547045]
- Updated dependencies [f10b1ce]
- Updated dependencies [f7d7735]
- Updated dependencies [717edc0]
- Updated dependencies [5f08a6a]
- Updated dependencies [114fb98]
- Updated dependencies [b591791]
- Updated dependencies [f15c632]
- Updated dependencies [3761762]
- Updated dependencies [c727a43]
- Updated dependencies [4bb7e3b]
- Updated dependencies [7b270f2]
- Updated dependencies [686fac1]
- Updated dependencies [ed992c2]
- Updated dependencies [37c17cc]
- Updated dependencies [f0ec728]
- Updated dependencies [08a3eea]
- Updated dependencies [a49131a]
- Updated dependencies [5585ec8]
- Updated dependencies [ac51564]
- Updated dependencies [499dde4]
  - @dxos/echo@0.11.0
  - @dxos/plugin-connector@0.11.0
  - @dxos/link@0.11.0
  - @dxos/app-toolkit@0.11.0
  - @dxos/client@0.11.0
  - @dxos/compute@0.11.0
  - @dxos/util@0.11.0
  - @dxos/protocols@0.11.0
  - @dxos/app-framework@0.11.0
  - @dxos/keys@0.11.0
  - @dxos/types@0.11.0
  - @dxos/log@0.11.0
  - @dxos/errors@0.11.0
