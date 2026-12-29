# GitHub as a mounted source

GitHub is mounted into a space through `@dxos/echo-orm`, the way `plugin-openalex` mounts OpenAlex. While a space
holds a GitHub connection, repositories, issues, pull requests, users and organizations are among the objects a
query of that space returns. The rows stay on GitHub and are read as queries ask for them.

This sits beside the plugin's sync, and does not replace it. Sync copies the repositories a person selects into the
space, where they can be edited and pushed back. The mount reads all of GitHub, copies nothing and writes nothing.

## What GitHub needs that OpenAlex did not

| Concern      | OpenAlex                               | GitHub                                                                                                  |
| ------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Credential   | `api_key` query parameter              | `Authorization: Bearer` header; never in the URL                                                        |
| Filter, text | `filter=` on the one list endpoint     | `/search/{repositories,issues,users}` with qualifiers joined in one `q`                                 |
| Plain list   | the same endpoint                      | other endpoints, with a few fixed parameters (`/user/repos`, `/user/orgs`, `/user/following`)             |
| Paging       | cursor, or page number to 10,000       | `page` and `per_page` (100 at most); the next page is named by the `Link` header                         |
| Cap          | none with a cursor                     | search gives the first 1,000 results of a query, and can time out with `incomplete_results: true`        |
| Rate         | 429, or 403 with a body about a budget | search: 30 requests a minute with a token; 403 or 429 with `x-ratelimit-remaining: 0` or `retry-after`  |
| Text match   | stemmed words, with a prefix wildcard  | whole words, no case, no wildcard                                                                       |
| One record   | `/{collection}/{id}`                   | `/repos/{owner}/{repo}`, `/repos/{owner}/{repo}/issues/{n}`, `/users/{login}`, `/orgs/{login}`           |

## Changes to the HTTP adapter

The profile already builds each `Request`, so it can choose the endpoint, spell `q` and set the header with no change
to shared code. Three things it could not express, and each becomes a part of `ServiceProfile` that any service
can use:

1. **A cut answer.** `HttpRecords` gains `cut`: records that match remain, and the service will not give them. The
   adapter reports the answer as truncated and gives no total. GitHub sets it at the 1,000th search result, on
   `incomplete_results`, and on a list that holds a part of what matches (see "An unfiltered list").
2. **The request an answer belongs to.** `response` takes the `Request` as a second argument. GitHub reads the page
   it asked for from it, which it needs to tell the last page of a search from the cap.
3. **Inclusive bounds.** The shared compiler never sent `gte` or `lte` on a decimal or a date, as OpenAlex has
   exclusive bounds alone. A profile now says `inclusiveBounds`, and GitHub's `stars:>=100` is sent as it is.

GitHub returns whole records and ignores `plan.select`, which needs no change. A `detail` field is then one that
only the record's own address returns, such as the additions of a pull request; the body of an issue comes with
every list.

The `Link` header needs no change: the profile reads `rel="next"` and returns the next page as the cursor. The
cursor also holds the page size, since a page number means nothing at another size.

A key in a header is the profile's own business. The adapter keeps its rules for a request that carries a key: https
only, no redirect followed, and the key cut out of every error.

## The profile

- **Search or list.** A plan with a text search or any filter is a search; a plan with neither is a list. The owner of
  a repository is a search too: `/users/{login}/repos` holds the public repositories alone.
- **Qualifiers.** `eq` is `name:value`; `in` repeats the qualifier where GitHub reads that as "or" (`repo:`, `user:`,
  `org:`); `neq` is `-name:value`; ranges are `name:>n`, `>=`, `<`, `<=`. A value with a space is quoted. A value with
  a `"` is refused, as GitHub has no escape for it.
- **Text.** `search` adds the words and `in:name` or `in:title`. `prefix` is refused: GitHub matches whole words.
- **Order.** One `sort` and `order`, where the endpoint has that sort; a second sort key is refused.
- **Limits.** 422 past the 1,000th result is a cut answer with no record. 403 or 429 with `x-ratelimit-remaining: 0`,
  `retry-after`, or a body about a rate limit is `limited`. Any other 403, and 401, is an error.
- **Keys.** A repository is `owner/name`, a user or organization its login, an issue or pull request
  `owner/name/issues/n`. Each is read at its own address, so `maxKeys` is small and a query for many keys sends one
  request for each.

## The mount

| GitHub        | Type                         | Key                    | Fields                                                                       |
| ------------- | ---------------------------- | ---------------------- | ---------------------------------------------------------------------------- |
| repository    | `Repo` (`@dxos/types`)       | `owner/name`           | name, owner, url, description, defaultBranch, organization → `Organization`  |
| issue         | `Issue` (`@dxos/types`)      | `owner/name/issues/n`  | number, title, url, state, author, description, labels              |
| pull request  | `PullRequest` (`@dxos/types`)| `owner/name/issues/n`  | number, title, url, state, author, description, repository → `Repo`; additions, deletions and branches (detail) |
| user          | `Person` (`@dxos/types`)     | login                  | fullName (detail), nickname, image                                           |
| organization  | `Organization` (`@dxos/types`)| login                 | name, description, image, website (detail)                                   |

Ids are hashes of the key, as a login is no ECHO id. A search for pull requests returns them in the shape of issues,
so the mount reads both from issue records.

Three links have no field on the existing types, and are the open questions below: the repository of an issue, the
author of an issue or pull request as a person, and anything to filter or order a repository by.

## An unfiltered list

GitHub has no useful list of everything: `/repositories` starts with the repositories of 2008. A query with no
filter therefore answers with what the connection's own account holds, and says the answer is cut:

| Type           | Unfiltered list                          |
| -------------- | ---------------------------------------- |
| `Repo`         | `/user/repos`                            |
| `Organization` | `/user/orgs`                             |
| `Issue`        | search `is:issue involves:@me`           |
| `PullRequest`  | search `is:pr involves:@me`              |
| `Person`       | `/user/following`                        |

## Connection and token

`plugin-orm` attaches a source to each space that holds a connection of the source's connector, and hands over the
token of that connection. The mount uses the existing user connector (`github`) and its token. The App connector
(`github-app`) is left out of this change: its token is held by EDGE and minted on request, which `plugin-orm` cannot
do yet.

## Tests and story

- `echo-orm/src/testing/github.ts`: a GitHub in the test's process, as strict as the live one about qualifiers, the
  1,000 cap, page sizes and rate limits. Profile tests cover filter, text, order, paging, the cap and limits.
- `plugin-github/src/mount/GitHubMount.test.ts`: the mount against the fake, through a space's own query.
- A story in `stories-orm` with the plugin, a space and the fake in the page.

## Decisions

Rich accepted each proposal on 2026-12-29; `PLUGIN.mdl` records them as D-19 to D-25.

1. Types: repositories, issues, pull requests, users and organizations.
2. The mount reuses `Repo`, `Issue`, `PullRequest`, `Person` and `Organization` of `@dxos/types`. A space that also
   syncs a repository shows it twice in a view of `Repo` or `PullRequest`, once stored and once mounted.
3. `@dxos/types` gains optional fields, with no change of version: `Issue.repository` (as `PullRequest` has),
   `Issue.createdAt` and `Issue.updatedAt`, `Repo.stars` and `Repo.language`. The author stays a login, and two
   relations of this plugin link to its `Person`: `IssueAuthor` and `PullRequestAuthor`. A relation has one type at
   each end, and the Explorer follows a relation only from an end that names a type, so one relation for both would
   be followed from neither.
4. The 1,000 cap: the answer is reported as truncated with no total, and the skill tells the assistant to narrow the
   query. No view says "first 1,000 of n".
5. An unfiltered list is the connection's own, as in the table above.
6. Only the person's own connector (`github`) mounts GitHub. The App connector stores a placeholder for a token that
   EDGE mints, which the mount refuses with `GitHubMountTokenError`; mounting from it is a follow-up.

## Not done

- A pull request's `state` is `open` or `closed`, as a search gives it; `merged` and `draft` are not derived.
- `labels` of an issue cannot be filtered on.
- A repository that a user owns holds an `organization` ref that resolves to nothing.
