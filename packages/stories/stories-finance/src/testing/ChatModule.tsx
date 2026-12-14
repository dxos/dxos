//
// Copyright 2025 DXOS.org
//

import React, { useCallback, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as Surface from '@dxos/app-framework/Surface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as Agent from '@dxos/compute/Agent';
import { Filter } from '@dxos/echo';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';
import * as Chat from '@dxos/plugin-assistant/Chat';
import * as AssistantHooks from '@dxos/plugin-assistant/Hooks';
import { type Space, useQuery, useRegistry } from '@dxos/react-client/echo';
import * as Panel from '@dxos/react-ui/Panel';

export type ChatModuleData = {
  /** Prompts offered as chips above the composer, one at a time, in the order they are meant to be sent. */
  suggestions?: readonly string[];
};

/** The story's chat: the newest chat in the active space, with its thread, prompt and suggestion chips. */
export const ChatModule = ({ data }: Surface.ComponentProps<ChatModuleData>) => {
  const space = ToolkitHooks.useActiveSpace();
  if (!space) {
    return null;
  }
  return <ChatModuleContainer space={space} {...data} />;
};

const ChatModuleContainer = ({ space, suggestions = [] }: ChatModuleData & { space: Space }) => {
  const chat = useQuery(space.db, Filter.type(Agent.Session)).at(-1);
  // The picker edits the chat's own model, so the hook needs the chat it is rendered for.
  const settings = Hooks.useAtomCapability(AssistantCapabilities.Settings);
  const { preset, ...chatProps } = AssistantHooks.usePresets(settings, chat);
  const registry = useRegistry();
  const runtime = Hooks.useProcessManagerRuntime();
  const chatModel = AssistantHooks.useChatModel({ runtime, db: space.db, chat, preset, registry, settings });

  // One chip at a time: a later prompt only makes sense once the one before it is under way.
  const [sent, setSent] = useState(0);
  const handleSelect = useCallback(() => setSent((count) => count + 1), []);

  if (!chat || !chatModel) {
    return null;
  }

  return (
    <Chat.Root chat={chat} chatModel={chatModel}>
      <Panel.Root data-testid='chat-module'>
        <Panel.Header>
          <Chat.Toolbar attendableId={chat.id} alwaysActive />
        </Panel.Header>
        <Panel.Body asChild>
          <Chat.Content>
            <Chat.Thread />
            <div className='flex flex-col gap-1 p-1'>
              <Chat.Activity />
              <Chat.Suggestions suggestions={suggestions.slice(sent, sent + 1)} onSelect={handleSelect} />
              <Chat.Prompt {...chatProps} outline preset={preset?.id} />
            </div>
          </Chat.Content>
        </Panel.Body>
      </Panel.Root>
    </Chat.Root>
  );
};
