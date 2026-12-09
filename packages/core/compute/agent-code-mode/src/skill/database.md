# Database

Reading is in `queries.md`; this file is about types and writing.

## Types

Resolve a type by its DXN before you query or create objects of it. The result is the type itself,
the same value `Filter.type`, `Obj.make` and `Relation.make` take:

```js
const Task = yield* Database.resolve('dxn:com.example.type.task:0.1.0');
```

## Create

`Obj.make` builds an object; `Database.add` stores it and returns the stored object.

```js
const created = yield* Database.add(Obj.make(Task, { title: 'New', status: 'open' }));
yield* print('created', created.id);
```

## Keys from elsewhere

An object copied from another system (an email, an issue) keeps that system's id as a foreign key,
so a second import finds it instead of adding it again. Keys go in the props under `Obj.Meta`;
`Obj.make` has no third argument for them:

```js
const key = { source: 'com.example.mail', id: 'message-42' };
const [known] = yield* Database.query(Filter.foreignKeys(Task, [key])).run;
const imported = known ?? (yield* Database.add(Obj.make(Task, { [Obj.Meta]: { keys: [key] }, title: 'Reply', status: 'open' })));
yield* print(Obj.getMeta(imported).keys);
```

## Update

`Obj.update` is synchronous and is the only way to change a stored object. Assigning a property
outside it throws.

```js
Obj.update(task, (task) => {
  task.status = 'done';
});
```

## Delete

```js
yield* Database.remove(task);
```

`Database.remove` leaves a collection that lists the object holding a ref to nothing; see Collections.
It does not take an item of a feed: that fails, and names `Feed.remove`; see Feeds.

Removing an object removes its children with it, and theirs, up to ten levels down: everything whose
parent (see Parents) is the object, such as a project's chats or a routine's trigger. Nothing asks first.
A descendant more than ten levels down stays; remove it on its own.
List what would go before you delete, and give a child you want to keep another parent:

```js
const doomed = yield* Database.query(Filter.childOf(project)).run;
yield* print(doomed.map((child) => `${Obj.getTypename(child)} ${child.id}`));
Obj.setParent(chat, otherProject);
yield* Database.remove(project);
```

An object that only holds a `Ref` to the removed one is kept, and its ref then loads nothing. The
`removeObjects` operation (see Collections) cascades the same way and answers with what went along,
as `cascaded: [{ id, typename, parent }]`. Naming a parent and its children in one call is fine.

## Flush

Call `yield* Database.flush()` after writing and before printing a final confirmation, so what you
report is what was stored.

## References

A `Ref<typename>` field holds a reference to another object — never the object's id or a URI
string. Make one from an object you hold with `Ref.make(obj)`, creating the target first:

```js
const Person = yield* Database.resolve('dxn:com.example.type.person:0.1.0');
const owner = yield* Database.add(Obj.make(Person, { name: 'Ada' }));
yield* Database.add(Obj.make(Task, { title: 'Review', status: 'open', owner: Ref.make(owner) }));
```

Read one back with `yield* Database.load(task.owner)`. A field that prints as `{ …, source: → … }`
is a struct holding a ref, not a ref: load the ref inside it, as a skill's text is
`yield* Database.load(skill.instructions.source)`. A ref array can point at objects that were
deleted, and one failed load fails the whole program, so load such arrays one ref at a time
through `Effect.result` (see `errors.md`):

```js
for (const ref of project.tasks) {
  const loaded = yield* Effect.result(Database.load(ref));
  if (loaded._tag === 'Failure') {
    yield* print('missing', ref.uri);
    continue;
  }
  yield* print(loaded.success.title);
}
```

## Relations

A relation is a stored edge with its own type and fields, from a source object to a target object.
The system prompt marks relation types as such. Pass the endpoints under the `Relation.Source` and
`Relation.Target` keys:

```js
const Assigned = yield* Database.resolve('dxn:com.example.relation.assigned:0.1.0');
yield* Database.add(Relation.make(Assigned, { [Relation.Source]: owner, [Relation.Target]: task, role: 'reviewer' }));
```

`Relation.getSource(relation)` and `Relation.getTarget(relation)` read the endpoints back. Finding
the relations of an object is a query — see `queries.md`.

## Parents

An object can have one parent. `Obj.setParent` sets it and `Obj.getParent` reads it back:

```js
Obj.setParent(task, project);
yield* print(Obj.getParent(task)?.name);
```

Finding the children of an object is a query — see `queries.md`.

`Obj.setParent` alone does not put an object in Composer's sidebar: a collection also has to list
it. File it with `addObject`, as Collections shows.

## Tags

A tag is an object of its own, of type `dxn:org.dxos.type.tag:0.1.0`, with a `label` (not `name`) and
an optional `hue`. An object's tags are not a field of it: they are in its meta. Find the tag before
you make one, so a label does not end up on two tags:

```js
const Tag = yield* Database.resolve('dxn:org.dxos.type.tag:0.1.0');
const [existing] = yield* Database.query(Filter.type(Tag, { label: 'pipeline' })).run;
const tag = existing ?? (yield* Database.add(Obj.make(Tag, { label: 'pipeline' })));
```

Attach and detach inside `Obj.update`, and read the tags back from the meta; adding a tag the
object already has changes nothing:

```js
Obj.update(task, (task) => {
  Obj.addTag(task, tag);
});
yield* print(Obj.getMeta(task).tags.map((tag) => tag.label));
Obj.update(task, (task) => {
  Obj.removeTag(task, tag);
});
```

`task.tags` is a field of that name if the type has one, never these tags. The Database skill's
operations do the same from references:
`yield* Operation.invoke(yield* Database.resolve('dxn:org.dxos.operation.space.addTag'), { tag: Ref.make(tag), object: Ref.make(task) })`,
and `…space.removeTag` with the same input.

Query by tag with the tag's URI, alone or with a type:

```js
const tagged = yield* Database.query(Filter.and(Filter.type(Task), Filter.tag(Obj.getURI(tag)))).run;
```

## Feeds

A feed (a mailbox's messages, a portfolio's transactions, a log) is an object that holds items apart
from the space. Its items are objects of ordinary types, but `Database.add`, `Database.query` and
`Database.remove` do not reach them: write and read them through the feed.

```js
const feed = yield* Database.add(Feed.make());
yield* Feed.append(feed, [Obj.make(Task, { title: 'Logged', status: 'open' })]);
const [logged] = yield* Feed.query(feed, Filter.type(Task)).run;

Obj.update(logged, (logged) => {
  logged.status = 'done';
});
yield* Feed.remove(feed, [logged]);
yield* Database.flush();
```

- Change an item in place with `Obj.update`, as any object; `Database.flush()` stores the change.
  Fix a wrong field or a wrong `Ref` this way rather than by adding a corrected copy.
- Remove items with `Feed.remove(feed, [item, …])`. A removed item no longer comes back from
  `Feed.query`.
- A feed another object owns is usually behind a ref: `yield* Database.load(portfolio.feed)`.
- After a change, read the items again with `Feed.query` and print what you report from that.
- `Feed item cannot be changed` means this workspace stores no feed writes from code: nothing was
  changed. Use the operation of the skill that owns the feed, or tell the user.

## Collections

In Composer a collection lists its members in its `objects` ref array, and the sidebar shows that
array, not the collection's children: `Obj.setParent(obj, collection)` makes an object a child that
queries find but that the sidebar does not show. File an object into a collection, and delete one
from it, with the Database skill's operations, which keep `objects` in step:

```js
const AddObject = yield* Database.resolve('dxn:org.dxos.operation.space.addObject');
yield* Operation.invoke(AddObject, { object: portfolio, target: collection });
const RemoveObjects = yield* Database.resolve('dxn:org.dxos.operation.space.removeObjects');
yield* Operation.invoke(RemoveObjects, { objects: [file], target: collection });
```

`removeObjects` unlinks from `target`, or from the space's root collection when it is omitted, so
name the collection that lists the object.
