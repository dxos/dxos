//
// Copyright 2026 DXOS.org
//

import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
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

/** The links in `doc`: each one's text and the object it leads to. */
const links = (doc: string, named: readonly NamedObject[] = objects) => {
  const state = EditorState.create({ doc, extensions: [markdown({ base: markdownLanguage }), objectNames(named)] });
  return state.facet(EditorView.decorations).flatMap((source) => {
    const found: [string, string][] = [];
    if (typeof source !== 'function') {
      source.between(0, doc.length, (from, to, { spec }) => {
        if (spec.widget instanceof AnchorWidget) {
          found.push([doc.slice(from, to), spec.widget._dxn]);
        }
      });
    }
    return found;
  });
};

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

  test('takes a name literally', ({ expect }) => {
    expect(links('C++ and C', [{ uri: OKAPI, names: ['C++'] }])).toEqual([['C++', OKAPI]]);
    expect(links('Priya', [{ uri: OKAPI, names: [''] }])).toEqual([]);
  });
});
