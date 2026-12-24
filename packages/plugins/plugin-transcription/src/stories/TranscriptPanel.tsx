//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, type ReactNode, useCallback, useState } from 'react';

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

/** An in-memory message list and its model; production writes to a space-backed `Feed`. */
export const useStoryMessages = () => {
  const [messages, setMessages] = useState<Message.Message[]>([]);
  const appendMessage = useCallback((message: Message.Message) => setMessages((prev) => [...prev, message]), []);
  const model = useMessagesModel(messages);
  return { model, appendMessage };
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
