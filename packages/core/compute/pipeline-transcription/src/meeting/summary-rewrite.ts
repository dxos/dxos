//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import type * as Prompt from 'effect/ai/Prompt';
import * as Effect from 'effect/Effect';

import { Feed } from '@dxos/echo';
import { log } from '@dxos/log';
import { Message } from '@dxos/types';

import { SummaryError } from './errors.ts';
import { describeLine } from './model.ts';
import { makeOutlineLinks } from './outline-links.ts';
import { OUTLINE_INSTRUCTIONS, type SummaryOptions, type SummaryStage, makeSummaryStage } from './summary.ts';
import * as TranscriptFeed from './TranscriptFeed.ts';

/** The sender of the snapshot messages {@link rewrite} appends. */
export const SUMMARIZER_NAME = 'Meeting summary';

// Earlier outlines a prompt holds. Past the most it drops to the least at once, so its cached prefix lasts several runs.
const MAX_SNAPSHOTS = 8;
const MIN_SNAPSHOTS = 3;

// Lines one turn of the prompt holds, which matters only where a run starts far into a transcript.
const TURN_LINES = 40;

const REWRITE_INSTRUCTIONS = [
  'Each message brings the lines said since your last outline. Answer with the whole outline as it stands after them: every bullet that still holds, copied word for word from your last outline, with the new lines worked in.',
  'Work in every new line that settles, corrects, reports or hands out something, also a short one near the end of the meeting. Then check each old bullet against the new lines: an open question they answer and a suggestion they settle are left out, and a plan they report as done is changed to say so.',
  'The answer is the document people read, so it is only the outline: no preamble, no comment, no code fence. When the new lines change nothing, answer with the last outline unchanged. Until there is anything to note, answer "-".',
].join('\n');

/** An outline as it stood after the line at `index` of the transcript. */
type Snapshot = { readonly index: number; readonly content: string };

/**
 * Keeps the outline by having the model write it whole on every batch. Each outline is appended to the transcript's
 * feed, which so holds the conversation the next request continues, in whatever host it runs.
 */
export const rewrite = (options: SummaryOptions): SummaryStage => {
  const { transcript, workspace, outline } = options;
  const { lines } = transcript;
  const positions = new Map(lines.map(({ id }, index) => [id, index]));
  let snapshots = readSnapshots(transcript, positions, outline.id);

  return makeSummaryStage('summarize', options, {
    isDue: (message) => {
      const last = snapshots.at(-1);
      return last ? (positions.get(message.id) ?? -1) > last.index : transcript.isFresh(message);
    },
    update: Effect.fnUntraced(function* (due, document) {
      const covered = due[due.length - 1];

      const answer = Effect.fnUntraced(function* (current: string) {
        const { turns, context } = makeTurns({ lines, snapshots, current });
        const said = [...context.slice(-TURN_LINES), ...due];
        const links = makeOutlineLinks({
          candidates: workspace.candidates,
          text: [...turns.flatMap((turn) => turn.lines), ...said].map(TranscriptFeed.textOf).join('\n'),
          outlines: turns.map((turn) => turn.outline),
        });
        const response = yield* LanguageModel.generateText({
          prompt: [
            {
              role: 'system',
              content: [
                OUTLINE_INSTRUCTIONS,
                REWRITE_INSTRUCTIONS,
                ['Candidates:', ...links.candidates].join('\n'),
              ].join('\n\n'),
            },
            ...turns.flatMap((turn): Prompt.MessageEncoded[] => [
              { role: 'user', content: describeLines(transcript, turn.lines) },
              { role: 'assistant', content: links.toModel(turn.outline) },
            ]),
            // The next prompt starts with this one, so everything up to here can be read from the provider's cache.
            {
              role: 'user',
              content: describeLines(transcript, said),
              options: { anthropic: { cacheControl: { type: 'ephemeral' } } },
            },
          ],
        });
        log('outline answered', { lines: due.length, snapshots: turns.length, usage: response.usage });
        if (response.finishReason === 'length') {
          return yield* Effect.fail(new SummaryError({ message: 'The answer was cut off.' }));
        }
        return links.fromModel(outlineOf(response.text, links.toModel(current)));
      });

      let base = document.read();
      let next = yield* answer(base);
      if (document.read() !== base) {
        base = document.read();
        next = yield* answer(base);
      }
      // Somebody is typing in it right now: writing would undo what they typed, so the lines wait for the next run.
      if (document.read() !== base) {
        return yield* Effect.fail(new SummaryError({ message: 'The outline changed while it was rewritten.' }));
      }
      if (next.length === 0 && base.trim().length > 0) {
        return yield* Effect.fail(new SummaryError({ message: 'The answer holds no outline.' }));
      }

      if (next !== base) {
        document.write(next);
      }
      yield* Feed.append(transcript.feed, [
        Message.make({
          parentMessage: covered.id,
          // A transcript may keep more than one outline, each with its own snapshots.
          threadId: outline.id,
          sender: { role: 'assistant', name: SUMMARIZER_NAME },
          blocks: [{ _tag: 'summary', content: next }],
        }),
      ]);
      snapshots = [...snapshots, { index: positions.get(covered.id) ?? lines.length - 1, content: next }];
    }),
  });
};

/** The outlines earlier runs wrote, by the line they cover rather than by where they landed among the lines. */
const readSnapshots = (
  { messages }: TranscriptFeed.Reading,
  positions: ReadonlyMap<string, number>,
  outlineId: string,
): readonly Snapshot[] => {
  const byIndex = new Map<number, string>();
  for (const { parentMessage, threadId, blocks } of messages) {
    const summary = blocks.find((block) => block._tag === 'summary');
    const index = parentMessage === undefined ? undefined : positions.get(parentMessage);
    if (summary?._tag === 'summary' && index !== undefined && threadId === outlineId) {
      byIndex.set(index, summary.content);
    }
  }
  return [...byIndex]
    .map(([index, content]) => ({ index, content }))
    .toSorted((left, right) => left.index - right.index);
};

/** One exchange of the prompt: what was said, and the outline that followed it. */
type Turn = { readonly lines: readonly Message.Message[]; readonly outline: string };

/**
 * The exchanges before the new lines, the last of which holds the outline as it reads now, and the lines already read
 * that no outline followed.
 */
const makeTurns = ({
  lines,
  snapshots,
  current,
}: {
  readonly lines: readonly Message.Message[];
  readonly snapshots: readonly Snapshot[];
  readonly current: string;
}): { readonly turns: readonly Turn[]; readonly context: readonly Message.Message[] } => {
  const last = snapshots.at(-1);
  if (current.trim().length === 0 && last && last.content.trim().length > 0) {
    // A person cleared the outline, so it starts over.
    return { turns: [], context: [] };
  }
  if (!last) {
    // Text that no line led to: the outline was written by hand, or kept another way until now.
    return { turns: current.trim().length > 0 ? [{ lines: [], outline: current }] : [], context: [] };
  }

  // An answer without an outline is kept only where there was none, so an empty one after another is a cleared outline.
  const cleared = snapshots.findLastIndex(
    ({ content }, position) =>
      position > 0 && content.trim().length === 0 && snapshots[position - 1].content.trim().length > 0,
  );
  const start = cleared === -1 ? -1 : snapshots[cleared - 1].index;
  const noted = [...snapshots.slice(Math.max(0, cleared), -1), { ...last, content: current }].filter(
    ({ content }) => content.trim().length > 0,
  );
  const step = MAX_SNAPSHOTS - MIN_SNAPSHOTS + 1;
  const dropped = Math.max(0, Math.ceil((noted.length - MAX_SNAPSHOTS) / step)) * step;
  return {
    turns: noted
      .map(({ index, content }, position) => ({
        lines: lines.slice((noted[position - 1]?.index ?? start) + 1, index + 1).slice(-TURN_LINES),
        outline: content,
      }))
      .slice(dropped),
    context: lines.slice((noted.at(-1)?.index ?? start) + 1, last.index + 1),
  };
};

const describeLines = (transcript: TranscriptFeed.Reading, lines: readonly Message.Message[]): string =>
  lines.length > 0
    ? lines.map((line) => describeLine(transcript, line)).join('\n')
    : '(The notes began before these lines.)';

const BULLET = /^\s*(?:[-*+]|\d+\.)\s+\S/;
const FENCED = /```[^\n]*\n([\s\S]*?)\n?```/;

/**
 * The outline in a reply: what a code fence holds if there is one, without the words before and after the bullets,
 * unless `current` holds them too, since a person may have put a line that is no bullet there. Empty when there is none.
 */
const outlineOf = (reply: string, current: string): string => {
  const kept = new Set(current.split('\n').filter((line) => line.trim().length > 0));
  const lines = (FENCED.exec(reply)?.[1] ?? reply).split('\n');
  const belongs = (line: string) => BULLET.test(line) || kept.has(line);
  const first = lines.findIndex(belongs);
  return first === -1 ? '' : lines.slice(first, lines.findLastIndex(belongs) + 1).join('\n');
};
