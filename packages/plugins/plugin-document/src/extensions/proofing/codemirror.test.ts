//
// Copyright 2026 DXOS.org
//

import { EditorState } from '@codemirror/state';
import { describe, test } from 'vitest';

import { findingsField, setFindings } from './codemirror.ts';
import { type PlacedFinding } from './types.ts';

const finding = (from: number, to: number, text: string): PlacedFinding => ({ kind: 'spelling', from, to, text, id: from });

describe('findingsField', () => {
  const create = () => EditorState.create({ doc: 'I recieve mail.', extensions: [findingsField] });

  test('takes findings for the current document', ({ expect }) => {
    const state = create();
    const next = state.update({ effects: setFindings.of({ doc: state.doc, findings: [finding(2, 9, 'recieve')] }) }).state;
    expect(next.field(findingsField).map(({ from, to }) => [from, to])).toEqual([[2, 9]]);
  });

  test('drops findings computed for an older document', ({ expect }) => {
    const state = create();
    const edited = state.update({ changes: { from: 0, insert: 'Now ' } }).state;
    const next = edited.update({ effects: setFindings.of({ doc: state.doc, findings: [finding(2, 9, 'recieve')] }) }).state;
    expect(next.field(findingsField)).toEqual([]);
  });

  test('maps findings through edits and drops edited ones', ({ expect }) => {
    const state = create();
    const marked = state.update({
      effects: setFindings.of({ doc: state.doc, findings: [finding(2, 9, 'recieve'), finding(10, 14, 'mail')] }),
    }).state;
    const shifted = marked.update({ changes: { from: 0, insert: 'Now ' } }).state;
    expect(shifted.field(findingsField).map(({ from, to }) => [from, to])).toEqual([
      [6, 13],
      [14, 18],
    ]);
    const typed = shifted.update({ changes: { from: 8, to: 9, insert: 'x' } }).state;
    expect(typed.field(findingsField).map(({ text }) => text)).toEqual(['mail']);
  });
});
