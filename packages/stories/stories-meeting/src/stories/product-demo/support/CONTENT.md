# DXOS Support

The DXOS Architecture space with a support desk on top: one agent, Kai, who answers questions about
DXOS on three channels from the documents the space holds. The Support story
(`DemoSupport.stories.tsx`) plays one question on each channel.

Built on `@dxos/plugin-debug/ArchitectureSpace`, whose `Architecture` partial holds the documents
(Composer, DXOS, EDGE, HALO, MESH, Plugins, Agents). This spec covers only what `Support` adds.

## Contents

### Kai

One enabled `Agent` named Kai. Its instructions say to answer only from the space's Markdown
documents, to name the document and section, and which tool answers on each channel. The
instructions bind the database and markdown skills, so every chat of Kai's can find and read a
document.

### Support inbox

A mailbox named "Support inbox" that starts empty. The story delivers the one email; a subscription
trigger fires for every message a feed already holds, so a seeded email would be drafted before
anyone looks.

A routine named "Draft replies": its instructions only say that a message has arrived. The standing
steps (read the message, open the document that answers it, draft a reply, never send) are the story's
"Support inbox" skill, bound with the database, markdown and inbox skills, and with the mailbox and
every document of the Architecture space bound, so a run has the documents in its context.
Its trigger is enabled, subscribes to the mailbox's messages, passes the message as the run's input,
and runs one at a time in the chat named "Kai: support inbox", which is parented to Kai and local.

### Discord

A `Channel` named "Discord #help" with a Discord backend: one application id, one guild, one channel
id, all invented snowflakes. Kai's `AgentChannels` lists it, which is what makes plugin-agent bind
the Discord skill to the chat it opens for the channel.

### Call

A meeting named "Plugin loading review" with an empty transcript, and the "Annotate nouns" routine
on its transcript feed, as the other meeting demos seed it.

### Collection

A collection named Support holding Kai, the mailbox, the routine, the Discord channel and the
meeting, in that order.

## Flows

1. Deliver an email to the support inbox: the routine drafts a reply from the HALO document.
2. Name Kai in the Discord channel: Kai replies in the channel from the MESH document.
3. Ask Kai a question on the call: Kai answers in the transcript from the Plugins document.

## Checks

- One agent, named Kai, enabled, with the database and markdown skills on its instructions.
- One mailbox with no messages; one "Draft replies" routine whose trigger is enabled.
- One Discord channel, listed by Kai's `AgentChannels`.
- One meeting named "Plugin loading review".
- The seven Architecture documents are present, HALO, MESH and Plugins among them.
