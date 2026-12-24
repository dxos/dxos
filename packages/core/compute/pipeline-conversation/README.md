# @dxos/pipeline-conversation

Keeps a space's memory in step with a conversation. `analyze` reads the messages of a feed that are new or edited,
extracts facts from them, and forgets the facts of messages that were emptied or deleted.

```ts
const { read, facts, forgotten } = yield* analyze({ subject: channel, feed }, { profile: Profile.chat });
```

A `Profile` holds what differs between sources: `Profile.chat` (Composer and synced Discord channels, comment threads)
and `Profile.email`.

- What a message said last is kept as a hash in the memory, so an unchanged message costs no model call and it does not
  matter who runs `analyze` or how often.
- A fact's source is its message's ECHO URI, and it carries the conversation, so
  `MemoryQuery.facts({ conversation })` returns one chat's or one email thread's facts.
