//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type { AiService } from '@dxos/ai';
import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import { Database, Filter, Obj } from '@dxos/echo';
import { Fact, Graph, Ontology, Vocab } from '@dxos/echo-memory';
import { type EntityNotFoundError } from '@dxos/echo/Error';
import { type Space } from '@dxos/halo';
import { EID } from '@dxos/keys';
import { type SemanticIndexError, extractDocFacts, normalizeEntityId } from '@dxos/pipeline-rdf';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownContent from '@dxos/plugin-document/MarkdownContent';
import { Text } from '@dxos/schema';
import { Message } from '@dxos/types';

import { AgentOperation, AgentPresence, BrainService, ChatParticipant } from '#types';

import { pushFacts } from './deliver.ts';
import { AgentOperationError } from './errors.ts';
import {
  type EntityIndex,
  agentId,
  knownEntities,
  loadEntities,
  loadMembers,
  memberByDid,
  memberByName,
  personDid,
  resolveTerms,
} from './members.ts';

/** One utterance of a source, so a fact quoting it can be attributed to its speaker and time. */
type Segment = {
  text: string;
  /** The name the speaker appears under in the rendered transcript. */
  speaker?: string;
  /** Who said it, when known: a member's id (identity DID) and display name. */
  speakerId?: string;
  speakerLabel?: string;
  /** DXN of the message, when the utterance is one. */
  source?: string;
  at?: string;
};

type SourceText = {
  /** DXN or URL every fact is attributed to unless it quotes a segment. */
  uri: string;
  text: string;
  segments: Segment[];
};

/** A markdown transcript's `**Speaker:** text` paragraphs; other paragraphs carry no speaker. */
const SPEAKER_LINE = /^\*\*([^*:]{1,40}):\*\*\s*/;

type Speaker = Pick<Segment, 'speaker' | 'speakerId' | 'speakerLabel'>;

/** The name an utterance appears under when nothing identifies who said it. */
const UNKNOWN_SPEAKER = 'User';

/**
 * Whether a term is the placeholder speaker left unresolved: the chat rules make "I" and "we" the line's speaker, which
 * would otherwise store a decision by a person called User.
 */
const isUnknownSpeaker = (term: Fact.Term): boolean =>
  term.kind === 'entity' && term.entity === normalizeEntityId(UNKNOWN_SPEAKER);

/**
 * A member speaks under the name they signed with, else their display name; one with neither appears under a
 * handle derived from their DID.
 */
const memberSpeaker = (members: readonly Space.Member[], did: string, name?: string): Speaker => {
  const label = name ?? memberByDid(members, did)?.displayName;
  return { speaker: label ?? `Member ${did.slice(-6)}`, speakerId: did, ...(label ? { speakerLabel: label } : {}) };
};

/** A name in a transcript is a member's when it resolves to one; otherwise it stays a bare name. */
const namedSpeaker = (members: readonly Space.Member[], name: string): Speaker => {
  const did = memberByName(members, name)?.did;
  return did ? memberSpeaker(members, did, name) : { speaker: name, speakerLabel: name };
};

const segmentMarkdown = (members: readonly Space.Member[], content: string): Segment[] =>
  content.split(/\n\s*\n/).map((paragraph) => {
    const match = paragraph.trim().match(SPEAKER_LINE);
    return match
      ? { ...namedSpeaker(members, match[1].trim()), text: paragraph.trim().slice(match[0].length) }
      : { text: paragraph };
  });

/**
 * Who sent a message: a space member by identity DID (stamped on the prompt or recorded on their contact), the
 * agent itself, a signed name resolved against the members, or else the person a participant chat is with.
 */
const speakerOf = Effect.fnUntraced(function* (
  agent: Agent.Agent,
  members: readonly Space.Member[],
  message: Message.Message,
  participant: Obj.Unknown | undefined,
) {
  const { sender } = message;
  if (sender.identityDid) {
    return memberSpeaker(members, sender.identityDid, sender.name);
  }
  if (sender.role === 'assistant') {
    return {
      speaker: agent.name ?? 'Agent',
      speakerId: agentId(agent),
      ...(agent.name ? { speakerLabel: agent.name } : {}),
    };
  }
  const contactDid = sender.contact ? personDid(yield* Database.load(sender.contact)) : undefined;
  if (contactDid) {
    return memberSpeaker(members, contactDid, sender.name);
  }
  // A signed name is who said it, even in a participant chat: someone else may write there.
  if (sender.name) {
    return namedSpeaker(members, sender.name);
  }
  const participantDid = participant ? personDid(participant) : undefined;
  return participantDid ? memberSpeaker(members, participantDid) : ({ speaker: UNKNOWN_SPEAKER } satisfies Speaker);
});

/** What a message says aloud; synthetic text (a woken chat's relay, system notes) is not something anyone said. */
const spokenText = (message: Message.Message): string =>
  message.blocks
    .flatMap((block) => (block._tag === 'text' && block.disposition !== 'synthetic' ? [block.text] : []))
    .join('\n')
    .trim();

/**
 * Whether the message repeats the one before it from the same sender: a prompt queued for a running agent is in the
 * feed once as queued and again as the turn's own copy, and reading both stores every fact twice.
 */
const isEcho = (messages: readonly Message.Message[], index: number): boolean => {
  const previous = messages[index - 1];
  const message = messages[index];
  return (
    previous !== undefined &&
    previous.sender.role === message.sender.role &&
    previous.sender.name === message.sender.name &&
    previous.sender.identityDid === message.sender.identityDid &&
    previous.sender.contact?.uri === message.sender.contact?.uri &&
    spokenText(previous) === spokenText(message)
  );
};

/** How many messages before the cursor an incremental read shows the extractor, so references in new messages resolve. */
const CONTEXT_MESSAGES = 8;

const CONTEXT_HEADER = 'Earlier messages, for context only — do not extract facts from them:';
const NEW_HEADER = 'New messages:';

const renderSegment = ({ text, speaker, at }: Segment): string => `[${at}] ${speaker}: ${text}`;

/** Extraction rules for a chat read: the default rules drop an unresolved "we", which is how people state decisions. */
const CHAT_RULES: readonly string[] = [
  'Each line is "[time] Speaker: text". Attribute a first-person statement ("I am working on…", "we decided…", "we will ship…") to that line\'s speaker as subject, so a decision or commitment stated with "we" is kept, not omitted.',
  'A decision is predicate "decided" with what was decided as the object: "we decided to ship offline mode" => subject the speaker, predicate "decided", object "ship offline mode".',
];

/**
 * The chat's messages after `after` (a message URI) in append order, each as a `[time] speaker: text`
 * line, preceded by up to {@link CONTEXT_MESSAGES} earlier ones as context; `through` is the last
 * message, read or not, so the next read starts after it.
 */
const readChat = Effect.fnUntraced(function* (
  members: readonly Space.Member[],
  agent: Agent.Agent,
  chat: Agent.Session,
  after?: string,
) {
  const feed = yield* Database.load(chat.feed);
  const messages = yield* TrajectoryStore.messages(feed);
  // Messages read from the trajectory are not database objects, so their URIs are minted in the chat's space; a cursor
  // stored before matches on the id it names.
  const { db } = yield* Database.Service;
  const uriOf = (message: Message.Message) => EID.make({ spaceId: db.spaceId, entityId: message.id });
  const afterId = after === undefined ? undefined : EID.tryParse(after);
  const index = afterId === undefined ? -1 : messages.findIndex((message) => message.id === EID.getEntityId(afterId));
  const start = index + 1;
  const participantId = ChatParticipant.get(chat);
  const participant = participantId ? (yield* Database.query(Filter.id(participantId)).run).at(0) : undefined;
  const toSegment = Effect.fnUntraced(function* (message: Message.Message) {
    const text = spokenText(message);
    if (message.sender.role === 'tool' || text.length === 0) {
      return undefined;
    }
    return {
      text,
      ...(yield* speakerOf(agent, members, message, participant)),
      source: uriOf(message),
      at: message.created,
    } satisfies Segment;
  });

  const segments: Segment[] = [];
  for (const [offset, message] of messages.slice(start).entries()) {
    // The agent's replies are context, not knowledge: extracting them filled the brain with its own explanations
    // and turned its denials into evidence.
    if (message.sender.role === 'assistant' || isEcho(messages, start + offset)) {
      continue;
    }
    const segment = yield* toSegment(message);
    if (segment) {
      segments.push(segment);
    }
  }
  const context: Segment[] = [];
  for (let position = start - 1; position >= 0 && context.length < CONTEXT_MESSAGES; position--) {
    if (isEcho(messages, position)) {
      continue;
    }
    const segment = yield* toSegment(messages[position]);
    if (segment) {
      context.unshift(segment);
    }
  }

  const lines = segments.map(renderSegment).join('\n');
  const contextLines = context.map(renderSegment).join('\n');
  const last = messages.at(-1);
  return {
    text: context.length === 0 ? lines : `${CONTEXT_HEADER}\n${contextLines}\n\n${NEW_HEADER}\n${lines}`,
    transcript: context.length === 0 ? lines : `${contextLines}\n${lines}`,
    segments,
    through: last && uriOf(last),
  };
});

/** The text of a source object, split into utterances where it is a transcript. */
const readObject = Effect.fnUntraced(function* (
  members: readonly Space.Member[],
  agent: Agent.Agent,
  source: Obj.Unknown,
) {
  if (Obj.instanceOf(Markdown.Document, source)) {
    const content = MarkdownContent.readMarkdown(source, yield* Database.load(source.content));
    return { text: content, segments: segmentMarkdown(members, content) };
  }
  if (Obj.instanceOf(Text.Text, source)) {
    return { text: source.content, segments: segmentMarkdown(members, source.content) };
  }
  if (Obj.instanceOf(Agent.Session, source)) {
    return yield* readChat(members, agent, source);
  }
  return yield* Effect.fail(
    new AgentOperationError({ message: 'The source must be a markdown document, text or chat.' }),
  );
});

const normalize = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** Whether the fact quotes one of the segments; on an incremental read only facts from new messages are kept. */
const quotesAny = (fact: Fact.Fact, segments: readonly Segment[]): boolean => {
  const quote = fact.assertion.quote ? normalize(fact.assertion.quote) : undefined;
  return quote !== undefined && segments.some(({ text }) => normalize(text).includes(quote));
};

const FIRST_PERSON = new Set(['i', 'me', 'myself']);

/** A first-person term the extractor left unresolved names the speaker of the utterance it quotes. */
const selfTerm = (term: Fact.Term, segment: Segment): Fact.Term =>
  term.kind === 'entity' && segment.speakerId && FIRST_PERSON.has((term.label ?? term.entity).trim().toLowerCase())
    ? {
        kind: 'entity',
        entity: Fact.EntityKey.make(segment.speakerId),
        ...(segment.speakerLabel ? { label: segment.speakerLabel } : {}),
      }
    : term;

/**
 * Attributes a fact to the utterance its quote comes from; the extractor sees the whole transcript
 * so pronouns resolve, and only knows the speaker of a fact through its quote.
 */
const attribute = (fact: Fact.Fact, segments: readonly Segment[]): Fact.Fact => {
  const quote = fact.assertion.quote ? normalize(fact.assertion.quote) : undefined;
  const segment = quote ? segments.find(({ text }) => normalize(text).includes(quote)) : undefined;
  if (!segment) {
    return fact;
  }

  return {
    ...fact,
    assertion: {
      ...fact.assertion,
      subject: selfTerm(fact.assertion.subject, segment),
      object: selfTerm(fact.assertion.object, segment),
    },
    attribution: {
      ...fact.attribution,
      // Someone who is no member is attributed by the name they go by, which is what a watch on them names.
      ...((segment.speakerId ?? segment.speakerLabel)
        ? { agent: Fact.EntityKey.make(segment.speakerId ?? segment.speakerLabel ?? '') }
        : {}),
      ...(segment.speakerLabel ? { agentLabel: segment.speakerLabel } : {}),
      ...(segment.source ? { source: Fact.SourceUri.make(segment.source) } : {}),
      ...(segment.at ? { generatedAtTime: segment.at } : {}),
    },
  };
};

export type ReadSourceResult = {
  /** The facts pushed to the brain; none when a chat has no messages since the last read. */
  facts: readonly Fact.Fact[];
  /** A chat's rendered window: the context lines before the new messages, then the new ones. */
  transcript?: string;
  /** The ids of the triggers the facts fired. */
  fired: string[];
  /** Why a fired notification was not delivered. */
  undelivered: string[];
};

export type ReadSourceProps = {
  source?: Obj.Unknown;
  url?: string;
  /** The text to read in place of the source's own. */
  text?: string;
};

const NOTHING_READ = { facts: [], fired: [], undelivered: [] } satisfies ReadSourceResult;

/**
 * Reads a source into the agent's brain and delivers what the facts woke. A chat is read from the message after
 * the brain's read cursor for it, which moves with the facts, so re-reading it never repeats a fact; nothing is
 * pushed when no message was added since. The messages before the cursor are shown to the extractor as context,
 * but only facts quoting a new message are kept. Other sources are read whole, every time.
 *
 * Every source wakes watches, a document as much as a conversation: what a watch waits for is news to the agent
 * wherever it was written. Only the agent's own words are quiet, since a watch matching its replies would wake
 * the chat it just woke.
 */
export const readSource: (
  agent: Agent.Agent,
  props: ReadSourceProps,
) => Effect.Effect<
  ReadSourceResult,
  AgentOperationError | EntityNotFoundError | SemanticIndexError | BrainService.BrainError,
  Database.Service | AiService.AiService | Space.Service | Operation.Service | BrainService.BrainService
> = Effect.fnUntraced(function* (agent, { source, url, text }) {
  if (source && Obj.instanceOf(Agent.Session, source) && text === undefined) {
    const brain = yield* BrainService.BrainService;
    const uri = Obj.getURI(source);
    const cursor = yield* brain.readThrough(AgentPresence.brainId(agent), uri);
    const members = yield* loadMembers;
    const { through, transcript, ...read } = yield* readChat(members, agent, source, cursor);
    if (through === undefined || through === cursor) {
      return NOTHING_READ;
    }
    const facts = (yield* extract(agent, members, yield* loadEntities, read, uri, CHAT_RULES)).filter(
      ({ assertion }) => !isUnknownSpeaker(assertion.subject) && !isUnknownSpeaker(assertion.object),
    );
    const fresh = cursor === undefined ? facts : facts.filter((fact) => quotesAny(fact, read.segments));
    return {
      facts: fresh,
      transcript,
      ...(yield* pushFacts(agent, fresh, { transcript, read: { source: uri, through } })),
    };
  }

  const members = yield* loadMembers;
  const read: SourceText = source
    ? { uri: Obj.getURI(source), ...(yield* readObject(members, agent, source)) }
    : { uri: url ?? '', text: '', segments: [] };
  const body = text === undefined ? read : { ...read, text, segments: segmentMarkdown(members, text) };
  const facts = yield* extract(agent, members, yield* loadEntities, body, body.uri);
  return { facts, ...(yield* pushFacts(agent, facts)) };
});

/**
 * A direct model call rather than a chat turn: extraction is a pure derivation of the text. Attribution gives each
 * fact its own speaker and time, so the facts are grouped into graphs again once it has. The extractor is shown the
 * seed predicates (a predicate it invents is minted in the agent's brain namespace) and the members, people and
 * organizations by name, so mentions of them resolve to their stable IRIs.
 */
const extract = (
  agent: Agent.Agent,
  members: readonly Space.Member[],
  entities: EntityIndex,
  body: Pick<SourceText, 'text' | 'segments'>,
  uri: string,
  rules?: readonly string[],
) =>
  body.segments.length === 0 && body.text.trim().length === 0
    ? Effect.succeed([])
    : extractDocFacts(
        { text: body.text, source: uri },
        {
          ontology: Ontology.DEFAULT.withNamespace(Vocab.brainNamespace(AgentPresence.brainId(agent))),
          entities: knownEntities(members, entities),
          ...(rules ? { rules } : {}),
        },
      ).pipe(
        Effect.map((facts) =>
          Graph.assign(
            distinct(facts.map((fact) => attribute(resolveTerms(members, fact, entities), body.segments))).map(
              ({ graph: _, ...fact }) => fact,
            ),
          ),
        ),
      );

/** The statement a fact makes, whoever said it: what two facts must share to be the same piece of knowledge. */
const statementKey = ({ assertion, factuality }: Fact.Fact): string =>
  JSON.stringify([
    termKey(assertion.subject),
    normalize(assertion.predicate).replace(/[\s_-]+/g, ' '),
    termKey(assertion.object),
    factuality.polarity,
  ]);

const termKey = (term: Fact.Term): string =>
  `${term.kind}:${term.kind === 'entity' ? term.entity : normalize(term.literal)}`;

/** One fact per statement in a pass: an extractor reading a repeated sentence states it once per repetition. */
const distinct = (facts: readonly Fact.Fact[]): Fact.Fact[] => {
  const seen = new Set<string>();
  return facts.filter((fact) => {
    const key = statementKey(fact);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};

const handler: Operation.WithHandler<typeof AgentOperation.ReadSource> = AgentOperation.ReadSource.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ agent: agentRef, source: sourceRef, url, text }) {
      if (!sourceRef && (url === undefined || text === undefined)) {
        return yield* Effect.fail(
          new AgentOperationError({ message: 'Pass a source object, or the url of a web page with its text.' }),
        );
      }

      const agent = yield* Database.load(agentRef);
      const source = sourceRef ? yield* Database.load(sourceRef) : undefined;
      const { facts, fired, undelivered } = yield* readSource(agent, { source, url, text });
      return { facts: facts.length, fired, undelivered };
    }),
  ),
);

export default handler;
