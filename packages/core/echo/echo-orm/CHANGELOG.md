# @dxos/echo-orm

## 0.18.0

### Minor Changes

- 7793d69: A space with a GitHub connection of your own account reads GitHub itself as objects while `@dxos/plugin-orm` is enabled: repositories, issues, pull requests, users and organizations are among the space's `Repo`, `Issue`, `PullRequest`, `Person` and `Organization` objects, read from GitHub as a view queries them and stored nowhere. A query with a filter or text is a GitHub search; a query with neither reads what the connected account has. GitHub gives the first 1,000 results of a search, and an answer cut there is reported truncated. The plugin gives the assistant a "GitHub search" skill for these types. A connection of the GitHub App connector does not mount GitHub.
  
  `@dxos/echo-orm` gains a `GitHub` service profile for its HTTP adapter. A `ServiceProfile` can now report that matching records remain which the service does not give (`HttpRecords.cut`), reads each answer with the request it answers (`response(response, request)`, a breaking change for a profile of your own), and can take inclusive bounds (`inclusiveBounds`). A `SourceAdapter` can say it follows no ref inside one query (`joinless`), which the HTTP adapter does: the federator then joins two types of that source as it joins two sources, so a query that walks a ref backwards (the issues of a repository) is answered, and the mounted types work under `@dxos/echo-graphql`. A `ServiceProfile` can take more values of one filter than of another (`maxValues`); the GitHub profile sends several repositories or owners as one search. The HTTP adapter keeps each record a service gave for 30 seconds and answers a read of the same row by its key from it, so following a ref of a row a list just gave costs no request; `recordTtl` sets the time, and 0 turns it off.
  
  `@dxos/echo-graphql` answers a derived list field (`issueByRepository`, a relation field) for all the parents of one list with one query, where it ran one for each parent. A list with a `limit` reads the limit of each parent or `batchLimit` (a new option of `execute`, 100 by default), whichever is more, and when the answer fills that, the field's path is in `extensions.truncated` of the result.
  
  `Issue` gains optional `repository`, `createdAt` and `updatedAt`, and `Repo` gains optional `language` and `stars`.
  
  `@dxos/react-ui-canvas`: `fitNodes` takes `{ path: 'straight' }` to pan to the nodes at the zooms of its two ends, where the default `arc` zooms out and back in on the way.

### Patch Changes

- Updated dependencies [05d19a3]
- Updated dependencies [ac5df84]
- Updated dependencies [4a8493f]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [ab30077]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [6f5a3c5]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [48c6e00]
- Updated dependencies [94efc6d]
- Updated dependencies [37c0c6c]
- Updated dependencies [6ad5eb9]
- Updated dependencies [473b6fa]
- Updated dependencies [6dc833e]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [c9e6cdc]
- Updated dependencies [2a3c74c]
- Updated dependencies [545ec28]
- Updated dependencies [65b8f0d]
- Updated dependencies [1b4efd0]
  - @dxos/echo@0.18.0
  - @dxos/echo-client@0.18.0
  - @dxos/types@0.18.0
  - @dxos/async@0.18.0
  - @dxos/echo-protocol@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/sql-sqlite@0.18.0
  - @dxos/context@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/random@0.18.0
  - @dxos/util@0.18.0
