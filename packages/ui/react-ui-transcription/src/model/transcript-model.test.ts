//
// Copyright 2026 DXOS.org
//

import { EditorState, type TransactionSpec } from '@codemirror/state';
import { describe, test } from 'vitest';

import { type ChunkDocument, EditorChunkDocument, TranscriptModel } from './transcript-model.ts';

type Line = { id: string; text: string };

describe('TranscriptModel', () => {
  test('syncs updates made in the same batch as the appends', ({ expect }) => {
    const model = new TranscriptModel<Line>(render);
    const document = new LinesDocument();
    chunks(6).forEach((chunk) => model.appendChunk(chunk));
    chunks(6, 'annotated').forEach((chunk) => model.updateChunk(chunk));
    model.sync(document);
    expect(document.lines.join('\n')).toEqual(model.doc.toString());
  });

  test('syncs a batch of updates that change how many lines a chunk takes', ({ expect }) => {
    const model = new TranscriptModel<Line>(render);
    const document = new LinesDocument();
    chunks(6).forEach((chunk) => model.appendChunk(chunk));
    model.sync(document);
    chunks(6, 'first\nsecond').forEach((chunk) => model.updateChunk(chunk));
    model.sync(document);
    expect(document.lines.join('\n')).toEqual(model.doc.toString());
  });

  test('syncs an editor document through appends and a batch of updates', ({ expect }) => {
    const model = new TranscriptModel<Line>(render);
    const { view, document } = editorDocument();
    chunks(6).forEach((chunk) => model.appendChunk(chunk));
    model.sync(document);
    chunks(6, 'annotated').forEach((chunk) => {
      model.updateChunk(chunk);
      model.sync(document);
    });
    expect(view.state.doc.toString()).toEqual(model.doc.toString());
  });
  test('counts a rendered element that holds newlines as the lines it shows', ({ expect }) => {
    // Like the byline renderer, which returns a message's text as one element.
    const renderBlock = (chunk: Line): string[] => [`# ${chunk.id}`, chunk.text, ''];
    const model = new TranscriptModel<Line>(renderBlock);
    const { view, document } = editorDocument();
    model.appendChunk({ id: 'a', text: 'hello\nworld\nagain' });
    model.appendChunk({ id: 'b', text: 'Alice' });
    model.sync(document);
    model.updateChunk({ id: 'b', text: '[Alice](echo://alice)' });
    model.sync(document);
    expect(view.state.doc.toString()).toEqual(model.doc.toString());
  });
});

/** A document of lines that, like the editor, always ends with one empty line. */
class LinesDocument implements ChunkDocument {
  readonly lines: string[] = [''];

  lineCount(): number {
    return this.lines.length - 1;
  }

  replaceLines(from: number, remove: number, insert: string[]): void {
    this.lines.splice(from - 1, remove, ...insert);
  }
}

/** The editor's document without a view, which needs a DOM. */
const editorDocument = () => {
  const view = {
    state: EditorState.create({ doc: '' }),
    dispatch: (spec: TransactionSpec) => {
      view.state = view.state.update(spec).state;
    },
  };
  return { view, document: new EditorChunkDocument(view) };
};

const render = (chunk: Line): string[] => [`# ${chunk.id}`, ...chunk.text.split('\n'), ''];

const chunks = (count: number, prefix = 'line'): Line[] =>
  Array.from({ length: count }, (_, index) => ({ id: `chunk-${index}`, text: `${prefix} ${index}` }));
