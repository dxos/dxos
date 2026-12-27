//
// Copyright 2026 DXOS.org
//

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { type Database, type Obj, type Ref, URI } from '@dxos/echo';

import { MEETING_NAME, type Reply } from './script.ts';

//
// Kai, scripted: the session, its tools and everything they write are real, and only the model is replaced. Each turn
// is chosen by how far the current request has got, and names the objects it acts on by looking them up in the space,
// since none of them exist when the script is written.
//

const { text } = ScriptedLanguageModel;

/**
 * The header the participant process puts on a line addressed to Kai (`Addressing.toAgentPrompt`), which names the
 * meeting to reply in and the line answered.
 */
const HEADER =
  /\[meeting [^\]]*; meeting (?<meeting>[^;\]]+); call [^;\]]+; line (?<line>[^;\]]+);[^\]]*addressed: named\]/;

export type Header = { readonly meeting: string; readonly line: string };

/** The pause before each scripted turn, so the work can be followed on screen. */
export const PACE = '1800 millis';

/** What the story shares with the model: the space, once seeded, and what Kai has made in it. */
export type World = {
  db?: Database.Database;
  /** The draft's URI, as the draft tool returned it; a draft is not a queryable object of its own type. */
  draft?: URI.URI;
};

export type Turn = ScriptedLanguageModel.ScriptedTurn;

/** What a job's turns are written against: the seeded space, and the line that asked. */
export type JobContext = { readonly db: Database.Database; readonly world: World; readonly header: Header };

/**
 * One piece of work Kai does when asked on the call, as the model's side of it: the tool calls and prose of each turn.
 * The tools run for real, so a job names only operations the story's skills bind.
 */
export type KaiJob = {
  /** The job a `kai` cue of the script names. */
  readonly id: string;
  /** Whether a line addressed to Kai asks for this job; the first job that says so takes the line. */
  readonly asks: (said: string) => boolean;
  /** The model's turns, read again on every request so each names objects the turns before it made. */
  readonly turns: (context: JobContext) => Turn[];
  /** What Kai says on the call when done; one of the turns replies with its text. */
  readonly reply: Reply;
  /** What the job made, which the story links the reply's mention to. */
  readonly made?: (context: {
    readonly db: Database.Database;
    readonly world: World;
  }) => Ref.Ref<Obj.Unknown> | undefined;
};

type PromptMessage = ScriptedLanguageModel.ScriptedRequest['prompt']['content'][number];

/** A prompt message's text parts, in order. */
const textsOf = (message: PromptMessage): string[] =>
  typeof message.content === 'string'
    ? [message.content]
    : message.content.flatMap((part) => (part.type === 'text' ? [part.text] : []));

const headerOf = (message: PromptMessage): Header | undefined => {
  const groups = message.role === 'user' ? textsOf(message).join('\n').match(HEADER)?.groups : undefined;
  return groups && { meeting: groups.meeting, line: groups.line };
};

/**
 * The model behind every agent session in a story. A line the meeting handed Kai is answered a turn at a time by the
 * job that line asks for, each turn counted from the assistant messages since that line; the harness's own side calls
 * get one line.
 */
export const makeKai =
  (world: World, jobs: readonly KaiJob[]): ScriptedLanguageModel.ScriptedTurnGenerator =>
  (request) => {
    // Naming a chat is the one call that offers no tools.
    if (request.tools.length === 0) {
      return { parts: [text(MEETING_NAME)] };
    }
    if (ScriptedLanguageModel.promptIncludes('Reply with exactly one word')(request)) {
      return { parts: [text('stop')] };
    }

    const messages = request.prompt.content;
    const asked = messages.findLastIndex((message) => headerOf(message) !== undefined);
    const header = asked < 0 ? undefined : headerOf(messages[asked]);
    const { db } = world;
    if (!header || !db) {
      return { parts: [text('I am listening to the call. Ask me for something by name.')] };
    }

    const draft = JSON.stringify(messages.slice(asked)).match(/newMessageDXN\\?":\\?"([^"\\]+)/)?.[1];
    if (draft) {
      world.draft = URI.make(draft);
    }
    const step = messages.slice(asked + 1).filter((message) => message.role === 'assistant').length;
    // What the speaker said is the message's last part; the parts before it quote earlier lines of the call.
    const said = textsOf(messages[asked]).at(-1) ?? '';
    const job = jobs.find((job) => job.asks(said));
    return job?.turns({ db, world, header })[step] ?? { parts: [text('Done.')] };
  };
