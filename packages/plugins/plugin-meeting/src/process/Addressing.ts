//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Annotation } from '@dxos/echo';
import { EntityId, IdentityDid, SpaceId, URI } from '@dxos/keys';
import * as CallsService from '@dxos/plugin-calls/CallsService';
import { type ContentBlock } from '@dxos/types';

/** The agent's name in a meeting (spec D-68); a line that names it addresses the agent. */
export const AGENT_NAME = 'Kai';

/** calls-service's reserved prefix for the agent's RealtimeKit participant id (spec D-66). */
export const AGENT_PARTICIPANT_PREFIX = 'dxos-agent-';

/** Lines before an addressed one that go to the agent as context. */
export const CONTEXT_LINES = 5;

/**
 * How long a speaker who addressed the agent may pause before the turn is handed over: a speaker's question often
 * arrives as several segments ("Kai," then the question), and RealtimeKit sends a segment only once its sentence ends.
 */
export const QUIET_MS = 5_000;

/** One transcript line, with the id of the feed message it became. */
export type Line = {
  readonly id: EntityId;
  readonly speaker: string;
  readonly text: string;
  readonly started: string;
  /** The speaker is a guest's label, never an identity, even when the label reads as a DID. */
  readonly guest?: boolean;
};

/**
 * Decides whether a line addresses the agent. A name match now; a System One classifier can replace it, so it sees the
 * whole line rather than a pre-matched word.
 */
export type Classifier = (line: Line) => boolean;

/** A line that addresses the agent, the same speaker's lines after it, and the lines before it as context. */
export type Turn = {
  readonly speaker: string;
  readonly lines: readonly Line[];
  readonly context: readonly Line[];
};

export type State = {
  /** The last lines that did not belong to an addressed turn, oldest first. */
  readonly recent: readonly Line[];
  /** The addressed turn being collected, until its speaker stops or another speaks. */
  readonly turn?: Turn;
};

export const initial: State = { recent: [] };

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Matches any of `names` as a whole word, case-insensitive, as the Discord intake matches the agent's name. A known
 * limit: it cannot tell the agent from a person of the same name, so "Kai, share your screen" to a human Kai triggers the
 * agent, and {@link isAgentSpeaker} drops that person's lines; a model classifier is to replace it.
 */
export const namedClassifier = (names: readonly string[]): Classifier => {
  const patterns = names
    .filter((name) => name.length > 0)
    // Unicode-aware, so a name inside a word with accented letters ("éKaié") is not a match.
    .map((name) => new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}])${escapeRegExp(name)}([^\\p{L}\\p{M}\\p{N}]|$)`, 'iu'));
  return ({ text }) => patterns.some((pattern) => pattern.test(text));
};

/** Whether the agent spoke the line: its reserved participant id, or its name as the speaker. */
export const isAgentSpeaker = (speaker: string, names: readonly string[]): boolean =>
  speaker.startsWith(AGENT_PARTICIPANT_PREFIX) || names.some((name) => name.toLowerCase() === speaker.toLowerCase());

const remember = (recent: readonly Line[], line: Line): readonly Line[] => [...recent, line].slice(-CONTEXT_LINES);

/**
 * Takes the next line. A line that addresses the agent starts a turn, carrying the lines before it as context; the
 * speaker's next lines join it, and another speaker's line ends it, which `flushed` then holds. The agent's own lines
 * are dropped, so its replies can never address it.
 */
export const step = (
  state: State,
  line: Line,
  classify: Classifier,
  names: readonly string[] = [AGENT_NAME],
): { state: State; flushed?: Turn } => {
  if (isAgentSpeaker(line.speaker, names)) {
    return { state };
  }
  if (state.turn?.speaker === line.speaker && !state.turn.lines[0].guest === !line.guest) {
    return { state: { ...state, turn: { ...state.turn, lines: [...state.turn.lines, line] } } };
  }
  const flushed = state.turn;
  const recent = flushed ? flushed.lines.reduce(remember, state.recent) : state.recent;
  if (classify(line)) {
    return { state: { recent, turn: { speaker: line.speaker, lines: [line], context: recent } }, flushed };
  }
  return { state: { recent: remember(recent, line) }, flushed };
};

/** Ends the turn being collected, as when its speaker has been quiet for {@link QUIET_MS}. */
export const flush = (state: State): { state: State; flushed?: Turn } =>
  state.turn ? { state: { recent: state.turn.lines.reduce(remember, state.recent) }, flushed: state.turn } : { state };

/** Where an addressed turn came from: what the agent's header names, and its reply operation takes. */
export type Source = {
  readonly spaceId?: SpaceId;
  /** The `Meeting` object's URI. */
  readonly meeting: URI.URI;
  readonly name?: string;
  /** The RealtimeKit meeting the line was heard in. */
  readonly callMeetingId: CallsService.MeetingId;
  readonly agentName: string;
};

/** `Agent.PromptSender`: the speaker's verified DID, else the name RealtimeKit has. */
export type Sender = { readonly identityDid?: string; readonly name?: string };

/**
 * Where an addressed turn came from, on the agent's prompt message: the facts its header names, for a tool to read with
 * `Annotation.getDictionary(message.properties, PromptSourceAnnotation)`.
 */
export const PromptSourceAnnotation = Annotation.make({
  id: 'org.dxos.plugin.meeting.annotation.promptSource',
  schema: Schema.Struct({
    spaceId: Schema.optional(SpaceId),
    /** The `Meeting` object's URI. */
    meeting: URI.Schema,
    call: CallsService.MeetingId,
    speaker: Schema.String,
    /** The turn's transcript lines, by feed message id. */
    lines: Schema.Array(EntityId),
    started: Schema.String,
    addressed: Schema.Literal('named'),
    recentLines: Schema.optional(
      Schema.Array(Schema.Struct({ id: EntityId, speaker: Schema.String, text: Schema.String })),
    ),
  }),
});

/** A participant-controlled value in the header, without the `;`, `[` or `]` that would let it forge a header field. */
const headerField = (value: string): string => value.replace(/[;[\]\n]/g, ' ');

/** An addressed turn as the agent receives it: the shape the Discord intake sends (`AgentInput`). */
export type AgentPrompt = {
  readonly prompt: ContentBlock.Text[];
  readonly sender: Sender;
  readonly annotations: Annotation.Dictionary;
};

/**
 * The prompt for an addressed turn: a synthetic header naming where it came from (e.g.
 * `[meeting Standup; you are Kai; meeting echo://…; call rtk-1; line 01J…; from did:halo:…; addressed: named]`), the
 * recent lines when there are any, then what the speaker said; the same facts in {@link PromptSourceAnnotation} for tools.
 */
export const toAgentPrompt = (turn: Turn, source: Source): AgentPrompt => {
  const where = headerField(source.name ?? 'the meeting');
  const last = turn.lines[turn.lines.length - 1];
  const header = [
    `meeting ${where}`,
    `you are ${source.agentName}`,
    `meeting ${source.meeting}`,
    `call ${source.callMeetingId}`,
    `line ${last.id}`,
    `from ${headerField(turn.speaker)}`,
    'addressed: named',
  ].join('; ');
  const prompt: ContentBlock.Text[] = [{ _tag: 'text', text: `[${header}]`, disposition: 'synthetic' }];
  if (turn.context.length > 0) {
    prompt.push({
      _tag: 'text',
      disposition: 'synthetic',
      text: [
        `Recent lines in ${where}:`,
        ...turn.context.map((line) => `[${headerField(line.speaker)}]: ${line.text}`),
      ].join('\n'),
    });
  }
  prompt.push({ _tag: 'text', text: turn.lines.map((line) => line.text).join(' ') });

  return {
    prompt,
    sender:
      !turn.lines[0].guest && IdentityDid.isValid(turn.speaker)
        ? { identityDid: turn.speaker }
        : { name: turn.speaker },
    annotations: Annotation.buildDictionary((dictionary) =>
      Annotation.setDictionary(dictionary, PromptSourceAnnotation, {
        ...(source.spaceId !== undefined ? { spaceId: source.spaceId } : {}),
        meeting: source.meeting,
        call: source.callMeetingId,
        speaker: turn.speaker,
        lines: turn.lines.map((line) => line.id),
        started: turn.lines[0].started,
        addressed: 'named',
        ...(turn.context.length > 0
          ? { recentLines: turn.context.map(({ id, speaker, text }) => ({ id, speaker, text })) }
          : {}),
      }),
    ),
  };
};
