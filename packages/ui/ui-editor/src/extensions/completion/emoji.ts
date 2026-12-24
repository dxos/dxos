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
  startCompletion,
} from '@codemirror/autocomplete';
import { EditorSelection, EditorState, type Extension, Prec, type Text } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';

import { log } from '@dxos/log';

export type EmojiShortcode = {
  emoji: string;
  /** What is typed after the colon, without it. */
  names: readonly string[];
};

/** The emojis people reach for in a chat, by the names they are typed as; offered ahead of any others. */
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
  /** Loads the rest, offered after `emojis`; called once, when a shortcode is first started. */
  loadEmojis?: () => Promise<readonly EmojiShortcode[]>;
};

/**
 * A colon that starts a shortcode: not after a word or number (`10:30`, `note:done`), and with two characters typed,
 * so an emoticon such as `:p` or `:D` is left alone.
 */
const SHORTCODE = /(?<![\p{L}\p{N}:]):([\w+-]{2,})/u;
const COMPLETE_SHORTCODE = new RegExp(`${SHORTCODE.source}$`, 'u');
/** One character is enough before a closing colon (`:v:`). */
const CLOSED_SHORTCODE = new RegExp(COMPLETE_SHORTCODE.source.replace('{2,}', '+'), 'u');

/** As many as are worth scrolling; two letters can match hundreds. */
const MAX_OPTIONS = 50;

/** `heart-eyes` and `heart_eyes` are one name. */
const normalizeName = (name: string) => name.toLowerCase().replace(/-(?=\D)/g, '_');

/** The emojis by name, the first to claim a name keeping it. */
const makeTable = (emojis: readonly EmojiShortcode[]) => {
  const byName = new Map<string, string>();
  const entries: { key: string; option: Completion }[] = [];
  for (const { emoji, names } of emojis) {
    for (const name of names) {
      const key = normalizeName(name);
      if (!byName.has(key)) {
        byName.set(key, emoji);
        entries.push({ key, option: { label: `:${name}`, displayLabel: `${emoji} ${name}`, apply: emoji } });
      }
    }
  }

  return {
    find: (name: string) => byName.get(normalizeName(name)),
    /** Names that start with the text, then the ones with a later word that does; each emoji once. */
    match: (text: string): Completion[] => {
      const key = normalizeName(text);
      const matches = [
        ...entries.filter((entry) => entry.key.startsWith(key)),
        ...entries.filter((entry) => entry.key.includes(`_${key}`)),
      ];
      const seen = new Set<Completion['apply']>();
      return matches
        .flatMap(({ option }) => (seen.has(option.apply) ? [] : (seen.add(option.apply), [option])))
        .slice(0, MAX_OPTIONS);
    },
  };
};

/**
 * Emoji shortcodes: `:` and the start of a name (`:lgtm`, `:+1`) lists the matching emojis, and Enter or Tab inserts
 * the selected one. A name closed by a second colon (`:lgtm:`) is replaced as it is typed.
 */
export const emojiCompletion = ({ emojis = commonEmojis, loadEmojis }: EmojiCompletionOptions = {}): Extension => {
  let table = makeTable(emojis);
  let loading = !loadEmojis;
  /** The text the list was dismissed on, which must not bring it back by itself. */
  let dismissed: Text | undefined;

  /** Adds the rest of the emojis, and offers them for a name being typed meanwhile. */
  const load = (view: EditorView | undefined) => {
    if (loading || !loadEmojis) {
      return;
    }
    loading = true;
    loadEmojis().then(
      (more) => {
        table = makeTable([...emojis, ...more]);
        const { state } = view ?? {};
        const { head } = state?.selection.main ?? { head: 0 };
        if (
          view?.dom.isConnected &&
          state &&
          (state.doc !== dismissed || completionStatus(state)) &&
          COMPLETE_SHORTCODE.test(state.sliceDoc(state.doc.lineAt(head).from, head))
        ) {
          startCompletion(view);
        }
      },
      (error) => {
        // Tried again at the next shortcode, as when the network was away.
        loading = false;
        log.catch(error);
      },
    );
  };

  const source = (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(SHORTCODE);
    if (!match) {
      return null;
    }

    load(context.view);
    // Past the colon.
    const matching = (text: string) => table.match(text.slice(1));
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
      const match =
        range.empty && (typed ? CLOSED_SHORTCODE : COMPLETE_SHORTCODE).exec(line.text.slice(0, range.head - line.from));
      const emoji = match && table.find(match[1]);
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
    // Ahead of the list's own bindings, which close it and end the key's handling.
    Prec.highest(
      keymap.of([
        {
          key: 'Escape',
          run: ({ state }) => {
            dismissed = state.doc;
            return false;
          },
        },
      ]),
    ),
    // No delay before the list can be accepted, during which Enter would fall through to the editor's own.
    autocompletion({ icons: false, interactionDelay: 0 }),
    Prec.highest(
      keymap.of([
        { key: 'Tab', run: acceptCompletion },
        // A name typed and entered before the list has opened.
        { key: 'Enter', run: (view) => completionStatus(view.state) === 'pending' && replaceShortcodes(view) },
      ]),
    ),
    EditorView.inputHandler.of((view, from, to, text) => {
      if (text !== ':' || from !== to) {
        return false;
      }
      load(view);
      return replaceShortcodes(view, text);
    }),
  ];
};
