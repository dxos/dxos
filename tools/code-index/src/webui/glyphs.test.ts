//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Protocol from '../workspace/Protocol.ts';
import { displayName, glyphOf } from './glyphs.ts';
import { FILE_ICONS, SYMBOL_ICONS } from './react/vscode-icons.generated.ts';

const node = (kind: Protocol.TreeNode['kind'], label: string) =>
  new Protocol.TreeNode({ id: `${kind}:${label}`, label, kind, branch: true });

describe('glyphs', () => {
  test('a package entry reads as a module: no extension, the namespace glyph', ({ expect }) => {
    const entry = node('entry', './Obj.ts');
    expect(displayName(entry)).toBe('./Obj');
    expect(glyphOf(entry)?.icon).toBe(SYMBOL_ICONS['symbol-namespace']);
  });

  test('a file in src that no entry exposes reads as a file: its extension and its Seti glyph', ({ expect }) => {
    const file = node('file', 'Tree.tsx');
    expect(displayName(file)).toBe('Tree.tsx');
    expect(glyphOf(file)).toEqual(FILE_ICONS['.tsx']);
    expect(displayName(file, 'Tree.tsx')).toBe('Tree.tsx');
  });

  test('a story and a test read as what they are, not as the variable or call that declares them', ({ expect }) => {
    const story = new Protocol.TreeNode({
      id: 'sym:x',
      label: 'Default',
      kind: 'symbol',
      branch: false,
      detail: 'story',
    });
    const test = new Protocol.TreeNode({
      id: 'tst:x|0',
      label: 'opens',
      kind: 'symbol',
      branch: false,
      detail: 'test',
    });
    expect(glyphOf(story)?.icon).toBe('ph--book-open--regular');
    expect(glyphOf(test)?.icon).toBe('ph--flask--regular');
  });

  test("a package's Tests and Stories groups have glyphs of their own, not a folder's", ({ expect }) => {
    const group = (label: string, detail?: string) =>
      new Protocol.TreeNode({ id: `x:${label}`, label, kind: 'folder', branch: true, detail });
    const folder = glyphOf(group('src'));
    const tests = glyphOf(group('Tests', 'tests'));
    const stories = glyphOf(group('Stories', 'stories'));
    expect(tests?.icon).toBe('ph--test-tube--regular');
    expect(stories?.icon).toBe('ph--books--regular');
    expect(new Set([folder?.icon, tests?.icon, stories?.icon, glyphOf(group('x', 'test'))?.icon]).size).toBe(3);
  });

  test('an error class and a component have glyphs of their own', ({ expect }) => {
    const declaration = (detail: string) =>
      new Protocol.TreeNode({ id: `sym:${detail}`, label: detail, kind: 'symbol', branch: true, detail });
    expect(glyphOf(declaration('error'))?.icon).toBe('ph--warning-octagon--regular');
    expect(glyphOf(declaration('class'))?.icon).not.toBe(glyphOf(declaration('error'))?.icon);
    expect(glyphOf(declaration('component'))?.icon).toBe('ph--atom--regular');
  });

  test('a spec block has a glyph of its own', ({ expect }) => {
    const block = new Protocol.TreeNode({
      id: 'blk:x',
      label: 'feature F-1',
      kind: 'symbol',
      branch: true,
      detail: 'block',
    });
    expect(glyphOf(block)?.icon).toBe('ph--brackets-curly--regular');
  });

  test('a type alias and an interface share a glyph', ({ expect }) => {
    const declaration = (detail: string) =>
      new Protocol.TreeNode({ id: `sym:${detail}`, label: detail, kind: 'symbol', branch: false, detail });
    expect(glyphOf(declaration('type'))).toEqual(glyphOf(declaration('interface')));
  });

  test('a non-code entry keeps its name and file glyph', ({ expect }) => {
    const entry = node('entry', './styles.css');
    expect(displayName(entry)).toBe('./styles.css');
    expect(glyphOf(entry)).toEqual(FILE_ICONS['.css']);
  });
});
