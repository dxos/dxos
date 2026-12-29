# @dxos/echo-graphql

GraphQL schema and query execution over ECHO.

```ts
import * as Graphql from '@dxos/echo-graphql';

const schema = Result.getOrThrow(Graphql.makeSchema({ types: [Person, Organization, EmployedBy] }));
const { data, errors } = await Effect.runPromise(
  Graphql.execute(schema, db, '{ person(where: { age: { gt: 30 } }) { name employer { name } } }'),
);
```

`Graphql.print(schema)` gives the SDL, and `Graphql.compile(schema, text)` the ECHO query behind each root field.
The spec is [docs/GRAPHQL.mdl](./docs/GRAPHQL.mdl).
