//
// Copyright 2026 DXOS.org
//

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Skill from '@dxos/compute/Skill';
import { type Database, Filter, Obj } from '@dxos/echo';
import * as DiscordAgentOperation from '@dxos/plugin-discord/DiscordAgentOperation';
import * as InboxOperation from '@dxos/plugin-inbox/InboxOperation';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownOperation from '@dxos/plugin-document/MarkdownOperation';
import * as MeetingOperation from '@dxos/plugin-meeting/MeetingOperation';

import { type ScriptedResponder } from '../demo.ts';
import { type JobContext, type KaiJob, PACE, type Turn } from '../kai.ts';
import { AGENT_NAME } from '../script.ts';
import { CALL_ANSWER, DISCORD_QUESTION, EMAIL, REPLIES } from './script.ts';

//
// Kai, scripted, on its three channels. Each answer takes the same two steps a model takes: open the document of the
// space the question is about, then answer on the channel the question came from, with that channel's own tool. The
// sessions, the tools and what they write are real; a `real` model is given none of this.
//

const { text, reasoning, toolCall } = ScriptedLanguageModel;

const OPEN = Skill.toolName(MarkdownOperation.Open);
const DRAFT_EMAIL = Skill.toolName(InboxOperation.DraftEmail);
const DISCORD_REPLY = Skill.toolName(DiscordAgentOperation.Reply);
const MEETING_REPLY = Skill.toolName(MeetingOperation.Reply);

/** The tool a routine's run ends with (assistant-toolkit's `RunInstructions`). */
const COMPLETE_JOB = 'completeJob';

/** The URI of the space's document of that name, which the scripted model opens. */
const docUri = (db: Database.Database, name: string): string | undefined => {
  const doc = db
    .query(Filter.type(Markdown.Document))
    .runSync()
    .find((doc) => doc.name === name);
  return doc && Obj.getURI(doc);
};

const mailboxUri = (db: Database.Database): string | undefined => {
  const [mailbox] = db.query(Filter.type(Mailbox.Mailbox)).runSync();
  return mailbox && Obj.getURI(mailbox);
};

type PromptMessage = ScriptedLanguageModel.ScriptedRequest['prompt']['content'][number];

const textOf = (message: PromptMessage): string =>
  typeof message.content === 'string'
    ? message.content
    : message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');

/** The last user message `matches` holds for, and how many turns the model has taken since. */
const progress = (request: ScriptedLanguageModel.ScriptedRequest, matches: (said: string) => boolean) => {
  const messages = request.prompt.content;
  const asked = messages.findLastIndex((message) => message.role === 'user' && matches(textOf(message)));
  if (asked < 0) {
    return undefined;
  }
  return {
    said: textOf(messages[asked]),
    step: messages.slice(asked + 1).filter((message) => message.role === 'assistant').length,
  };
};

/** What the story tells the scripted model that a model would read from its tools' results. */
export type SupportWorld = {
  /** The space, once seeded. */
  readonly db: () => Database.Database | undefined;
  /** The URI of the message the story delivered to the support inbox. */
  inbound?: string;
};

/** Naming a chat is the one request that offers no tools. */
const nameChat: ScriptedResponder = (request) =>
  request.tools.length === 0 ? { parts: [text(`${AGENT_NAME}: DXOS support`)] } : undefined;

/** How `RunInstructions` opens its system prompt, which tells a routine's request from a chat's. */
const ROUTINE = 'non-interactive mode';

/** The routine's run for a message in the support inbox: open the document, draft the reply, finish. */
const draftReply =
  (world: SupportWorld): ScriptedResponder =>
  (request) => {
    const db = world.db();
    const at = request.system.includes(ROUTINE) ? progress(request, (said) => said.includes('<input>')) : undefined;
    if (!at || !db) {
      return undefined;
    }
    const turns: Turn[] = [
      {
        delay: PACE,
        parts: [
          reasoning(EMAIL.reasoning),
          text(`Reading the ${EMAIL.doc} document before I answer ${EMAIL.sender.name}.`),
          toolCall(OPEN, { doc: docUri(db, EMAIL.doc) }),
        ],
      },
      {
        delay: PACE,
        parts: [
          text('The document covers recovery and device invitations. Drafting the reply for review.'),
          toolCall(DRAFT_EMAIL, {
            subject: `Re: ${EMAIL.subject}`,
            to: EMAIL.sender.email,
            body: EMAIL.reply,
            replyTo: world.inbound,
            mailbox: mailboxUri(db),
          }),
        ],
      },
      {
        delay: PACE,
        parts: [toolCall(COMPLETE_JOB, {})],
      },
    ];
    // Prose alone ends the run's loop; the job is already complete.
    return (
      turns[at.step] ?? {
        parts: [text(`The reply to ${EMAIL.sender.name} is in the drafts, answered from the ${EMAIL.doc} document.`)],
      }
    );
  };

/** The header the bot host puts on a Discord message it hands Kai (`discord.ts`). */
const DISCORD_HEADER =
  /\[discord #[^\]]*; you are agent (?<agent>[^;\]]+); channel (?<channel>[^;\]]+); message (?<message>[^;\]]+);/;

/** A Discord message that names Kai: open the document, reply in the channel. */
const answerDiscord =
  (world: SupportWorld): ScriptedResponder =>
  (request) => {
    const db = world.db();
    const at = progress(request, (said) => DISCORD_HEADER.test(said));
    const header = at?.said.match(DISCORD_HEADER)?.groups;
    if (!at || !header || !db) {
      return undefined;
    }
    const turns: Turn[] = [
      {
        delay: PACE,
        parts: [reasoning(DISCORD_QUESTION.reasoning), toolCall(OPEN, { doc: docUri(db, DISCORD_QUESTION.doc) })],
      },
      {
        delay: PACE,
        parts: [
          toolCall(DISCORD_REPLY, {
            agent: header.agent,
            channel: header.channel,
            text: DISCORD_QUESTION.reply,
            replyTo: header.message,
          }),
        ],
      },
      {
        delay: PACE,
        // A note to itself: in a channel chat the model's prose reaches no one, and the reply is already posted.
        parts: [reasoning(`Answered in the channel from the ${DISCORD_QUESTION.doc} document.`)],
      },
    ];
    return turns[at.step] ?? { parts: [reasoning('Done.')] };
  };

/** The scripted model's answers on the channels that are not the call, tried before Kai's call jobs. */
export const supportResponders = (world: SupportWorld): ScriptedResponder[] => [
  nameChat,
  draftReply(world),
  answerDiscord(world),
];

const activationTurns = ({ db, header }: JobContext): Turn[] => [
  {
    delay: PACE,
    parts: [reasoning(CALL_ANSWER.reasoning), toolCall(OPEN, { doc: docUri(db, CALL_ANSWER.doc) })],
  },
  {
    delay: PACE,
    parts: [toolCall(MEETING_REPLY, { meeting: header.meeting, replyTo: header.line, text: REPLIES.activation.text })],
  },
  {
    delay: PACE,
    parts: [text(`I answered on the call from the ${CALL_ANSWER.doc} document.`)],
  },
];

/** On the call, Kai reads the Plugins document and answers in the transcript. */
export const activationJob: KaiJob = {
  id: 'activation',
  asks: (said) => said.includes('activate'),
  turns: activationTurns,
  reply: REPLIES.activation,
};
