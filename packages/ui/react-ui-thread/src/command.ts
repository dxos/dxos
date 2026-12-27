//
// Copyright 2024 DXOS.org
//

import { type Extension } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';

import { mentionPills } from '@dxos/ui-editor';
import { mx } from '@dxos/ui-theme';

import { type Mention } from './types.ts';

const SLASH_COMMAND = /^\/\w+/;

const slashCommandMark = Decoration.mark({ class: mx('dx-tag dx-tag-inline dx-tag-indigo mx-0.5') });

/** Highlights a leading slash-command (e.g. `/resolve`); a decoration, as an editor has only one language. */
const slashCommand = EditorView.decorations.compute(['doc'], (state) => {
  const match = SLASH_COMMAND.exec(state.doc.line(1).text);
  return match ? Decoration.set(slashCommandMark.range(0, match[0].length)) : Decoration.none;
});

// Center the inline `.dx-tag` pills on the text line. An inline tag is an inline box
// with vertical padding, so on a CodeMirror line it baseline-aligns and rides
// high; overriding `vertical-align` recentres it (cf. the `cm-reference-pill`
// precedent in `@dxos/react-ui-chat`).
const theme = EditorView.theme({
  '.dx-tag': {
    verticalAlign: 'bottom',
  },
});

export type CommandOptions = {
  mentions?: readonly Mention[];
  /** Only the listed `mentions` render as pills. */
  strictMentions?: boolean;
};

/** Highlights a leading slash-command; `@mention`s render as atomic pills ({@link mentionPills}). */
export const command = ({ mentions, strictMentions }: CommandOptions = {}): Extension => [
  slashCommand,
  mentionPills({
    names: mentions?.map(({ name }) => name),
    hue: (name) => mentions?.find((mention) => mention.name.toLowerCase() === name.toLowerCase())?.hue,
    strict: strictMentions,
  }),
  theme,
];
