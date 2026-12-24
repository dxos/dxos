//
// Copyright 2026 DXOS.org
//

import { EditorState } from '@codemirror/state';
import { describe, test } from 'vitest';

import { findingsField, setFindings } from './codemirror.ts';
import { type PlacedFinding, isMenuShortcut, isPointerContextMenu, placeFindings } from './types.ts';

const finding = (from: number, to: number, text: string): PlacedFinding => ({
  kind: 'spelling',
  from,
  to,
  text,
  id: from,
});

describe('findingsField', () => {
  const create = () => EditorState.create({ doc: 'I recieve mail.', extensions: [findingsField] });

  test('takes findings for the current document', ({ expect }) => {
    const state = create();
    const next = state.update({
      effects: setFindings.of({ doc: state.doc, findings: [finding(2, 9, 'recieve')] }),
    }).state;
    expect(next.field(findingsField).map(({ from, to }) => [from, to])).toEqual([[2, 9]]);
  });

  test('drops findings computed for an older document', ({ expect }) => {
    const state = create();
    const edited = state.update({ changes: { from: 0, insert: 'Now ' } }).state;
    const next = edited.update({
      effects: setFindings.of({ doc: state.doc, findings: [finding(2, 9, 'recieve')] }),
    }).state;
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

describe('placeFindings', () => {
  test('a finding found again keeps its id, so an open menu can still apply its fix', ({ expect }) => {
    const spelling = { kind: 'spelling', from: 2, to: 9, text: 'recieve' } as const;
    const first = placeFindings([spelling]);
    const again = placeFindings([spelling, { kind: 'spelling', from: 10, to: 14, text: 'mial' }], first);
    expect(again[0].id).toBe(first[0].id);
    expect(again[1].id).not.toBe(first[0].id);
  });
});

describe('isMenuShortcut', () => {
  const key = (init: { key: string; shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean }) => ({
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...init,
  });

  test('the platform keys and Mod+. open the menu', ({ expect }) => {
    expect(isMenuShortcut(key({ key: 'ContextMenu' }))).toBe(true);
    expect(isMenuShortcut(key({ key: 'F10', shiftKey: true }))).toBe(true);
    expect(isMenuShortcut(key({ key: '.', metaKey: true }))).toBe(true);
    expect(isMenuShortcut(key({ key: '.', ctrlKey: true }))).toBe(true);
  });

  test('typing does not', ({ expect }) => {
    expect(isMenuShortcut(key({ key: '.' }))).toBe(false);
    expect(isMenuShortcut(key({ key: 'F10' }))).toBe(false);
    expect(isMenuShortcut(key({ key: '.', metaKey: true, shiftKey: true }))).toBe(false);
  });
});

describe('isPointerContextMenu', () => {
  test('the right button raises a pointer menu, a plain primary-button event the keyboard menu', ({ expect }) => {
    expect(isPointerContextMenu({ button: 2, ctrlKey: false })).toBe(true);
    expect(isPointerContextMenu({ button: 0, ctrlKey: false })).toBe(false);
  });
});
