---
'@dxos/plugin-github': minor
'@dxos/echo-orm': minor
'@dxos/echo-graphql': minor
'@dxos/react-ui-canvas': minor
---

A space with a GitHub connection of your own account reads GitHub itself as objects while `@dxos/plugin-orm` is enabled: repositories, issues, pull requests, users and organizations are among the space's `Repo`, `Issue`, `PullRequest`, `Person` and `Organization` objects, read from GitHub as a view queries them and stored nowhere. A query with a filter or text is a GitHub search; a query with neither reads what the connected account has. GitHub gives the first 1,000 results of a search, and an answer cut there is reported truncated. The plugin gives the assistant a "GitHub search" skill for these types. A connection of the GitHub App connector does not mount GitHub.

`@dxos/echo-orm` gains a `GitHub` service profile for its HTTP adapter. A `ServiceProfile` can now report that matching records remain which the service does not give (`HttpRecords.cut`), reads each answer with the request it answers (`response(response, request)`, a breaking change for a profile of your own), and can take inclusive bounds (`inclusiveBounds`). A `SourceAdapter` can say it follows no ref inside one query (`joinless`), which the HTTP adapter does: the federator then joins two types of that source as it joins two sources, so a query that walks a ref backwards (the issues of a repository) is answered, and the mounted types work under `@dxos/echo-graphql`. A `ServiceProfile` can take more values of one filter than of another (`maxValues`); the GitHub profile sends several repositories or owners as one search. The HTTP adapter keeps each record a service gave for 30 seconds and answers a read of the same row by its key from it, so following a ref of a row a list just gave costs no request; `recordTtl` sets the time, and 0 turns it off.

`@dxos/echo-graphql` answers a derived list field (`issueByRepository`, a relation field) for all the parents of one list with one query, where it ran one for each parent. A list with a `limit` reads the limit of each parent or `batchLimit` (a new option of `execute`, 100 by default), whichever is more, and when the answer fills that, the field's path is in `extensions.truncated` of the result.

`Issue` gains optional `repository`, `createdAt` and `updatedAt`, and `Repo` gains optional `language` and `stars`.

`@dxos/react-ui-canvas`: `fitNodes` takes `{ path: 'straight' }` to pan to the nodes at the zooms of its two ends, where the default `arc` zooms out and back in on the way.
