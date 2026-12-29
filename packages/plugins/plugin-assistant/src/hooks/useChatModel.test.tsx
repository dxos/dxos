//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { describe, it } from '@effect/vitest';
import { renderHook, waitFor } from '@testing-library/react';
import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren } from 'react';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { setupPluginManager } from '@dxos/app-framework/testing';
import * as Agent from '@dxos/compute/Agent';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database, Feed, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { Message } from '@dxos/types';

import { type LiveChatModel } from '../chat-model/index.ts';
import { makeTestRuntime } from '../chat-model/testing/harness.ts';
import { useChatModel } from './useChatModel.ts';

describe('useChatModel', () => {
  const TestLayer = AssistantTestLayer({ tracing: 'noop', types: [Agent.Session, Feed.Feed, Message.Message] });

  it.live(
    'a chat closed while its session opens closes the session',
    Effect.fn(
      function* ({ expect }) {
        const { db } = yield* Database.Service;
        const feed = yield* Database.add(Feed.make());
        const chat = yield* Database.add(Agent.makeSession({ feed: Ref.make(feed) }));
        const runtime = yield* makeTestRuntime;
        const pluginManager = setupPluginManager({
          capabilities: [Capability.contribute(Capabilities.ServiceBroker, yield* ServiceBroker.ServiceBroker)],
        });
        const wrapper = ({ children }: PropsWithChildren) => (
          <RegistryContext.Provider value={pluginManager.registry}>
            <PluginManagerProvider.Root value={pluginManager}>{children}</PluginManagerProvider.Root>
          </RegistryContext.Provider>
        );

        const shown = Promise.withResolvers<LiveChatModel>();
        const { unmount } = renderHook(
          () => {
            const chatModel = useChatModel({ db, chat, runtime });
            if (chatModel) {
              shown.resolve(chatModel);
            }
          },
          { wrapper },
        );
        const { conversation } = yield* Effect.promise(() => shown.promise);
        // The model is there to show the thread before the session is.
        expect(conversation.isOpen).toBe(false);
        const opened = conversation.waitUntilOpen();
        unmount();
        yield* Effect.promise(() => opened);
        yield* Effect.promise(() => waitFor(() => expect(conversation.isOpen).toBe(false)));
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
