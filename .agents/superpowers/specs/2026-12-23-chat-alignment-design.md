# Aligning the assistant chat with the message chat — design

Status: steps 2 and 3 and the object half of step 1 are built; step 4 is for review. Extends the `chat-ui` project (phases 3 and 4 of its
`TASKS.md`).

## Answer

The two chats do not share an implementation. They share the `Message` type and the low-level editor packages, and
nothing above them. Two shared parts would align them: one composer and one message list. Each chat keeps its own rows
and its own data. Do the composer first: it is the smaller change, and it is where the two differ most for the user.

## Today

![Today](diagrams/2026-12-23-chat-alignment-today.dx.svg)

### Input

| Aspect                | Assistant (`ChatPrompt` on `ChatEditor`) | Messages (`Message.Textbox`, `field`)   |
| --------------------- | ---------------------------------------- | --------------------------------------- |
| `@`                   | nothing                                  | people                                  |
| `+`                   | objects                                  | objects                                 |
| `/`                   | commands, drawn by `CommandPopover`      | commands, drawn by the editor menu      |
| `$`                   | instructions                             | nothing                                 |
| Emoji                 | none                                     | button, and `:` shortcodes              |
| Markdown while typing | yes                                      | no                                      |
| Attachments, voice    | yes                                      | no                                      |
| Enter                 | sends, keeps focus; can be refused       | sends, keeps focus; can be refused      |
| Frame                 | the host's                               | a field with a neutral focus ring       |

Both link objects with the same markup and the same `objectLinks` extension, so a link already reads the same in each.

### Thread

| Aspect            | Assistant (`ChatThread` on `MessageList`)    | Messages (`Thread.Messages` on `VirtualStack`) |
| ----------------- | -------------------------------------------- | ---------------------------------------------- |
| Message body      | markdown, with XML tags drawn as widgets     | plain text, with links, mentions and emoji     |
| Streaming         | yes                                          | no                                             |
| Stepping by message | arrow keys                                 | no                                             |
| Search            | in the list, not offered in the chat yet     | no                                             |
| Scroll to bottom  | follows the tail, with a button              | follows the tail, no button                    |
| Short thread      | starts at the top                            | grows up from the composer                     |
| Grouping, days    | none                                         | by sender within a minute, with day dividers   |
| Edit in place     | no                                           | yes                                            |
| Other blocks      | tags in the markdown                         | a component per block; objects are tiles       |

Comment threads use the same rows as the message chat, but draw them inline: they are short and sit inside the
companion's own scroll area. They should stay that way, so they gain the composer and not the list.

## Goals

- A key does the same thing in every chat.
- A feature added to one composer or list (emoji, attachments, search) reaches the others by configuration.
- No visible change to either chat except the ones listed under each step.

Not goals: merging `Channel` and the assistant's chat session, which stay separate models (the `chat` project owns that);
giving the message chat an agent; changing how comments are laid out.

## Approaches

1. **Share the parts, keep the rows (recommended).** One composer and one list; each chat supplies its menus, toolbar and
   row chrome. Each step ships alone, and either chat can stop at any step.
2. **Move the message chat onto `ChatThread` and `ChatPrompt`.** Fewest components at the end, but both carry agent
   concepts (presets, queues, tool calls, rewind) that a chat between people would have to switch off one by one.
3. **Share only the editor extensions.** Cheapest, and fixes the keys. The two frames, send paths and lists stay
   separate, so every later feature is still built twice.

## Design

![Target](diagrams/2026-12-23-chat-alignment-target.dx.svg)

### Step 1: one set of triggers

`@` people, `+` objects, `/` commands, `:` emoji, in both chats. In the assistant chat this moves objects from `@` to
`+`, which matches the `+` button already beside its input. `@` there then offers the agents, and later the people, in
the conversation; until there is somebody to offer, it opens nothing.

- Built: both chats take their rows from `getLinkMenuItems` in `react-ui-editor`, which opens on `LINK_TRIGGER`. Each
  host passes in its own search, so the editor package stays free of ECHO.
- Sending from the assistant chat still binds the linked objects into the context: `bindMentions` reads the links in the
  text, and does not care which key inserted them.
- Visible change: `@` in the assistant chat no longer lists objects.

### Step 2: one composer

Add `ChatComposer` to `react-ui-chat`, around the existing `ChatEditor`:

```ts
type ChatComposerProps = Pick<ChatEditorProps, 'placeholder' | 'autoFocus' | 'markdown' | 'extensions' | 'menu'> & {
  /** Return true to accept the message, which clears the text; anything else keeps it. */
  onSubmit: (text: string) => boolean | void;
  /** Emoji button and `:` shortcodes. */
  emoji?: boolean;
  /** Before the text: a status indicator, an avatar. */
  leading?: ReactNode;
  /** Below the text: the assistant's actions; nothing in a message chat. */
  toolbar?: ReactNode;
};
```

- The field frame, emoji button and shortcodes move here from `Message.Textbox`, whose `field` variant is deleted.
- `ChatPrompt` keeps its agent parts (presets, queue, voice, attachments) and passes them in as slots.
- `react-ui-chat` stays free of ECHO: menus arrive as props, as they do now.
- `/` in the assistant chat moves from `commands()` to the same editor menu. Its `$` instructions and argument completion must
  survive the move; if they do not fit, `commands()` stays as an extension and only its popover changes.
- Comment threads take the same composer with their avatar in `leading`.
- Visible changes: the assistant chat gains emoji and the field frame; the message chat gains markdown formatting.
- Built, with these differences: a `header` slot above the text holds the assistant's attachments and errors; `/` stays on
  `commands()`, which the add menu opens and `$` shares; sent messages render markdown already, ahead of step 3, but load
  images as a document does and link only web, mail and phone addresses.

Attachments and voice for the message chat become possible here, and are separate work.

### Step 3: one list

Checked against the code 2026-12-23: `ChatThread` is already only a configuration of `MessageList` (a renderer, a widget
registry and a `Chrome`), and `react-ui-feed` has no agent or ECHO dependency. The message chat becomes a second
configuration. Comments cannot use the list, because a comment thread sits inside the companion's scroll area and the
list owns its own, so they share the message body and the row chrome instead.

| Layer                    | Assistant           | Message chat          | Comments              |
| ------------------------ | ------------------- | --------------------- | --------------------- |
| Input (`ChatComposer`)   | shared, built       | shared, built         | shared, built         |
| Body (`MarkdownBlock`)   | today               | shared, built         | shared, built         |
| List (`MessageList`)     | today               | shared, built         | none: drawn inline    |
| Row chrome               | `MessageChrome`     | react-ui-thread's row | react-ui-thread's row |

What has to change:

| Need                               | Where           | Change                                                                                  |
| ---------------------------------- | --------------- | --------------------------------------------------------------------------------------- |
| Message rules for images and links | `react-ui-feed` | Built: `MarkdownBlock` takes a `markdown` option                                        |
| A short thread starts at the top   | `react-ui-feed` | Built: `anchor='end'`, which moves the drawn rows only                                  |
| A message is edited in its row     | `react-ui-feed` | Built: the list's arrow keys ignore a field in a row                                    |
| Groups and day dividers            | the chrome      | Built: each row reads its place from context; nothing in the list                       |
| Proposals, changes, objects        | the chrome      | Built: the row draws them below the body; nothing in the list                           |

Two needs came up while building. An image that loads late grows a message long after the model changed, which the list did
not follow: `followGrowth='any'` does. And a jump to the top of a long chat stopped short of the first message, because the
list held its place while the estimates above were corrected: a jump to the very start now lands on row 0, in both chats.

Main risk: the list's scrolling took many rounds to stabilise. Every change to it runs the feed's scroll stories
as well as the message chat's.

- Visible changes: the message chat gains a scroll-to-bottom button and arrow keys that step
  between messages. Search becomes possible in both, from one implementation.

### Step 4: one block registry (optional)

`Message.Body` has a branch per block type, and the assistant has a tag registry. Once both draw through `MessageList`,
the branches (`proposal`, `change`, `reference`) can become registry entries. Worth doing only when a second chat needs
one of those blocks.

## Order and size

Each step is one PR. Step 2 needs step 1's menu; step 3 needs only the composer, for editing. Step 3 touches
`react-ui-thread` tiles, which the `chat` project is also changing, so agree on the order with its owner first.

## Checks

- Every step: the `Thread`, `ChannelCall`, `ChatEditor` and `ChatThread` stories, plus the comment threads in plugin-review.
- Step 1: a story that types each trigger in both chats and checks what the menu offers.
- Step 2: a refused message keeps its text, in both; Enter while a menu is open picks the row and does not send.
- Step 3: the message at the top of the view does not move when an older page loads or a message grows.

## Decisions needed

1. **Does `@` stop meaning objects in the assistant chat?** Decided 2026-12-23: yes, objects moved to `+`.
2. **Should messages between people render markdown?** Decided 2026-12-23: yes.
3. **Does step 3 follow directly?** Recommended: ship steps 1 and 2, then decide.
