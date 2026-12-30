//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { describe, it } from '@effect/vitest';
import { renderHook } from '@testing-library/react';
import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren } from 'react';

import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { setupPluginManager } from '@dxos/app-framework/testing';
import { Steps } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Task } from '@dxos/types';

import { useChatTasks } from './useChatTasks.ts';

describe('useChatTasks', () => {
  it.effect('an agent is at work on the steps and own tasks of the chat only while its turn runs', ({ expect }) =>
    Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const chat = yield* Database.add(Agent.makeSession({ feed: Ref.make(feed) }));
      const other = yield* Database.add(Agent.makeSession({ feed: Ref.make(feed) }));
      const start = (title: string, session: Agent.Session) =>
        Database.add(
          Task.make({ title, status: 'started', delegate: { role: 'assistant', subject: Ref.make(session) } }),
        );
      const own = yield* start('Own', chat);
      const delegated = yield* start('Delegated', other);
      Obj.update(chat, (chat) => {
        chat.tasks = [Ref.make(own), Ref.make(delegated)];
      });

      const steps: Steps.View = { ...Steps.EMPTY, steps: [{ id: 's1', title: 'Draft', status: 'started', refs: [] }] };
      const pluginManager = setupPluginManager();
      const wrapper = ({ children }: PropsWithChildren) => (
        <RegistryContext.Provider value={pluginManager.registry}>
          <PluginManagerProvider.Root value={pluginManager}>{children}</PluginManagerProvider.Root>
        </RegistryContext.Provider>
      );
      const { result, rerender } = renderHook(({ active }) => useChatTasks(chat, steps, active), {
        wrapper,
        initialProps: { active: true },
      });
      expect(result.current.tasks).toHaveLength(2);
      expect([...result.current.working]).toEqual([own.id, 's1']);

      rerender({ active: false });
      expect([...result.current.working]).toEqual([]);
    }).pipe(Effect.provide(TestDatabaseLayer({ types: [Agent.Session, Feed.Feed, Task.Task] }))),
  );
});
