//
// Copyright 2026 DXOS.org
//

import {
  type Completion,
  type CompletionContext,
  type CompletionResult,
  acceptCompletion,
  autocompletion,
  completionStatus,
} from '@codemirror/autocomplete';
import { EditorSelection, EditorState, type Extension, Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';

export type EmojiShortcode = {
  emoji: string;
  /** What is typed after the colon, without it. */
  names: readonly string[];
};

/** The reactions people reach for in a chat; the full set is the emoji picker's. */
export const commonEmojis: readonly EmojiShortcode[] = [
  { emoji: '👍', names: ['+1', 'lgtm', 'thumbsup', 'yes'] },
  { emoji: '👎', names: ['-1', 'thumbsdown', 'no'] },
  { emoji: '👀', names: ['looking', 'eyes'] },
  { emoji: '❤️', names: ['love', 'heart'] },
  { emoji: '😂', names: ['lol', 'joy', 'haha'] },
  { emoji: '🤣', names: ['rofl', 'lmao'] },
  { emoji: '😊', names: ['smile', 'happy'] },
  { emoji: '😉', names: ['wink'] },
  { emoji: '😍', names: ['heart-eyes'] },
  { emoji: '😎', names: ['cool', 'sunglasses'] },
  { emoji: '🤔', names: ['thinking', 'hmm'] },
  { emoji: '😅', names: ['phew', 'sweat'] },
  { emoji: '😢', names: ['sad', 'cry'] },
  { emoji: '😱', names: ['omg', 'scream'] },
  { emoji: '🤯', names: ['mind-blown'] },
  { emoji: '🤷', names: ['shrug', 'idk'] },
  { emoji: '🤦', names: ['facepalm'] },
  { emoji: '🙏', names: ['thanks', 'please', 'pray'] },
  { emoji: '👏', names: ['clap', 'bravo'] },
  { emoji: '🙌', names: ['hooray', 'raised-hands'] },
  { emoji: '👋', names: ['wave', 'hello', 'bye'] },
  { emoji: '💪', names: ['strong', 'muscle'] },
  { emoji: '👌', names: ['ok', 'perfect'] },
  { emoji: '🎉', names: ['tada', 'party', 'congrats'] },
  { emoji: '🚀', names: ['ship', 'rocket'] },
  { emoji: '🔥', names: ['fire', 'hot'] },
  { emoji: '💯', names: ['100', 'agree'] },
  { emoji: '✨', names: ['sparkles'] },
  { emoji: '✅', names: ['done', 'check'] },
  { emoji: '❌', names: ['cross', 'wrong'] },
  { emoji: '⚠️', names: ['warning'] },
  { emoji: '🚧', names: ['wip'] },
  { emoji: '🐛', names: ['bug'] },
  { emoji: '💡', names: ['idea'] },
  { emoji: '❓', names: ['question'] },
  { emoji: '☕', names: ['coffee', 'brb'] },
];

export type EmojiCompletionOptions = {
  /** Offered in this order. */
  emojis?: readonly EmojiShortcode[];
};

/**
 * A colon that starts a shortcode: not after a word or number (`10:30`, `note:done`), and with two characters typed,
 * so an emoticon such as `:p` or `:D` is left alone.
 */
const SHORTCODE = /(?<![\p{L}\p{N}:]):([\w+-]{2,})/u;
const COMPLETE_SHORTCODE = new RegExp(`${SHORTCODE.source}$`, 'u');

/**
 * Emoji shortcodes: `:` and the start of a name (`:lgtm`, `:+1`) lists the matching emojis, and Enter or Tab inserts
 * the selected one. A name closed by a second colon (`:lgtm:`) is replaced as it is typed.
 */
export const emojiCompletion = ({ emojis = commonEmojis }: EmojiCompletionOptions = {}): Extension => {
  const byName = new Map(emojis.flatMap(({ emoji, names }) => names.map((name) => [name, emoji] as const)));
  const options = [...byName].map(([name, emoji]): Completion => ({
    label: `:${name}`,
    displayLabel: `${emoji} ${name}`,
    apply: emoji,
  }));

  const source = (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(SHORTCODE);
    if (!match) {
      return null;
    }

    const matching = (text: string) => options.filter(({ label }) => label.startsWith(text.toLowerCase()));
    return {
      from: match.from,
      // In the table's order, which puts the most used first.
      filter: false,
      options: matching(match.text),
      // Narrowed synchronously, so the list never offers what the last letter ruled out.
      update: (current, from, to, { state }) => {
        const text = state.sliceDoc(from, to);
        return COMPLETE_SHORTCODE.test(text) ? { ...current, from, to, options: matching(text) } : null;
      },
    };
  };

  /** Replaces the complete name before each caret with its emoji; `typed` goes in at every other selection. */
  const replaceShortcodes = (view: EditorView, typed = ''): boolean => {
    const { state } = view;
    let replaced = false;
    const spec = state.changeByRange((range) => {
      const line = state.doc.lineAt(range.head);
      const match = range.empty && COMPLETE_SHORTCODE.exec(line.text.slice(0, range.head - line.from));
      const emoji = match && byName.get(match[1].toLowerCase());
      if (emoji) {
        replaced = true;
        const from = range.head - match[0].length;
        return {
          changes: { from, to: range.head, insert: emoji },
          range: EditorSelection.cursor(from + emoji.length),
        };
      }
      return typed
        ? {
            changes: { from: range.from, to: range.to, insert: typed },
            range: EditorSelection.cursor(range.from + typed.length),
          }
        : { range };
    });
    if (replaced) {
      view.dispatch({ ...spec, userEvent: 'input.complete' });
    }
    return replaced;
  };

  return [
    // Language data rather than `override`, which would exclude every other source in the editor.
    EditorState.languageData.of(() => [{ autocomplete: source }]),
    // No delay before the list can be accepted, during which Enter would fall through to the editor's own.
    autocompletion({ icons: false, interactionDelay: 0 }),
    Prec.highest(
      keymap.of([
        { key: 'Tab', run: acceptCompletion },
        // A name typed and entered before the list has opened.
        { key: 'Enter', run: (view) => completionStatus(view.state) === 'pending' && replaceShortcodes(view) },
      ]),
    ),
    EditorView.inputHandler.of((view, from, to, text) => text === ':' && from === to && replaceShortcodes(view, text)),
  ];
};
