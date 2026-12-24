//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, type ReactNode, useCallback, useMemo, useState } from 'react';

import { Transcription, type TranscriptModel, useFeedModelAdapter } from '@dxos/react-ui-transcription';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollContainer from '@dxos/react-ui/ScrollContainer';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { type ContentBlock, Message } from '@dxos/types';

import { renderByline } from '../util/index.ts';

// https://learnenglish.britishcouncil.org/general-english/audio-zone/living-london
export const AUDIO_URL = 'https://media.dxos.network/audio-london.m4a';

/** A message holding one transcript block; pass the `id` of an earlier one to replace it in the list. */
export const makeMessage = (block: ContentBlock.Transcript, id?: Message.Message['id']) =>
  Message.make({ ...(id && { id }), sender: { name: 'You' }, created: block.started, blocks: [block] });

// Module-level: the model adapter rebuilds its model whenever the renderer's identity changes.
const RENDER_BYLINE = renderByline([]);

/** The transcript model over a list of messages. */
export const useMessagesModel = (messages: readonly Message.Message[]) => useFeedModelAdapter(RENDER_BYLINE, messages);

type StoryMessages = {
  final: readonly Message.Message[];
  /** Text not yet final, shown after the rest. */
  partial?: Message.Message;
  /** Message shown last as a partial; the next message reuses its id, since the model never removes one. */
  partialId?: string;
};

/** An in-memory message list and its model; production writes to a space-backed `Feed`. */
export const useStoryMessages = () => {
  const [{ final, partial }, setMessages] = useState<StoryMessages>({ final: [] });
  const appendBlock = useCallback(
    (block: ContentBlock.Transcript) =>
      setMessages(({ final, partial, partialId }) => {
        const [pending] = partial?.blocks.filter((block) => block._tag === 'transcript') ?? [];
        const next = pending && makeMessage(pending);
        return { final: [...final, makeMessage(block, partialId)], partial: next, partialId: next?.id };
      }),
    [],
  );
  const showPartial = useCallback(
    (text: string) =>
      setMessages(({ final, partial, partialId }) => {
        if (!text) {
          return { final, partialId };
        }
        const started = partial?.created ?? new Date().toISOString();
        const next = makeMessage({ _tag: 'transcript', started, text }, partialId);
        return { final, partial: next, partialId: next.id };
      }),
    [],
  );

  const model = useMessagesModel(useMemo(() => (partial ? [...final, partial] : final), [final, partial]));
  return { model, appendBlock, showPartial };
};

export type TranscriptPanelProps = PropsWithChildren<{
  model: TranscriptModel<Message.Message>;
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
