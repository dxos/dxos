//
// Copyright 2026 DXOS.org
//

import { acceptCompletion, completionStatus, currentCompletions, startCompletion } from '@codemirror/autocomplete';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { describe, onTestFinished, test } from 'vitest';

import { type EmojiShortcode, commonEmojis, emojiCompletion } from './emoji.ts';
import { mention } from './mention.ts';

describe('emojiCompletion', () => {
  test('every name is unique and can be typed as a shortcode', ({ expect }) => {
    const names = commonEmojis.flatMap(({ names }) => names);
    expect(new Set(names).size).to.eq(names.length);
    expect(names.filter((name) => !/^[\w+-]{2,}$/.test(name))).to.deep.eq([]);
  });

  test('narrows as the name is typed and inserts the emoji', async ({ expect }) => {
    const view = createView(emojiCompletion());
    type(view, 'ok :lo');
    await expect.poll(() => labels(view)).to.deep.eq([':looking', ':love', ':lol']);

    type(view, 'l');
    expect(labels(view)).to.deep.eq([':lol']);
    expect(acceptCompletion(view)).to.eq(true);
    expect(view.state.doc.toString()).to.eq('ok 😂');
    expect(view.state.selection.main.head).to.eq(view.state.doc.length);
  });

  test('offers +1', async ({ expect }) => {
    const view = createView(emojiCompletion());
    type(view, ':+1');
    await expect.poll(() => labels(view)).to.deep.eq([':+1']);
  });

  test('leaves times, emoticons and words alone', async ({ expect }) => {
    for (const text of ['10:30', ':p', ':D', 'note:done', 'love', '::ok']) {
      const view = createView(emojiCompletion());
      type(view, text);
      // Longer than the delay before a source is queried.
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(completionStatus(view.state), text).to.eq(null);
    }
  });

  test('a closing colon replaces a known name', ({ expect }) => {
    const view = createView(emojiCompletion());
    type(view, 'great :lgtm');
    type(view, ':');
    expect(view.state.doc.toString()).to.eq('great 👍');

    type(view, ' :nothing');
    type(view, ':');
    expect(view.state.doc.toString()).to.eq('great 👍 :nothing:');
  });

  test('a closing colon acts at every cursor', ({ expect }) => {
    const view = createView([emojiCompletion(), EditorState.allowMultipleSelections.of(true)]);
    type(view, ':lgtm\n:lol\nnote');
    const ends = [5, 10, 15];
    view.dispatch({ selection: EditorSelection.create(ends.map((end) => EditorSelection.cursor(end))) });
    type(view, ':');
    expect(view.state.doc.toString()).to.eq('👍\n😂\nnote:');
    expect(view.state.selection.ranges.map(({ head }) => head)).to.deep.eq([2, 5, 11]);
  });

  test('replaces only the name when text was inserted before it', async ({ expect }) => {
    const view = createView(emojiCompletion());
    type(view, 'x :lo');
    await expect.poll(() => labels(view)).to.deep.eq([':looking', ':love', ':lol']);
    view.dispatch({ changes: { from: 0, insert: '[file](url) ' } });
    type(view, 'l');
    expect(labels(view)).to.deep.eq([':lol']);
    acceptCompletion(view);
    expect(view.state.doc.toString()).to.eq('[file](url) x 😂');
  });

  test('Enter picks a complete name before the list has opened', ({ expect }) => {
    const view = createView(emojiCompletion());
    type(view, ':lgtm');
    expect(completionStatus(view.state)).to.eq('pending');
    expect(runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Enter' }), 'editor')).to.eq(true);
    expect(view.state.doc.toString()).to.eq('👍');
  });

  test('offers loaded emojis after the common ones, by any word of their name', async ({ expect }) => {
    let calls = 0;
    const view = createView(
      emojiCompletion({
        loadEmojis: async () => {
          calls++;
          return [
            { emoji: '🍐', names: ['pear'] },
            { emoji: '❤', names: ['heart'] },
            { emoji: '💔', names: ['broken_heart'] },
            { emoji: '🥑', names: ['avocado'] },
          ];
        },
      }),
    );
    expect(calls).to.eq(0);
    type(view, ':');
    type(view, 'hear');
    await expect.poll(() => labels(view)).to.deep.eq([':heart', ':heart-eyes', ':broken_heart']);
    acceptCompletion(view);
    expect(view.state.doc.toString()).to.eq('❤️');

    type(view, ' :avocado');
    type(view, ':');
    expect(view.state.doc.toString()).to.eq('❤️ 🥑');
    type(view, ' :heart_eyes');
    type(view, ':');
    expect(view.state.doc.toString()).to.eq('❤️ 🥑 😍');
    expect(calls).to.eq(1);
  });

  test('tries to load again after a failure', async ({ expect }) => {
    let calls = 0;
    const view = createView(
      emojiCompletion({
        loadEmojis: async () => {
          if (++calls === 1) {
            throw new Error('offline');
          }
          return [{ emoji: '🥑', names: ['avocado'] }];
        },
      }),
    );
    type(view, ':');
    await expect.poll(() => calls).to.eq(1);
    await new Promise((resolve) => setTimeout(resolve));
    type(view, 'avo');
    await expect.poll(() => labels(view)).to.deep.eq([':avocado']);
  });

  test('stays dismissed when the rest of the emojis arrive', async ({ expect }) => {
    for (const dismiss of [false, true]) {
      let resolve = (_emojis: EmojiShortcode[]) => {};
      const view = createView(emojiCompletion({ loadEmojis: () => new Promise((done) => (resolve = done)) }));
      type(view, ':lo');
      await expect.poll(() => labels(view)).to.deep.eq([':looking', ':love', ':lol']);
      if (dismiss) {
        runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Escape' }), 'editor');
        expect(completionStatus(view.state)).to.eq(null);
      }
      resolve([{ emoji: '🔒', names: ['lock'] }]);
      if (dismiss) {
        // Longer than the delay before a source is queried.
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(completionStatus(view.state)).to.eq(null);
        type(view, 'c');
      }
      await expect.poll(() => labels(view)).to.include(':lock');
    }
  });

  test('adds the loaded emojis to a list opened again after it was dismissed', async ({ expect }) => {
    let resolve = (_emojis: EmojiShortcode[]) => {};
    const view = createView(emojiCompletion({ loadEmojis: () => new Promise((done) => (resolve = done)) }));
    type(view, ':lo');
    await expect.poll(() => labels(view)).to.include(':lol');
    runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Escape' }), 'editor');
    startCompletion(view);
    await expect.poll(() => labels(view)).to.include(':lol');
    resolve([{ emoji: '🔒', names: ['lock'] }]);
    await expect.poll(() => labels(view)).to.include(':lock');
  });

  test('a closing colon replaces a name of one character', async ({ expect }) => {
    const view = createView(emojiCompletion({ loadEmojis: async () => [{ emoji: '✌️', names: ['v'] }] }));
    type(view, ':');
    await new Promise((resolve) => setTimeout(resolve));
    type(view, 'v');
    type(view, ':');
    expect(view.state.doc.toString()).to.eq('✌️');
  });

  test('works beside mentions', async ({ expect }) => {
    const view = createView([mention({ names: ['Jane'] }), emojiCompletion()]);
    type(view, '@Ja');
    await expect.poll(() => labels(view)).to.deep.eq(['@Jane']);
    acceptCompletion(view);
    type(view, ':lg');
    await expect.poll(() => labels(view)).to.deep.eq([':lgtm']);
    acceptCompletion(view);
    expect(view.state.doc.toString()).to.eq('@Jane 👍');
  });
});

const createView = (extensions: Extension) => {
  const view = new EditorView({ parent: document.body, extensions });
  onTestFinished(() => view.destroy());
  return view;
};

/** As typed: offered to the input handlers first, then inserted. */
const type = (view: EditorView, text: string) => {
  const { from, to } = view.state.selection.main;
  const insert = () => view.state.update({ ...view.state.replaceSelection(text), userEvent: 'input.type' });
  if (!view.state.facet(EditorView.inputHandler).some((handler) => handler(view, from, to, text, insert))) {
    view.dispatch(insert());
  }
};

const labels = (view: EditorView) => currentCompletions(view.state).map(({ label }) => label);
