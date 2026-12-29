# @dxos/echo-oql

OQL, a text query language for ECHO based on Apache Geode's OQL, with relations, hierarchy and tags.

```ts
import * as OQL from '@dxos/echo-oql';

const query = Result.getOrThrow(OQL.toQuery("SELECT p FROM /Person p WHERE p.age > 30 ORDER BY p.name LIMIT 10"));
const people = await db.query(query).run();
```

The spec is [docs/OQL.mdl](./docs/OQL.mdl).
