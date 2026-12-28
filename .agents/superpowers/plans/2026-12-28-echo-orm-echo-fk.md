# ECHO ORM: the `echo-fk` address — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A ref to a mapped row, and the mapped endpoint of a relation, are stored as
`echo-fk:<space>:<mount>:<id>`, so a relation to a mapped row survives a fresh load and reaches a second peer.

**Architecture:** `@dxos/keys` gains the address type `EFK`. `@dxos/echo` lets an entity's own address and a
relation's endpoints be an `EFK` beside an `EID`. `echo-client` stores the address a mapped object carries, and its
hypergraph routes an `echo-fk` URI straight to the load backend the mount registered, without asking the space. The
host is not changed: it files an unknown scheme as written and derives no local id from it, which is what keeps the
relation. `echo-orm` writes the foreign key and the address, reads an address operand, and reads rows by address.
`stories-orm` puts the address on each object and answers loads by address.

**Tech stack:** TypeScript, Effect 4, vitest (`@effect/vitest` where a file already uses it), `@dxos/keys`,
`@dxos/echo`, `@dxos/echo-client`, `@dxos/echo-orm`.

**Spec:** `.agents/projects/echo-orm/SPEC.mdl` (do not edit). Decisions D-86 to D-100 (D-89 supersedes D-63 and
changes D-27). Requirements F-3.4, F-3.6 to F-3.9, F-5.2, F-5.5 to F-5.7, F-14.1 to F-14.3, F-14.7, the `Mount.name`
comment, and the non-UI parts of F-16.9 and F-16.14.

## Open questions for the spec owner

Each names what the code shows and the assumption this plan builds on. None blocks Tasks 1 to 6.

1. **F-5.1 against F-5.5, F-5.6, D-95, and F-14.3.** F-5.1 still says a ref to a mapped row asks the space first and
   the fallback backend second; that is `#entityBackend` in `echo-client/src/hypergraph.ts:404-436`, and it serves
   `echo:` URIs only. D-95 rejects that order for `echo-fk`. F-14.3 says the row comes "through the fallback load
   backend". **Assumed:** the backend a mount registers with `registerFallbackLoadBackend` is asked first and alone
   for an `echo-fk` URI; F-5.1 then describes no ref this system writes.
2. **F-5.7 against F-3.8.** `ref.load()` on `echo://<space>/<rowId>` does not use a load backend: `_resolveAsync`
   calls `_resolveDatabaseObjectAsync` (`hypergraph.ts:971-986`), which runs `Query.select(Filter.id(id))`, and the
   mount's query source answers ids [F-3.8]. So the earlier form still loads by that path. **Assumed:** F-5.7 means
   "no longer written, no longer answered by the load backend, not migrated"; the id query is left alone.
3. **F-3.7, composite keys and "the key alone".** The spec gives no rule for a key of several columns, nor for a
   `/` or `,` inside a table name or key. The HTTP adapter's key is not unique across a mount once `strip` is
   applied (`testing/openalex.ts:55`: institution `27837315` and author `27837315`); `spellKey`
   (`http/compile.ts:148`) is unique only by OpenAlex's letter prefix. **Assumed:** every adapter writes
   `<table>/<k1>,<k2>`, each part written with the F-3.9 rule first; no adapter writes the key alone.
4. **F-3.6, the mount segment.** Only `<id>` is percent-encoded, and `Mount.name` is any string (`Mount.ts:95`); a
   `:` in a name breaks the address. **Assumed:** a mount name holds only letters, digits and `-._~`, checked by
   `Mount.validate`.
5. **F-3.9 "the space is always present" against a federator that knows no space.** `Row.toEchoJson` and the
   adapters have no space id (README: "a source does not know which space it is in"), and `differential.test.ts`
   loads the federator's JSON into a plain ECHO database, where row-to-row refs must be `echo:` ids.
   **Assumed:** `spaceId` is an option of `Federator.make`; with it rows' refs and ref operands are addresses,
   without it they stay `echo:///<id>`.
6. **F-14.4 and F-14.5 cannot be built on the address without a host change.** The host joins a relation to its
   anchor by `targetId = objectId` (`echo-host/src/query/sql/compile.ts:907-913`,
   `query-executor.ts:2952-2957`), and `targetId` is null for an `echo-fk` endpoint
   (`index-core/src/entity-ids.ts:14-26`). The same holds for `referencedBy` from a mapped row: the planner builds
   the target from the anchor's id. The indexes can match an address exactly
   (`entity-meta-index.ts:632-658`, `reverse-ref-index.ts:103-115`); the query AST has no anchor by address.
   **Not planned.** The story keeps reading every `HasSubject` relation and compares addresses.
7. **F-14.7 "the relation is kept".** The client withholds from query results an entity whose strong dependency
   settled `unavailable` (`echo-client/src/query/working-set-view.ts:144`). **Assumed:** "kept" means stored; the
   relation is not returned while its mount is absent and is returned again when the mount is set [D-98].
8. **F-14.6.** There is no row cache to pin in: the projection holds rows by `WeakRef`
   (`stories-orm/src/orm/projection.ts:130`). **Not planned.**
9. **D-97, F-16.9.** No `MountService` and no panel exist in code, so nothing edits a mount. **Planned:** only the
   `label` field and the name rule.

## Scope

In: the address type; the stored form of a ref and of a relation endpoint; resolution through the mount; the
foreign key `{ source: <mount name>, id: <table>/<key> }`; `Mount.label`; reading rows by address; the
`test.fails` in `stories-orm`; README and changeset.

Out: F-14.4, F-14.5, F-14.6 (questions 6, 8); the mount panel and `MountService`; migration [D-99]; stars and
labels, which `TagIndex` records by ECHO id [F-13.1] and which do not change.

## Global constraints

- The address, verbatim from the spec: `echo-fk:<space>:<mount>:<id>`. The space is always present. In `<id>` every
  character other than a letter, a digit, `-`, `.`, `_` and `~` is percent-encoded with upper-case hex digits. Two
  addresses name the same row only when they are the same string.
- The foreign key is `{ source: <mount name>, id: <id> }`; the SQL adapter writes `<table>/<key>`.
- A mapped object keeps its ECHO id (`integer`, `hash` or `column`) beside the address.
- An `echo-fk` ref resolves through its mount only: no id lookup, no search of the space by foreign key.
- No migration. Nothing reads `echo://<space>/<rowId>` as a ref to a row.
- No casts to silence the type checker: no `as any`, no `as unknown as`, no non-null `!`.
- Prefer Effect over async/Promise. Relative imports end in `.ts`.
- `test`, not `it`; helpers below `describe`. A file that already imports `it` from `@effect/vitest` keeps
  `it.effect`.
- A comment is one clause that says why.
- Commit by explicit path only (`git add <paths>` then `git commit -m "<message>" -- <paths>`); never `git add -A`.
- Verify with, in the package: `pnpm exec vitest run --project=node <file>` and `npx tsc --noEmit -p tsconfig.json`;
  from the repo root: `node_modules/.bin/oxlint --config .oxlintrc.json <paths>` and `node_modules/.bin/oxfmt <paths>`.
- Never `moon run …:build` or `:lint`: a Storybook runs from this tree.
- A dependent's `tsc` reads `dist/types` of the package it imports. After a task changes an exported type of
  `@dxos/keys`, `@dxos/echo` or `@dxos/echo-client`, run `npx tsc -p tsconfig.json` in that package; it writes
  declarations only.
- A consumer-relevant change goes in the branch's single changeset, `.changeset/echo-fallback-load-backend.md`.

## Review focus

1. **Ids with reserved characters:** `/`, `:`, `%`, `,`, a space, `!*'()`, `é`. Each is encoded; a lone surrogate
   throws instead of becoming U+FFFD, which would give two ids one address. Task 1.
2. **Second spellings:** lower-case hex, an encoded letter, a raw `/`, a missing space, an integer key written
   `012`, `+12` or `-0`. None parses or decodes; none is normalized. Tasks 1 and 7.
3. **Parts that join to the same text:** table `a` with key `b/c` against table `a/b` with key `c`; keys
   `['a,b', 'c']` against `['a', 'b,c']`. The ids differ. Task 7.
4. **Addresses that name nothing here:** another space, an unknown or removed mount, an unknown table, a missing
   row. Each resolves to nothing, throws nothing and sends no request to a source. Tasks 5, 11, 13.
5. **Look-alikes:** an endpoint `echo://<space>/<rowId>`, and a replicated object that carries the same foreign key
   as a row. Neither is the row. Tasks 2, 13.

## File structure

| File | Change |
| --- | --- |
| `packages/common/keys/src/EFK.ts`, `EFK.test.ts`, `index.ts` | New address type. |
| `packages/core/echo/echo-host/src/query/sql/compile.test.ts`, `index-core/src/indexes/*.test.ts` | Tests only. |
| `packages/core/echo/echo/src/internal/Entity/{util,model,api}.ts`, `internal/Ref/{ref,strong-deps}.ts`, `internal/Obj/json-serializer.ts`, `internal/common/proxy/json-serializer.ts`, `Relation.ts` | An address may be an `EFK`. |
| `packages/sdk/schema/src/graph/space-graph.ts`, `packages/devtools/devtools/src/components/ObjectsTree.tsx` | Readers of an endpoint. |
| `packages/core/echo/echo-client/src/echo-handler/{echo-handler,echo-prototypes}.ts`, `core-db/object-core.ts`, `hypergraph.ts` | Store and resolve. |
| `packages/core/echo/echo-orm/src/{RowId,Row,Mount,SourceAdapter,selection,Federator,page}.ts` | Foreign key, address, `read`. |
| `packages/stories/stories-orm/src/orm/{projection,mount}.ts`, `testing/seed.ts`, `stories/Orm.stories.tsx` | Address on objects; load by address. |

---

### Task 1: `EFK` in `@dxos/keys`

It cannot live in `echo-orm`: `@dxos/echo` and `echo-client` must recognize the scheme, and neither may import
`echo-orm`.

**Files:**

- Create: `packages/common/keys/src/EFK.ts`, `packages/common/keys/src/EFK.test.ts`
- Modify: `packages/common/keys/src/index.ts` (`export * as EFK from './EFK.ts';`)

**Interfaces:**

- Produces (file starts with `// @import-as-namespace`):

  ```ts
  export type EFK = URI.URI & { readonly __EFK: unique symbol };
  /** A prefix test, as `EID.isEID` is. */
  export const isEFK: (value: unknown) => value is EFK;
  /** Throws for a lone surrogate. */
  export const encodeId: (id: string) => string;
  /** Throws for an invalid space, a mount with a character outside letters, digits and `-._~`, or an empty id. */
  export const make: (parts: { spaceId: SpaceId; mount: string; id: string }) => EFK;
  /** Undefined for any spelling `make` does not write. */
  export const tryParse: (uri: string) => EFK | undefined;
  export const parse: (uri: string) => EFK;
  export const getSpaceId: (address: EFK) => SpaceId;
  export const getMount: (address: EFK) => string;
  /** The id as the mount issued it, decoded. */
  export const getId: (address: EFK) => string;
  export { Schema_ as Schema }; // Schema.Codec<EFK, EFK>, as in EID.ts
  ```

- [ ] **Step 1: Write the failing test** `EFK.test.ts`:

  ```ts
  const SPACE = SpaceId.random();
  const address = `echo-fk:${SPACE}:crm:organizations%2F12`;

  describe('EFK', () => {
    test('make writes the one spelling', ({ expect }) => {
      expect(EFK.make({ spaceId: SPACE, mount: 'crm', id: 'organizations/12' })).toBe(address);
      expect(EFK.make({ spaceId: SPACE, mount: 'openalex', id: 'https://openalex.org/I27837315' })).toBe(
        `echo-fk:${SPACE}:openalex:https%3A%2F%2Fopenalex.org%2FI27837315`,
      );
    });

    test('encodeId keeps letters, digits and -._~ and encodes the rest in upper-case hex', ({ expect }) => {
      expect(EFK.encodeId('aZ09-._~')).toBe('aZ09-._~');
      expect(EFK.encodeId("a b!*'():%,é")).toBe('a%20b%21%2A%27%28%29%3A%25%2C%C3%A9');
      expect(() => EFK.encodeId('\uD800')).toThrow();
    });

    test('the parts read back', ({ expect }) => {
      const parsed = EFK.parse(address);
      expect([EFK.getSpaceId(parsed), EFK.getMount(parsed), EFK.getId(parsed)]).toEqual([SPACE, 'crm', 'organizations/12']);
    });

    test.each([
      `echo-fk:${SPACE}:crm:organizations/12`,
      `echo-fk:${SPACE}:crm:organizations%2f12`,
      `echo-fk:${SPACE}:crm:%41`,
      `echo-fk:${SPACE}:crm:%C3`,
      `echo-fk:${SPACE}:crm:a:b`,
      `echo-fk:${SPACE}:crm:`,
      `echo-fk:${SPACE}:c/rm:x`,
      'echo-fk::crm:x',
      'echo-fk:crm:x',
      `ECHO-FK:${SPACE}:crm:x`,
      `echo://${SPACE}/organizations`,
    ])('tryParse refuses %s', (uri) => {
      expect(EFK.tryParse(uri)).toBeUndefined();
    });

    test('make refuses a mount or an id it cannot write', ({ expect }) => {
      expect(() => EFK.make({ spaceId: SPACE, mount: 'a:b', id: 'x' })).toThrow();
      expect(() => EFK.make({ spaceId: SPACE, mount: 'crm', id: '' })).toThrow();
    });

    test('an address is no EID, and an EID is no address', ({ expect }) => {
      expect(EID.isEID(address)).toBe(false);
      expect(EFK.isEFK(`echo://${SPACE}`)).toBe(false);
      expect(URI.isURI(address)).toBe(true);
    });
  });
  ```

- [ ] **Step 2:** `pnpm exec vitest run --project=node src/EFK.test.ts` in `packages/common/keys`; expect a failure
      on the missing module.
- [ ] **Step 3: Implement `EFK.ts`** and the export. `tryParse` accepts exactly what `make` returns: decode the id,
      encode it again, and compare.
- [ ] **Step 4:** Run the file, then `npx tsc --noEmit -p tsconfig.json`; expect both clean. Run
      `npx tsc -p tsconfig.json` to refresh the declarations.
- [ ] **Step 5: Commit** — `keys: the echo-fk address of a row of a mounted source`.

### Task 2: The host keeps what it does not know (tests only)

No source changes. This pins the premise of the plan [D-94]. **If a test here fails, stop and report: the host
needs a change this plan does not hold.**

**Files:**

- Test: `packages/core/echo/echo-host/src/query/sql/compile.test.ts` (`seedChains` and its first test),
  `packages/core/echo/index-core/src/indexes/entity-meta-index.test.ts`,
  `packages/core/echo/index-core/src/indexes/reverse-ref-index.test.ts`

**Interfaces:**

- Consumes: `EFK.make`; `EntityMetaIndex.update`, `EntityMetaIndex.queryRelations({ endpoint, anchorDxns })`;
  `ReverseRefIndex.update`, `ReverseRefIndex.query({ targetDXN })`.

- [ ] **Step 1: Write the tests.**
  - `compile.test.ts`: add `'relToForeign'` to `names` in `seedChains`, and the row

    ```ts
    doc(ids.relToForeign, HAS_MANAGER, {
      [ATTR_RELATION_SOURCE]: at(ids.c11),
      [ATTR_RELATION_TARGET]: EFK.make({ spaceId, mount: 'crm', id: 'organizations/12' }),
    }),
    ```

    The first test's `live` expectation becomes `['c11', 'liveTag', 'relToForeign', 'taggedLive']`. The row beside
    it whose target is `echo://<space>/<an id the space lacks>` is still withheld (`relToOrphanChild` covers it).
  - `entity-meta-index.test.ts`, with `it.effect`: index one relation document with that target; then
    `SELECT sourceId, targetId, target FROM objectMeta WHERE objectId = ${id}` gives `targetId: null` and `target`
    equal to the address; `queryRelations({ endpoint: 'target', anchorDxns: [address] })` returns it.
  - `reverse-ref-index.test.ts`, with `it.effect`: an object with `contact: { '/': address }`;
    `query({ targetDXN: address })` returns one row whose `targetDXN` is the address;
    `query({ targetDXN: address.replace('%2F', '%2f') })` returns none.
- [ ] **Step 2:** Run the three files in their packages; expect all to pass.
- [ ] **Step 3: Commit** — `echo-host, index-core: tests for a relation and a ref whose address is echo-fk`.

### Task 3: An address in `@dxos/echo` may be an `EFK`

It cannot live in `echo-orm`: these are invariants and return types of `Relation`, `Ref` and the JSON codec.

**Files:**

- Modify, in `packages/core/echo/echo/src`: `internal/Entity/util.ts` (`getObjectEchoUri`), `internal/Entity/model.ts`
  (`InternalObjectProps`, `ObjectJSON`, `assertObjectModel`), `internal/Entity/api.ts` (`getUri`),
  `internal/Ref/ref.ts` (`Ref.make`, the decode in `makeReferenceSchema`), `internal/Ref/strong-deps.ts`
  (`getStrongDependencies`), `internal/Obj/json-serializer.ts` (`objectStructureToJson`),
  `internal/common/proxy/json-serializer.ts` (the two `invariant(EID.isEID(…))`), `Relation.ts`
  (`getSourceURI`, `getTargetURI`)
- Modify, because they stop compiling: `packages/devtools/devtools/src/components/ObjectsTree.tsx:552`,
  `packages/stories/stories-orm/src/stories/Orm.stories.tsx:332` (compare with `EID.isEID(uri) && EID.getEntityId(uri)`;
  Task 13 replaces the second)
- Test: `packages/core/echo/echo/src/Relation.test.ts`, `internal/Ref/ref.test.ts`,
  `internal/Obj/json-serializer.test.ts`

**Interfaces:**

- Consumes: `EFK` (Task 1).
- Produces:

  ```ts
  // internal/Entity/util.ts
  /** How an entity is named: an `echo:` id, or the address of a row of a mounted source. */
  export type EntityAddress = EID.EID | EFK.EFK;
  export const isEntityAddress: (value: unknown) => value is EntityAddress;
  export const getObjectEchoUri: (object: any) => EntityAddress | undefined;
  // Relation.ts
  export const getSourceURI: (value: Unknown | Snapshot) => EID.EID | EFK.EFK;
  export const getTargetURI: (value: Unknown | Snapshot) => EID.EID | EFK.EFK;
  ```

  `Ref.make(object).uri` is the object's own address when that is an `EFK`; otherwise `echo:///<id>` as before.
  `Obj.getURI(object)` returns the address for every `prefer`. A ref field decodes `{ '/': 'echo-fk:…' }` only in
  the one spelling.

- [ ] **Step 1: Write the failing tests**

  ```ts
  // Relation.test.ts
  test('a relation can end on an object that carries an echo-fk address', async ({ expect }) => {
    const address = EFK.make({ spaceId: SpaceId.random(), mount: 'crm', id: 'organizations/12' });
    const row = await Obj.fromJSON(Obj.toJSON(Obj.make(TestSchema.Person, { name: 'Row' })), { uri: address });
    const relation = Relation.make(TestSchema.HasManager, {
      [Relation.Source]: Obj.make(TestSchema.Person, { name: 'Alice' }),
      [Relation.Target]: row,
    });
    expect(Obj.getURI(row)).toBe(address);
    expect(Obj.getURI(row, { prefer: 'relative' })).toBe(address);
    expect(Relation.getTargetURI(relation)).toBe(address);
    expect(Relation.getTarget(relation)).toBe(row);
    expect(Obj.toJSON(relation)['@relationTarget']).toBe(address);
  });
  ```

  ```ts
  // ref.test.ts
  test('Ref.make of an object that carries an echo-fk address names it by the address', async ({ expect }) => {
    const row = await Obj.fromJSON(Obj.toJSON(Obj.make(TestSchema.Person, { name: 'Row' })), { uri: address });
    expect(Ref.make(row).uri).toBe(address);
    expect(Ref.make(Obj.make(TestSchema.Person, { name: 'Local' })).uri).toMatch(/^echo:\/\/\//);
  });

  test('a ref field refuses a second spelling of an echo-fk address', ({ expect }) => {
    const decode = Schema.decodeUnknownSync(Ref.Ref(TestSchema.Person));
    expect(decode({ '/': address }).uri).toBe(address);
    expect(() => decode({ '/': address.replace('%2F', '%2f') })).toThrow();
  });
  ```

  ```ts
  // json-serializer.test.ts
  test('objectStructureToJson keeps an echo-fk endpoint', ({ expect }) => {
    // Build the EntityStructure of a relation with EncodedReference.fromURI(address) as target, as the file's
    // other objectStructureToJson tests build theirs.
    expect(json['@relationTarget']).toBe(address);
  });
  ```

- [ ] **Step 2:** Run the three files in `packages/core/echo/echo`; expect `Invalid object model` and `Invalid EID`.
- [ ] **Step 3: Implement.** Where code reads the space or the entity id of an own address, an `EFK` gives the
      space by `EFK.getSpaceId` and has no entity id.
- [ ] **Step 4:** Run the package's whole node suite and `npx tsc --noEmit -p tsconfig.json`; then
      `npx tsc -p tsconfig.json`; then `npx tsc --noEmit -p tsconfig.json` in `packages/devtools/devtools` and
      `packages/stories/stories-orm`. Expect all clean.
- [ ] **Step 5: Commit** — `echo: an entity's own address and a relation's endpoints may be echo-fk`.

### Task 4: The space graph leaves out an edge to a row

`EID.parse` throws on an `echo-fk` endpoint, which would break the graph of any space that annotates a mapped row.

**Files:**

- Modify: `packages/sdk/schema/src/graph/space-graph.ts:209-222`
- Test: create `packages/sdk/schema/src/graph/space-graph.test.ts`

**Interfaces:**

- Consumes: `Relation.getSourceURI`, `Relation.getTargetURI` (Task 3).

- [ ] **Step 1: Write the failing test:** a model built from two objects, one relation between them, and one
      relation whose target carries `echo-fk:<space>:crm:organizations%2F12` has one edge, and building it does
      not throw.
- [ ] **Step 2:** Run; expect `Invalid EID`.
- [ ] **Step 3: Implement:** an edge is made only when both endpoints are `echo:` ids. Remove the two `!`.
- [ ] **Step 4:** Run the file and `npx tsc --noEmit -p tsconfig.json` in `packages/sdk/schema`.
- [ ] **Step 5: Commit** — `schema: the space graph leaves out a relation that ends outside the space`.

### Task 5: `echo-client` stores the address

It cannot live in `echo-orm`: the proxy handler writes the document.

**Files:**

- Modify, in `packages/core/echo/echo-client/src`: `echo-handler/echo-handler.ts` (`selfURIOf`),
  `echo-handler/echo-prototypes.ts:544-552` (`toJSON`), `core-db/object-core.ts:855-860` (`lookupInLinkCache`)
- Test: create `packages/core/echo/echo-client/src/address-store.test.ts`

**Interfaces:**

- Consumes: `EFK`, `isEntityAddress` (Tasks 1, 3).
- Produces: `selfURIOf(value: unknown): EID.EID | EFK.EFK | undefined` (module-private). A ref or a relation
  endpoint whose target carries an address is stored as that address, and the target is not added to the space.

- [ ] **Step 1: Write the failing test.** Set up as `hypergraph-fallback-load.test.ts` does, with
      `types: [TestSchema.Person, TestSchema.HasManager]`.

  ```ts
  const makeRow = (name: string, id: string) => {
    const address = EFK.make({ spaceId: db.spaceId, mount: 'crm', id });
    return Obj.fromJSON(Obj.toJSON(Obj.make(TestSchema.Person, { name })), { uri: address });
  };

  test('a relation stores the address of an endpoint that carries one', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const alice = db.add(Obj.make(TestSchema.Person, { name: 'Alice' }));
    const relation = db.add(Relation.make(TestSchema.HasManager, { [Relation.Source]: alice, [Relation.Target]: row }));
    expect(Relation.getTargetURI(relation)).toBe(`echo-fk:${db.spaceId}:crm:organizations%2F12`);
    expect(Obj.toJSON(relation)['@relationTarget']).toBe(Relation.getTargetURI(relation));
    expect(db.getObjectById(row.id)).toBeUndefined();
  });
  ```

  And, for a type of `TestSchema` with a ref field: an object added with that field set to `Ref.make(row)` reads
  the field back with `uri` equal to the address, and `db.getObjectById(row.id)` is undefined.
- [ ] **Step 2:** Run; expect `target must be an ECHO object`.
- [ ] **Step 3: Implement.** `lookupInLinkCache` answers undefined for a ref that is no `echo:` id.
- [ ] **Step 4:** Run the file, then `echo-handler/echo-handler.test.ts` and `hypergraph-fallback-load.test.ts`;
      `npx tsc --noEmit -p tsconfig.json`.
- [ ] **Step 5: Commit** — `echo-client: a ref and a relation store the echo-fk address their target carries`.

### Task 6: The hypergraph resolves an address through the mount

It cannot live in `echo-orm`: routing a URI to a backend is private to `HypergraphImpl`.

**Files:**

- Modify: `packages/core/echo/echo-client/src/hypergraph.ts` (`#routeBackend`, `resolveSync` in
  `createRefResolver`, `_resolveAsync`, the `serves` predicate in `registerFallbackLoadBackend`)
- Test: create `packages/core/echo/echo-client/src/hypergraph-address-load.test.ts`

**Interfaces:**

- Consumes: `EFK`; `registerFallbackLoadBackend(spaceId, backend)`, `unregisterFallbackLoadBackend`, `LoadBackend`.
- Produces: no new API. For an `echo-fk` URI of space `S`, `resolve`, `resolveSync` and `resolveLegacy` ask only
  the backend registered for `S`, with the URI as written; with none registered the URI is `unavailable`, and a
  backend registered later answers a request still held.

- [ ] **Step 1: Write the failing tests.** `makeRow` as in Task 5; `backendOf(rows, { cached })` is a `LoadBackend`
      that answers by `uri` from a `Map<string, Obj.Unknown>` and pushes each `uri` it is asked for onto `asked`.

  ```ts
  test('an echo-fk ref loads through the backend and asks nothing else', async ({ expect }) => {
    const row = await makeRow('Row', 'organizations/12');
    const address = Obj.getURI(row);
    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map([[address, row]]), { cached: false }));
    expect(await db.makeRef(address).load()).toBe(row);
    expect(asked).toEqual([address]);
  });

  test('ref.target is undefined, then the row, once the backend answers', async ({ expect }) => {
    // register as above; const ref = db.makeRef(address); let resolved = 0; ref.onResolved(() => resolved++);
    expect(ref.target).toBeUndefined();
    await expect.poll(() => resolved).toBe(1);
    expect(ref.target).toBe(row);
  });

  test('with no backend the ref dangles, and resolves when one is registered', async ({ expect }) => {
    const request = db.graph.createRefResolver({ context: { space: db.spaceId } }).resolve(address, { source: 'disk' });
    expect(await request.wait()).toBeUndefined();
    expect(await db.makeRef(address).tryLoad()).toBeUndefined();
    db.graph.registerFallbackLoadBackend(db.spaceId, backendOf(new Map([[address, row]]), { cached: false }));
    await expect.poll(() => request.getResult()).toBe(row);
    request.abort();
  });

  test('an object of the space with the same id is not the row', async ({ expect }) => {
    // Add to db a Person whose id is row.id; register a backend that holds nothing.
    expect(await db.makeRef(address).tryLoad()).toBeUndefined();
  });

  test('a relation that ends on a row is found again after a reload', async ({ expect }) => {
    // db.add(Relation.make(HasManager, { source: alice, target: row })); await db.flush({ indexes: true });
    // await peer.reload(); db = await peer.openLastDatabase(); register the backend again.
    const [found] = await db.query(Filter.type(TestSchema.HasManager)).run();
    expect(Relation.getTargetURI(found)).toBe(address);
    expect(Relation.getTarget(found)).toBe(row);
  });

  test('without the backend the relation is not returned, and is returned once it is registered', async ({ expect }) => {
    // as above, but query before registering: [] ; register; expect.poll of a new query: length 1.
  });
  ```

- [ ] **Step 2:** Run; expect `Unsupported URI kind` and `unavailable`.
- [ ] **Step 3: Implement.** `#routeBackend` returns, for an `EFK`, a backend per space that reads
      `#fallbackBackends` on each call and loads through `#loadFromFallback`, so replacement and unregistration
      behave as they do for an id. `resolveLegacy` waits on a `network` request and releases it.
- [ ] **Step 4:** Run the file, `hypergraph-fallback-load.test.ts` and `hypergraph-feed-search.test.ts`;
      `npx tsc --noEmit -p tsconfig.json`; then `npx tsc -p tsconfig.json`.
- [ ] **Step 5: Commit** — `echo-client: an echo-fk ref resolves through the load backend of its space alone`.

### Task 7: The mount's id for a row, and its address

**Files:**

- Modify: `packages/core/echo/echo-orm/src/RowId.ts`
- Test: `packages/core/echo/echo-orm/src/RowId.test.ts`

**Interfaces:**

- Consumes: `EFK` (Task 1).
- Produces:

  ```ts
  /** The mount's own id for a row [F-3.7]: `<table>/<key>`, key values joined by `,`, each part by `EFK.encodeId`. */
  export const foreignId: (mapping: Mount.TypeMapping, key: RowKey) => string;
  /** The row of `mount` an id names; undefined for a table the mount lacks or a key `foreignId` would not write. */
  export const decodeForeignId: (mount: Mount.Mount, id: string) => Decoded | undefined;
  /** The address of a row in a space [F-3.6]. */
  export const address: (spaceId: SpaceId, mount: Mount.Mount, mapping: Mount.TypeMapping, key: RowKey) => EFK.EFK;
  /** The row an address names; undefined for another space, a mount of another name, or an id it did not issue. */
  export const decodeAddress: (mounts: readonly Mount.Mount[], spaceId: SpaceId, uri: string) => Decoded | undefined;
  ```

- [ ] **Step 1: Write the failing tests,** with the file's `crm`, `sales`, `contacts`, `deals`, `notes`:

  ```ts
  const SPACE = SpaceId.random();

  test('the id of a row is its table and key', () => {
    expect(RowId.foreignId(contacts, [42n])).toBe('contacts/42');
    expect(RowId.foreignId(contacts, [-1n])).toBe('contacts/-1');
    expect(RowId.foreignId(deals, ['emea', '7'])).toBe('deals/emea,7');
    expect(RowId.address(SPACE, crm, contacts, [42n])).toBe(`echo-fk:${SPACE}:crm:contacts%2F42`);
  });

  test('parts that would join to the same text give different ids', () => {
    expect(RowId.foreignId(deals, ['a,b', 'c'])).toBe('deals/a%2Cb,c');
    expect(RowId.foreignId(deals, ['a', 'b,c'])).toBe('deals/a,b%2Cc');
    expect(RowId.foreignId(mapping('a', 'column', ['id']), ['b/c'])).toBe('a/b%2Fc');
    expect(RowId.foreignId(mapping('a/b', 'column', ['id']), ['c'])).toBe('a%2Fb/c');
  });

  test.each([
    [contacts, [42n]],
    [contacts, [-(2n ** 63n)]],
    [deals, ['a,b', 'c/d %']],
    [notes, ['01J00J9B45YHYSGZQTQMSKMGJ6']],
  ] as const)('an address reads back', (type, key) => {
    const mount = crm.types.includes(type) ? crm : sales;
    expect(RowId.decodeAddress([crm, sales], SPACE, RowId.address(SPACE, mount, type, key))).toEqual({ mount, mapping: type, key });
  });

  test.each(['contacts/042', 'contacts/+42', 'contacts/-0', 'contacts/4.0', 'contacts/', 'contacts', 'nosuch/1', 'deals/a'])(
    'an id the mount did not issue names no row: %s',
    (id) => expect(RowId.decodeForeignId(id.startsWith('deals') ? sales : crm, id)).toBeUndefined(),
  );

  test('an address of another space or another mount names no row', () => {
    const uri = RowId.address(SPACE, crm, contacts, [42n]);
    expect(RowId.decodeAddress([crm], SpaceId.random(), uri)).toBeUndefined();
    expect(RowId.decodeAddress([sales], SPACE, uri)).toBeUndefined();
    expect(RowId.decodeAddress([crm], SPACE, uri.replace('%2F', '%2f'))).toBeUndefined();
  });
  ```

- [ ] **Step 2:** Run in `packages/core/echo/echo-orm`; expect failures on the missing exports.
- [ ] **Step 3: Implement.** An `integer` key reads back as a bigint within 64 bits, and only from its decimal text.
- [ ] **Step 4:** Run the file and `npx tsc --noEmit -p tsconfig.json`.
- [ ] **Step 5: Commit** — `echo-orm: the id a mount gives a row, and the row's address`.

### Task 8: The foreign key names the mount

**Files:**

- Modify: `packages/core/echo/echo-orm/src/Row.ts:46`
- Test: `src/Row.test.ts:72`, `src/Federator.test.ts:663`, `src/http/record.test.ts:154`,
  `src/http/openalex.test.ts:279`, `src/sqlite/compile.test.ts:1558`

**Interfaces:**

- Consumes: `RowId.foreignId` (Task 7).
- Produces: `toEchoJson(...)['@meta']` is `{ keys: [{ source: mount.name, id: RowId.foreignId(mapping, key) }] }`.

- [ ] **Step 1: Change the expectations:** `{ source: 'crm', id: 'contacts/42' }`;
      `{ source: 'sales', id: 'orders/SO-000007' }`; `{ source: 'openalex', id: 'authors/42' }`; in
      `openalex.test.ts` `{ source: 'openalex', id: \`${table}/${id}\` }`; in `compile.test.ts` the filter becomes
      `[{ source: 'crm', id: 'contacts/1' }]` and stays refused.
- [ ] **Step 2:** Run the five files; expect the four that read `@meta` to fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the package's whole node suite, then `orm/` in `packages/stories/stories-orm`; expect green.
      `OrmBrowser.tsx:905` shows `keys[0].id` as a label, which now reads `organizations/12`; leave it.
- [ ] **Step 5: Commit** — `echo-orm: a row's foreign key is its mount and the mount's id for it`.

### Task 9: A mount's name and label

**Files:**

- Modify: `packages/core/echo/echo-orm/src/Mount.ts` (`Mount`, `collectIssues`)
- Test: `src/Mount.test.ts`

**Interfaces:**

- Produces: `Mount.label?: string`; `validate` and `validateStructure` report
  `{ severity: 'error', path: 'name', message }` for a name that is empty or holds a character other than a
  letter, a digit, `-`, `.`, `_` and `~`.

- [ ] **Step 1: Write the failing tests:** `validateStructure({ ...crmMount, name })` holds an error at `name` for
      each of `''`, `'crm:eu'`, `'crm/eu'`, `'crm eu'`, `'crmé'`, and none for `'crm'`, `'crm-2.eu_~'`;
      `Schema.decodeUnknownSync(Mount.Mount)({ ...crmMount, label: 'CRM (EU)' }).label` is `'CRM (EU)'`.
- [ ] **Step 2:** Run; expect failures.
- [ ] **Step 3: Implement.** The comment on `name` says it is the mount segment of an address and is not to change.
- [ ] **Step 4:** Run the package's whole node suite; expect green.
- [ ] **Step 5: Commit** — `echo-orm: a mount's name fits an address, and it has a label`.

### Task 10: A federator that knows its space shows and reads addresses

**Files:**

- Modify, in `packages/core/echo/echo-orm/src`: `Row.ts` (`ToJsonOptions`, `readRef`), `SourceAdapter.ts`
  (`SourceQuery`), `page.ts` (`toObjects`), `selection.ts` (`Context`, `refKeyOf`, `isQualifiedRef`),
  `Federator.ts` (`FederatorOptions`, the `adapter.query` call in `ask`)
- Test: `src/Row.test.ts`, `src/Federator.test.ts` (`FixtureOptions` gains `spaceId`), `src/http/federation.test.ts`

**Interfaces:**

- Consumes: `RowId.address`, `RowId.decodeAddress` (Task 7).
- Produces:

  ```ts
  // Row.ts
  export type ToJsonOptions = { mounts: readonly Mount.Mount[]; spaceId?: SpaceId };
  // SourceAdapter.ts, in SourceQuery
  /** The space the mount is in; with it refs are `echo-fk` addresses. */
  spaceId?: SpaceId;
  // Federator.ts, in FederatorOptions
  spaceId?: SpaceId;
  // selection.ts
  export type Context = Pick<SourceAdapter.SourceQuery, 'mount' | 'mounts' | 'resolveId' | 'spaceId'>;
  ```

  With `spaceId`: a ref field shows `{ '/': RowId.address(spaceId, target.mount, target.mapping, key) }`;
  `refKeyOf` reads only an address of that space, with no call of `resolveId`; `isQualifiedRef` is false. Without
  `spaceId` nothing changes.

- [ ] **Step 1: Write the failing tests**
  - `Row.test.ts`: `toEchoJson(crmMount, contacts, contactRow, { mounts: [crmMount], spaceId: SPACE })` has
    `organization` equal to `{ '/': \`echo-fk:${SPACE}:crm:organizations%2F7\` }`; without `spaceId` it still
    starts with `echo:///`.
  - `Federator.test.ts`, fixture with `spaceId: SPACE`, `byOrganization = (uri) =>
    Query.select(Filter.type(Person.Person, { organization: Ref.fromURI(URI.make(uri)) }))`:
    - the address of `crm` organization 1 returns the same ids as the same query in a fixture without `spaceId`
      and operand `echo:///<id of organization 1>`, and every row's `organization` is that address;
    - the same address with `SpaceId.random()` returns no rows and `truncated: false`;
    - `echo://${SPACE}/<id of organization 1>` returns no rows and `truncated: false` [F-5.7];
    - the address with mount `crm2` returns only rows whose foreign key source is `crm2`;
    - `resolveId` is not called for the operand: wrap the fixture's id store and assert no `resolve` call names
      an id of `organizations`.
  - `http/federation.test.ts`: with `spaceId`, an author's `organization` is
    `echo-fk:${SPACE}:openalex:institutions%2F<key>`, and the people of that address are found by one request
    that holds `last_known_institutions.id:I<key>`.
- [ ] **Step 2:** Run; expect failures.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the package's whole node suite, including `differential.test.ts`, which passes no `spaceId`.
- [ ] **Step 5: Commit** — `echo-orm: with a space, a row's refs are addresses and a ref operand is read as one`.

### Task 11: Read rows by address

**Files:**

- Modify: `packages/core/echo/echo-orm/src/Federator.ts` (`Federator`, `make`)
- Test: `src/Federator.test.ts`

**Interfaces:**

- Consumes: `RowId.decodeAddress`, `RowId.encode`; `FederatorOptions.spaceId` (Task 10).
- Produces:

  ```ts
  /**
   * The rows `addresses` name, read by key with no id lookup [F-5.5]. An address that names no row here is left
   * out; without a `spaceId` none does. One request per table, of at most `Limits.MAX_PAGE_ROWS` rows.
   */
  read(addresses: readonly string[]): Effect.Effect<QueryAnswer, QueryRefusedError | IdStoreError>;
  ```

- [ ] **Step 1: Write the failing tests,** fixture with `spaceId: SPACE` and an id store whose `resolve` and
      `lookup` count their calls:
  - `read([RowId.address(SPACE, crmMount, organizations, [7n]), \`echo-fk:${SPACE}:sales:orders%2FSO-000007\`])`
    returns two rows; their `@meta.keys[0]` are `{ source: 'crm', id: 'organizations/7' }` and
    `{ source: 'sales', id: 'orders/SO-000007' }`; `requests` has one entry per mount, each with `constrain.keys`
    of length 1; the store's `resolve` and `lookup` counts are 0.
  - afterwards `ids.lookup([<id of the order row>])` has an entry: a `hash` id is still recorded [F-3.3].
  - an address of another space, of mount `nosuch`, of table `nosuch`, and `…:crm:organizations%2F012` together
    return no rows, and `requests` is empty [Review focus 4].
  - `organizations/999999` returns no rows, and `sources` names `crm` with state `ok`.
  - two addresses of one table give one request with two keys.
  - a federator made without `spaceId` returns no rows for any address.
  - with the `crm` adapter removed, `sources` names `crm` as `unreachable` and the `sales` row is returned.
- [ ] **Step 2:** Run; expect `read is not a function`.
- [ ] **Step 3: Implement** over the legs and the merge `query` already uses, with `resolveId` answered from the
      decoded addresses in place of `ids.resolve`.
- [ ] **Step 4:** Run the package's whole node suite and `npx tsc --noEmit -p tsconfig.json`; then
      `npx tsc -p tsconfig.json`.
- [ ] **Step 5: Commit** — `echo-orm: read the rows that addresses name, with no id lookup`.

### Task 12: The mount gives each object its address and loads by it

This task turns the `test.fails` at `packages/stories/stories-orm/src/orm/mount.test.ts:263` into `test`.

**Files:**

- Modify: `packages/stories/stories-orm/src/orm/projection.ts` (`Projection`, `makeProjection`, `materialize`),
  `packages/stories/stories-orm/src/orm/mount.ts` (`makeLoadBackend`),
  `packages/stories/stories-orm/src/testing/seed.ts:40`
- Test: `packages/stories/stories-orm/src/orm/mount.test.ts`

**Interfaces:**

- Consumes: `EFK`; `Federator.make({ spaceId })`, `Federator.read` (Tasks 10, 11); the hypergraph of Task 6;
  `Ref.make` and `Relation.make` of Tasks 3 and 5.
- Produces, on `Projection`:

  ```ts
  /** The live object of the row an address names, if a query or a load has produced it. */
  cachedByAddress(address: EFK.EFK): Obj.Unknown | undefined;
  /** Fetches the row an address names; undefined when the projection has no space or the row does not exist. */
  loadByAddress(address: EFK.EFK): Effect.Effect<Obj.Unknown | undefined, QueryError>;
  ```

  With `spaceId`, each object's `Obj.getURI` is `EFK.make({ spaceId, mount: key.source, id: key.id })` for
  `key = row['@meta'].keys[0]`. `makeLoadBackend` answers `echo-fk` URIs only; for any other URI `probe` returns
  undefined and `load` sets `unavailable`.

- [ ] **Step 1: Change the tests in `mount.test.ts`**
  - line 263: `test.fails(` becomes `test(`; delete the two-line comment above it; add after the last assertion
    `expect(Relation.getTargetURI(found)).toBe(Obj.getURI(organization));`.
  - `a ref from a replicated object to a mapped row resolves` and `closing a mount that another has replaced
    leaves refs resolving`: the ref is `Ref.make(organization)`; delete the comment that says `Ref.make` would copy
    the row; add `expect(person.organization?.uri).toBe(Obj.getURI(organization));` and, in the first, before the
    load,

    ```ts
    const [, mount, id] = /^echo-fk:[^:]+:([^:]+):(.+)$/.exec(Obj.getURI(organization)) ?? [];
    expect([mount, decodeURIComponent(id)]).toEqual(['crm', Obj.getMeta(organization).keys[0].id]);
    ```

  - `a relation ends on a mapped row, and the row is not copied into the space`:
    `expect(Relation.getTargetURI(relation)).toBe(Obj.getURI(organization))` replaces the `toContain`.
  - Remove the `EID` import if nothing else uses it.
- [ ] **Step 2:** Run `pnpm exec vitest run --project=node src/orm/mount.test.ts` in
      `packages/stories/stories-orm`; expect the four changed tests to fail.
- [ ] **Step 3: Implement.** `makeProjection` passes `spaceId` to `Federator.make`. `seed.ts` uses
      `Ref.make(mapped)`.
- [ ] **Step 4:** Run `src/orm/` and `npx tsc --noEmit -p tsconfig.json`; expect green, with no `test.fails` left
      in the package (`grep -rn "test.fails" src` prints nothing).
- [ ] **Step 5: Commit** — `stories-orm: a mapped object carries its echo-fk address, and a relation to it survives a reload`.

### Task 13: Dangling refs, a twin foreign key, the earlier form, and the story

**Files:**

- Modify: `packages/stories/stories-orm/src/stories/Orm.stories.tsx:320-343` (`createNotes`)
- Test: `packages/stories/stories-orm/src/orm/mount.test.ts`

**Interfaces:**

- Consumes: everything of Task 12.
- Produces: `createNotes(...).find(subject)` matches `Relation.getTargetURI(relation) === Obj.getURI(subject)`.

- [ ] **Step 1: Write the tests**

  ```ts
  test('a ref to a row of a removed mount dangles, and resolves when the mount is set again', async () => {
    const first = Scope.makeUnsafe();
    await mount(first);
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    const person = db.add(Obj.make(Person.Person, { fullName: 'Local Person', organization: Ref.make(organization) }));
    await db.flush();
    await EffectEx.runPromise(Scope.close(first, Exit.void));
    await peer.reload();
    db = await peer.openLastDatabase();
    const [reloaded] = await db.query(Filter.type(Person.Person, { fullName: 'Local Person' })).run();
    expect(await reloaded.organization?.tryLoad()).toBeUndefined();
    await mount();
    expect((await reloaded.organization?.tryLoad())?.name).toBe(organization.name);
  });

  test('a replicated object with the same foreign key is not what the ref resolves to', async () => {
    await mount();
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    const twin = db.add(
      Obj.make(Organization.Organization, { name: 'Twin', [Obj.Meta]: { keys: [...Obj.getMeta(organization).keys] } }),
    );
    const person = db.add(Obj.make(Person.Person, { organization: Ref.make(organization) }));
    await db.flush({ indexes: true });
    const target = await person.organization?.load();
    expect(target?.id).toBe(organization.id);
    expect(target?.id).not.toBe(twin.id);
  });

  test('the load backend does not answer the earlier echo: form', async () => {
    await mount();
    const [organization] = await db.query(organizationsByName.limit(1)).run();
    const request = db.graph
      .createRefResolver({ context: { space: db.spaceId } })
      .resolve(EID.make({ spaceId: db.spaceId, entityId: organization.id }), { source: 'disk' });
    expect(await request.wait()).toBeUndefined();
    request.abort();
  });

  test('a relation to a row of a removed mount is stored, and is returned when the mount is set again', async () => {
    // As the reload test of Task 12, but query HasSubject before the second mount(): expect []; the note is
    // still returned by Filter.type(Text.Text); after mount(), expect.poll of the HasSubject query: length 1.
  });
  ```

- [ ] **Step 2:** Run; the first three are expected to pass on Task 12's code. One that fails names a defect:
      fix it in `mount.ts` or `projection.ts`, and say so in the commit message.
- [ ] **Step 3: Change `createNotes.find`** and its doc comment, which says the relation holds the row's id.
- [ ] **Step 4:** Run `src/orm/`, `npx tsc --noEmit -p tsconfig.json`, and oxlint and oxfmt on the changed paths.
      Then open the `Collaboration` story on the running Storybook, add a note to a mapped organization, reload
      the page, and confirm the note is shown.
- [ ] **Step 5: Commit** — `stories-orm: notes find their row by address; refs to a removed mount dangle`.

### Task 14: README, changeset, ledger

**Files:**

- Modify: `packages/core/echo/echo-orm/README.md`, `.changeset/echo-fallback-load-backend.md`,
  `.agents/projects/echo-orm/TASKS.md`

- [ ] **Step 1: README.**
  - In the example, add `spaceId` to `Federator.make`, with one sentence: with it a row's refs are addresses.
  - `RowId` row of the namespace table: add "and the row's `echo-fk` address".
  - New section `### Addresses`, before `### Ids`, in STE (see the `simplified-technical-english` skill):
    the form `echo-fk:<space>:<mount>:<id>`; the id is `<table>/<key>`; which characters are encoded; an address
    has one spelling; the foreign key in `@meta` is the same pair; a mount's name is not to change; `read`
    reads rows by address; an address of another space or of an unknown mount names no row.
  - `### Queries`: replace the bullet "A ref that names its space…" with: with a `spaceId`, a ref operand is read
    only as an address of that space, and an `echo:` operand matches no row.
  - `### Mounts`: a name holds only letters, digits and `-._~`.
- [ ] **Step 2: Changeset.** Add `'@dxos/keys': minor` and raise `'@dxos/echo'` to `minor`. Add: `EFK`, the
      `echo-fk` address; `Relation.getSourceURI` and `getTargetURI` may return one; a ref of that scheme resolves
      through the backend registered with `registerFallbackLoadBackend`, alone.
- [ ] **Step 3: Ledger.** Check off lines 115, 116 and 119 of `TASKS.md`. On line 114 (F-14.4) and line 117
      (F-14.5) add "needs an anchor by address in the query AST; see question 6 of the echo-fk plan". On line 171
      add that an `echo-fk` ref does not take that path.
- [ ] **Step 4:** `node_modules/.bin/oxfmt` on the three files; run
      `python3 .agents/skills/simplified-technical-english/scripts/ste_check.py` on the new README section if the
      script takes a file.
- [ ] **Step 5: Commit** — `echo-orm: the README tells how a row is addressed`.

---

## After the last task

Run, in each of `packages/common/keys`, `packages/core/echo/echo`, `packages/core/echo/echo-client`,
`packages/core/echo/echo-orm`, `packages/stories/stories-orm`: the whole node suite and
`npx tsc --noEmit -p tsconfig.json`. Run oxlint and oxfmt over every path the tasks changed. Then carry open
questions 1 to 9 to the spec owner with what the tasks found.
