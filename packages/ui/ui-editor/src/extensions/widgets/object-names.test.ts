//
// Copyright 2026 DXOS.org
//

import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, test } from 'vitest';

import { AnchorWidget } from './anchor.ts';
import { type NamedObject, objectNames } from './object-names.ts';

const PRIYA = 'echo:///priya';
const OKAPI = 'echo:///okapi';

const objects: NamedObject[] = [
  { uri: PRIYA, names: ['Priya', 'Priya Raman'] },
  { uri: OKAPI, names: ['Okapi'] },
];

const create = (doc: string, named: readonly NamedObject[] = objects) =>
  EditorState.create({ doc, extensions: [markdown({ base: markdownLanguage }), objectNames(named)] });

/** The links in `state`: each one's text and the object it leads to. */
const linksOf = (state: EditorState) =>
  state.facet(EditorView.decorations).flatMap((source) => {
    const found: [string, string][] = [];
    if (typeof source !== 'function') {
      source.between(0, state.doc.length, (from, to, { spec }) => {
        if (spec.widget instanceof AnchorWidget) {
          found.push([state.sliceDoc(from, to), spec.widget._dxn]);
        }
      });
    }
    return found;
  });

const links = (doc: string, named?: readonly NamedObject[]) => linksOf(create(doc, named));

describe('objectNames', () => {
  test('links each name, the longest first', ({ expect }) => {
    expect(links('Priya Raman works at Okapi. Ask Priya.')).toEqual([
      ['Priya Raman', PRIYA],
      ['Okapi', OKAPI],
      ['Priya', PRIYA],
    ]);
  });

  test('matches whole words as they are spelled', ({ expect }) => {
    expect(links("Priya's page, Priyanka, okapi")).toEqual([['Priya', PRIYA]]);
  });

  test('leaves mentions, code and links alone', ({ expect }) => {
    expect(links('@Priya `Priya` [Priya](https://example.com) https://example.com/Priya')).toEqual([]);
  });

  test('leaves alone code that is parsed late', ({ expect }) => {
    const state = create(`${'Some text to read. '.repeat(400)}\n\n\`Priya\``);
    expect(linksOf(state)).toHaveLength(1);
    ensureSyntaxTree(state, state.doc.length, 5_000);
    expect(linksOf(state.update({}).state)).toEqual([]);
  });

  test('leaves out a name that two objects share', ({ expect }) => {
    const named = [...objects, { uri: 'echo:///shah', names: ['Priya', 'Priya Shah'] }];
    expect(links('Priya, Priya Raman, Priya Shah', named)).toEqual([
      ['Priya Raman', PRIYA],
      ['Priya Shah', 'echo:///shah'],
    ]);
    expect(links('Priya', [...objects, ...objects])).toEqual([['Priya', PRIYA]]);
  });

  test('takes a name literally', ({ expect }) => {
    expect(links('C++ and C', [{ uri: OKAPI, names: ['C++'] }])).toEqual([['C++', OKAPI]]);
    expect(links('Priya', [{ uri: OKAPI, names: [''] }])).toEqual([]);
  });
});
