//
// Copyright 2025 DXOS.org
//

import React, { useCallback, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as Agent from '@dxos/compute/Agent';
import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { useRegistry } from '@dxos/react-client/echo';
import { type ChatView } from '@dxos/react-ui-assistant';
import { ChatDialog as NaturalChatDialog } from '@dxos/react-ui-chat';
import * as UiHooks from '@dxos/react-ui/Hooks';

import { Chat, type ChatRootProps } from '#components';
import { useChatModel, useChatServices, usePresets } from '#hooks';
import { AssistantCapabilities } from '#types';

import { AssistantNamespace } from '../../namespace.ts';

export type ChatDialogProps = {
  chat?: Agent.Session;
};

export const ChatDialog = ({ chat }: ChatDialogProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);

  const db = chat && Obj.getDatabase(chat);
  const settings = Hooks.useAtomCapability(AssistantCapabilities.Settings);
  const runtime = useChatServices({ id: db?.spaceId });
  const { preset, ...chatProps } = usePresets(settings, chat);
  const registry = useRegistry();
  const chatModel = useChatModel({ db, chat, preset, runtime, registry, settings });
  const [chatViewType] = useObject(chat, 'viewType');

  // TODO(burdon): Refocus when open.
  const [open, setOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const handleEvent = useCallback<NonNullable<ChatRootProps['onEvent']>>((event) => {
    switch (event.type) {
      case 'submit':
      case 'thread-open':
        setOpen(true);
        setExpanded(true);
        break;
      case 'thread-close':
        setOpen(false);
        break;
    }
  }, []);

  if (!chat || !chatModel) {
    return null;
  }

  return (
    <Chat.Root chat={chat} chatModel={chatModel} onEvent={handleEvent}>
      <NaturalChatDialog.Root open={open} expanded={expanded} onOpenChange={setOpen}>
        <NaturalChatDialog.Header title={t('assistant-dialog.title')} />
        <NaturalChatDialog.Content>
          <Chat.Thread
            viewType={(chatViewType as ChatView | undefined) ?? settings.chatView}
            showTokens={settings.showTokens}
          />
        </NaturalChatDialog.Content>
        <NaturalChatDialog.Footer classNames='p-1.5'>
          {/* What the request is doing before the first token arrives. */}
          <Chat.Goals classNames='mb-1' />
          <Chat.Activity />
          {/* Queued prompts the agent has not taken up yet, stacked right above the composer. */}
          <Chat.Prompt {...chatProps} preset={preset?.id} expandable />
        </NaturalChatDialog.Footer>
      </NaturalChatDialog.Root>
    </Chat.Root>
  );
};

ChatDialog.displayName = 'ChatDialog';
