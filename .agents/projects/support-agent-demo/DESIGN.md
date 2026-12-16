# Support agent demo: design

## Goal

Show one agent serving three channels from one set of documents, as real as a story can be. The space is the DXOS
Architecture sample space, the agent is Kai, and each channel asks one question a different document answers.

| Channel | Question                             | Document | What answers                                                |
| ------- | ------------------------------------ | -------- | ----------------------------------------------------------- |
| Email   | How do I recover a lost identity?    | HALO     | The "Draft replies" routine on the support inbox; a draft.  |
| Discord | Do devices sync if never online together? | MESH | Kai's chat for the channel; a reply through the bot service. |
| Call    | What if a module is slow to activate? | Plugins | Kai's session for the meeting; a line in the transcript.    |

## What is real and what is faked

- Real: the space and its template, the agent object and its instructions, the routine and its subscription trigger,
  the agent sessions, the tools (open a document, draft an email, reply on Discord, reply in a meeting) and what they
  write. With the story's `model` arg at `real`, the model too (preview EDGE).
- Faked, and named in the story's legend: the call (simulated speakers, no audio), the model by default (scripted
  responders), and Discord's bot host.

## Decisions

1. **Discord is simulated at the `DiscordBotService` boundary, in the page.** `support/discord.ts` does what EDGE's
   discord-service does for one message: it ensures Kai's chat for the channel, submits the message with the same
   header EDGE writes, and provides the bot service the reply tool posts through. A local EDGE stack with edge's
   `FakeDiscord` would exercise the service itself, and is the open task; it needs edge's dev environment, which a
   cloud session does not set up reliably.
2. **Sessions parented to Kai run in the page** (`remote: false`). A session parented to an agent runs on EDGE by
   default, and a story has no EDGE agent runtime to run it on.
3. **The documents are bound into each context**, the routine's and both of Kai's chats. Found by search alone, a real
   model spent about ten times the tokens before it opened the right document.
4. **The mailbox starts empty and the story delivers the email.** A subscription trigger fires for every message its
   feed already holds, so a seeded email would be drafted before anyone looks.
5. **The story lives in stories-meeting** beside the other Kai demos and reuses their harness (`defineDemo`,
   `useDemo`, the call simulator); the harness gained `meetingName` and `session` so a demo can route the call to an
   agent's own session.
