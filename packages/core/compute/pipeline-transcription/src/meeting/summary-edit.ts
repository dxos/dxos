//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Prompt from 'effect/ai/Prompt';
import * as Tool from 'effect/ai/Tool';
import * as Toolkit from 'effect/ai/Toolkit';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { log } from '@dxos/log';
import { type Transcript } from '@dxos/types';

import { SummaryError } from './errors.ts';
import { describeLine } from './model.ts';
import { type OutlineLinks, makeOutlineLinks } from './outline-links.ts';
import { OUTLINE_INSTRUCTIONS, type SummaryOptions, type SummaryStage, makeSummaryStage } from './summary.ts';
import type * as TranscriptFeed from './TranscriptFeed.ts';

// Requests one batch of lines may cost; all but the first only correct edits that were returned.
const MAX_TURNS = 4;

// Lines the outline already covers that are sent before the new ones, which say what is being talked about.
const CONTEXT_LINES = 6;

// The top-level bullets that close an outline, in order.
const CLOSING = ['decisions', 'action items'];

const EDIT_INSTRUCTIONS = [
  'How to write:',
  '- Change the outline only with one call of the tool "edit_outline", which takes every edit of this batch together. Do not write any text beside the call.',
  '- To change or remove a line, copy the whole line from the outline, character for character with its indentation and links, as "oldString". It must occur once.',
  '- To add points to a topic that exists, or to "Decisions" or "Action items", leave "oldString" empty and give the heading with the new points under it as "newString", such as "- Pricing\\n  - Starts in May": they are placed at the end of that heading. A new topic is added the same way and is placed before "Decisions".',
  '- Edit only the lines that the new lines of the transcript change. The outline may already cover some of them, so never add a point that is there in other words.',
  '- Go through the whole outline for what the new lines correct, settle or complete: a number, date or plan may stand in more than one place, and each is changed.',
  '- When the new lines change nothing, answer "ok" and do not call the tool.',
].join('\n');

const Edit = Schema.Struct({
  oldString: Schema.String.annotate({
    description: 'The text of the outline to replace, whole lines exactly as they are; empty to add "newString".',
  }),
  newString: Schema.String.annotate({ description: 'The text to put there; empty to remove "oldString".' }),
});

type Edit = Schema.Schema.Type<typeof Edit>;

const EditOutline = Tool.make('edit_outline', {
  description: 'Changes the outline by finding and replacing text. The edits are applied in order.',
  parameters: Schema.Struct({ edits: Schema.Array(Edit) }),
  success: Schema.String,
  // A call that does not fit the parameters goes back to the model like an edit that does not fit the outline.
  failureMode: 'return',
});

const EditToolkit = Toolkit.make(EditOutline);

/**
 * Keeps the outline by changing it in place: the model reads the outline as it stands and the new lines, and edits it
 * with a find-and-replace tool. An edit that does not fit the outline is returned to it, for a few turns.
 */
export const edit = (options: SummaryOptions): SummaryStage => {
  const { transcript, workspace } = options;
  return makeSummaryStage('summarize', options, {
    isDue: transcript.isFresh,
    update: (lines, document) => {
      const first = transcript.lines.findIndex(({ id }) => id === lines[0]?.id);
      const context = transcript.lines.slice(Math.max(0, first - CONTEXT_LINES), Math.max(0, first));

      // Outside the effect, so a retry goes on from the turn that failed and does not repeat edits that were applied.
      let conversation: { readonly prompt: Prompt.Prompt; readonly links: OutlineLinks } | undefined;
      let turns = 0;

      return Effect.gen(function* () {
        while (turns < MAX_TURNS) {
          const { prompt, links } =
            conversation ?? open({ transcript, lines, context, workspace, outline: document.read() });
          let rejected = 0;
          const handlers = yield* EditToolkit.toHandlers({
            edit_outline: ({ edits }) =>
              Effect.sync(() => {
                const current = document.read();
                const { content, problems } = applyEdits(current, edits, links);
                if (content !== current) {
                  document.write(content);
                }
                log.verbose('outline edited', { edits, problems });
                rejected += problems.length;
                return problems.length === 0
                  ? 'The outline is changed.'
                  : [
                      ...problems,
                      edits.length > problems.length ? 'The other edits were applied; do not send them again.' : '',
                      'The outline now:',
                      describeOutline(links.toModel(content)),
                    ]
                      .filter((line) => line !== '')
                      .join('\n');
              }),
          });
          const response = yield* LanguageModel.generateText({
            prompt,
            toolkit: EditToolkit.pipe(Effect.provide(handlers)),
          });
          turns += 1;
          conversation = { links, prompt: Prompt.concat(prompt, Prompt.fromResponseParts(response.content)) };

          const { inputTokens, outputTokens } = response.usage;
          log.info('outline turn', { turn: turns, rejected, input: inputTokens.total, output: outputTokens.total });
          if (rejected === 0 && !response.toolResults.some(({ isFailure }) => isFailure)) {
            return;
          }
        }
        // Failed rather than passed over, so the routine's position stays before the lines and the next run takes them.
        return yield* Effect.fail(new SummaryError({ message: 'The edits did not fit the outline.' }));
      });
    },
  });
};

/** The first request for a batch of lines, and the links its ids stand for. */
const open = ({
  transcript,
  lines,
  context,
  workspace,
  outline,
}: {
  readonly transcript: TranscriptFeed.Reading;
  readonly lines: readonly Transcript.Line[];
  readonly context: readonly Transcript.Line[];
  readonly workspace: SummaryOptions['workspace'];
  readonly outline: string;
}) => {
  const links = makeOutlineLinks({
    candidates: workspace.candidates,
    text: [...context, ...lines].map(({ text }) => text).join('\n'),
    outlines: [outline],
  });
  return {
    links,
    prompt: Prompt.make([
      {
        role: 'system',
        content: [OUTLINE_INSTRUCTIONS, '', EDIT_INSTRUCTIONS, '', 'Candidates:', ...links.candidates].join('\n'),
      },
      {
        role: 'user',
        content: [
          'The outline now:',
          describeOutline(links.toModel(outline)),
          '',
          ...(context.length > 0
            ? ['Earlier lines, which the outline covers:', ...context.map((line) => describeLine(transcript, line)), '']
            : []),
          'New lines:',
          ...lines.map((line) => describeLine(transcript, line)),
        ].join('\n'),
      },
    ]),
  };
};

const describeOutline = (outline: string): string =>
  outline.trim() === '' ? 'It is empty.' : `<outline>\n${outline}\n</outline>`;

/** A line of the outline: as the document holds it, and as the model reads it. */
type Line = {
  readonly text: string;
  readonly view: string;
  /** Whether an edit wrote it. */
  readonly added: boolean;
};

/**
 * Applies a model's edits to an outline. They are matched against the outline as the model reads it, but a line no edit
 * touches keeps its own text. An edit that does not fit is skipped, and said why in `problems`.
 */
const applyEdits = (outline: string, edits: readonly Edit[], links: OutlineLinks) => {
  const write = (view: string): Line => {
    const text = links.fromModel(view);
    return { text, view: links.toModel(text), added: true };
  };
  let lines =
    outline === '' ? [] : outline.split('\n').map((text): Line => ({ text, view: links.toModel(text), added: false }));
  const problems: string[] = [];
  edits.forEach((edit, index) => {
    const result = applyEdit(lines, edit, write);
    if (typeof result === 'string') {
      problems.push(`Edit ${index + 1} (${JSON.stringify(edit.oldString)}) was not applied: ${result}`);
    } else {
      lines = arrange(result);
    }
  });
  return { content: lines.map(({ text }) => text).join('\n'), problems };
};

/** The lines after one edit, or why it does not fit them. */
const applyEdit = (
  lines: readonly Line[],
  { oldString, newString }: Edit,
  write: (view: string) => Line,
): Line[] | string => {
  if (oldString.trim() === '') {
    const added = newString.split('\n').filter(hasContent).map(write);
    const end = lines.findLastIndex(({ view }) => view.trim() !== '') + 1;
    return [...lines.slice(0, end), ...added, ...lines.slice(end)];
  }

  // Between line breaks, so text copied with the break before or after it is found on the first and last line too.
  const view = `\n${lines.map((line) => line.view).join('\n')}\n`;
  const places: Place[] = [];
  for (let at = view.indexOf(oldString); at !== -1; at = view.indexOf(oldString, at + 1)) {
    places.push(placeOf(view, at, oldString));
  }
  // "- Billing" also starts "- Billing plan", but it is a line of its own only once.
  const whole = places.filter(({ before, after }) => before.trim() === '' && after === '');
  const place = places.length === 1 ? places[0] : whole.length === 1 ? whole[0] : undefined;
  if (!place) {
    return places.length === 0
      ? 'the outline does not have this text.'
      : `the outline has this text ${places.length} times; copy the whole line, or a line next to it too.`;
  }

  const replacement = replace(place, trimBreaks(oldString), trimBreaks(newString));
  if (!Array.isArray(replacement)) {
    return replacement;
  }
  const { first, last } = place;
  const replaced = lines.slice(first, last + 1);
  const kept = (view: string) => replaced.find((line) => line.view === view);
  return [
    ...lines.slice(0, first),
    ...replacement.flatMap((view) => kept(view) ?? (hasContent(view) ? write(view) : [])),
    ...lines.slice(last + 1),
  ];
};

/** Where an edit's text stands: the lines it covers, and what else those lines hold. */
type Place = { readonly first: number; readonly last: number; readonly before: string; readonly after: string };

const placeOf = (view: string, at: number, found: string): Place => {
  const start = at + (/^\n*/.exec(found)?.[0].length ?? 0);
  const end = start + trimBreaks(found).length;
  const breaksTo = (index: number) => view.slice(0, index).split('\n').length - 2;
  return {
    first: breaksTo(start),
    last: breaksTo(end),
    before: view.slice(view.lastIndexOf('\n', start - 1) + 1, start),
    after: view.slice(end, view.indexOf('\n', end)),
  };
};

/** The lines that take the place of the ones an edit covers, or why they would break the outline. */
const replace = ({ before, after }: Place, found: string, replacement: string): string[] | string => {
  const [head, ...rest] = replacement.split('\n');
  if (rest.length === 0) {
    return [`${before.trim() === '' && replacement.startsWith(before) ? '' : before}${replacement}${after}`];
  }
  if (after !== '' && !replacement.startsWith(`${found}\n`)) {
    return '"oldString" ends inside a line; copy the line to its end.';
  }
  if (before === '' || before.trim() !== '') {
    return after === '' ? [`${before}${head}`, ...rest] : insertAfter(`${before}${found}${after}`, found, replacement);
  }
  // Without the indentation of its first line, "- a\n- b" does not say whether "- b" is a topic or stands beside "- a".
  const isTopLevel = (text: string) =>
    text
      .split('\n')
      .slice(1)
      .some((line) => /^\S/.test(line));
  if (isTopLevel(replacement) && !isTopLevel(found)) {
    return '"oldString" leaves out the indentation of its line; copy it with the spaces before it, and indent "newString" too.';
  }
  return after === ''
    ? [`${head.startsWith(before) ? '' : before}${head}`, ...rest]
    : insertAfter(`${before}${found}${after}`, found, replacement);
};

/** Text added after a part of a line goes after the line, not into it. */
const insertAfter = (covered: string, found: string, replacement: string): string[] => [
  ...covered.split('\n'),
  ...replacement.slice(found.length + 1).split('\n'),
];

const trimBreaks = (text: string): string => text.replace(/^\n+|\n+$/g, '');

const BULLET = /^(\s*)[-*+](?:\s+|$)(\[[ xX]\](?:\s+|$))?/;

/** Whether a line says something, and is not blank or a bullet that an edit emptied. */
const hasContent = (view: string): boolean => view.replace(BULLET, '').trim() !== '';

/** A bullet and what is nested under it; a line that is not a bullet belongs to the one before it. */
type Item = { readonly line: Line; readonly children: Item[] };

/**
 * Puts what an edit added where the outline's form has it: a bullet that is already there is not added again, and
 * what is under it joins the first; a topic stands before the closing lists. Lines nobody added stay where they are.
 */
const arrange = (lines: readonly Line[]): Line[] => {
  const top: Item[] = [];
  const parents: { readonly indent: number; readonly children: Item[] }[] = [{ indent: -1, children: top }];
  for (const line of lines) {
    const item: Item = { line, children: [] };
    const bullet = BULLET.exec(line.view);
    if (bullet) {
      const indent = bullet[1].length;
      while (parents[parents.length - 1].indent >= indent) {
        parents.pop();
      }
      parents[parents.length - 1].children.push(item);
      parents.push({ indent, children: item.children });
    } else {
      parents[parents.length - 1].children.push(item);
    }
  }

  const merged = mergeItems(top);
  const rankOf = ({ line }: Item) => CLOSING.indexOf(nameOf(line)) + 1;
  const arranged = merged.some(({ line }) => line.added)
    ? merged.toSorted((left, right) => rankOf(left) - rankOf(right))
    : merged;
  const flatten = (items: readonly Item[]): Line[] =>
    items.flatMap(({ line, children }) => [line, ...flatten(children)]);
  // The next edit of the same call is judged on its own.
  return flatten(arranged).map((line) => (line.added ? { ...line, added: false } : line));
};

const mergeItems = (items: readonly Item[]): Item[] => {
  const merged: Item[] = [];
  for (const item of items) {
    const name = nameOf(item.line);
    const index = merged.findIndex(
      ({ line }) =>
        name !== '' && nameOf(line) === name && (line.added || item.line.added) && !namesAnother(line, item.line),
    );
    if (index === -1) {
      merged.push(item);
    } else {
      const { line, children } = merged[index];
      merged[index] = {
        line: isTicked(item.line) && !isTicked(line) ? item.line : line,
        children: [...children, ...item.children],
      };
    }
  }
  return merged.map(({ line, children }) => ({ line, children: mergeItems(children) }));
};

/** Whether two lines link the same text to different objects, such as two people who share a first name. */
const namesAnother = (left: Line, right: Line): boolean => {
  const links = linksOf(left);
  return linksOf(right).some(([label, target]) => {
    const same = links.filter(([other]) => other === label);
    return same.length > 0 && !same.some(([, other]) => other === target);
  });
};

const linksOf = ({ view }: Line): (readonly [label: string, target: string])[] =>
  [...view.matchAll(/\[([^\]]*)\]\(([^)\s]+)\)/g)].map(([, label, target]) => [label.toLowerCase(), target]);

const isTicked = ({ view }: Line): boolean => /\[[xX]\]/.test(BULLET.exec(view)?.[2] ?? '');

/** What a bullet says, whatever its links and its checkbox; empty for a line that is not one. */
const nameOf = ({ view }: Line): string =>
  BULLET.test(view)
    ? view
        .replace(BULLET, '')
        .replace(/\[([^\]]*)\]\([^)\s]+\)/g, '$1')
        .replace(/\*\*|:?\s*$/g, '')
        .toLowerCase()
    : '';
