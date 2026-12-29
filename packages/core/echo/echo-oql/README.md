# @dxos/echo-oql

OQL, a text query language for ECHO based on Apache Geode's OQL, with relations, hierarchy and tags.

```ts
import * as Result from 'effect/Result';

import * as OQL from '@dxos/echo-oql';

// A short name such as `/Person` is resolved by the caller; a full typename needs no resolver.
const types = (name: string) => (name === 'Person' ? Person : undefined);

const query = Result.getOrThrow(
  OQL.toQuery('SELECT p FROM /Person p WHERE p.age > 30 ORDER BY p.name LIMIT 10', { types }),
);
const people = await db.query(query).run();
```

The spec is [docs/OQL.mdl](./docs/OQL.mdl).
