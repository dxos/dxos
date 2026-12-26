//
// Copyright 2026 DXOS.org
//

// @vitest-environment happy-dom

import { EditorState } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import { describe, onTestFinished, test } from 'vitest';

import { type MarkdownBundleOptions, createMarkdownExtensions } from './bundle.ts';
import { decorateMarkdown } from './decorate.ts';

/** The element that sizes a heading whose word `Garden` is marked, as a search match is. */
const render = (options?: MarkdownBundleOptions) => {
  const match = Decoration.set(Decoration.mark({ class: 'match' }).range(3, 9));
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: '## Garden notes\n\nBody',
      extensions: [createMarkdownExtensions(options), EditorView.decorations.of(match)],
    }),
  });
  onTestFinished(() => view.destroy());
  return {
    view,
    size: view.dom.querySelector('.match')?.parentElement?.closest<HTMLElement>('[style*="font-size"]') ?? undefined,
  };
};

describe('headingSize', () => {
  test('a mark in a heading lies within the heading size', ({ expect }) => {
    const { view, size } = render();
    expect(size?.style.fontSize).toBe('var(--text-2xl)');
    expect(size?.textContent).toBe('## Garden notes');
    expect(view.dom.querySelectorAll('[style*="font-size"]')).toHaveLength(1);
  });

  test('the number of a numbered heading lies within the heading size', ({ expect }) => {
    const view = new EditorView({
      parent: document.body,
      state: EditorState.create({
        doc: 'Body\n\n## Garden notes',
        extensions: [createMarkdownExtensions(), decorateMarkdown({ numberedHeadings: { from: 2 } })],
      }),
    });
    onTestFinished(() => view.destroy());
    const size = view.dom.querySelector<HTMLElement>('[style*="font-size"]');
    expect(size?.style.fontSize).toBe('var(--text-2xl)');
    expect(size?.textContent).toBe('1). Garden notes');
  });

  test('not where headings are the size of body text', ({ expect }) => {
    expect(render({ fixedHeight: true }).size).toBeUndefined();
  });
});
