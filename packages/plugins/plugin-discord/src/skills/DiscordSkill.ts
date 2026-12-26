//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { DiscordAgentOperation, DiscordChannel } from '#types';

export const operations: readonly Operation.Definition.Any[] = [
  DiscordAgentOperation.Reply,
  DiscordAgentOperation.DirectMessage,
  DiscordAgentOperation.React,
];

const tool = Skill.toolName;

/** plugin-space's operation that turns an object into a Composer URL, named by key: this plugin does not depend on it. */
const GET_OBJECT_LINK = 'dxn:org.dxos.operation.space.getObjectLink';

export const key = DiscordChannel.SKILL_KEY;

export const make = (): Skill.Skill =>
  Skill.make({
    key,
    name: 'Discord',
    // Code mode puts only the description in the prompt, so it carries the rules every Discord turn needs.
    description:
      'Acts in Discord: replies in a channel or thread, sends direct messages, reacts to messages. ' +
      'Text you only write is never posted: answer a Discord message with ' +
      `\`${DiscordAgentOperation.Reply.meta.key}\`, setting its \`channel\` (a string) to the header's \`thread\` ` +
      "(or to the header's `channel` when it names no thread) and its `text` to your reply; that key and input are " +
      'complete, so post without a `search` first. ' +
      `An \`echo://\` reference does not open in Discord: link an object by the \`url\` that \`${GET_OBJECT_LINK}\` ` +
      'returns for `{ object: <its echo:// reference> }` (enable `org.dxos.skill.database` for it). ' +
      'Every `eval` costs the person seconds of waiting: when you know the operations a request takes, do it in ' +
      'one `eval` that makes or changes what was asked, gets its link and posts your reply, and check a result ' +
      'again only when the operation reports a failure.',
    tools: Skill.toolDefinitions({ operations }),
    instructions: Template.make({
      source: trim`
        Discord messages reach you with a header such as
        \`[discord #general; channel 111; thread 222; message 222; from @rich (333); addressed: mentioned]\`.
        Nothing you write is posted to Discord: you act only through these tools, and doing nothing is a choice.
        When you answer a question or request, deliver it with ${tool(DiscordAgentOperation.Reply)} or
        ${tool(DiscordAgentOperation.DirectMessage)}; an answer you only write out never reaches anyone.
        These tools act as you: \`agent\` is optional and defaults to you.

        - ${tool(DiscordAgentOperation.Reply)}: post a message. To answer in the conversation, pass the header's
          \`thread\` (started on your first post there), or its \`channel\` when it names no thread (a thread you are
          already in, a DM). To post in the channel itself instead, pass \`channel\`, with \`replyTo\` set to the
          \`message\` you answer. Any other channel you are in works too.
        - ${tool(DiscordAgentOperation.React)}: react to a message (\`channel\` and \`message\`), e.g. 👍 to
          acknowledge it when a reply would add nothing.
        - ${tool(DiscordAgentOperation.DirectMessage)}: message a person directly; \`to\` is their user id (the number
          after \`from\`), their @username, or their name.
        - To send a picture, video or document, pass \`files\`: references to File objects (\`echo://…\` URIs you were
          given), up to 10 MB each, with a short \`text\` saying what it is.

        Pick what the request needs, and it may be somewhere other than where it came from: "tell Rich the agent is
        ready" is a direct message to Rich, perhaps with a 👍 on the request. Do one thing per intent, never post the
        same text twice, and when you were not addressed, do nothing.

        Every round of tool calls costs the person seconds of waiting: make the calls a request needs in as few
        rounds as you can, waiting for a result only when a later call needs it, and check a result again only when
        the tool reports a failure.
      `,
    }),
  });
