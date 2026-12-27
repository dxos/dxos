---
'@dxos/echo': minor
---

A `Ref` can be yielded in `Effect.gen`: `const task = yield* ref` loads the target with `Database.Service` in the requirements and fails with `EntityNotFoundError` when the target is absent, as `Database.load(ref)` does. A ref that is not bound to a database, such as one from `Ref.fromURI`, resolves through the database in context.
