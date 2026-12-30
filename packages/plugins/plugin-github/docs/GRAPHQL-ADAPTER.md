# GitHub in GraphQL: fewer requests

Status: options A and B are built; C and D are design. It follows [ORM-MOUNT.md](./ORM-MOUNT.md).

## Where we are

`@dxos/echo-graphql` runs over the mounted GitHub types with no change to the mount (`src/mount/graphql.test.ts`).
A GraphQL query becomes ECHO queries, and the mount turns each of those into REST requests:

```
GraphQL text -> echo-graphql -> ECHO query -> echo-orm federator -> HTTP adapter -> GitHub REST
```

This query reaches 3 repositories, 1 organization, 4 issues and 1 author:

```graphql
{
  repo(where: { language: { eq: "TypeScript" }, stars: { gte: 100 } }, orderBy: [{ field: stars, direction: DESC }], limit: 3) {
    name
    organization { name }
    issueByRepository(where: { state: { eq: "open" } }, limit: 2) {
      number
      issueAuthor { target { nickname } }
    }
  }
}
```

It costs 13 requests today. GitHub's own GraphQL API answers the same question in 1.

| Requests | What                                          | Why                                                        |
| -------- | --------------------------------------------- | ---------------------------------------------------------- |
| 1        | `/search/repositories`                        | the root field: `where` and `orderBy` are one search       |
| 3        | `/repos/{owner}/{repo}`                       | each parent is read again by its id to anchor its issues   |
| 3        | `/search/issues?q=… repo:{owner}/{repo}`      | one search of issues for each repository                   |
| 4        | `/repos/{owner}/{repo}/issues/{n}`            | each issue is read again by its id to anchor its relation  |
| 2        | `/orgs/{login}`, `/users/{login}`             | each ref target, once                                      |

Two facts follow from the table:

- The cost grows with the objects a query reaches, not with its depth. The 30 searches a minute GitHub allows are
  spent after about 30 parents.
- 7 of the 13 requests read a row the previous answer already held.

`limit` does not shrink a request: the adapter asks for a full page (`per_page=100`) and cuts the rows itself, because
a page number means nothing at another page size.

## Where the requests come from

Neither cause is in the GitHub profile.

1. **echo-graphql runs one query for each parent.** Its spec says so (F-4.2, "nothing is batched"). A nested list
   field is `Query.select(Filter.id(parent)).referencedBy(Issue, 'repository')`, once for each repository.
2. **The federator reads the anchor again.** To follow that query it first asks the source for the parent by its id,
   although the parent came from the answer one step before.

## Options

### A. Batch in echo-graphql (recommended first)

Resolve a nested field for all parents of a level in one ECHO query: `Filter.id(...parents)` in place of one id.
The federator already carries many anchor keys in one constraint, and GitHub reads a repeated `repo:` qualifier as "or".

- Cost becomes one request for each level, plus the anchor reads, if the GitHub profile sends those keys as one
  search. Today it sends a filter on several values as one search for each value, so this is part of the work.
- It helps every source, OpenAlex and SQLite included, and needs no new adapter.
- The per-parent `limit` no longer maps onto one search: the search returns the issues of all parents mixed, so
  `limit: 2` for each parent is cut here, and a parent with many issues can crowd the page.

### B. Skip the anchor read

Let the federator take a row it already holds as the anchor. This removes the 7 repeated reads on its own, and
combines with A. It needs a cache with a lifetime, which the federator does not have today.

### C. A GraphQL client adapter in echo-orm

A third adapter kind beside `http` and `sqlite`, with GitHub as its first profile:

```ts
/** What a GraphQL service needs said about it, as `ServiceProfile` says it of a web API. */
export type GraphqlProfile = {
  name: string;
  /** The field that lists a collection, and how its filters are spelled: an argument or a search qualifier. */
  root(plan: GraphqlPlan): Result.Result<Selection, SourceAdapter.UnsupportedQueryError>;
  /** The connection that holds the rows behind a ref of a type, e.g. `Repository.issues`. */
  edge(mapping: Mount.TypeMapping, field: Mount.RefField): Selection | undefined;
  /** Reads rows, the cursor of the next page and what the query cost. */
  response(body: unknown): Effect.Effect<GraphqlRecords, SourceAdapter.SourceError>;
};

export const make: (options: { endpoint: string; profile: GraphqlProfile; fetch?: Fetch; key?: string }) =>
  SourceAdapter.SourceAdapter;
```

The adapter is not `joinless`: it answers a traversal between two of its types in one request, as SQLite does with a
join. That gives one request for a parent and its children, where A gives one for each level.

It does not, alone, give one request for a whole GraphQL query. echo-graphql still asks one ECHO query for each
field, so C needs A as well, or a pass-through (D).

Costs: a second field mapping for every mounted type (GitHub's GraphQL names differ from REST: `stargazerCount`,
`nameWithOwner`, `states: [OPEN]`), a fake GraphQL GitHub for tests, and a different rate limit (points an hour,
not searches a minute).

### D. Pass the query through

When every type under a root field is mounted from one GraphQL source, translate the selection and send it whole.
This is the only option that reaches 1 request. It bypasses ECHO queries, so the federator's cap, truncation and
paging reports have to be rebuilt for it, and a query that mixes a mounted type with a stored one cannot use it.

## Built

Options A and B are built, in this PR.

- `@dxos/echo-graphql` answers a derived list field for all the parents of one list with one query (`src/batch.ts`).
  Each parent takes its own children from the answer, with its own `offset` and `limit`.
- A list with a `limit` reads the limit of each parent, or `batchLimit` (100, one page of most web APIs), whichever
  is more. When the answer fills that, the field's path is in `extensions.truncated` of the result: one busy parent
  can leave another short.
- The GitHub profile sends several repositories or owners as one search. GitHub joins a repeated `repo:`, `user:` or
  `org:` by "or"; on the public API two repositories gave the sum of their counts.
- The web adapter of `@dxos/echo-orm` keeps each record a service gave for 30 seconds (`recordTtl`), and answers a
  read of the same row by its key from it (`src/http/RecordCache.ts`). A record is kept with the fields it was read
  with, so a read that asks for more fields goes to the service.

B is in the adapter and not in the federator. The repeated reads come from separate queries of one GraphQL document
(the root list, then the nested list that anchors on its rows), and the federator sees one query at a time, so it
has no rows to pass on. The adapter of a source sees them all.

The query above now costs 4 requests, where it cost 13 and then 11:

| Requests | What                               | Why                                  |
| -------- | ---------------------------------- | ------------------------------------ |
| 1        | `/search/repositories`             | the root field                       |
| 1        | `/search/issues?q=… repo:… repo:…` | the issues of all three repositories |
| 2        | `/orgs/{login}`, `/users/{login}`  | each ref target, once                |

A row can be 30 seconds old when it is read by its key. A list always asks the service, and renews the records.

## Next

1. C only if a measured use (the assistant's skill, a view) still spends its rate limit.
2. D not at all, unless a product need for a single request appears.

## Decided

1. The goal is fewer requests, not GitHub's GraphQL API in particular.
2. A per-parent `limit` is cut here, and a list that fills what was read for it is reported truncated.
3. Batching changes the echo-graphql spec (F-4.2, F-4.4, D-14) in this PR.
4. The assistant's GitHub skill has a GraphQL tool.
5. The repeated reads are skipped in this PR.
