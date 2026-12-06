---
'@dxos/compute': minor
---

Scripts and code-mode programs can resolve any service with `ServiceBroker.get(tag)`, through a broker bound to their own process, and each script run now records what it printed as a `script.output` trace event, shown on the run in a routine's Runs panel. A file or image a code-mode program prints reaches the model as the file itself (`Operation.ScriptResult.attachments` carries it through a script runner).

The Skill Manager's `search` also lists plugins that are installed but not enabled (`kind: 'plugin'`, `enabled: false`), matched on their name, description and tags. The new `askToEnablePlugin` operation never enables a plugin: it returns the `plugin-prompt` surface for the agent to put in its reply, and the user's click on that card enables it. A host without the registry plugin lists no disabled plugins.

The Skill Manager can create skills. `createSkill` makes a skill in the space from a name, a description and markdown instructions, files it where the app files new skills, and enables it in the current conversation. A key that a registry or space skill already has is refused; without a key, one is derived under `user.skill.`. `updateSkill` appends to (`append`) or replaces (`instructions`) a space skill's instructions, so preferences can be recorded over time. A plugin's skill cannot be changed. `enableSkills` now binds a registry skill by reference instead of copying it into the space.

The File plugin reads spreadsheets and zip archives. `file.readTable` returns a sheet of an xlsx, xls, ods, csv or tsv file as a header and typed rows: numbers stay numbers and dates become ISO strings, following the file's own formats. `file.listEntries` lists a zip archive's entries, and `file.read` and `file.readTable` take an `entry` to read a file inside one. `file.read` now shows a spreadsheet as its rows and a small archive with every entry (a large one as its listing), so a model is never handed a file type its provider rejects; a code-mode program that prints such a file gets a note in its place.

The trace panel builds its graph from the newest 2,000 trace messages instead of the space's whole trace history, which it re-read on every trace write: a space with a long history stalled the page about once a second while anything ran. `getTraceMessagesAtom` and `useTraceMessages` take a `limit`, and `traceMessagesQuery` builds the bounded query.

A feed-sync hint for one space pulls only that space. After a round with nothing left to pull, the syncer already queued every space for the next full poll, so each hint (including the echo of every one of its own pushes) pulled every namespace of every space: about ten pulls a second while an agent wrote traces.

A feed append no longer re-runs every live query over the space's documents. Repositioned or newly indexed feed rows produced an invalidation hint with no type or object constraint, which matched every space query, so a chat streaming into its feed re-ran the whole space's queries about once a second. Such a hint is now marked `feedsOnly` and skips queries that read no feed.

The trace panel unmounts when the sidebar collapses or closes, not only when another companion is selected, so a hidden panel no longer keeps a live query over the trace feed.

Stopping a chat turn puts the prompt back into the prompt box only when the agent had not accepted it yet; an accepted prompt stays in the thread and the box stays empty (`ChatModel.cancel` now resolves with the `withdrawn` request, if any). A prompt waiting in the agent's queue has a "Send now" action, which stops the running turn and sends that prompt next, with the other waiting prompts behind it in their order (`ChatModel.sendNow`, and the `send-now` thread event of `@dxos/react-ui-assistant`).

A code-mode program stores its writes to feed items. The sandbox worker's ECHO client had no feed service, so `Obj.update` of a feed item changed only the program's copy and `Feed.append` and `Feed.remove` failed; `WorkerSandbox`'s `echo` option now takes an optional `FeedService`, which Composer passes and the workerd sandbox limits to the space. A feed item read by a client with no feed service throws `FeedItemWriteError` on a change instead of losing it, and `db.remove` of a feed item throws the same error naming `Feed.remove(feed, [item])`.
