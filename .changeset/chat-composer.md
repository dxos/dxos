---
'@dxos/plugin-thread': minor
'@dxos/react-ui-thread': minor
'@dxos/ui-editor': minor
'@dxos/react-ui-pickers': minor
'@dxos/plugin-deck': minor
'@dxos/plugin-assistant': minor
'@dxos/react-ui-editor': minor
'@dxos/react-ui-chat': minor
'@dxos/react-ui-feed': minor
'@dxos/react-ui-virtual': minor
'@dxos/react-ui-assistant': minor
'@dxos/plugin-review': minor
---

Chat messages grow up from the composer, which is a field with an emoji button and keeps focus after a message is sent. In it, `@` mentions a person and alerts them through their inbox, `+` links an object, `/` runs a command such as `/call`, and `:` completes an emoji. The assistant's prompt links objects with `+` too, instead of `@`. A message's time is relative and right-aligned. plugin-deck exports its `Companion` panel. The assistant, chats and comments share one input, `ChatComposer` in `@dxos/react-ui-chat`, which replaces `Message.Textbox`: the assistant gains emojis, and chats and comments format markdown as it is typed and in the sent message. In comments the input has no border or background (`variant='plain'`), and no emoji button (`emojiButton={false}`). Tab leaves the input. Chats and comments draw a message's text with `MarkdownBlock` from `@dxos/react-ui-feed`, as the assistant does; it takes a `markdown` option that sets which links and images stay as source. An image in a message loads and shows, and one that fails to load becomes a link (`brokenImage` in `decorateMarkdown`); in an input it stays as source. A message is edited in the composer, not in its row, and only its author can edit or delete it, in chats and comments; `Message.Body` loses its editing props. `Thread.Root` takes `onMessageUpdate` in place of `editable`, and hides the edit or delete button when its callback is not set. A message's buttons float in a toolbar above its top right corner. `onMessageReply` adds a reply button: the reply is stored as the message's `parentMessage`, shown as a quote that leads back to the original, alerts the original's author through their inbox, and offered in channels whose backend sets `replies`. A list resting at its end stays there when its viewport gets shorter. `Thread.Messages` is drawn by the assistant's `MessageList`, so a chat gains a button back to the newest message and arrow keys that step between messages; `Message.Group` and the `currentId` prop are gone. `MessageList` takes `anchor='end'` and `followGrowth='any'`, exports `MessageList.ScrollToBottom`, and leaves the arrow keys to a field inside a row. A jump to the very start of a virtual list lands on its first row.
