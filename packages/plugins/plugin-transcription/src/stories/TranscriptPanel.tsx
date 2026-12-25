//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, type ReactNode, useCallback, useMemo, useState } from 'react';

import { Transcription, type TranscriptModel, useFeedModelAdapter } from '@dxos/react-ui-transcription';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollContainer from '@dxos/react-ui/ScrollContainer';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { Transcript } from '@dxos/types';

import { renderByline } from '../util/index.ts';

// https://learnenglish.britishcouncil.org/general-english/audio-zone/living-london
export const AUDIO_URL = 'https://media.dxos.network/audio-london.m4a';

/** A line by the person using the story; pass the `id` of an earlier one to replace it in the transcript. */
export const makeLine = (
  text: string,
  { id = crypto.randomUUID(), start = Date.now() }: { id?: string; start?: number } = {},
): Transcript.Line => ({
  _tag: 'utterance',
  id,
  final: true,
  text,
  start,
  speaker: { id: 'you', actor: { name: 'You' } },
  entities: [],
});

// Module-level: the model adapter rebuilds its model whenever the renderer's identity changes.
const RENDER_BYLINE = renderByline([]);

/** The transcript model over a list of lines. */
export const useLinesModel = (lines: readonly (Transcript.Line | Transcript.Gap)[]) =>
  useFeedModelAdapter(RENDER_BYLINE, lines);

type StoryTranscript = {
  contents: readonly Transcript.TranscriptEntry['content'][];
  /** Text not yet final, shown after the rest. */
  partial?: Transcript.Line;
  /** Line shown last as a partial; the next utterance is shown in its place, since the model never removes one. */
  partialId?: string;
  /** The line each utterance is shown as, where it took a partial's place. */
  shownAs: Readonly<Record<string, string>>;
};

/** An in-memory transcript and its model; production writes to a space-backed `Feed`. */
export const useStoryTranscript = () => {
  const [{ contents, partial, shownAs }, setTranscript] = useState<StoryTranscript>({ contents: [], shownAs: {} });
  /** Appends an utterance, whose times are on the wall clock. */
  const appendUtterance = useCallback(
    (utterance: Transcript.Utterance) =>
      setTranscript(({ contents, partial, partialId, shownAs }) => {
        const next = partial && makeLine(partial.text);
        return {
          contents: [...contents, { ...utterance, speaker: { id: 'you', actor: { name: 'You' } } }],
          shownAs: partialId ? { ...shownAs, [utterance.id]: partialId } : shownAs,
          partial: next,
          partialId: next?.id,
        };
      }),
    [],
  );
  const appendAnnotations = useCallback(
    (annotations: readonly Transcript.Annotation[]) =>
      setTranscript((current) => ({ ...current, contents: [...current.contents, ...annotations] })),
    [],
  );
  const showPartial = useCallback(
    (text: string) =>
      setTranscript(({ partial, partialId, ...current }) => {
        if (!text) {
          return { ...current, partialId };
        }
        const next = makeLine(text, { id: partialId, start: partial?.start });
        return { ...current, partial: next, partialId: next.id };
      }),
    [],
  );

  const model = useLinesModel(
    useMemo(() => {
      const lines = Transcript.toLines(contents).map((line) => ({ ...line, id: shownAs[line.id] ?? line.id }));
      return partial ? [...lines, partial] : lines;
    }, [contents, partial, shownAs]),
  );
  return { model, appendUtterance, appendAnnotations, showPartial };
};

export type TranscriptPanelProps = PropsWithChildren<{
  model: TranscriptModel<Transcript.Line | Transcript.Gap>;
  error?: string;
  /** Shown between the toolbar and the transcript. */
  banner?: ReactNode;
}>;

/** A toolbar (the children) over the transcript. */
export const TranscriptPanel = ({ model, error, banner, children }: TranscriptPanelProps) => (
  <Panel.Root>
    <Panel.Header>
      <Toolbar.Root>
        {children}
        {error && <Toolbar.Text>{error}</Toolbar.Text>}
      </Toolbar.Root>
      {banner}
    </Panel.Header>
    <ScrollContainer.Root pin>
      <Panel.Body asChild>
        <ScrollContainer.Content>
          <ScrollContainer.Viewport>
            <Transcription model={model} />
          </ScrollContainer.Viewport>
        </ScrollContainer.Content>
      </Panel.Body>
    </ScrollContainer.Root>
  </Panel.Root>
);
