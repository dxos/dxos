//
// Copyright 2025 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Effect from 'effect/Effect';
import type * as Registry from 'effect/reactivity/AtomRegistry';
import { useCallback, useContext } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Agent from '@dxos/compute/Agent';
import { Filter, Obj, Query, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { useMembers } from '@dxos/halo-react';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
import { MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { type Message } from '@dxos/types';

import { Assistant, AssistantCapabilities, AssistantOperation } from '#types';

import { getChatModelState } from '../chat-model/index.ts';
import { useChatContext } from '../components/Chat/context.ts';
import { AssistantNamespace } from '../namespace.ts';
import { formatTranscript } from '../util/transcript.ts';

/**
 * Scopes the toolbar's chat switcher: which chats it lists, and what picking one does.
 *
 * Without it the switcher shows the companion chats of `companionTo` and switches the companion,
 * which is what the app wants nearly everywhere. A caller that owns its own chat selection (a
 * story showing every chat in a space, a panel scoped to a project) passes its own.
 */
export type ChatSwitcher = {
  chats: Agent.Session[];
  onSelect: (chat: Agent.Session) => void;
};

export type ChatToolbarActionsProps = {
  chat?: Agent.Session;
  companionTo?: Obj.Unknown;
  switcher?: ChatSwitcher;
};

export const useChatToolbarActions = ({ chat, companionTo, switcher }: ChatToolbarActionsProps) => {
  const { invoke } = Hooks.useOperationInvoker();
  const { db, chatModel } = useChatContext('useChatToolbarActions');
  const settings = Hooks.useAtomCapability(AssistantCapabilities.Settings);
  const copyTranscript = useCopyTranscript();

  // Stable references in deps avoid circular reference issues.
  return useMenuBuilder(
    (get) => {
      const chats =
        switcher?.chats ??
        (companionTo && db
          ? get(db.query(Query.select(Filter.id(companionTo.id)).children()).atom).filter(Obj.instanceOf(Agent.Session))
          : []);

      const builder = MenuBuilder.make().root({
        label: ['chat-toolbar.title', { ns: AssistantNamespace.key }],
      });

      if (companionTo) {
        builder.action(
          'new',
          {
            label: ['new-thread.button', { ns: AssistantNamespace.key }],
            icon: 'ph--plus--regular',
            type: 'new',
          },
          () => {
            invariant(companionTo);
            return invoke(AssistantOperation.SetCurrentChat, {
              companionTo,
              chat: undefined,
            }).pipe(EffectEx.runAndForwardErrors);
          },
        );
      }

      builder
        .action(
          'branch',
          {
            label: ['branch-thread.menu', { ns: AssistantNamespace.key }],
            icon: 'ph--git-branch--regular',
            type: 'branch',
            disabled: !chat || !db,
          },
          () =>
            Effect.gen(function* () {
              invariant(chat);
              yield* invoke(AssistantOperation.ForkChat, { chat, companionTo }, { spaceId: db?.spaceId });
            }).pipe(EffectEx.runAndForwardErrors),
        )
        .action(
          'rename',
          {
            label: ['rename-thread.button', { ns: AssistantNamespace.key }],
            icon: 'ph--magic-wand--regular',
            type: 'rename',
            disabled: !chat,
          },
          () =>
            Effect.gen(function* () {
              invariant(chat);
              yield* invoke(AssistantOperation.UpdateChatName, { chat }, { spaceId: db?.spaceId });
            }).pipe(EffectEx.runAndForwardErrors),
        )
        .action(
          'copy-transcript',
          {
            label: ['copy-transcript.menu', { ns: AssistantNamespace.key }],
            icon: 'ph--copy--regular',
            type: 'copy-transcript',
            testId: 'assistant.copy-transcript',
            disabled: !chatModel,
          },
          copyTranscript,
        );

      if (chat) {
        const viewType = get(Obj.atomProperty(chat, 'viewType')) ?? settings.chatView;
        builder.group(
          'view',
          {
            label: ['chat-view.title', { ns: AssistantNamespace.key }],
            icon: 'ph--eye--regular',
            iconOnly: true,
            variant: 'dropdownMenu',
            applyActive: true,
            selectCardinality: 'single',
            value: viewType,
          },
          (group) => {
            for (const view of Assistant.ChatViews) {
              group.action(
                view,
                {
                  label: [`chat-view.${view}.label`, { ns: AssistantNamespace.key }],
                  checked: viewType === view,
                  testId: `assistant.view.${view}`,
                },
                () => {
                  Obj.update(chat, (chat) => {
                    chat.viewType = view;
                  });
                },
              );
            }
          },
        );
      }

      if (chats.length > 0) {
        builder.group(
          'chats',
          {
            label: ['chat-history.label', { ns: AssistantNamespace.key }],
            icon: 'ph--clock-counter-clockwise--regular',
            selectCardinality: 'single',
            variant: 'dropdownMenu',
          },
          (builder) => {
            chats
              // TODO(wittjosiah): This should be the default sort order.
              .toSorted((a, b) => a.id.localeCompare(b.id))
              .forEach((chat) => {
                get(Obj.atomProperty(chat, 'name'));

                builder.action(
                  chat.id,
                  {
                    label: Obj.getLabel(chat) ?? ['object-name.placeholder', { ns: Type.getTypename(Agent.Session) }],
                  },
                  () => {
                    if (switcher) {
                      switcher.onSelect(chat);
                      return;
                    }
                    return Effect.gen(function* () {
                      invariant(companionTo);
                      yield* invoke(AssistantOperation.SetCurrentChat, {
                        companionTo,
                        chat,
                      });
                    }).pipe(EffectEx.runAndForwardErrors);
                  },
                );
              });
          },
        );
      }

      return builder.build();
    },
    [
      db?.spaceId,
      companionTo?.id,
      chat?.id,
      invoke,
      chatModel,
      copyTranscript,
      settings.chatView,
      switcher?.chats.map(({ id }) => id).join(),
      switcher?.onSelect,
    ],
  );
};

/**
 * Copies the thread the chat shows as markdown. Built from the messages rather than the DOM: the
 * thread mounts only the rows near the viewport, and each row's document holds widget markup.
 */
const useCopyTranscript = () => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  const registry = useContext(RegistryContext) as Registry.AtomRegistry;
  const { db, chatModel } = useChatContext('useCopyTranscript');
  // A ref so presence changes do not rebuild the menu.
  const members = UiHooks.useDynamicRef(useMembers(db?.spaceId));

  return useCallback(() => {
    // Read on click, not subscribed: the thread changes with every streamed block.
    const { messages } = registry.get(getChatModelState(chatModel).thread);
    const getAuthor = (message: Message.Message): string => {
      if (message.sender.role === 'assistant') {
        return t('transcript-assistant.label');
      }
      const did = message.sender.identityDid;
      const member = did ? members.current.find((member) => member.did === did) : undefined;
      return member?.displayName || t('transcript-user.label');
    };

    // Empty until the chat's history loads; copying then would only clear the clipboard.
    const transcript = formatTranscript(messages, { getAuthor });
    if (transcript) {
      void navigator.clipboard.writeText(transcript).catch((err: unknown) => log.catch(err));
    }
  }, [registry, chatModel, t]);
};
