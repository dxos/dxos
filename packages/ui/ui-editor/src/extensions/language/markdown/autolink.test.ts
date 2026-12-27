//
// Copyright 2026 DXOS.org
//

import { Compartment, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, test } from 'vitest';

import { linkWidgets, matchHosts } from '../../widgets/link-widgets.ts';
import { createMarkdownExtensions } from './bundle.ts';
import { decorateMarkdown } from './decorate.ts';

/** The GFM parser produces the nodes; only `decorateMarkdown` turns one into an anchor. */
const createView = (doc: string) => {
  const parent = document.createElement('div');
  return new EditorView({
    state: EditorState.create({
      doc,
      extensions: [createMarkdownExtensions(), decorateMarkdown(), EditorView.editable.of(false)],
    }),
    parent,
  });
};

const anchors = (view: EditorView): { text: string; href: string }[] =>
  Array.from(view.dom.querySelectorAll('a.cm-link')).map((anchor) => ({
    text: anchor.textContent ?? '',
    href: anchor.getAttribute('href') ?? '',
  }));

describe('autolinks', () => {
  test('a bare URL renders as an anchor', ({ expect }) => {
    const view = createView('See https://example.com/path?a=1 for details.');
    expect(anchors(view)).toEqual([{ text: 'https://example.com/path?a=1', href: 'https://example.com/path?a=1' }]);
    view.destroy();
  });

  test('the angle-bracket form renders as an anchor without its brackets', ({ expect }) => {
    const view = createView('Mail <https://example.com/y>.');
    expect(anchors(view)).toEqual([{ text: 'https://example.com/y', href: 'https://example.com/y' }]);
    view.destroy();
  });

  test('a bracketed link still renders its label, not its target', ({ expect }) => {
    const view = createView('[Docs](https://dxos.org)');
    expect(anchors(view)).toEqual([{ text: 'Docs', href: 'https://dxos.org' }]);
    view.destroy();
  });

  test('every form in one document', ({ expect }) => {
    const view = createView('https://a.example.com and [b](https://b.example.com) and <https://c.example.com>');
    expect(anchors(view).map(({ href }) => href)).toEqual([
      'https://a.example.com',
      'https://b.example.com',
      'https://c.example.com',
    ]);
    view.destroy();
  });

  test('a link widget claims bracketed links, not the same URL written bare', ({ expect }) => {
    const parent = document.createElement('div');
    const view = new EditorView({
      state: EditorState.create({
        doc: 'See https://github.com/dxos/dxos/pull/1 and [the PR](https://github.com/dxos/dxos/pull/1).',
        extensions: [
          createMarkdownExtensions(),
          decorateMarkdown(),
          linkWidgets({ match: matchHosts(['github.com']), link: { factory: () => null } }),
          EditorView.editable.of(false),
        ],
      }),
      parent,
    });
    // The bare URL is still a link; the bracketed one is the widget's and is left undecorated.
    expect(anchors(view)).toEqual([
      { text: 'https://github.com/dxos/dxos/pull/1', href: 'https://github.com/dxos/dxos/pull/1' },
    ]);
    view.destroy();
  });

  test('skip suppresses an autolink the host renders itself', ({ expect }) => {
    const parent = document.createElement('div');
    const view = new EditorView({
      state: EditorState.create({
        doc: 'https://example.com/x',
        extensions: [
          createMarkdownExtensions(),
          decorateMarkdown({ skip: ({ url }) => url.startsWith('https://example.com') }),
          EditorView.editable.of(false),
        ],
      }),
      parent,
    });
    expect(anchors(view)).toEqual([]);
    view.destroy();
  });

  test('skip suppresses a link in a drawn table, and only that one', ({ expect }) => {
    const parent = document.createElement('div');
    const view = new EditorView({
      state: EditorState.create({
        doc: '| A | B |\n| --- | --- |\n| [x](https://example.com/x) | [y](https://dxos.org/y) |',
        extensions: [
          createMarkdownExtensions(),
          decorateMarkdown({ skip: ({ url }) => url.startsWith('https://example.com') }),
          EditorState.readOnly.of(true),
        ],
      }),
      parent,
    });
    expect(Array.from(view.dom.querySelectorAll('td')).map((cell) => cell.textContent)).toEqual(['x', 'y']);
    expect(Array.from(view.dom.querySelectorAll('td a')).map((link) => link.getAttribute('href'))).toEqual([
      'https://dxos.org/y',
    ]);
    view.destroy();
  });

  test('a drawn table asks skip of a link as the rest of the document does', ({ expect }) => {
    const link = '[x](https://example.com/?a=1&amp;b=2|3)';
    const asked: string[] = [];
    const view = new EditorView({
      state: EditorState.create({
        doc: `${link}\n\n| A |\n| --- |\n| ${link.replace('|', '\\|')} |`,
        extensions: [
          createMarkdownExtensions(),
          decorateMarkdown({ skip: ({ url }) => asked.push(url) > 0 }),
          EditorState.readOnly.of(true),
        ],
      }),
      parent: document.createElement('div'),
    });
    expect(asked.length).toBeGreaterThan(1);
    expect(new Set(asked)).toEqual(new Set(['https://example.com/?a=1&amp;b=2|3']));
    expect(anchors(view)).toEqual([]);
    view.destroy();
  });

  test('skip suppresses a link in a drawn table by the address it opens', ({ expect }) => {
    const view = new EditorView({
      state: EditorState.create({
        doc: '| A | B |\n| --- | --- |\n| [x](https://dxos.org/&#112;rivate) | [y](https://dxos.org/&#112;ublic) |',
        extensions: [
          createMarkdownExtensions(),
          decorateMarkdown({ skip: ({ url }) => url.includes('/private') }),
          EditorState.readOnly.of(true),
        ],
      }),
      parent: document.createElement('div'),
    });
    expect(anchors(view)).toEqual([{ text: 'y', href: 'https://dxos.org/public' }]);
    view.destroy();
  });

  test('a link in a drawn table has the button its host draws, and one skipped has none', ({ expect }) => {
    const pressed: string[] = [];
    const view = new EditorView({
      state: EditorState.create({
        doc: '| A | B |\n| --- | --- |\n| [the **docs**](https://dxos.org/&#121;) now | [x](https://example.com/x) |',
        extensions: [
          createMarkdownExtensions(),
          decorateMarkdown({
            skip: ({ url }) => url.startsWith('https://example.com'),
            renderLinkButton: (el, { url }) => {
              const button = el.appendChild(document.createElement('button'));
              button.textContent = '>';
              button.onclick = () => pressed.push(url);
            },
          }),
          EditorState.readOnly.of(true),
        ],
      }),
      parent: document.createElement('div'),
    });
    expect(Array.from(view.dom.querySelectorAll('td')).map((cell) => cell.textContent)).toEqual(['the docs> now', 'x']);
    view.dom.querySelector('button')?.click();
    expect(pressed).toEqual(['https://dxos.org/y']);
    view.destroy();
  });

  test('a drawn table has the links its host selects, and follows a change of them', ({ expect }) => {
    const decoration = new Compartment();
    const view = new EditorView({
      state: EditorState.create({
        doc: '| A | B |\n| --- | --- |\n| [x](https://example.com/x) | https://dxos.org/y |',
        extensions: [
          createMarkdownExtensions(),
          decoration.of(decorateMarkdown({ nodes: ['Table'] })),
          EditorState.readOnly.of(true),
        ],
      }),
      parent: document.createElement('div'),
    });
    expect(view.dom.querySelectorAll('td')).toHaveLength(2);
    expect(anchors(view)).toEqual([]);
    view.dispatch({ effects: decoration.reconfigure(decorateMarkdown({ nodes: ['Table', 'Link'] })) });
    expect(anchors(view)).toEqual([{ text: 'x', href: 'https://example.com/x' }]);
    view.dispatch({ effects: decoration.reconfigure(decorateMarkdown()) });
    expect(anchors(view).map(({ href }) => href)).toEqual(['https://example.com/x', 'https://dxos.org/y']);
    view.destroy();
  });
});
