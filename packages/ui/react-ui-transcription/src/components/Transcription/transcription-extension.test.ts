//
// Copyright 2026 DXOS.org
//

// @vitest-environment happy-dom

import { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, test } from 'vitest';

import { type Transcript } from '@dxos/types';

import { TranscriptModel } from '../../model/index.ts';
import { transcription } from './transcription-extension.ts';

const line = (id: string): Transcript.Line => ({
  _tag: 'utterance',
  id,
  final: true,
  text: `text ${id}`,
  start: 0,
  entities: [],
});

const render = (line: Transcript.Line | Transcript.Gap) => (line._tag === 'gap' ? [] : [line.text]);

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('transcription', () => {
  const views: EditorView[] = [];
  const open = (model: TranscriptModel<Transcript.Line | Transcript.Gap>) => {
    const view = new EditorView({ parent: document.body, extensions: transcription({ model }) });
    views.push(view);
    return view;
  };
  afterEach(() => views.splice(0).forEach((view) => view.destroy()));

  test('shows lines the model already has', async () => {
    const view = open(new TranscriptModel<Transcript.Line | Transcript.Gap>(render, [line('a'), line('b')]));
    await settle();
    expect(view.state.doc.toString()).toBe('text a\ntext b\n');
  });

  test('shows every line again in an editor made in place of another', async () => {
    const model = new TranscriptModel<Transcript.Line | Transcript.Gap>(render, [line('a')]);
    const first = open(model);
    model.appendChunk(line('b'));
    await settle();
    first.destroy();

    const second = open(model);
    model.appendChunk(line('c'));
    await settle();
    expect(second.state.doc.toString()).toBe('text a\ntext b\ntext c\n');
    model.updateChunk({ ...line('b'), text: 'changed' });
    expect(second.state.doc.toString()).toBe('text a\nchanged\ntext c\n');
  });
});
